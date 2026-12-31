import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { studioDb } from './db.ts';

const prefix = 'provider_credential:';
const directory = path.join(process.env.LOCALAPPDATA || homedir(), 'PARS AI Studio', 'keys');
const instance = createHash('sha256')
  .update(path.resolve(process.env.PARS_DATA_DIR || 'data'))
  .digest('hex');
const keyPath = path.join(directory, instance + '.key');

function encryptionKey(create: boolean): Buffer {
  if (create) {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    try {
      writeFileSync(keyPath, randomBytes(32), { flag: 'wx', mode: 0o600 });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  }
  return readFileSync(keyPath);
}

export function getCredentialSource(name: string) {
  if (studioDb.getMeta(prefix + name)) return 'panel' as const;
  if (process.env[name]?.trim()) return 'environment' as const;
  return 'missing' as const;
}

export function getProviderCredential(name: string): string {
  const stored = studioDb.getMeta(prefix + name);
  if (!stored) return process.env[name]?.trim() || '';
  try {
    const payload = Buffer.from(stored, 'base64');
    const decipher = createDecipheriv('aes-256-gcm', encryptionKey(false), payload.subarray(0, 12));
    decipher.setAAD(Buffer.from(name));
    decipher.setAuthTag(payload.subarray(12, 28));
    return Buffer.concat([decipher.update(payload.subarray(28)), decipher.final()]).toString('utf8');
  } catch {
    throw new Error(`${name} çözülemedi. Ayarlar’dan anahtarı yeniden kaydedin veya silin.`);
  }
}

export function saveProviderCredential(name: string, value: string): void {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(true), iv);
  cipher.setAAD(Buffer.from(name));
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  studioDb.setMeta(prefix + name, Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64'));
}

export function removeProviderCredential(name: string): void {
  studioDb.setMeta(prefix + name, '');
}
