import { AppError } from '../../shared/errors.js';
import { needsTransitionNote } from './ticket-status.js';
import { hasPermission, isAdmin, isDispatcher, isTechnician } from '../organizations/permissions.js';

export { isAdmin, isDispatcher, isTechnician };

export const canMonitorTickets = account => isAdmin(account) || isDispatcher(account) || Boolean(account?.dataScope &&
  ['ticket:assign', 'ticket:priority'].some(key => hasPermission(account, key)));

export function canHandle(account, ticket) {
  return hasPermission(account, 'ticket:edit') && isTechnician(account) && account.id === ticket.assigneeId;
}

export function authorizeUpdate(account, ticket, changes) {
  const monitor = canMonitorTickets(account);
  const owner = account.id === ticket.requesterId;
  const assigned = isTechnician(account) && account.id === ticket.assigneeId;
  const deny = () => new AppError(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này');
  if (changes.categoryId !== ticket.categoryId ||
    (!monitor && changes.priority !== ticket.priority) ||
    (!monitor && changes.assigneeId !== ticket.assigneeId)) throw deny();
  if (changes.priority !== ticket.priority && !hasPermission(account, 'ticket:priority')) throw deny();
  if (changes.assigneeId !== ticket.assigneeId && !hasPermission(account, 'ticket:assign')) throw deny();
  if (changes.assigneeId !== ticket.assigneeId && ['RESOLVED', 'CLOSED'].includes(ticket.status)) throw deny();
  if (ticket.status === changes.status) return;
  const needsOwner = ticket.status === 'RESOLVED';
  if (needsOwner ? !owner || !hasPermission(account, 'ticket:close') : !assigned || !hasPermission(account, 'ticket:edit')) throw deny();
  if (needsTransitionNote(ticket.status, changes.status) && !changes.note) {
    throw new AppError(422, 'NOTE_REQUIRED', 'Vui lòng nhập nội dung phản hồi');
  }
}
