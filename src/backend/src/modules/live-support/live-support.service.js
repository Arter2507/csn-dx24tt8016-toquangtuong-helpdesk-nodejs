import { pool } from '../../database/pool.js';
import { AppError } from '../../shared/errors.js';
import { hasPermission, isAdmin, isDispatcher } from '../organizations/permissions.js';
import {
  discardNotifications, notify, publishLiveSupport, publishNotifications, publishTickets,
} from '../notifications/inbox.js';
import { ensureScenarios, scenarioAnswer, scripts } from './bot-scenarios.js';
import { technicianOnline } from '../notifications/inbox.js';
import { ticketsMysql } from '../tickets/mysql.repository.js';

const expires = 'DATE_ADD(s.last_activity_at, INTERVAL 10 MINUTE)';
const columns = 's.id, s.organization_id AS organizationId, s.requester_id AS requesterId, ' +
  's.dispatcher_id AS dispatcherId, s.ticket_id AS ticketId, s.language, s.state, s.rating, s.bot_misses AS botMisses, ' +
  's.created_at AS createdAt, s.last_activity_at AS lastActivityAt, s.closed_at AS closedAt, s.close_reason AS closeReason, ' +
  expires + ' AS expiresAt';
const summary = 'SELECT ' + columns + ', requester.full_name AS requesterName, ' +
  'dispatcher.full_name AS dispatcherName, EXISTS(SELECT 1 FROM user_profiles p WHERE p.user_id=s.dispatcher_id AND p.avatar_mime IS NOT NULL) AS dispatcherHasAvatar, t.display_code AS ticketCode FROM live_support_sessions s ' +
  'JOIN users requester ON requester.id = s.requester_id LEFT JOIN users dispatcher ON dispatcher.id = s.dispatcher_id ' +
  'LEFT JOIN tickets t ON t.id = s.ticket_id';
const missing = () => new AppError(404, 'NOT_FOUND');
const closed = () => new AppError(409, 'LIVE_SUPPORT_CLOSED');
const conflict = () => new AppError(409, 'LIVE_SUPPORT_UNAVAILABLE');
const typing = new Map();
const typingKey = (session, user) => session + ':' + user;
const typingLifetime = 6500;
export const canCoordinateChat = account => isAdmin(account) || isDispatcher(account);

function typingUntil(session, viewer) {
  const other = session.requesterId === viewer ? session.dispatcherId : session.requesterId;
  const expiry = typing.get(typingKey(session.id, other));
  return session.state === 'HUMAN' && expiry > Date.now() ? new Date(expiry).toISOString() : null;
}

const isExpired = row => row.state !== 'CLOSED' && Date.parse(row.expiresAt) <= Date.now();
const stateOf = row => isExpired(row)
  ? { ...row, state: 'CLOSED', closeReason: 'IDLE', closedAt: row.expiresAt }
  : row;

const notifyChat = (row, updateQueue) => {
  publishLiveSupport(row.organizationId, row.requesterId, row.dispatcherId, updateQueue);
};

async function transaction(operation) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await operation(conn);
    await conn.commit();
    publishNotifications(conn);
    return result;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    discardNotifications(conn);
    conn.release();
  }
}

function addMessage(conn, id, sender, body, { articleId = null, attachments = [], quickReplies = [] } = {}) {
  return conn.execute(
    'INSERT INTO live_support_messages (session_id, sender, body, article_id, attachments, quick_replies, created_at) VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))',
    [id, sender, body, articleId, attachments.length ? JSON.stringify(attachments) : null,
      quickReplies?.length ? JSON.stringify(quickReplies) : null],
  );
}

async function closeSession(conn, session, reason) {
  await conn.execute(
    "UPDATE live_support_sessions SET state = 'CLOSED', close_reason = ?, closed_at = UTC_TIMESTAMP(3) WHERE id = ?",
    [reason, session.id],
  );
}

async function lockSession(conn, actor, id, allowWaiting = false) {
  const [[row]] = await conn.execute(
    'SELECT ' + columns + ' FROM live_support_sessions s WHERE s.id = ? AND s.organization_id = ? FOR UPDATE',
    [id, actor.organizationId],
  );
  if (!row || (row.requesterId !== actor.id &&
    !(canCoordinateChat(actor) && (row.dispatcherId === actor.id || (allowWaiting && row.state === 'WAITING_AGENT'))))) {
    throw missing();
  }
  if (isExpired(row)) {
    await closeSession(conn, row, 'IDLE');
    return { ...row, state: 'CLOSED', closeReason: 'IDLE' };
  }
  return row;
}

