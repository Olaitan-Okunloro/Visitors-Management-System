import { createHash, createHmac, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const sha256 = value => createHash('sha256').update(value).digest('hex');
export const pinLookupHash = pin => createHmac('sha256', env.JWT_SECRET).update(pin).digest('hex');
export { randomUUID };
export const makePin = () => String(randomInt(0, 1_000_000)).padStart(6, '0');
export const makeReference = () => `VMS-${new Date().getFullYear()}-${randomInt(0, 100_000_000).toString().padStart(8, '0')}`;
