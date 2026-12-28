/**
 * A described page (controlpanel.json, format 1) drawn on the screen – the same blocks, the same requests and the
 * same rules as the control panel's own described.js, in the screen's look. Every request names a part of the page
 * (`ref`); the panel decides which bus message that is and what it may carry. What a skill answers is put on the
 * screen as text, never as HTML. Nothing here asks the browser for a dialog: a confirmation is asked on the page.
 */
import { type Label, type PanelBlock, type PanelClient, PanelError, type PanelPage } from './client';
import { LOCKED_ENDING, lock, lockedName, readLocked, unlock } from './locked';

// The panel's own words in English; the panel's translations of them come with strings().
export const COMMON: Record<string, string> = {
  'common.save': 'Save', 'common.delete': 'Delete', 'common.play': 'Play', 'common.stop': 'Stop',
  'common.download': 'Download', 'common.upload': 'Upload', 'common.refresh': 'Refresh',
  'common.cancel': 'Cancel', 'common.rename': 'Save name', 'common.sure': 'Are you sure?',
  'common.saved': 'Saved.', 'common.done': 'Done.', 'common.nomatch': 'That did not match, so nothing was sent.',
  'common.loading': 'Loading …', 'common.more': 'More', 'common.newer': 'This part of the page needs a newer version.',
  'common.name': 'Name', 'common.none': 'Nothing here yet.', 'common.password_set': 'A password is set; leave empty to keep it.',
  'common.noanswer': 'The skill or plugin did not answer. Is it running?', 'common.needed': 'Fill in: {fields}',
  'common.nofile': 'The answer carried no file.', 'common.noqr': 'The answer carried no code to show.',
  'common.qr.here': 'No camera? Open it here', 'common.qr.copy': 'Copy the link', 'common.qr.copied': 'Copied.',
  'common.upload.pick': 'Choose a file first.', 'common.upload.kind': 'It can take: {accept}',
  'common.upload.big': 'The file is larger than {mb} MB.', 'common.upload.busy': 'Sending …',
  'common.all': 'All', 'common.advanced': 'Advanced', 'common.yes': 'Yes',
  'common.locked': 'The settings are locked. Unlock them to change this.', 'common.unlock': 'Unlock',
  'common.job.details': 'What it did', 'common.search': 'Search',
  'common.lock.pass': 'Passphrase',
  'common.lock.optional': 'Optional. With one, the file can only be opened with it – it is locked here in your browser, and the device never sees it.',
  'common.lock.required': 'Needed. The file is locked here in your browser, and the device never sees it.',
  'common.lock.needed': 'This needs a passphrase.', 'common.lock.locking': 'Locking the file …',
  'common.lock.locked': 'Saved, locked with your passphrase. Without it, the file cannot be opened – not even by us.',
  'common.lock.ask': 'This file is locked. Its passphrase:', 'common.lock.wrong': 'That passphrase does not open this file.',
  'common.lock.open': 'Open',
  'common.type': 'Type {word} to go on',
  'module.tts.title': 'The voice', 'module.stt.title': 'Speech recognition', 'module.ww.title': 'The wake word',
  'module.ww.none': 'No wake word uses this plugin yet.', 'module.ww.inUse': 'in use', 'module.ww.use': 'Use as the wake word',
  'module.active': 'This is the one in use.', 'module.fallback': 'This is the fallback, used when the one in use fails.',
  'module.unused': 'This is not in use.', 'module.use': 'Use this', 'module.useFallback': 'Use as fallback',
  'module.test': 'Hear it', 'module.test.sentence': 'Hello, this is how I sound.',
  'provider.title': 'The provider', 'provider.on': 'It is on: the assistant searches it when you ask for something to play.',
  'provider.off': 'It is off: the assistant does not search it.',
  'provider.allOff': 'All media providers are turned off in the OCP pipeline’s configuration, so none is searched.',
  'provider.turnOn': 'Turn on', 'provider.turnOff': 'Turn off', 'provider.restart': 'The assistant picks a change up when it starts again.',
};

const SERVER: Record<string, string> = {
  'the skill or plugin did not answer; is it running?': 'common.noanswer',
  'the answer carried no file': 'common.nofile',
};

export interface DrawOptions {
  /** The reader's language ('da-DK'); dates are written in it. */
  lang: string;
  /** The panel's own words and the pages' (client.strings), over COMMON. */
  common?: Record<string, string>;
  /** A change needed the token: the host may offer to unlock (Emkay's settings lock). */
  onLocked?: () => void;
  /**
   * A button was tapped, called in the tap itself, before anything goes to the panel. The browser only allows
   * some things in a tap – full screen, installing as an app, asking for the microphone – and an answer back
   * over the panel and the bus can come too late for them. A host that does the button's `send` itself returns
   * true, and then nothing is sent.
   */
  onTap?: (send: string, sent: { key: string | null; data?: unknown }) => boolean | void;
  /**
   * Only some of the page's blocks: a host's simple menu can show one part of a long page ("Microphone and
   * speaker" of a device page), with the whole page elsewhere. `labelKey(block.heading)` reads a block's heading.
   */
  only?: (block: PanelBlock, index: number) => boolean;
  /**
   * Can changes be made now (the access token is there)? A host that knows says, and the buttons that need it are
   * greyed out while it can't, with a bar at the top that says so – instead of buttons that say why only after a tap.
   */
  canChange?: () => boolean;
  /** The bar's button: unlock (or set a code). True when changes can be made after it. */
  onUnlock?: () => Promise<boolean> | boolean;
  /** The host's own words for the bar (say, "Set a code first" when there is none); the page's own otherwise. */
  lockedWords?: () => { text?: string; button?: string };
  /**
   * A button's answer is an address to open (`"open"` in its action: a login on another service, an editor on
   * another port). A host that opens it itself (in a page of its own, as a QR code on a screen without a browser)
   * returns true. Otherwise a window is opened in the tap, and goes there once the answer comes; where the browser
   * opens none, the address is shown as a link under the button.
   */
  onOpen?: (url: string) => boolean | void;
}

