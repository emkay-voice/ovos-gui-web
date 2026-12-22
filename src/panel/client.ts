/**
 * The control panel's described pages (controlpanel.json), drawn on the screen (issue #7): the panel has found,
 * checked and translated them; this asks it over its HTTP API (docs/for-other-uis.md in ovos-control-panel). The host
 * says where the panel is and how to sign in – the screen never learns more than the token it is handed.
 */

export interface PanelNavGroup {
  id: string;
  key?: string;
  label?: string;
  order?: number;
  level?: 'everyday' | 'advanced' | string;
}

export interface PanelNavPage {
  id: string;
  path: string;
  key?: string;
  label?: string;
  group: string;
  icon?: string | null;
  package?: string;
  from?: string;
  /** Drawn from a controlpanel.json: a screen can draw it. Without it, it opens the panel itself in a frame. */
  described?: boolean;
}

/** How long a menu read from the panel is used before it is asked again (ms). */
export const NAV_FRESH_MS = 15000;

export interface PanelNav {
  groups: PanelNavGroup[];
  pages: PanelNavPage[];
  pinned?: string[];
  /** The distribution's choices for a screen (webui.screen): `frame_pages` "one" lists only the pages a screen
   * draws, and ends the menu with one row for the whole panel; "list" (or none) lists every page. */
  screen?: { frame_pages?: 'list' | 'one' };
}

/** A described page as /api/cp/<id>/page gives it. */
export interface PanelPage {
  lang?: string;
  page: { id: string; blocks: PanelBlock[]; en?: Record<string, string>; title?: Label; heading?: Label };
  strings?: Record<string, string>;
}

export type Label = string | { key: string; en?: string; label?: string };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type PanelBlock = { type: string; ref?: string; heading?: Label; advanced?: boolean } & Record<string, any>;

/** An answer the panel refused: its HTTP status and its `detail`. */
export class PanelError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
  /** It needs the access token (the settings are locked). */
  get locked(): boolean {
    return this.status === 401 || this.status === 403;
  }
}

/** How the screen reaches the panel: by default over HTTP (httpPanel), or the host's own way. */
/** The Setup guide: its steps in order; ``page`` is set for a distribution's own step (a described page). */
export interface PanelGuide {
  steps: { id: string; page?: unknown; heading?: string; heading_key?: string }[];
  intro?: { key: string; label?: string } | null;
}

/** An install or removal the panel runs (POST /api/plugins/install): its state and the lines pip printed. */
export interface PanelJob {
  id: string;
  action?: string;
  package?: string;
  /** 'running', 'done' or 'failed'. */
  state: string;
  returncode?: number | null;
  lines: string[];
  /** Ask with ?since=next for the lines after these. */
  next: number;
  restart_hint?: boolean;
  /** What to say about it instead of "Installing …" or "could not be installed": a host's own installer that has
   * to wait for someone's yes says so here, and who said no. */
  note?: string;
}

/** What installing a package would change here (POST /api/plugins/check), or why the panel could not say. */
export interface PanelInstallCheck {
  checked?: boolean;
  reason?: string;
  downgrades?: { name: string; from: string; to: string }[];
}

/** The panel's installer (its plugins API): the same requests its own Plugins page makes. */
export interface PanelInstaller {
  /** Is the package installed where the panel installs? null when the panel can't say. */
  installed(pkg: string): Promise<boolean | null>;
  /** What installing it would change (older versions of what is installed); `{checked: false}` when it can't say. */
  check(pkg: string): Promise<PanelInstallCheck>;
  /** Start installing it: the job, to follow with job(). Needs the access token. */
  install(pkg: string): Promise<PanelJob>;
  /** How a job goes: its lines after `since`. */
  job(id: string, since: number): Promise<PanelJob>;
}

export interface PanelClient {
  /** A described page, checked and translated. */
  page(id: string, lang: string): Promise<PanelPage>;
  /** POST /api/cp/<id><path> with a JSON body. */
  post(id: string, path: string, body: unknown): Promise<unknown>;
  /** GET /api/cp/<id><path> (path with its query). */
  get(id: string, path: string): Promise<unknown>;
  /** POST /api/cp/<id>/upload, multipart. */
  upload(id: string, form: FormData): Promise<unknown>;
  /** A download: the file and its name. */
  download(id: string, ref: string, key: string, locked: boolean): Promise<{ blob: Blob; name: string }>;
  /** The menu: the groups that have pages, and the pages, in order. */
  nav(): Promise<PanelNav>;
  /** The panel's own words and the pages' in a language (with English under them). */
  strings(lang: string): Promise<Record<string, string>>;
  /** An address under the panel (a page's pictures, a menu icon, the QR library). */
  url(path: string): string;
  /**
   * A file under the panel as an address that needs no token: for a panel reached with one (another site's screen,
   * signed with a key), where an icon or a script can't send it – the file fetched with the token, as a blob: URL.
   * null where the address itself does (no token: a cookie or the panel's own origin signs it).
   */
  asset?(path: string): Promise<string | null>;
  /** The Setup guide's steps, in order (/api/setup/guide): the panel's own by id, a distribution's as described pages. */
  guide?(): Promise<PanelGuide>;
  /** The distribution's name, logo and colours (webui.branding), when the panel says them (/static/branding.json). */
  branding?(): Promise<{ name?: string; logo?: string | null; colors?: Record<string, string>; colors_dark?: Record<string, string> } | null>;
  /** The panel's installer, for installing a package from somewhere else (a store) without its Plugins page. */
  installer?: PanelInstaller;
}

export interface HttpPanelOptions {
  /** The access token, asked for at each request (it may be set, or cleared, while the screen runs). */
  token?: () => string | null | undefined;
  fetch?: typeof fetch;
}

