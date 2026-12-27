/**
 * Whether this page has a Cross-Origin-Embedder-Policy. If it has, a web site in a frame is refused by the browser,
 * unless the frame is `credentialless`, which costs the site its cookies – so only then. `crossOriginIsolated` doesn't
 * tell: it also takes an opener policy, and Emkay's page has only the embedder policy. The header does.
 */
let embedder = false;

export async function askEmbedder(ask: typeof fetch | undefined = globalThis.fetch): Promise<void> {
  if (!ask || !/^https?:$/.test(globalThis.location?.protocol ?? '')) return;
  try {
    const policy = (await ask(location.href.split('#')[0]!, { method: 'HEAD' })).headers.get('cross-origin-embedder-policy');
    embedder = /^\s*(credentialless|require-corp)/.test(policy ?? '');
  } catch {
    // no answer: as if there were none
  }
}

export const siteWithoutCookies = (): boolean => globalThis.crossOriginIsolated === true || embedder;