function requireOwn(session, actor) {
  if (session.requesterId !== actor.id) throw missing();
}

function requireAssigned(session, actor) {
  if (!canCoordinateChat(actor) || session.dispatcherId !== actor.id) throw missing();
}

async function handoff(conn, session) {
  await conn.execute("UPDATE live_support_sessions SET state = 'WAITING_AGENT' WHERE id = ?", [session.id]);
  await addMessage(conn, session.id, 'SYSTEM', scripts.handoff[session.language]);
  const [staff] = await conn.execute(`SELECT u.id, requester.full_name AS requesterName
    FROM organization_members m JOIN users u ON u.id = m.user_id JOIN users requester ON requester.id = ?
    WHERE m.organization_id = ? AND m.role IN ('ADMIN','DISPATCHER') AND m.status = 'ACTIVE' AND u.is_active = 1 AND u.password_hash IS NOT NULL`,
  [session.requesterId, session.organizationId]);
  for (const member of staff) await notify(conn, {
    userId: member.id, ticketId: null, type: 'LIVE_SUPPORT_QUEUED', title: member.requesterName,
  });
}

async function messagesFor(session, before) {
  const conditions = before ? ' AND m.id < ?' : '';
  const [messages] = await pool.execute(
    `SELECT m.id, m.sender, m.body, m.created_at AS createdAt, a.id AS articleId, a.title AS articleTitle, a.content_type AS articleType,
      m.attachments, m.quick_reply_used AS quickReplyUsed, m.quick_replies AS quickReplies
     FROM live_support_messages m
     LEFT JOIN knowledge_articles a ON a.id=m.article_id AND a.organization_id=?
       AND a.visibility='PUBLIC' AND a.status='PUBLISHED' AND a.archived_at IS NULL
     WHERE m.session_id=?` + conditions + ' ORDER BY m.id DESC LIMIT 51',
    before ? [session.organizationId, session.id, before] : [session.organizationId, session.id],
  );
  const next = messages.length > 50 ? messages[49].id : null;
  return { messages: messages.slice(0, 50).reverse().map(({ quickReplyUsed, quickReplies, ...message }) => ({
    ...message, quickReplies: quickReplyUsed ? [] : (quickReplies ?? []).map(({ label }) => ({ label })),
  })), before: next };
}

async function conversionContent(conn, id, language) {
  const [messages] = await conn.execute(
    "SELECT sender, body FROM live_support_messages WHERE session_id=? AND sender IN ('REQUESTER','DISPATCHER') " +
    "AND TRIM(body)<>'' ORDER BY id DESC LIMIT 8", [id],
  );
  const title = messages.find(message => message.sender === 'REQUESTER')?.body.trim().split(/\r?\n/, 1)[0].slice(0, 200) ?? '';
  const excerpts = [];
  let remaining = 9800;
  for (const message of messages) {
    const excerpt = scripts.conversion[language][message.sender] + ' — ' + message.body.trim();
    if (excerpt.length > remaining) break;
    excerpts.unshift(excerpt);
    remaining -= excerpt.length + 2;
  }
  const description = excerpts.join('\n\n');
  return { title, description };
}

