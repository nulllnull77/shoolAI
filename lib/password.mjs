import { randomBytes, scrypt as derive, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(derive);
const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${(await scrypt(password, salt, 64, options)).toString('hex')}`;
}

export async function checkPassword(password, encoded) {
  const [salt, key] = (encoded ?? `${'0'.repeat(32)}:${'0'.repeat(128)}`).split(':');
  const candidate = await scrypt(password, salt, 64, options);
  return timingSafeEqual(candidate, Buffer.from(key, 'hex')) && Boolean(encoded);
}
