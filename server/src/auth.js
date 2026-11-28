import crypto from 'node:crypto';
import { ApiError } from './errors.js';

function digest(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest();
}

export function makeAuth(expectedToken) {
  const expected = digest(expectedToken);

  return async function auth(request) {
    const header = request.headers.authorization || '';
    const match = /^Bearer\s+(.+)$/i.exec(header);
    if (!match) {
      throw new ApiError(401, 'unauthorized', 'Missing bearer token');
    }
    const given = digest(match[1].trim());
    if (!crypto.timingSafeEqual(expected, given)) {
      throw new ApiError(401, 'unauthorized', 'Invalid bearer token');
    }
  };
}