export const liveSupport = {
  async recent(account, queue) {
    const clauses = queue
      ? "((s.state = 'WAITING_AGENT' AND " + expires + " > UTC_TIMESTAMP(3)) OR (s.dispatcher_id = ? AND " +
        "(s.state = 'HUMAN' OR s.closed_at >= DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 DAY))))"
      : 's.requester_id = ?';
    const [rows] = await pool.execute(
      summary + ' WHERE s.organization_id = ? AND ' + clauses +
      " ORDER BY (s.state = 'CLOSED'), s.id DESC LIMIT 30",
      [account.organizationId, account.id],
    );
    return rows.map(stateOf);
  },

  async detail(account, id, before) {
    const [[row]] = await pool.execute(
      summary + ` WHERE s.id=? AND s.organization_id=? AND (s.requester_id=? OR (? AND s.dispatcher_id=?) OR
        (? AND s.state='WAITING_AGENT' AND ${expires}>UTC_TIMESTAMP(3)))`,
      [id, account.organizationId, account.id, canCoordinateChat(account), account.id,
        canCoordinateChat(account) && hasPermission(account, 'chat:queue')],
    );
    if (!row) throw missing();
    const session = stateOf(row);
    return { session: { ...session, dispatcherOnline: technicianOnline(session.dispatcherId) }, ...(await messagesFor(session, before)), typingUntil: typingUntil(session, account.id) };
  },

  async context(account, id) {
    const [[requester]] = await pool.execute(`
      SELECT requester.id, requester.full_name AS name, requester.email,
        COALESCE(unit.name, NULLIF(m.department, '')) AS department
      FROM live_support_sessions s
      JOIN users requester ON requester.id = s.requester_id
      JOIN organization_members m ON m.user_id = s.requester_id AND m.organization_id = s.organization_id
      LEFT JOIN organization_units unit ON unit.id = m.unit_id AND unit.organization_id = m.organization_id
      WHERE s.id = ? AND s.organization_id = ? AND
        (s.dispatcher_id = ? OR (s.state = 'WAITING_AGENT' AND ${expires} > UTC_TIMESTAMP(3)))`,
    [id, account.organizationId, account.id]);
    if (!requester) throw missing();
    if (!hasPermission(account, 'ticket:list')) return { requester, tickets: [] };
    const [tickets] = await pool.execute(`
      SELECT id, display_code AS code, title, status FROM tickets
      WHERE requester_id = ? AND archived_at IS NULL ORDER BY id DESC LIMIT 6`, [requester.id]);
    return { requester, tickets };
  },

  async type(account, id, active) {
    const [[row]] = await pool.execute(
      'SELECT ' + columns + ' FROM live_support_sessions s WHERE s.id = ? AND s.organization_id = ?' +
      ' AND (s.requester_id = ? OR (? AND s.dispatcher_id = ?))',
      [id, account.organizationId, account.id, canCoordinateChat(account), account.id],
    );
    if (!row) throw missing();
    if (row.state !== 'HUMAN' || isExpired(row)) return;
    const key = typingKey(id, account.id);
    const previous = typing.get(key) ?? 0;
    if (active && previous > Date.now() + typingLifetime - 1700) return;
    if (active) typing.set(key, Date.now() + typingLifetime);
    else if (!typing.delete(key)) return;
    notifyChat(row);
  },

  async start(account, language) {
    const session = await transaction(async conn => {
      await conn.execute('SELECT id FROM users WHERE id = ? FOR UPDATE', [account.id]);
      await conn.execute(
        "UPDATE live_support_sessions SET state = 'CLOSED', close_reason = 'IDLE', closed_at = UTC_TIMESTAMP(3) " +
        "WHERE requester_id = ? AND organization_id = ? AND state <> 'CLOSED' " +
        'AND last_activity_at <= DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 10 MINUTE)',
        [account.id, account.organizationId],
      );
      const [[existing]] = await conn.execute(
        "SELECT id FROM live_support_sessions WHERE requester_id = ? AND organization_id = ? AND state <> 'CLOSED' LIMIT 1",
        [account.id, account.organizationId],
      );
      if (existing) return existing;
      const [result] = await conn.execute(
        'INSERT INTO live_support_sessions (organization_id, requester_id, language, state, last_activity_at, created_at) ' +
        "VALUES (?, ?, ?, 'BOT', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))",
        [account.organizationId, account.id, language],
      );
      await addMessage(conn, result.insertId, 'BOT', scripts.greeting[language]);
      return { id: result.insertId };
    });
    publishLiveSupport(account.organizationId, account.id);
    return session;
  },

  async send(account, id, body, attachments, files) {
    await ensureScenarios(account.organizationId);
    const { row, queued } = await transaction(async conn => {
      const row = await lockSession(conn, account, id);
      if (row.state === 'CLOSED') throw closed();
      const requester = row.requesterId === account.id;
      const now = new Date();
      await addMessage(conn, id, requester ? 'REQUESTER' : 'DISPATCHER', body, { attachments });
      await conn.execute('UPDATE live_support_sessions SET last_activity_at = ? WHERE id = ?', [now, id]);
      let queued = false;
      if (requester && row.state === 'BOT') {
        const answer = await scenarioAnswer(conn, row, body);
        const misses = answer ? 0 : Math.min(2, row.botMisses + 1);
        await conn.execute('UPDATE live_support_sessions SET bot_misses=? WHERE id=?', [misses, id]);
        if (answer) await addMessage(conn, id, 'BOT', answer.text, answer);
        else if (misses === 1) await addMessage(conn, id, 'BOT', scripts.clarify[row.language]);
        else {
          await handoff(conn, row);
          queued = true;
        }
      }
      return { row, queued };
    });
    for (const file of files) file.committed = true;
    notifyChat(row, queued);
  },

  async quickReply(account, id, messageId, option) {
    const { row, queued } = await transaction(async conn => {
      const row = await lockSession(conn, account, id);
      requireOwn(row, account);
      if (row.state !== 'BOT') throw conflict();
      const [[message]] = await conn.execute(
        'SELECT id, sender, quick_replies AS replies, quick_reply_used AS used FROM live_support_messages WHERE session_id=? ORDER BY id DESC LIMIT 1',
        [id],
      );
      const reply = message?.id === messageId && message.sender === 'BOT' && !message.used && message.replies?.[option];
      if (!reply) throw conflict();
      await conn.execute('UPDATE live_support_messages SET quick_reply_used=1 WHERE id=?', [messageId]);
      await conn.execute('UPDATE live_support_sessions SET bot_misses=0, last_activity_at=UTC_TIMESTAMP(3) WHERE id=?', [id]);
      await addMessage(conn, id, 'REQUESTER', reply.label);
      if (reply.action === 'HANDOFF') await handoff(conn, row);
      else if (reply.action === 'RESOLVE') {
        await closeSession(conn, row, 'BOT_RESOLVED');
        await addMessage(conn, id, 'SYSTEM', scripts.resolved[row.language]);
      } else await addMessage(conn, id, 'BOT', reply.body);
      return { row, queued: reply.action === 'HANDOFF' };
    });
    notifyChat(row, queued);
  },

  async end(account, id) {
    const row = await transaction(async conn => {
      const row = await lockSession(conn, account, id);
      requireOwn(row, account);
      if (row.state === 'CLOSED') throw closed();
      await closeSession(conn, row, 'REQUESTER');
      return row;
    });
    notifyChat(row, row.state === 'WAITING_AGENT' || row.state === 'HUMAN');
  },

  async attachment(account, sessionId, messageId, fileId, transcriptTicket = null) {
    const ticket = transcriptTicket ? await ticketsMysql.find(transcriptTicket, account) : null;
    if (transcriptTicket && !ticket) throw missing();
    if (ticket) {
      const [[session]] = await pool.execute('SELECT id FROM live_support_sessions WHERE ticket_id=? AND organization_id=?',
        [ticket.id, account.organizationId]);
      sessionId = session?.id;
    } else {
      await this.detail(account, sessionId);
    }
    const [[message]] = await pool.execute('SELECT attachments FROM live_support_messages WHERE session_id=? AND id=?',
      [sessionId ?? null, messageId]);
    return message?.attachments?.find(file => file.id === fileId);
  },

  async avatar(account, id) {
    const { session } = await this.detail(account, id);
    if (!session.dispatcherHasAvatar) throw missing();
    const [[profile]] = await pool.execute('SELECT avatar, avatar_mime AS mime FROM user_profiles WHERE user_id=?',
      [session.dispatcherId]);
    if (!profile?.avatar) throw missing();
    return profile;
  },

  async handoff(account, id) {
    const row = await transaction(async conn => {
      const row = await lockSession(conn, account, id);
      requireOwn(row, account);
      if (row.state === 'CLOSED') throw closed();
      if (row.state === 'BOT') {
        await handoff(conn, row);
        await conn.execute('UPDATE live_support_sessions SET last_activity_at = UTC_TIMESTAMP(3) WHERE id = ?', [id]);
      }
      return row;
    });
    notifyChat(row, row.state === 'BOT');
  },

  async resolveBot(account, id) {
    const row = await transaction(async conn => {
      const current = await lockSession(conn, account, id);
      requireOwn(current, account);
      if (current.state === 'CLOSED' && current.closeReason === 'BOT_RESOLVED') return current;
      if (current.state !== 'BOT') throw conflict();
      await closeSession(conn, current, 'BOT_RESOLVED');
      await addMessage(conn, id, 'SYSTEM', scripts.resolved[current.language]);
      return current;
    });
    notifyChat(row);
  },

  async claim(account, id) {
    const row = await transaction(async conn => {
      const row = await lockSession(conn, account, id, true);
      if (row.state !== 'WAITING_AGENT' || row.requesterId === account.id) throw conflict();
      await conn.execute(
        "UPDATE live_support_sessions SET dispatcher_id = ?, state = 'HUMAN', last_activity_at = UTC_TIMESTAMP(3) WHERE id = ?",
        [account.id, id],
      );
      return { ...row, dispatcherId: account.id };
    });
    notifyChat(row, true);
  },

  async close(account, id) {
    const row = await transaction(async conn => {
      const row = await lockSession(conn, account, id);
      requireAssigned(row, account);
      if (row.state !== 'HUMAN') throw closed();
      await closeSession(conn, row, 'DISPATCHER');
      return row;
    });
    notifyChat(row, true);
  },

  async rate(account, id, rating) {
    const row = await transaction(async conn => {
      const row = await lockSession(conn, account, id);
      requireOwn(row, account);
      if (row.state !== 'CLOSED' || row.rating !== null) throw conflict();
      await conn.execute('UPDATE live_support_sessions SET rating = ? WHERE id = ?', [rating, id]);
      return row;
    });
    notifyChat(row);
  },

  async conversionDraft(account, id) {
    const [[row]] = await pool.execute(summary + ' WHERE s.id = ? AND s.organization_id = ? AND s.dispatcher_id = ?',
      [id, account.organizationId, account.id]);
    if (!row) throw missing();
    if (stateOf(row).state !== 'HUMAN' || row.ticketId) throw closed();
    return { requesterName: row.requesterName, ...await conversionContent(pool, id, row.language) };
  },

  async convert(account, id, { title, description, categoryId, unitId, assigneeId }) {
    const result = await transaction(async conn => {
      if (unitId || assigneeId) {
        if (!hasPermission(account, 'ticket:assign')) throw new AppError(403, 'FORBIDDEN');
        await conn.execute('SELECT id FROM organizations WHERE id = ? FOR UPDATE', [account.organizationId]);
      }
      const row = await lockSession(conn, account, id);
      requireAssigned(row, account);
      if (row.ticketId) return { row, ticketId: row.ticketId, created: false };
      if (row.state !== 'HUMAN') throw closed();
      const copy = scripts.conversion[row.language];
      const content = description || (await conversionContent(conn, id, row.language)).description || title;
      const ticketId = await ticketsMysql.createInTransaction(conn, {
        requesterId: row.requesterId, categoryId, title,
        description: content + '\n\n' + copy.reference + ' /admin-management/live-support?chat=' + id,
      });
      if (unitId || assigneeId) await ticketsMysql.routeInTransaction(conn, {
        id: ticketId, categoryId, status: 'NEW', assigneeId: null, handlingUnitId: null,
        requesterId: row.requesterId, title,
      }, { version: 1, unitId, assigneeId }, account, 'routing');
      await conn.execute('UPDATE live_support_sessions SET ticket_id = ? WHERE id = ?', [ticketId, id]);
      const [[ticket]] = await conn.execute('SELECT display_code AS code FROM tickets WHERE id = ?', [ticketId]);
      await addMessage(conn, id, 'SYSTEM', copy.created.replace('{code}', ticket.code));
      await closeSession(conn, row, 'CONVERTED');
      return { row, ticketId, created: true };
    });
    if (result.created) {
      publishTickets(account.organizationId);
      notifyChat(result.row, true);
    }
    return { ticketId: result.ticketId };
  },

  async transcript(account, ticketId, before) {
    const ticket = await ticketsMysql.find(ticketId, account);
    if (!ticket || ticket.archivedAt) throw missing();
    const [[row]] = await pool.execute(summary + ' WHERE s.ticket_id = ? AND s.organization_id = ?', [
      ticketId, account.organizationId,
    ]);
    if (!row) throw missing();
    return { session: stateOf(row), ...(await messagesFor(row, before)) };
  },
};

export async function expireLiveSupport() {
  for (const [key, expiry] of typing) if (expiry <= Date.now()) typing.delete(key);
  const rows = await transaction(async conn => {
    const [rows] = await conn.execute(
      'SELECT ' + columns + ' FROM live_support_sessions s WHERE s.state <> \'CLOSED\' ' +
      'AND s.last_activity_at <= DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 10 MINUTE) ' +
      'ORDER BY s.last_activity_at LIMIT 100 FOR UPDATE SKIP LOCKED',
    );
    if (rows.length) {
      await conn.query(
        "UPDATE live_support_sessions SET state = 'CLOSED', close_reason = 'IDLE', " +
        'closed_at = UTC_TIMESTAMP(3) WHERE id IN (?)', [rows.map(row => row.id)],
      );
    }
    return rows;
  });
  for (const row of rows) notifyChat(row, row.state !== 'BOT');
}
