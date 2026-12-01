import { readFileSync } from 'node:fs';
import { pool } from '../../database/pool.js';
import { AppError } from '../../shared/errors.js';
import { isDispatcher } from '../organizations/permissions.js';
import {
  discardNotifications, notify, publishLiveSupport, publishNotifications, publishTickets,
} from '../notifications/inbox.js';
import { ticketsMysql } from '../tickets/mysql.repository.js';
const scripts = JSON.parse(readFileSync(new URL('./scenarios.json', import.meta.url), 'utf8'));

const expires = 'DATE_ADD(s.last_activity_at, INTERVAL 10 MINUTE)';
const columns = 's.id, s.organization_id AS organizationId, s.requester_id AS requesterId, ' +
  's.dispatcher_id AS dispatcherId, s.ticket_id AS ticketId, s.language, s.state, s.rating, ' +
  's.last_activity_at AS lastActivityAt, s.closed_at AS closedAt, s.close_reason AS closeReason, ' +
  expires + ' AS expiresAt';
const summary = 'SELECT ' + columns + ', requester.full_name AS requesterName, ' +
  'dispatcher.full_name AS dispatcherName, t.display_code AS ticketCode FROM live_support_sessions s ' +
  'JOIN users requester ON requester.id = s.requester_id LEFT JOIN users dispatcher ON dispatcher.id = s.dispatcher_id ' +
  'LEFT JOIN tickets t ON t.id = s.ticket_id';
const missing = () => new AppError(404, 'NOT_FOUND');
const closed = () => new AppError(409, 'LIVE_SUPPORT_CLOSED');
const conflict = () => new AppError(409, 'LIVE_SUPPORT_UNAVAILABLE');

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

function addMessage(conn, id, sender, body) {
  return conn.execute(
    'INSERT INTO live_support_messages (session_id, sender, body, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP(3))',
    [id, sender, body],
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
    !(isDispatcher(actor) && (row.dispatcherId === actor.id || (allowWaiting && row.state === 'WAITING'))))) {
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
  if (!isDispatcher(actor) || session.dispatcherId !== actor.id) throw missing();
}

async function handoff(conn, session) {
  await conn.execute("UPDATE live_support_sessions SET state = 'WAITING' WHERE id = ?", [session.id]);
  await addMessage(conn, session.id, 'SYSTEM', scripts.handoff[session.language]);
  const [staff] = await conn.execute(`SELECT u.id, requester.full_name AS requesterName
    FROM organization_members m JOIN users u ON u.id = m.user_id JOIN users requester ON requester.id = ?
    WHERE m.organization_id = ? AND m.role = 'DISPATCHER' AND u.is_active = 1 AND u.password_hash IS NOT NULL`,
  [session.requesterId, session.organizationId]);
  for (const member of staff) await notify(conn, {
    userId: member.id, ticketId: null, type: 'LIVE_SUPPORT_QUEUED', title: member.requesterName,
  });
}

function replyTo(body, language) {
  const normalized = ' ' + body.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/đ/g, 'd')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';
  return scripts.scenarios.find(item => item.patterns.some(pattern => normalized.includes(' ' + pattern + ' ')))
    ?.responses[language];
}

async function messagesFor(id, before) {
  const conditions = before ? ' AND id < ?' : '';
  const [messages] = await pool.execute(
    'SELECT id, sender, body, created_at AS createdAt FROM live_support_messages ' +
    'WHERE session_id = ?' + conditions + ' ORDER BY id DESC LIMIT 51',
    before ? [id, before] : [id],
  );
  const next = messages.length > 50 ? messages[49].id : null;
  return { messages: messages.slice(0, 50).reverse(), before: next };
}

export const liveSupport = {
  async recent(account, queue) {
    const clauses = queue
      ? "((s.state = 'WAITING' AND " + expires + " > UTC_TIMESTAMP(3)) OR (s.dispatcher_id = ? AND " +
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
      summary + ' WHERE s.id = ? AND s.organization_id = ? AND (s.requester_id = ? OR (? AND s.dispatcher_id = ?))',
      [id, account.organizationId, account.id, isDispatcher(account), account.id],
    );
    if (!row) throw missing();
    return { session: stateOf(row), ...(await messagesFor(id, before)) };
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

  async send(account, id, body) {
    const { row, queued } = await transaction(async conn => {
      const row = await lockSession(conn, account, id);
      if (row.state === 'CLOSED') throw closed();
      const requester = row.requesterId === account.id;
      const now = new Date();
      await addMessage(conn, id, requester ? 'REQUESTER' : 'DISPATCHER', body);
      await conn.execute('UPDATE live_support_sessions SET last_activity_at = ? WHERE id = ?', [now, id]);
      let queued = false;
      if (requester && row.state === 'BOT') {
        const answer = replyTo(body, row.language);
        if (answer) await addMessage(conn, id, 'BOT', answer);
        else {
          await handoff(conn, row);
          queued = true;
        }
      }
      return { row, queued };
    });
    notifyChat(row, queued);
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

  async claim(account, id) {
    const row = await transaction(async conn => {
      const row = await lockSession(conn, account, id, true);
      if (row.state !== 'WAITING' || row.requesterId === account.id) throw conflict();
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

  async convert(account, id, { title, categoryId }) {
    const result = await transaction(async conn => {
      const row = await lockSession(conn, account, id);
      requireAssigned(row, account);
      if (row.ticketId) return { row, ticketId: row.ticketId, created: false };
      if (row.state !== 'HUMAN') throw closed();
      const [initial] = await conn.execute(
        "SELECT body FROM live_support_messages WHERE session_id = ? AND sender IN ('REQUESTER','DISPATCHER') " +
        'ORDER BY id ASC LIMIT 4', [id],
      );
      const ticketId = await ticketsMysql.createInTransaction(conn, {
        requesterId: row.requesterId, categoryId, title,
        description: initial.map(item => item.body).join('\n\n') || title,
      });
      await conn.execute('UPDATE live_support_sessions SET ticket_id = ? WHERE id = ?', [ticketId, id]);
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
    return { session: stateOf(row), ...(await messagesFor(row.id, before)) };
  },
};

export async function expireLiveSupport() {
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
