import { AppError } from '../../shared/errors.js';

export const causeCodes = ['USER_ACTION', 'HARDWARE', 'NETWORK', 'SOFTWARE', 'CONFIGURATION', 'OTHER'];
export const resolutionCodes = ['GUIDED', 'RESTARTED', 'PERMISSION_GRANTED', 'REPLACED', 'PATCHED', 'CONFIGURED', 'OTHER'];

export function validateResolution(ticket, changes) {
  if (ticket.status === changes.status || changes.status !== 'RESOLVED') return;
  if (!changes.resolutionCode) throw new AppError(422, 'TICKET_RESOLUTION_CODE_REQUIRED');
  if (['HIGH', 'URGENT'].includes(ticket.priority) && (!changes.causeCode || !changes.cause || !changes.note)) {
    throw new AppError(422, 'TICKET_RESOLUTION_DETAILS_REQUIRED');
  }
}
