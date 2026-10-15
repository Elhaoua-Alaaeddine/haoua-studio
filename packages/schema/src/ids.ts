// The schema package has no DOM or Node types; the Web Crypto global exists in both.
declare const crypto: { getRandomValues<T extends Uint8Array>(array: T): T };

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const ID_LENGTH = 12;
/** Largest multiple of the alphabet size below 256; higher bytes are rejected to avoid bias. */
const UNBIASED_LIMIT = 256 - (256 % ALPHABET.length);

export type IdGenerator = () => string;

/**
 * A random 12-character ID (about 71 bits): stable identity for every entity, safe to
 * create on several devices at once without coordination.
 */
export const newId: IdGenerator = () => {
  let id = '';
  while (id.length < ID_LENGTH) {
    for (const byte of crypto.getRandomValues(new Uint8Array(ID_LENGTH * 2))) {
      if (byte < UNBIASED_LIMIT && id.length < ID_LENGTH) id += ALPHABET[byte % ALPHABET.length];
    }
  }
  return id;
};

const ID_PATTERN = /^[0-9A-Za-z]{12}$/;

export function isEntityId(value: unknown): value is string {
  return typeof value === 'string' && ID_PATTERN.test(value);
}

/** Predictable IDs for tests and golden files: `<prefix>00001`, `<prefix>00002`, … */
export function sequentialIds(prefix = 'id'): IdGenerator {
  let next = 1;
  return () => `${prefix}${String(next++).padStart(12 - prefix.length, '0')}`;
}