/** The panel at `base` ('panel/', 'http://device:9000/'), over its HTTP API. */
export function httpPanel(base: string, opts: HttpPanelOptions = {}): PanelClient {
  const root = base.endsWith('/') ? base : `${base}/`;
  const go = opts.fetch ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));
  const url = (path: string) => root + path.replace(/^\//, '');
  const headers = (json: boolean): Record<string, string> => {
    const out: Record<string, string> = {};
    const token = opts.token?.();
    if (token) out.Authorization = `Bearer ${token}`;
    if (json) out['Content-Type'] = 'application/json';
    return out;
  };
  const answer = async (r: Response): Promise<unknown> => {
    let data: unknown = null;
    try {
      data = await r.json();
    } catch {
      /* no body */
    }
    if (!r.ok) {
      const d = (data as { detail?: unknown } | null)?.detail;
      throw new PanelError(r.status, typeof d === 'string' ? d : r.statusText || String(r.status));
    }
    return data;
  };
  const api = (path: string, body?: unknown) =>
    go(url(`api/${path}`), body === undefined ? { headers: headers(false) } : { method: 'POST', headers: headers(true), body: JSON.stringify(body) }).then(answer);
  /** pip's names: case and - _ . are the same. */
  const norm = (n: unknown) => String(n ?? '').toLowerCase().replace(/[-_.]+/g, '-');
  const cp = (id: string, path: string) => url(`api/cp/${encodeURIComponent(id)}${path}`);
  // the menu is asked again after a little while: right after a start the panel may still be setting up (its
  // pinned pages, a distribution's settings, pages of plugins still loading), and ⚙ opened then must not keep
  // that half menu until the page is loaded again
  let navCache: Promise<PanelNav> | null = null, navAt = 0;
  const strCache = new Map<string, Promise<Record<string, string>>>();
  // files fetched with the token (asset), by path: each once
  const assets = new Map<string, Promise<string | null>>();
  const installer: PanelInstaller = {
    async installed(pkg) {
      try {
        const got = (await api(`plugins/search?q=${encodeURIComponent(pkg)}`)) as { results?: { name?: string; installed?: boolean }[] };
        const row = (got?.results ?? []).find((r) => norm(r.name) === norm(pkg));
        return row ? !!row.installed : false;
      } catch {
        return null;
      }
    },
    check: (pkg) => (api('plugins/check', { package: pkg }) as Promise<PanelInstallCheck>).catch(() => ({ checked: false })),
    install: (pkg) => api('plugins/install', { package: pkg }) as Promise<PanelJob>,
    job: (id, since) => api(`plugins/jobs/${encodeURIComponent(id)}?since=${since}`) as Promise<PanelJob>,
  };
  return {
    url,
    installer,
    page: (id, lang) => go(cp(id, `/page?lang=${encodeURIComponent(lang)}`), { headers: headers(false) }).then(answer) as Promise<PanelPage>,
    post: (id, path, body) => go(cp(id, path), { method: 'POST', headers: headers(true), body: JSON.stringify(body ?? {}) }).then(answer),
    get: (id, path) => go(cp(id, path), { headers: headers(false) }).then(answer),
    upload: (id, form) => go(cp(id, '/upload'), { method: 'POST', headers: headers(false), body: form }).then(answer),
    async download(id, ref, key, locked) {
      const r = await go(cp(id, `${locked ? '/download-locked' : '/download'}?ref=${encodeURIComponent(ref)}&key=${encodeURIComponent(key)}`), { headers: headers(false) });
      if (!r.ok) await answer(r);
      const name = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(r.headers.get('content-disposition') ?? '')?.[1];
      return { blob: await r.blob(), name: name ? decodeURIComponent(name) : 'download' };
    },
    nav() {
      // /api/nav where the panel has it; else the menu every page of the panel carries (#ovos-nav)
      if (navCache && Date.now() - navAt > NAV_FRESH_MS) navCache = null;
      if (!navCache) navAt = Date.now();
      navCache ??= go(url('api/nav'), { headers: headers(false) })
        .then((r) => (r.ok ? (r.json() as Promise<PanelNav>) : Promise.reject(new Error(String(r.status)))))
        .catch(async () => {
          const html = await (await go(url(''), { headers: headers(false) })).text();
          const m = /<script[^>]*id="ovos-nav"[^>]*>([\s\S]*?)<\/script>/.exec(html);
          if (!m) throw new PanelError(404, 'the panel has no menu');
          return JSON.parse(m[1]) as PanelNav;
        });
      navCache.catch(() => (navCache = null));
      return navCache;
    },
    guide() {
      return go(url('api/setup/guide'), { headers: headers(false) }).then(async (r) => {
        if (!r.ok) throw new PanelError(r.status, 'the panel has no setup guide');
        return (await r.json()) as PanelGuide;
      });
    },
    branding() {
      return go(url('static/branding.json'))
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
    },
    strings(lang) {
      const short = lang.toLowerCase().split(/[-_]/)[0] || 'en';
      let s = strCache.get(short);
      if (!s) {
        // with the token: a panel that keeps its words behind it, reached from another site with a key
        s = go(url(`static/i18n/${short}.json`), { headers: headers(false) })
          .then((r) => (r.ok ? (r.json() as Promise<Record<string, string>>) : {}))
          .catch(() => ({}));
        strCache.set(short, s);
      }
      return s;
    },
    asset(path) {
      if (!opts.token?.()) return Promise.resolve(null);
      const p = path.replace(/^\//, '');
      let a = assets.get(p);
      if (!a) {
        a = go(url(p), { headers: headers(false) })
          .then(async (r) => (r.ok ? URL.createObjectURL(await r.blob()) : null))
          .catch(() => null);
        assets.set(p, a);
      }
      return a;
    },
  };
}
