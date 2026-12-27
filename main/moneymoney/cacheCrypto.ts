import { execFileSync } from 'child_process';
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from 'crypto';

const KEYCHAIN_SERVICE = 'app.budgetbudget.transaction-cache';
const KEYCHAIN_ACCOUNT = 'transaction-cache-key';
const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

let cachedKey: Buffer | null = null;

function readKeyFromKeychain(): Buffer | null {
  try {
    const hex = execFileSync(
      '/usr/bin/security',
      [
        'find-generic-password',
        '-a',
        KEYCHAIN_ACCOUNT,
        '-s',
        KEYCHAIN_SERVICE,
        '-w',
      ],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    ).trim();

    if (/^[0-9a-fA-F]{64}$/.test(hex)) {
      return Buffer.from(hex, 'hex');
    }
    return null;
  } catch {
    return null;
  }
}

function storeKeyInKeychain(key: Buffer): void {
  const hex = key.toString('hex');
  execFileSync(
    '/usr/bin/security',
    [
      'add-generic-password',
      '-U',
      '-a',
      KEYCHAIN_ACCOUNT,
      '-s',
      KEYCHAIN_SERVICE,
      '-l',
      'BudgetBudget Transaction Cache Key',
      '-w',
      hex,
    ],
    { stdio: 'ignore' },
  );
}

function getCacheEncryptionKey(): Buffer {
  if (cachedKey) {
    return cachedKey;
  }

  let key = readKeyFromKeychain();
  if (!key) {
    key = randomBytes(32);
    storeKeyInKeychain(key);
  }

  cachedKey = key;
  return key;
}

export function encryptCachePayload(plaintext: string): Buffer {
  const key = getCacheEncryptionKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return Buffer.concat([iv, authTag, encrypted]);
}

export function decryptCachePayload(payload: Buffer): string {
  if (payload.length < IV_LENGTH + AUTH_TAG_LENGTH) {
    throw new Error('Encrypted cache payload is truncated');
  }

  const key = getCacheEncryptionKey();
  const iv = payload.slice(0, IV_LENGTH);
  const authTag = payload.slice(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH);
  const ciphertext = payload.slice(IV_LENGTH + AUTH_TAG_LENGTH);

  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function excludeFromTimeMachine(targetPath: string): void {
  try {
    execFileSync(
      '/usr/bin/xattr',
      [
        '-w',
        'com.apple.metadata:com_apple_backup_excludeItem',
        'com.apple.backupd',
        targetPath,
      ],
      { stdio: 'ignore' },
    );
  } catch {
    /* Non-fatal if xattr fails */
  }
}
