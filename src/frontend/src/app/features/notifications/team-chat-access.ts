import { Session } from '../../core/auth/session';

export function canTeamChat(session: Session) {
  return (
    session.mode() === 'mysql' &&
    !!session.account()?.organizationId &&
    session.can('ticket:view') &&
    (['ADMIN', 'DISPATCHER', 'TECHNICIAN'].some((role) => session.hasRole(role)) ||
      (!!session.account()?.dataScope &&
        session.can('ticket:edit', 'ticket:claim', 'ticket:route')))
  );
}
