import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';

const saltLength = 16;
const hashLength = 32;
const memoryKiB = 19 * 1024;
const passes = 2;
const parallelism = 1;
const hashPrefix = `$argon2id$v=19$m=${memoryKiB},t=${passes},p=${parallelism}$`;

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    argon2(
      'argon2id',
      {
        message: password,
        nonce: salt,
        memory: memoryKiB,
        passes,
        parallelism,
        tagLength: hashLength,
      },
      (error, key) => {
        if (error) {
          reject(error);
        } else {
          resolve(key);
        }
      },
    );
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(saltLength);
  const hash = await derive(password, salt);
  return `${hashPrefix}${salt.toString('base64').replace(/=+$/, '')}$${hash.toString('base64').replace(/=+$/, '')}`;
}

export async function verifyPassword(
  password: string,
  encodedHash: string,
): Promise<boolean> {
  if (!encodedHash.startsWith(hashPrefix)) {
    return false;
  }
  const parts = /^([A-Za-z0-9+/]{22})\$([A-Za-z0-9+/]{43})$/.exec(
    encodedHash.slice(hashPrefix.length),
  );
  if (!parts) {
    return false;
  }
  const salt = Buffer.from(parts[1], 'base64');
  const expected = Buffer.from(parts[2], 'base64');
  const actual = await derive(password, salt);
  return timingSafeEqual(actual, expected);
}
