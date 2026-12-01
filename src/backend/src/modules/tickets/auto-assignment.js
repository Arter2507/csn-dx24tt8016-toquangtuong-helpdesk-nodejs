import { ticketsMysql } from './mysql.repository.js';

let cursor = 0;
const batchSize = 30;

export async function autoAssignTickets() {
  const candidates = await ticketsMysql.overdueAssignments(cursor, batchSize);
  for (const { id } of candidates) {
    cursor = id;
    await ticketsMysql.assignAutomatically(id);
  }
  if (candidates.length < batchSize) cursor = 0;
}
