/**
 * A file locked with a passphrase, in the browser – the control panel's
 * static/locked.js, for a screen that draws its pages. A download with
 * `lock` is locked before it is saved, an upload with `unlock` opened before
 * it is sent; the device never sees the passphrase.
 *
 * AES-GCM with a key from the passphrase (PBKDF2-SHA-256, 600 000 rounds). The
 * locked file is JSON, the one the Backup page has always made, so a file
 * locked here opens on any panel and the other way round:
 *   {"ovos": "backup", "v": 1, "name", "type", "iter", "salt", "iv", "data"}
 *
 * WebCrypto is there on https and on localhost; elsewhere (a panel reached as
 * http://<address>) the panel's own small library does the same
 * (static/vendor/noble, MIT), loaded from the panel only then.
 */

export const LOCKED_ENDING = '.ovosbackup';
const ROUNDS = 600000;

export interface LockedFile {
  ovos: 'backup';
  v: number;
  name?: string;
  type?: string;
  what?: string;
  iter: number;
  salt: string;
  iv: string;
  data: string;
}

interface Noble {
  gcm(key: Uint8Array, iv: Uint8Array): { encrypt(b: Uint8Array): Uint8Array; decrypt(b: Uint8Array): Uint8Array };
  pbkdf2Async(hash: unknown, pass: Uint8Array, salt: Uint8Array, o: { c: number; dkLen: number }): Promise<Uint8Array>;
  sha256: unknown;
}

const b64 = (bytes: ArrayBuffer | Uint8Array) => {
  const a = new Uint8Array(bytes);
  let out = '';
  for (let i = 0; i < a.length; i += 0x8000) out += String.fromCharCode(...a.subarray(i, i + 0x8000));
  return btoa(out);
};
const unb64 = (s: string): Bytes => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)) as Bytes;

let nobleLoading: Promise<Noble> | null = null;
/** The panel's own library, for a page reached over plain http. */
function noble(url: (path: string) => string): Promise<Noble> {
  const w = window as unknown as { OvosNobleCrypto?: Noble };
  if (w.OvosNobleCrypto) return Promise.resolve(w.OvosNobleCrypto);
  nobleLoading ??= new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = url('static/vendor/noble/noble-crypto.js');
    s.onload = () => (w.OvosNobleCrypto ? ok(w.OvosNobleCrypto) : fail(new Error('no crypto library')));
    s.onerror = () => {
      nobleLoading = null;
      fail(new Error('no crypto library'));
    };
    document.head.append(s);
  });
  return nobleLoading;
}

type Bytes = Uint8Array<ArrayBuffer>;
type Cipher = { encrypt(b: Bytes): Promise<Bytes>; decrypt(b: Bytes): Promise<Bytes> };

async function cipherFor(pass: string, salt: Bytes, iter: number, iv: Bytes, url: (p: string) => string): Promise<Cipher> {
  const text = new TextEncoder().encode(pass);
  const subtle = globalThis.isSecureContext !== false ? globalThis.crypto?.subtle : undefined;
  if (subtle) {
    const base = await subtle.importKey('raw', text, 'PBKDF2', false, ['deriveKey']);
    const key = await subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ]);
    return {
      encrypt: async (b) => new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, key, b)),
      decrypt: async (b) => new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv }, key, b)),
    };
  }
  const n = await noble(url);
  const key = await n.pbkdf2Async(n.sha256, text, salt, { c: iter, dkLen: 32 });
  return { encrypt: async (b) => n.gcm(key, iv).encrypt(b) as Bytes, decrypt: async (b) => n.gcm(key, iv).decrypt(b) as Bytes };
}

/** The bytes, locked with the passphrase: the locked file's text. */
export async function lock(bytes: ArrayBuffer | Uint8Array, pass: string, name: string, type: string, url: (p: string) => string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = await cipherFor(pass, salt, ROUNDS, iv, url);
  const data = await c.encrypt(new Uint8Array(bytes) as Bytes);
  return JSON.stringify({ ovos: 'backup', v: 1, name, type, iter: ROUNDS, salt: b64(salt), iv: b64(iv), data: b64(data) });
}

/** A file's text read as a locked file, or null when it is not one. */
export function readLocked(text: string): LockedFile | null {
  try {
    const f = JSON.parse(text);
    return f && f.ovos === 'backup' && typeof f.data === 'string' && f.salt && f.iv ? f : null;
  } catch {
    return null;
  }
}

/** A locked file opened: the file as it was. Throws Error('wrong') when the passphrase does not open it. */
export async function unlock(f: LockedFile, pass: string, lockedName: string, url: (p: string) => string): Promise<{ bytes: Bytes; name: string; type: string }> {
  const c = await cipherFor(pass, unb64(f.salt), Number(f.iter) || ROUNDS, unb64(f.iv), url);
  let bytes: Bytes;
  try {
    bytes = await c.decrypt(unb64(f.data));
  } catch {
    throw new Error('wrong');
  }
  return { bytes, name: plainName(f, lockedName), type: f.type || 'application/gzip' };
}

/** The file's own name, or the locked file's without .ovosbackup (an old backup: .tar.gz). */
export function plainName(f: Pick<LockedFile, 'name'>, lockedName: string): string {
  const own = typeof f.name === 'string' ? f.name.replace(/[\\/\x00-\x1f]/g, '_').slice(0, 150) : '';
  if (own) return own;
  const base = String(lockedName || 'file').replace(/\.ovosbackup$/i, '');
  return /\.[a-z0-9]{1,10}$/i.test(base) ? base : `${base}.tar.gz`;
}

/** What a locked file is called: the name's endings (.tar.gz) replaced by .ovosbackup. */
export function lockedName(name: string): string {
  return String(name || 'file').replace(/(\.tar)?\.[a-z0-9]{1,10}$/i, '') + LOCKED_ENDING;
}