/** The key of a label ("browserdevice.sound"), whether it came as a key or as {key, en}. */
export function labelKey(label: unknown): string | undefined {
  if (typeof label === 'string') return label;
  if (label && typeof label === 'object' && typeof (label as { key?: unknown }).key === 'string') return (label as { key: string }).key;
  return undefined;
}

export interface DrawnPage {
  el: HTMLElement;
  /** Ask every part again. */
  reload(): void;
  /** Stop the parts that ask again by themselves. */
  stop(): void;
  /** The lock changed (the host unlocked or locked): the buttons that need the token follow (canChange). */
  lockChanged(): void;
}

type Data = Record<string, unknown>;

/** Draw a described page into a new element. */
export function drawPanelPage(client: PanelClient, got: PanelPage, opts: DrawOptions): DrawnPage {
  const page = got.page;
  const id = page.id;
  const EN = page.en ?? {};
  const own = got.strings ?? {};
  const common = opts.common ?? {};
  const params: Data = {};
  const refreshers: (() => void)[] = [];
  const timers: ReturnType<typeof setInterval>[] = [];

  const el = (tag: string, cls?: string, text?: string): HTMLElement => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };

  function t(label: Label | undefined): string {
    if (!label) return '';
    const key = typeof label === 'string' ? label : label.key;
    return own[key] ?? common[key] ?? EN[key] ?? COMMON[key] ?? (typeof label === 'object' ? label.label ?? label.en : undefined) ?? key;
  }
  function why(e: unknown): string {
    if (e instanceof PanelError && e.locked) {
      opts.onLocked?.();
      return t('common.locked');
    }
    const m = e instanceof Error ? e.message : String(e);
    if (SERVER[m]) return t(SERVER[m]);
    if (EN[m] || own[m]) return t(m);
    return m;
  }
  function day(value: unknown, withTime: boolean): string {
    try {
      const o: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' };
      if (withTime) Object.assign(o, { hour: '2-digit', minute: '2-digit' });
      return new Date(Number(value) * 1000).toLocaleString(opts.lang || undefined, o);
    } catch {
      return '';
    }
  }
  const get = (data: unknown, path: string): unknown =>
    String(path).split('.').reduce<unknown>((d, k) => (d == null ? undefined : (d as Data)[k]), data);
  const truthy = (v: unknown) => (Array.isArray(v) ? v.length > 0 : !!v);
  function fill(text: string, data: unknown): string {
    return String(text).replace(/\{([a-z_][a-z0-9_.]*)(?::(date|time))?(?:@([A-Za-z0-9_.-]+))?\}/g, (_all, name: string, fmt?: string, prefix?: string) => {
      const v = get(data, name);
      if (v === undefined || v === null) return '';
      if (fmt) return day(v, fmt === 'time');
      if (prefix) {
        const key = `${prefix}.${String(v)}`;
        const said = t(key);
        return said === key ? '' : fill(said, data);
      }
      return Array.isArray(v) ? v.join(', ') : String(v);
    });
  }
  function holds(when: string | undefined, data: unknown): boolean {
    if (!when) return true;
    const not = when.startsWith('!');
    const v = truthy(get(data, not ? when.slice(1) : when));
    return not ? !v : v;
  }

  /** A line under a part for what happened: done, saved, or what went wrong. */
  function message(card: HTMLElement): (text: string, bad?: boolean) => void {
    const m = el('p', 'cp-msg');
    m.setAttribute('role', 'status');
    m.setAttribute('aria-live', 'polite');
    m.hidden = true;
    card.append(m);
    return (text, bad = false) => {
      m.textContent = text;
      m.classList.toggle('bad', bad);
      m.hidden = !text;
    };
  }

  type Action = { label?: Label; send?: string; data?: unknown; ref?: string; download?: unknown; open?: string; lock?: 'optional' | 'required'; confirm?: Label; confirm_text?: string; done?: Label; privileged?: boolean; install?: boolean; secondary?: boolean; when?: string };

  function button(action: Action, onClick: () => void): HTMLButtonElement {
    const b = el('button', '', t(action.label)) as HTMLButtonElement;
    b.type = 'button';
    const danger = action.send && /delete|remove|forget|reset|wipe|erase/i.test(action.send);
    b.className = danger ? 'danger' : action.download || action.secondary ? 'secondary' : '';
    b.addEventListener('click', onClick);
    return b;
  }

  /** May changes be made now? A host that knows (canChange) says; without one, a button is tried and says why not. */
  const lockedNow = () => !!opts.canChange && !opts.canChange();
  const needsToken = (a: Action) => (a.download ? a.privileged === true : a.privileged !== false);
  /** A button that needs the access token: greyed out while the settings are locked (applyLock). */
  function guard(b: HTMLButtonElement, needs = true): HTMLButtonElement {
    if (!needs) return b;
    b.dataset.needsToken = '';
    if (lockedNow()) {
      b.disabled = true;
      b.title = t('common.locked');
    }
    return b;
  }

  /** Asked on the page, in place of the button: "Are you sure?" – or a word to type for what can't be undone. */
  function ask(action: Action, at: HTMLElement, go: () => void, say: (t: string, bad?: boolean) => void) {
    const box = el('div', 'cp-ask');
    box.append(el('p', 'cp-ask-q', t(action.confirm || 'common.sure')));
    const row = el('div', 'row');
    let typed: HTMLInputElement | null = null;
    if (action.confirm_text) {
      typed = el('input') as HTMLInputElement;
      typed.type = 'text';
      typed.autocapitalize = 'characters';
      typed.placeholder = action.confirm_text;
      typed.setAttribute('aria-label', t('common.type').replace('{word}', action.confirm_text));
      box.append(typed);
    }
    const close = () => {
      box.remove();
      at.hidden = false;
    };
    const yes = button({ label: action.confirm_text ? action.label : 'common.yes', send: action.send }, () => {
      if (typed && typed.value.trim() !== action.confirm_text) {
        say(t('common.nomatch'), true);
        close();
        return;
      }
      close();
      go();
    });
    row.append(yes, button({ label: 'common.cancel', secondary: true }, close));
    box.append(row);
    at.hidden = true;
    at.after(box);
    (typed ?? yes).focus();
  }

  /** A passphrase, asked on the page in place of the button; null when cancelled. It goes nowhere but here. */
  function askPass(at: HTMLElement, hint: Label, okLabel: Label): Promise<string | null> {
    return new Promise((done) => {
      const box = el('div', 'cp-ask cp-pass');
      const label = el('label', 'cp-field');
      label.append(el('span', '', t('common.lock.pass')));
      const input = el('input') as HTMLInputElement;
      input.type = 'password';
      input.autocomplete = 'new-password';
      label.append(input);
      box.append(label, el('p', 'hint', t(hint)));
      const row = el('div', 'row');
      const end = (v: string | null) => {
        box.remove();
        at.hidden = false;
        done(v);
      };
      row.append(
        button({ label: okLabel }, () => end(input.value)),
        button({ label: 'common.cancel', secondary: true }, () => end(null)),
      );
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') end(input.value);
      });
      box.append(row);
      at.hidden = true;
      at.after(box);
      input.focus();
    });
  }

  function save(data: Blob, name: string) {
    const a = el('a') as HTMLAnchorElement;
    a.href = URL.createObjectURL(data);
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }

  /** A download that may be locked: a passphrase first (needed or not), then the file, locked here. */
  async function lockedDownload(action: Action, key: string | null, say: (t: string, bad?: boolean) => void, at: HTMLElement) {
    const pass = await askPass(at, action.lock === 'required' ? 'common.lock.required' : 'common.lock.optional', 'common.download');
    if (pass === null) return;
    if (!pass && action.lock === 'required') return say(t('common.lock.needed'), true);
    const { blob, name } = await client.download(id, action.ref ?? '', key ?? '', !!action.privileged);
    if (!pass) return save(blob, name);
    say(t('common.lock.locking'));
    const text = await lock(await blob.arrayBuffer(), pass, name, blob.type, (p) => client.url(p));
    save(new Blob([text], { type: 'application/json' }), lockedName(name));
    say(t('common.lock.locked'));
  }

  function run(action: Action, key: string | null, say: (t: string, bad?: boolean) => void, at: HTMLElement, after?: (answer: unknown) => void) {
    const go = () => {
      if (action.download && action.lock) {
        lockedDownload(action, key, say, at).catch((e) => say(why(e), true));
        return;
      }
      if (action.download) {
        client
          .download(id, action.ref ?? '', key ?? '', !!action.privileged)
          .then(({ blob, name }) => save(blob, name))
          .catch((e) => say(why(e), true));
        return;
      }
      if (action.send && opts.onTap?.(action.send, { key, data: action.data }) === true) {
        say(t(action.done || 'common.done'));
        after?.(null);
        return;
      }
      // opened now, in the tap, so no popup blocker stops it; it goes to the address once the answer comes
      const win = action.open && !opts.onOpen ? window.open('', '_blank') : null;
      client
        .post(id, action.install ? '/act-install' : action.privileged === false ? '/act-open' : '/act', { ref: action.ref, key, params })
        .then((r) => {
          if (action.open) {
            const url = get(r, action.open);
            if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
              if (opts.onOpen?.(url) === true) {
                // the host opened it
              } else if (win) {
                win.opener = null;
                win.location.href = url;
              } else {
                say('');
                openLink(at, url, t(action.label ?? 'common.more'));
                return;
              }
            } else win?.close();
          }
          say(t(action.done || 'common.done'));
          after?.(r);
        })
        .catch((e) => {
          win?.close();
          say(why(e), true);
        });
    };
    if (action.confirm || action.confirm_text) ask(action, at, go, say);
    else go();
  }

  /** Where no window could be opened: the address as a link under the button, to tap. */
  function openLink(at: HTMLElement, url: string, label: string) {
    at.parentElement?.querySelector(':scope > a.cp-open')?.remove();
    const a = el('a', 'cp-link cp-open', `${label} ↗`) as HTMLAnchorElement;
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    at.after(a);
  }

  function section(block: { heading?: Label }): HTMLElement {
    const card = el('section', 'card');
    if (block.heading) card.append(el('h2', '', t(block.heading)));
    return card;
  }
  const reloadAll = () => refreshers.forEach((f) => f());
  const every = (seconds: unknown, f: () => void) => {
    const s = Number(seconds);
    if (s >= 2) timers.push(setInterval(f, Math.min(s, 3600) * 1000));
  };

  const draw: Record<string, (b: PanelBlock) => HTMLElement | null> = {
    text(block) {
      const p = el('p', 'hint', block.text ? t(block.text) : undefined);
      // a link under the text (the panel checked it is http(s)); opened outside the screen
      const link = block.link as { url?: unknown; label?: Label } | undefined;
      if (link && typeof link.url === 'string' && /^https?:\/\//i.test(link.url)) {
        const a = el('a', 'cp-link', t(link.label ?? 'common.more')) as HTMLAnchorElement;
        a.href = link.url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        p.append(el('br'), a);
      }
      if (!block.steps && !block.heading) return p;
      const wrap = block.heading ? section(block) : el('div');
      if (block.text || !block.steps) wrap.append(p);
      if (block.steps) {
        const ol = el('ol', 'cp-steps');
        for (const s of block.steps as Label[]) ol.append(el('li', '', t(s)));
        wrap.append(ol);
      }
      return wrap;
    },
    unknown() {
      return el('p', 'hint', t('common.newer'));
    },
    choice(block) {
      const wrap = el('div', 'tabs');
      wrap.setAttribute('role', 'group');
      const options = block.options as { value: unknown; label: Label }[];
      params[block.param] = options[0]?.value;
      options.forEach((o, i) => {
        const b = el('button', '', t(o.label)) as HTMLButtonElement;
        b.type = 'button';
        b.setAttribute('aria-pressed', i === 0 ? 'true' : 'false');
        b.addEventListener('click', () => {
          params[block.param] = o.value;
          wrap.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
          reloadAll();
        });
        wrap.append(b);
      });
      return wrap;
    },
    status(block) {
      const card = section(block);
      const line = el('p');
      const rows = el('dl', 'cp-rows');
      const row = el('div', 'row');
      card.append(line, rows, row);
      const say = message(card);
      card.hidden = true;
      const load = () =>
        client
          .post(id, '/query', { ref: block.ref, params })
          .then((data) => {
            card.hidden = !holds(block.show, data);
            line.hidden = !block.text;
            line.textContent = block.text ? fill(t(block.text), data) : '';
            rows.replaceChildren();
            for (const r of (block.rows ?? []) as { label?: Label; value?: string; text?: Label; empty?: Label; when?: string }[]) {
              if (!holds(r.when, data)) continue;
              const value = r.text ? fill(t(r.text), data) : fill(r.value ?? '', data);
              const dd = el('dd', r.label ? '' : 'cp-note', value || (r.empty ? t(r.empty) : ''));
              if (r.label) rows.append(el('dt', '', t(r.label)));
              rows.append(dd);
            }
            row.replaceChildren();
            for (const a of (block.actions ?? []) as Action[]) {
              if (!holds(a.when, data)) continue;
              const b: HTMLButtonElement = guard(button(a, () => run(a, null, say, b, () => { void load(); reloadAll(); })), needsToken(a));
              row.append(b);
            }
          })
          .catch((e) => {
            // a status that is always there says why it is empty; one shown only for a state just stays away
            card.hidden = !!block.show;
            if (!block.show) say(why(e), true);
          });
      refreshers.push(() => void load());
      void load();
      every(block.refresh, () => void load());
      return card;
    },
    job(block) {
      // a long task and how far it is: running, a bar and its last lines; then how it went. Asked every second
      // while it runs and every five seconds otherwise, so one started elsewhere shows too
      const card = section(block);
      card.classList.add('cp-job');
      const line = el('p');
      const bar = document.createElement('progress');
      bar.max = 100;
      const log = el('details') as HTMLDetailsElement;
      const pre = el('pre');
      log.append(el('summary', '', t('common.job.details')), pre);
      card.append(line, bar, log);
      card.hidden = true;
      let state = 'idle';
      let asked = 0;
      const load = () => {
        asked = Date.now();
        return client
          .post(id, '/query', { ref: block.ref, params })
          .then((answer) => {
            const data = (answer ?? {}) as { state?: string; text?: string; progress?: number | null; lines?: string[] };
            const now = data.state || 'idle';
            const idle = now === 'idle';
            card.hidden = idle && !block.empty;
            line.className = now === 'failed' ? 'cp-msg bad' : now === 'done' ? 'cp-msg ok' : '';
            line.textContent = idle ? (block.empty ? t(block.empty as Label) : '') : fill(t(data.text ?? ''), data);
            bar.hidden = now !== 'running';
            if (typeof data.progress === 'number') bar.value = data.progress;
            else bar.removeAttribute('value');
            const lines = data.lines ?? [];
            log.hidden = !lines.length;
            pre.textContent = lines.join('\n');
            // a task that just ended: the page's other blocks show what it changed
            if (state === 'running' && now !== 'running') reloadAll();
            state = now;
          })
          .catch(() => {
            card.hidden = true;
          });
      };
      refreshers.push(() => {
        if (state !== 'running') void load();
      });
      void load();
      timers.push(setInterval(() => {
        if (Date.now() - asked >= (state === 'running' ? 1000 : 5000)) void load();
      }, 1000));
      return card;
    },
    actions(block) {
      const card = section(block);
      const row = el('div', 'row');
      card.append(row);
      const say = message(card);
      for (const a of block.actions as Action[]) {
        const b: HTMLButtonElement = guard(button(a, () => run(a, null, say, b, reloadAll)), needsToken(a));
        row.append(b);
      }
      return card;
    },
    list(block) {
      const holder = el('div', 'cp-list-holder');
      const msgCard = el('div');
      const say = message(msgCard);
      const keyField: string = block.key || 'id';
      let lastItems: Data[] = [];
      let chosen = '';
      let choose: HTMLSelectElement | null = null;
      let chooser: HTMLElement | null = null;
      if (block.filter) {
        chooser = el('label', 'cp-filter', `${t(block.filter.label)} `);
        choose = el('select') as HTMLSelectElement;
        chooser.append(choose);
        choose.addEventListener('change', () => {
          chosen = choose!.value;
          drawRows(lastItems);
        });
      }
      function rowFor(item: Data): HTMLElement {
        const li = el('li');
        const key = item[keyField] == null ? '' : String(item[keyField]);
        const title = fill(block.title || `{${keyField}}`, item);
        if (block.rename && holds(block.rename.when, item)) {
          const r = el('span', 'row');
          const input = el('input') as HTMLInputElement;
          input.type = 'text';
          if (block.rename.max_length) input.maxLength = block.rename.max_length;
          input.value = String(item[block.rename.field] ?? title);
          input.setAttribute('aria-label', t('common.name'));
          r.append(
            input,
            button({ label: block.rename.label || 'common.rename', secondary: true }, () => {
              client
                .post(id, block.rename.privileged === false ? '/act-open' : '/act', { ref: `${block.ref}.rename`, key, value: input.value.trim(), params })
                .then(() => {
                  say(t('common.saved'));
                  void load();
                })
                .catch((e) => say(why(e), true));
            }),
          );
          li.append(r);
        } else {
          li.append(el('span', 'cp-title', title));
        }
        if (block.text) li.append(el('span', 'cp-text', fill(block.text, item)));
        if (block.meta) li.append(el('span', 'cp-meta', fill(t(block.meta), item)));
        const acts = el('span', 'row');
        for (const a of (block.actions ?? []) as Action[]) {
          if (!holds(a.when, item)) continue;
          const b: HTMLButtonElement = guard(button(a, () => run(a, key, say, b, () => { void load(); reloadAll(); })), needsToken(a));
          acts.append(b);
        }
        if (acts.children.length) li.append(acts);
        if (block.picture) {
          // a picture from the page's own pictures folder, beside the row (a row without one keeps the place)
          const file = item[block.picture];
          const ok = typeof file === 'string' && /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}$/.test(file);
          const img = el(ok ? 'img' : 'span', 'cp-picture');
          if (ok) {
            (img as HTMLImageElement).src = client.url(`pages/${encodeURIComponent(id)}/${encodeURIComponent(file)}`);
            (img as HTMLImageElement).alt = '';
          }
          const body = el('div', 'cp-row-body');
          while (li.firstChild) body.append(li.firstChild);
          li.className = 'cp-with-picture';
          li.append(img, body);
        }
        return li;
      }
      function listCard(heading: Label | undefined, items: Data[]): HTMLElement {
        const card = section({ heading });
        const ul = el('ul', 'cp-list');
        if (!items.length) ul.append(el('li', 'empty', t(block.empty || 'common.none')));
        for (const item of items) ul.append(rowFor(item));
        card.append(ul);
        return card;
      }
      function fillChooser(items: Data[]) {
        const seen = new Set<string>();
        for (const i of items) {
          const v = i[block.filter.by];
          if (v !== undefined && v !== null && v !== '') seen.add(String(v));
        }
        if (chosen && !seen.has(chosen)) chosen = '';
        choose!.replaceChildren();
        for (const v of ['', ...[...seen].sort()]) {
          const o = el('option', '', v || t(block.filter.all || 'common.all')) as HTMLOptionElement;
          o.value = v;
          o.selected = v === chosen;
          choose!.append(o);
        }
      }
      // a search box over the list ("search": true): the text goes with the list's query as "search", and the rows
      // are matched here as well
      let searched = '';
      let searchBox: HTMLInputElement | null = null;
      if (block.search) {
        searchBox = el('input', 'cp-search') as HTMLInputElement;
        searchBox.type = 'search';
        searchBox.maxLength = 100;
        const hint = t((block.search as { placeholder?: Label }).placeholder ?? 'common.search');
        searchBox.placeholder = hint;
        searchBox.setAttribute('aria-label', hint);
        let timer: ReturnType<typeof setTimeout> | undefined;
        searchBox.addEventListener('input', () => {
          clearTimeout(timer);
          timer = setTimeout(() => {
            searched = searchBox!.value.trim();
            void load();
          }, 300);
        });
      }
      const matches = (item: Data) => {
        if (!searched) return true;
        const text = `${fill(block.title || `{${keyField}}`, item)} ${block.text ? fill(block.text, item) : ''}`;
        return text.toLowerCase().includes(searched.toLowerCase());
      };
      function drawRows(all: Data[]) {
        const items = (chosen ? all.filter((i) => String(i[block.filter.by]) === chosen) : all).filter(matches);
        holder.replaceChildren();
        holder.hidden = !!block.hide_empty && !all.length;
        if (chooser) holder.append(chooser);
        if (block.split) {
          const no = items.filter((i) => !i[block.split.by]);
          const yes = items.filter((i) => !!i[block.split.by]);
          holder.append(listCard(block.split.false, no));
          if (yes.length) holder.append(listCard(block.split.true, yes));
        } else holder.append(listCard(block.heading, items));
        holder.append(msgCard);
      }
      const load = () =>
        client
          .post(id, '/query', { ref: block.ref, params: searched ? { ...params, search: searched } : params })
          .then((data) => {
            // a list of text is rows with that text as their key
            const raw = get(data, block.items || 'items');
            lastItems = (Array.isArray(raw) ? raw : []).map((i) => (typeof i === 'string' ? { [keyField]: i } : (i as Data)));
            if (choose) fillChooser(lastItems);
            drawRows(lastItems);
          })
          .catch((e) => {
            holder.replaceChildren();
            const heading = block.heading || block.split?.false;
            const card = heading ? section({ heading }) : holder;
            card.append(msgCard);
            if (card !== holder) holder.append(card);
            say(why(e), true);
          });
      holder.append(msgCard);
      refreshers.push(() => void load());
      void load();
      every(block.refresh, () => void load());
      if (!searchBox) return holder;
      // the box stays put while the rows under it are drawn again, so typing goes on
      const wrap = el('div', 'cp-searched');
      wrap.append(searchBox, holder);
      return wrap;
    },
    module(block) {
      const card = section({ heading: block.heading || `module.${block.kind}.title` });
      const line = el('p');
      const row = el('div', 'row');
      card.append(line, row);
      const say = message(card);
      const ref = `${block.ref}.module`;
      type State = { active?: boolean; fallback?: boolean; words?: { name: string; active?: boolean }[] };
      function show(state: State) {
        row.replaceChildren();
        if (block.kind === 'ww') {
          const words = state.words ?? [];
          if (!words.length) {
            line.textContent = t('module.ww.none');
            return;
          }
          line.textContent = t(state.active ? 'module.active' : 'module.unused');
          const ul = el('ul', 'plain');
          for (const w of words) {
            const li = el('li');
            li.append(el('strong', '', w.name), document.createTextNode(' '));
            if (w.active) li.append(el('span', 'badge', t('module.ww.inUse')));
            else li.append(button({ label: 'module.ww.use', secondary: true }, () => use('wake_word', w.name)));
            ul.append(li);
          }
          row.append(ul);
          return;
        }
        line.textContent = t(state.active ? 'module.active' : state.fallback ? 'module.fallback' : 'module.unused');
        if (!state.active) row.append(button({ label: 'module.use' }, () => use('module')));
        if (!state.active && !state.fallback) row.append(button({ label: 'module.useFallback', secondary: true }, () => use('fallback_module')));
        if (state.active && block.kind === 'tts')
          row.append(
            button({ label: 'module.test', secondary: true }, () => {
              client
                .post(id, '/module/test', { ref, text: t('module.test.sentence'), lang: opts.lang })
                .then(() => say(t('common.done')))
                .catch((e) => say(why(e), true));
            }),
          );
      }
      function use(as: string, word?: string) {
        client
          .post(id, '/module', word ? { ref, as, word } : { ref, as })
          .then((s) => {
            show(s as State);
            say(t('common.done'));
          })
          .catch((e) => say(why(e), true));
      }
      const load = () => client.get(id, `/module?ref=${encodeURIComponent(ref)}`).then((s) => show(s as State)).catch((e) => say(why(e), true));
      refreshers.push(() => void load());
      void load();
      return card;
    },
    provider(block) {
      const card = section({ heading: block.heading || 'provider.title' });
      const line = el('p');
      const note = el('p', 'hint');
      const row = el('div', 'row');
      card.append(line, note, row);
      const say = message(card);
      const ref = `${block.ref}.provider`;
      type State = { enabled?: boolean; all_off?: boolean };
      function show(state: State) {
        line.textContent = t(state.enabled ? 'provider.on' : 'provider.off');
        note.textContent = state.all_off ? t('provider.allOff') : '';
        note.hidden = !state.all_off;
        row.replaceChildren(
          button({ label: state.enabled ? 'provider.turnOff' : 'provider.turnOn', secondary: state.enabled }, () => {
            client
              .post(id, '/provider', { ref, enabled: !state.enabled })
              .then((next) => {
                show(next as State);
                say(t('provider.restart'));
              })
              .catch((e) => say(why(e), true));
          }),
        );
      }
      const load = () => client.get(id, `/provider?ref=${encodeURIComponent(ref)}`).then((s) => show(s as State)).catch((e) => say(why(e), true));
      refreshers.push(() => void load());
      void load();
      return card;
    },
    upload(block) {
      const card = section(block);
      const accept = (block.accept ?? []) as string[];
      const file = el('input') as HTMLInputElement;
      file.type = 'file';
      file.accept = accept.join(',');
      const pick = el('label', 'cp-file');
      pick.append(file);
      card.append(pick, el('p', 'hint', t('common.upload.kind').replace('{accept}', accept.join(', '))));
      let extra: HTMLInputElement | null = null;
      if (block.field) {
        const label = el('label', 'cp-field');
        label.append(el('span', '', t(block.field.label)));
        extra = el('input') as HTMLInputElement;
        extra.type = 'text';
        if (block.field.max_length) extra.maxLength = block.field.max_length;
        label.append(extra);
        card.append(label);
      }
      const row = el('div', 'row');
      const send = guard(button({ label: 'common.upload' }, () => {
        const f = file.files?.[0];
        if (!f) return say(t('common.upload.pick'), true);
        const dot = f.name.lastIndexOf('.');
        const ending = dot >= 0 ? f.name.slice(dot).toLowerCase() : '';
        if (!accept.includes(ending)) return say(t('common.upload.kind').replace('{accept}', accept.join(', ')), true);
        const max = Number(block.max_mb || 10);
        if (f.size > max * 1024 * 1024) return say(t('common.upload.big').replace('{mb}', String(max)), true);
        send.disabled = true;
        // a locked file is opened here first: the passphrase never leaves the page
        const opened: Promise<{ file: Blob; name: string } | null> =
          block.unlock && ending === LOCKED_ENDING
            ? f.text().then(async (text) => {
                const locked = readLocked(text);
                if (!locked) throw new Error(t('common.upload.kind').replace('{accept}', accept.join(', ')));
                const pass = await askPass(send, 'common.lock.ask', 'common.lock.open');
                if (!pass) return null;
                const o = await unlock(locked, pass, f.name, (p) => client.url(p)).catch(() => {
                  throw new Error(t('common.lock.wrong'));
                });
                return { file: new Blob([o.bytes], { type: o.type }), name: o.name };
              })
            : Promise.resolve({ file: f, name: f.name });
        opened
          .then((got) => {
            if (!got) return;
            const fd = new FormData();
            fd.append('ref', `${block.ref}.upload`);
            fd.append('file', got.file, got.name);
            if (extra) fd.append(block.field.name, extra.value.trim());
            say(t('common.upload.busy'));
            return client.upload(id, fd).then(() => {
              say(t('common.done'));
              file.value = '';
              if (extra) extra.value = '';
              reloadAll();
            });
          })
          .catch((e) => say(why(e), true))
          .finally(() => (send.disabled = lockedNow()));
      }));
      row.append(send);
      card.append(row);
      const say = message(card);
      return card;
    },
    qr(block) {
      // a button; the answer's field drawn as a QR code – as a link too only with "link": true – gone when it expires
      const card = section(block);
      if (block.text) card.append(el('p', '', t(block.text)));
      const row = el('div', 'row');
      const shown = el('div', 'cp-qr');
      shown.hidden = true;
      const canvas = el('canvas') as HTMLCanvasElement;
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', t(block.action?.label));
      const note = el('p', 'hint');
      const here = el('p', 'hint cp-qr-link');
      const open = el('a', '', t('common.qr.here')) as HTMLAnchorElement;
      open.target = '_blank';
      open.rel = 'noopener';
      const copy = el('button', 'linklike', t('common.qr.copy')) as HTMLButtonElement;
      copy.type = 'button';
      here.append(open, document.createTextNode(' · '), copy);
      shown.append(canvas, note);
      if (block.link) shown.append(here);
      card.append(row, shown);
      const say = message(card);
      let timer: ReturnType<typeof setTimeout> | null = null;
      const hide = () => {
        shown.hidden = true;
        if (timer) clearTimeout(timer);
        timer = null;
      };
      const action = block.action as Action;
      const b: HTMLButtonElement = guard(button(action, () =>
        run(action, null, say, b, (answer) => {
          const value = get(answer ?? {}, block.field || 'url');
          if (typeof value !== 'string' || !value || value.length > 2000) return say(t('common.noqr'), true);
          qrLib(client)
            .then((qrcode) => {
              drawQr(canvas, qrcode, value);
              note.textContent = block.note ? fill(t(block.note), answer) : '';
              note.hidden = !block.note;
              here.hidden = !(block.link && /^https?:\/\//i.test(value));
              if (!here.hidden) {
                open.href = value;
                copy.textContent = t('common.qr.copy');
                copy.onclick = () => void navigator.clipboard?.writeText(value).then(() => (copy.textContent = t('common.qr.copied')));
              }
              shown.hidden = false;
              const left = block.expires ? Number(get(answer, block.expires)) : 0;
              if (timer) clearTimeout(timer);
              timer = left > 0 ? setTimeout(hide, Math.min(left, 86400) * 1000) : null;
            })
            .catch((e) => say(why(e), true));
        }),
      ), needsToken(action));
      row.append(b);
      return card;
    },
    form(block) {
      const card = section(block);
      if (block.show) card.hidden = true; // until its answer says so
      type Field = { name: string; label?: Label; type?: string; hint?: Label; required?: boolean; min?: number; max?: number; step?: number; max_length?: number; default?: unknown; show_when?: Record<string, unknown> & { field?: string; value?: unknown }; on?: unknown; off?: unknown; options?: { value: string; label: Label }[]; options_from?: { items: string; value: string; label: string }; voices?: boolean };
      type Input = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
      const inputs: Record<string, { field: Field; input: Input; label: HTMLElement; hint: HTMLElement | null; set?: boolean; show?: () => void }> = {};
      for (const f of block.fields as Field[]) {
        const label = el('label', 'cp-field');
        const span = el('span', '', t(f.label));
        let input: Input;
        let show: (() => void) | undefined;
        if (f.type === 'checkbox') {
          label.className = 'cp-field check';
          input = el('input') as HTMLInputElement;
          input.type = 'checkbox';
          label.append(input, span);
        } else {
          label.append(span);
          if (f.type === 'select') {
            const sel = el('select') as HTMLSelectElement;
            input = sel;
            for (const o of f.options ?? []) {
              const opt = el('option', '', t(o.label)) as HTMLOptionElement;
              opt.value = o.value;
              sel.append(opt);
            }
            const keep = () => {
              const want = sel.dataset.want;
              if (want && ![...sel.options].some((o) => o.value === want)) {
                const own = el('option', '', want) as HTMLOptionElement;
                own.value = want;
                sel.append(own);
              }
              if (want) sel.value = want;
            };
            if (f.voices)
              client
                .get(id, `/voices?ref=${encodeURIComponent(`${block.ref}.form`)}&field=${encodeURIComponent(f.name)}&lang=${encodeURIComponent(opts.lang)}`)
                .then((d) => {
                  for (const o of ((d as { voices?: { value: string; label: string }[] }).voices ?? [])) {
                    const opt = el('option', '', o.label) as HTMLOptionElement;
                    opt.value = o.value;
                    sel.append(opt);
                  }
                  keep();
                })
                .catch(() => undefined);
            if (f.options_from)
              client
                .post(id, '/options', { ref: `${block.ref}.form`, field: f.name })
                .then((d) => {
                  const src = f.options_from!;
                  const items = get(d, src.items);
                  for (const o of Array.isArray(items) ? items : []) {
                    const plain = typeof o !== 'object' || o === null;
                    const opt = el('option', '', String(plain ? o : (o as Data)[src.label])) as HTMLOptionElement;
                    opt.value = String(plain ? o : (o as Data)[src.value]);
                    sel.append(opt);
                  }
                  keep();
                })
                .catch(() => undefined);
          } else if (f.type === 'lines') {
            const ta = el('textarea') as HTMLTextAreaElement;
            ta.rows = 4;
            ta.spellcheck = false;
            input = ta;
          } else {
            const inp = el('input') as HTMLInputElement;
            inp.type = ({ password: 'password', number: 'number', slider: 'range', url: 'url', time: 'time' } as Record<string, string>)[f.type ?? ''] ?? 'text';
            if (f.type === 'password') inp.autocomplete = 'new-password';
            if (f.min !== undefined) inp.min = String(f.min);
            if (f.max !== undefined) inp.max = String(f.max);
            if (f.step !== undefined) inp.step = String(f.step);
            if (!f.type || f.type === 'text' || f.type === 'password' || f.type === 'url') inp.maxLength = f.max_length ?? 300;
            if (f.type === 'url') {
              inp.placeholder = 'https://';
              inp.spellcheck = false;
            }
            if (f.required) inp.required = true;
            input = inp;
          }
          if (f.type === 'slider') {
            // the value beside it: a percent for 0..1
            const wrap = el('span', 'cp-range');
            const out = el('output');
            show = () => {
              out.textContent = f.max === 1 && (f.min ?? 0) === 0 ? `${Math.round(Number(input.value) * 100)} %` : input.value;
            };
            input.addEventListener('input', show);
            wrap.append(input, out);
            label.append(wrap);
          } else label.append(input);
        }
        card.append(label);
        let hint: HTMLElement | null = null;
        if (f.hint) {
          hint = el('p', 'hint', t(f.hint));
          card.append(hint);
        }
        inputs[f.name] = { field: f, input, label, hint, show };
      }
      // a field shown only for one value of another (the port, for "a MIDI port")
      function showFields() {
        for (const name of Object.keys(inputs)) {
          const f = inputs[name].field;
          const sw = f.show_when;
          if (!sw) continue;
          const other = sw.field ?? Object.keys(sw)[0];
          const want = sw.field ? sw.value : sw[other];
          const o = inputs[other]?.input;
          if (!o) continue;
          const v = o instanceof HTMLInputElement && o.type === 'checkbox' ? o.checked : o.value;
          inputs[name].label.hidden = String(v) !== String(want);
          if (inputs[name].hint) inputs[name].hint!.hidden = inputs[name].label.hidden;
        }
      }
      for (const name of Object.keys(inputs)) inputs[name].input.addEventListener('change', showFields);
      const row = el('div', 'row');
      const save = guard(button({ label: block.save?.label || block.button || 'common.save' }, () => {
        const values: Data = {};
        for (const [name, { field: f, input }] of Object.entries(inputs)) {
          if (f.type === 'checkbox') values[name] = (input as HTMLInputElement).checked;
          else if (f.type === 'number' || f.type === 'slider') {
            if (input.value !== '') values[name] = Number(input.value);
          } else if (f.type === 'lines') values[name] = input.value.split('\n').map((s) => s.trim()).filter(Boolean);
          else if (f.type === 'password') {
            if (input.value) values[name] = input.value;
          } else values[name] = input.value;
        }
        const lacking = Object.entries(inputs)
          .filter(([name, i]) => {
            const v = values[name];
            const empty = v === undefined || v === '' || v === null || (Array.isArray(v) && !v.length);
            return i.field.required && !i.set && !i.label.hidden && empty;
          })
          .map(([, i]) => t(i.field.label));
        if (lacking.length) return say(t('common.needed').replace('{fields}', lacking.join(', ')), true);
        client
          .post(id, '/form', { ref: `${block.ref}.form`, values })
          .then(() => {
            say(t('common.saved'));
            reloadAll();
          })
          .catch((e) => say(why(e), true));
      }));
      row.append(save);
      card.append(row);
      const say = message(card);
      client
        .get(id, `/form?ref=${encodeURIComponent(`${block.ref}.form`)}`)
        .then((r) => {
          const got = r as { values?: Data; shown?: boolean };
          const values = got.values ?? {};
          if (block.show) card.hidden = got.shown === false;
          for (const [name, i] of Object.entries(inputs)) {
            const f = i.field;
            const v = values[name];
            if (v === undefined) continue;
            const input = i.input;
            if (f.type === 'checkbox') (input as HTMLInputElement).checked = 'on' in f ? JSON.stringify(v) !== JSON.stringify(f.off) : !!v;
            else if (f.type === 'password') {
              const set = !!(v as { set?: boolean })?.set;
              (input as HTMLInputElement).placeholder = set ? t('common.password_set') : '';
              i.set = set;
            } else if (f.type === 'lines') input.value = (Array.isArray(v) ? v : v ? [String(v)] : []).join('\n');
            else {
              if (input instanceof HTMLSelectElement && v !== '' && ![...input.options].some((o) => o.value === String(v))) {
                const own = el('option', '', String(v)) as HTMLOptionElement;
                own.value = String(v);
                input.append(own);
              }
              input.value = String(v);
              input.dataset.want = String(v);
            }
            i.show?.();
          }
          showFields();
        })
        .catch((e) => say(why(e), true));
      return card;
    },
  };

  const root = el('div', 'cp-page');
  // locked: a bar on top saying so, with the host's way to unlock; the buttons that need it greyed out
  const lockBar = el('div', 'cp-lockbar');
  const lockText = el('p', '', t('common.locked'));
  lockBar.append(lockText);
  let unlockButton: HTMLButtonElement | null = null;
  if (opts.onUnlock) {
    unlockButton = el('button', '', t('common.unlock')) as HTMLButtonElement;
    unlockButton.type = 'button';
    unlockButton.addEventListener('click', async () => {
      if (await opts.onUnlock!()) applyLock();
    });
    lockBar.append(unlockButton);
  }
  root.append(lockBar);
  function applyLock() {
    const off = lockedNow();
    const words = opts.lockedWords?.() ?? {};
    lockText.textContent = words.text || t('common.locked');
    if (unlockButton) unlockButton.textContent = words.button || t('common.unlock');
    lockBar.hidden = !off || !root.querySelector('[data-needs-token]');
    root.querySelectorAll<HTMLButtonElement>('[data-needs-token]').forEach((b) => {
      b.disabled = off;
      b.title = off ? t('common.locked') : '';
    });
  }
  // the simple part on top; the blocks a page marks "advanced" folded away together under Advanced at its foot
  let advanced: HTMLDetailsElement | null = null;
  for (const [index, block] of (page.blocks ?? []).entries()) {
    if (opts.only && !opts.only(block, index)) continue;
    let made: HTMLElement | null;
    try {
      made = (draw[block.type] ?? draw.unknown)(block);
    } catch {
      made = draw.unknown(block); // a block this screen can't read: the rest of the page still works
    }
    if (!made) continue;
    if (!block.advanced) {
      root.append(made);
      continue;
    }
    if (!advanced) {
      advanced = el('details', 'cp-advanced') as HTMLDetailsElement;
      advanced.append(el('summary', '', t('common.advanced')));
    }
    advanced.append(made);
  }
  if (advanced) root.append(advanced);
  applyLock();
  // buttons drawn later (a list's rows, after its query) are guarded as they come; the bar follows them
  new MutationObserver(() => {
    const show = lockedNow() && !!root.querySelector('[data-needs-token]');
    if (lockBar.hidden === show) lockBar.hidden = !show;
  }).observe(root, { childList: true, subtree: true });
  return {
    el: root,
    /** The lock changed (the host unlocked or locked): the buttons follow. */
    lockChanged: applyLock,
    reload: reloadAll,
    stop: () => timers.forEach((x) => clearInterval(x)),
  };
}

