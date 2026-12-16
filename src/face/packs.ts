/**
 * Finding faces: the packs bundled with the client by name, and packs from an address. A data pack (`.json`) may come
 * from anywhere, since it runs no code. A code pack (`.js`) runs in this page, so it loads only from this page's own
 * origin or one the host trusts (`trustedOrigins`).
 */
import visage from '../../packs/visage/pack.json';
import emkay from '../../packs/emkay/pack.json';
import { CodePack, Face, Manifest, PackError, api, resolve } from './pack';

type Bundled = { manifest: Manifest } | { load: () => Promise<{ default: CodePack }> };

const BUNDLED: Record<string, Bundled> = {
  visage: { manifest: visage as unknown as Manifest },
  emkay: { manifest: emkay as unknown as Manifest },
  mark1: { load: () => import('../../packs/mark1/index') },
  // visage's other faces (packs/visage-styles): one module, loaded when one of them is chosen
  ...Object.fromEntries(
    ['scanner', 'robot', 'retro', 'hybrid', 'camera', 'pod', 'led', 'orbit', 'buddy'].map((n) => [
      n,
      { load: () => import('../../packs/visage-styles/index').then((m) => ({ default: m.PRESETS[n] })) },
    ]),
  ),
};

export const bundledFaces = Object.keys(BUNDLED);

/** A bundled data pack, at once; null for a code pack or an unknown name. */
export function bundledFace(name: string): Face | null {
  const b = BUNDLED[name];
  return b && 'manifest' in b ? resolve(b.manifest) : null;
}

const registered = new Set<string>();

function useCodePack(mod: { default: CodePack }, from: string): Face {
  const code = mod.default;
  if (!code || typeof code.register !== 'function' || !code.manifest) throw new PackError(`${from} is not a face pack`);
  if (!registered.has(from)) {
    code.register(api);
    registered.add(from);
  }
  return resolve(code.manifest, from);
}

export interface LoadOptions {
  /** Origins besides this page's own that may serve code packs. */
  trustedOrigins?: string[];
  base?: string;
}

/** A face by bundled name or by address; throws `PackError` when it cannot be used. */
export async function loadFace(ref: string, options: LoadOptions = {}): Promise<Face> {
  const b = BUNDLED[ref];
  if (b) return 'manifest' in b ? resolve(b.manifest) : useCodePack(await b.load(), `bundled:${ref}`);
  let url: URL;
  try {
    url = new URL(ref, options.base ?? location.href);
  } catch {
    throw new PackError(`no face called ${ref}`);
  }
  if (!/^https?:$/.test(url.protocol)) throw new PackError('a face pack must come over http(s)');
  if (/\.json$/.test(url.pathname)) {
    const res = await fetch(url);
    if (!res.ok) throw new PackError(`${url} answered ${res.status}`);
    return resolve((await res.json()) as Manifest, url.href);
  }
  if (/\.m?js$/.test(url.pathname)) {
    const trusted = [location.origin, ...(options.trustedOrigins ?? [])];
    if (!trusted.includes(url.origin)) throw new PackError(`code packs from ${url.origin} are not trusted here`);
    return useCodePack(await import(/* @vite-ignore */ url.href), url.href);
  }
  throw new PackError(`no face called ${ref}`);
}
