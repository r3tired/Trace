import { z } from 'zod';
import type { SettingsRepository } from './repositories.js';

const ENCRYPTED_SETTING_SCHEMA = z.object({
  version: z.literal(1),
  salt: z.string().min(1),
  iv: z.string().min(1),
  ciphertext: z.string().min(1),
});

const ITERATIONS = 310_000;
const ENCRYPTED_KEY_PREFIX = 'encrypted:';

function copyToArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function deriveEncryptionKey(
  passphrase: string,
  salt: Uint8Array,
  usages: KeyUsage[],
): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: copyToArrayBuffer(salt),
      iterations: ITERATIONS,
      hash: 'SHA-256',
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    usages,
  );
}

export class EncryptedSettingsRepository {
  constructor(private readonly settings: SettingsRepository) {}

  async set(key: string, value: string, passphrase: string): Promise<void> {
    const normalizedKey = key.trim();
    if (normalizedKey.length === 0) {
      throw new Error('Encrypted setting key must not be empty');
    }
    if (passphrase.length === 0) {
      throw new Error('Passphrase must not be empty');
    }

    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encryptionKey = await deriveEncryptionKey(passphrase, salt, [
      'encrypt',
    ]);
    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: copyToArrayBuffer(iv) },
      encryptionKey,
      new TextEncoder().encode(value),
    );

    await this.settings.set(`${ENCRYPTED_KEY_PREFIX}${normalizedKey}`, {
      version: 1,
      salt: bytesToBase64(salt),
      iv: bytesToBase64(iv),
      ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
    });
  }

  async get(key: string, passphrase: string): Promise<string | undefined> {
    const normalizedKey = key.trim();
    if (normalizedKey.length === 0) {
      throw new Error('Encrypted setting key must not be empty');
    }
    if (passphrase.length === 0) {
      throw new Error('Passphrase must not be empty');
    }

    const record = await this.settings.get(
      `${ENCRYPTED_KEY_PREFIX}${normalizedKey}`,
    );
    if (record === undefined) {
      return undefined;
    }

    const envelope = ENCRYPTED_SETTING_SCHEMA.parse(record.value);
    try {
      const salt = base64ToBytes(envelope.salt);
      const iv = base64ToBytes(envelope.iv);
      const ciphertext = base64ToBytes(envelope.ciphertext);
      const encryptionKey = await deriveEncryptionKey(passphrase, salt, [
        'decrypt',
      ]);
      const plaintext = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: copyToArrayBuffer(iv) },
        encryptionKey,
        copyToArrayBuffer(ciphertext),
      );
      return new TextDecoder().decode(plaintext);
    } catch (error) {
      throw new Error('Unable to decrypt setting; verify the passphrase', {
        cause: error,
      });
    }
  }

  delete(key: string): Promise<void> {
    const normalizedKey = key.trim();
    if (normalizedKey.length === 0) {
      throw new Error('Encrypted setting key must not be empty');
    }
    return this.settings.delete(`${ENCRYPTED_KEY_PREFIX}${normalizedKey}`);
  }
}