// ---- QR codes: the panel's own library (static/vendor/qrcode, MIT), loaded from the panel the first time ----

interface QrCode {
  addData(d: string, mode: string): void;
  make(): void;
  getModuleCount(): number;
  isDark(r: number, c: number): boolean;
}
type QrLib = ((type: number, level: string) => QrCode) & { stringToBytes?: unknown; stringToBytesFuncs?: Record<string, unknown> };
let qrLoading: Promise<QrLib> | null = null;

function qrLib(client: PanelClient): Promise<QrLib> {
  const w = window as unknown as { qrcode?: QrLib };
  if (w.qrcode) return Promise.resolve(w.qrcode);
  qrLoading ??= new Promise<QrLib>(async (ok, fail) => {
    const s = document.createElement('script');
    // a panel reached with a token (from another site): the script fetched with it, as a script tag can't send it
    s.src = (await client.asset?.('static/vendor/qrcode/qrcode.js').catch(() => null)) ?? client.url('static/vendor/qrcode/qrcode.js');
    s.onload = () => (w.qrcode ? ok(w.qrcode) : fail(new Error('no QR library')));
    s.onerror = () => {
      qrLoading = null;
      fail(new Error('no QR library'));
    };
    document.head.append(s);
  });
  return qrLoading;
}

/** The code on a canvas, dark on light with a quiet zone, whatever the theme. */
function drawQr(canvas: HTMLCanvasElement, lib: QrLib, value: string) {
  if (lib.stringToBytesFuncs) lib.stringToBytes = lib.stringToBytesFuncs['UTF-8'];
  const code = lib(0, 'M');
  code.addData(value, 'Byte');
  code.make();
  const n = code.getModuleCount();
  const quiet = 4;
  const cell = Math.max(3, Math.floor(240 / (n + 2 * quiet)));
  const size = (n + 2 * quiet) * cell;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#000000';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (code.isDark(y, x)) ctx.fillRect((x + quiet) * cell, (y + quiet) * cell, cell, cell);
}
