import { randomBytes } from 'node:crypto';

// 60 random bits, encoded as ten printable characters.
export const temporaryPassword = () => randomBytes(8).toString('base64url').slice(0, 10);
