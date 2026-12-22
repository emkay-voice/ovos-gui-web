/**
 * Install one package on one page (a store's "Get"): what it is, where it goes, one tap – and then how it went,
 * what to say to it. The control panel's installer does the work (PanelClient.installer: the same requests its own
 * Plugins page makes, with its check for older versions first); this only asks and shows. A host gives what it
 * knows about the package (a store's name, text, picture and example sentences), and where it can go: one panel,
 * or more (this device, or a house it belongs to) – with more than one, the page asks which.
 *
 * Nothing installs without a tap on the page: a link or a message only opens it.
 */
import { type PanelClient, type PanelInstallCheck, type PanelJob, PanelError } from './client';
import type { PageHost } from './pagehost';

/** What the host knows about the package, in the reader's language. */
export interface InstallInfo {
  /** The pip package. */
  package: string;
  title?: string;
  text?: string;
  /** A picture (http(s), data: or same-origin). */
  image?: string;
  /** Things to say to it once it is installed. */
  examples?: string[];
}

/** A place it can be installed: a panel, and its lock. */
export interface InstallTarget {
  id: string;
  /** "This device", "The house". */
  label: string;
  /** A line under it ("Only in this browser", "Every Emkay in the house"). */
  hint?: string;
  panel: PanelClient;
  /** The button's words when this one is chosen ("Ask the house"), instead of Install. */
  action?: string;
  /** It can't go here (it doesn't work there): shown greyed out with this line. */
  unavailable?: string;
  /** Can changes be made there now (the token is there)? Without it, the install is tried and a refusal unlocks. */
  canChange?: () => boolean;
  /** Unlock there: true when changes can be made after it. */
  unlock?: () => Promise<boolean> | boolean;
}

export interface InstallWords {
  title: string;
  close: string;
  where: string;
  install: string;
  notNow: string;
  installed: string;
  checking: string;
  downgrades: string;
  anyway: string;
  wouldFail: string;
  cancel: string;
  running: string;
  done: string;
  say: string;
  failed: string;
  again: string;
  details: string;
  busy: string;
  locked: string;
  unknown: string;
}
const WORDS: InstallWords = {
  title: 'Install', close: 'Close', where: 'Where should it go?', install: 'Install', notNow: 'Not now',
  installed: 'It is already installed here.', checking: 'Checking what it would change …',
  downgrades: 'Installing it would change these to older versions, which can stop other things from working:',
  anyway: 'Install anyway', wouldFail: 'It looks like it would not install here. Try anyway?', cancel: 'Cancel',
  running: 'Installing {name} …', done: '{name} is installed.', say: 'Try saying:',
  failed: '{name} could not be installed.', again: 'Try again', details: 'What it did',
  busy: 'Something else is being installed right now. Try again in a moment.',
  locked: 'The settings are locked there. Unlock them to install.', unknown: 'It is not found where it would be installed from.',
};

export interface InstallOptions {
  info: InstallInfo;
  targets: InstallTarget[];
  /** The one chosen first; default the first that can take it. */
  chosen?: string;
  words?: Partial<InstallWords>;
  /** It was installed (or already was) at a target. */
  onInstalled?: (target: InstallTarget, job: PanelJob | null) => void;
  /** The page was closed. */
  onClose?: () => void;
  /** Ask a running job again after this long (ms); default 1000. */
  every?: number;
}

/** Open the page. Resolves when it is closed: the target it was installed at, or null. */
export function installPackage(display: Pick<PageHost, 'showPage' | 'closePage'>, opts: InstallOptions): Promise<InstallTarget | null> {
  const w: InstallWords = { ...WORDS, ...opts.words };
  const info = opts.info;
  const name = info.title || info.package;
  const fill = (s: string) => s.split('{name}').join(name);
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string): HTMLElementTagNameMap[K] => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const btn = (text: string, cls = '') => Object.assign(el('button', cls, text), { type: 'button' });

  const page = el('div', 'cp-page cp-install');
  const card = el('div', 'card');
  const head = el('div', 'cp-install-head');
  if (info.image) head.append(Object.assign(el('img', 'cp-picture'), { alt: '', src: info.image }));
  const titles = el('div');
  titles.append(el('h2', '', name));
  if (info.title && info.title !== info.package) titles.append(el('p', 'cp-meta', info.package));
  head.append(titles);
  card.append(head);
  if (info.text) card.append(el('p', 'cp-text', info.text));

  // where: one radio per target, when there is more than one
  let chosen: InstallTarget | null =
    opts.targets.find((t) => t.id === opts.chosen && !t.unavailable) ?? opts.targets.find((t) => !t.unavailable) ?? null;
  const known = new Map<string, boolean | null>();
  const where = el('fieldset', 'cp-where');
  if (opts.targets.length > 1) {
    where.append(el('legend', '', w.where));
    for (const t of opts.targets) {
      const label = el('label', 'cp-check');
      const radio = Object.assign(el('input'), { type: 'radio', name: 'cp-install-where', value: t.id, checked: t === chosen, disabled: !!t.unavailable });
      const text = el('span');
      text.append(t.label);
      const hint = el('small', 'hint', t.unavailable || t.hint || '');
      hint.hidden = !(t.unavailable || t.hint);
      text.append(hint);
      label.append(radio, text);
      radio.addEventListener('change', () => {
        chosen = t;
        state();
      });
      where.append(label);
    }
    card.append(where);
  }

  const note = el('p', 'cp-msg');
  note.hidden = true;
  note.setAttribute('role', 'status');
  const bar = el('progress');
  bar.hidden = true;
  const log = el('details');
  const pre = el('pre');
  log.append(el('summary', '', w.details), pre);
  log.hidden = true;
  const ask = el('div', 'cp-ask');
  ask.hidden = true;
  const say = el('div', 'cp-say');
  say.hidden = true;
  if (info.examples?.length) {
    say.append(el('p', '', w.say));
    const ul = el('ul', 'cp-examples');
    for (const x of info.examples.slice(0, 4)) ul.append(el('li', '', `“${x}”`));
    say.append(ul);
  }
  const row = el('div', 'row');
  const go = btn(w.install);
  const later = btn(w.notNow, 'secondary');
  row.append(go, later);
  card.append(note, bar, log, ask, say, row);
  page.append(card);

  let busy = false;
  let closed = false;
  let finished: InstallTarget | null = null;
  const tell = (text: string, bad = false) => {
    note.textContent = text;
    note.className = bad ? 'cp-msg bad' : 'cp-msg';
    note.hidden = !text;
  };
  /** The page as the chosen target stands: installed there already, or the button. */
  function state() {
    if (busy) return;
    const here = chosen ? known.get(chosen.id) : null;
    ask.hidden = true;
    go.hidden = !chosen || here === true;
    go.textContent = chosen?.action || w.install;
    go.disabled = !chosen?.panel.installer;
    later.textContent = here === true ? w.close : w.notNow;
    say.hidden = here !== true;
    tell(here === true ? w.installed : '');
  }
  for (const t of opts.targets) {
    if (t.unavailable || !t.panel.installer) continue;
    void t.panel.installer.installed(info.package).then((yes) => {
      known.set(t.id, yes);
      const radio = [...where.querySelectorAll<HTMLInputElement>('input')].find((r) => r.value === t.id);
      const label = radio?.parentElement?.querySelector('small');
      if (yes && label) {
        label.hidden = false;
        label.textContent = w.installed;
      }
      state();
    });
  }

  /** On the page: a question with two buttons; resolves true for the first. */
  const question = (text: string, lines: string[], yes: string) =>
    new Promise<boolean>((resolve) => {
      ask.replaceChildren(el('p', 'cp-ask-q', text));
      if (lines.length) {
        const ul = el('ul');
        for (const l of lines) ul.append(el('li', '', l));
        ask.append(ul);
      }
      const r = el('div', 'row');
      const a = btn(yes, 'danger');
      const b = btn(w.cancel, 'secondary');
      a.onclick = () => resolve(true);
      b.onclick = () => resolve(false);
      r.append(a, b);
      ask.append(r);
      ask.hidden = false;
    });

  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  async function run() {
    const t = chosen;
    const inst = t?.panel.installer;
    if (!t || !inst || busy) return;
    if (t.canChange && !t.canChange()) {
      if (!(await t.unlock?.())) return tell(w.locked, true);
    }
    busy = true;
    go.hidden = true;
    later.hidden = true;
    where.disabled = true;
    log.hidden = true;
    pre.textContent = '';
    tell(w.checking);
    try {
      const c: PanelInstallCheck = await inst.check(info.package);
      tell('');
      let ok = true;
      if (c.checked && c.downgrades?.length) {
        ok = await question(w.downgrades, c.downgrades.map((d) => `${d.name} ${d.from} → ${d.to}`), w.anyway);
      } else if (c.reason === 'pip-failed') {
        ok = await question(w.wouldFail, [], w.anyway);
      }
      ask.hidden = true;
      if (!ok) return;
      let job: PanelJob;
      try {
        job = await inst.install(info.package);
      } catch (e) {
        // the lock came back between the tap and the request: unlock, and once more
        if (e instanceof PanelError && e.locked && t.unlock && (await t.unlock())) job = await inst.install(info.package);
        else throw e;
      }
      tell(job.note || fill(w.running));
      bar.hidden = false;
      bar.removeAttribute('value');
      const lines = [...(job.lines ?? [])];
      pre.textContent = lines.join('\n');
      log.hidden = !lines.length;
      while (job.state === 'running') {
        await sleep(opts.every ?? 1000);
        if (closed && job.note) return;   // it waits for someone's yes, maybe for hours: nobody is looking here
        job = await inst.job(job.id, job.next ?? lines.length);
        if (job.lines?.length) {
          lines.push(...job.lines);
          pre.textContent = lines.join('\n');
          log.hidden = false;
        }
        if (job.state === 'running') tell(job.note || fill(w.running));
      }
      bar.hidden = true;
      if (job.state === 'done' && !job.returncode) {
        known.set(t.id, true);
        finished = t;
        tell(fill(w.done));
        say.hidden = !info.examples?.length;
        later.textContent = w.close;
        opts.onInstalled?.(t, job);
      } else {
        tell(job.note || fill(w.failed), true);
        go.textContent = w.again;
        go.hidden = false;
      }
    } catch (e) {
      bar.hidden = true;
      const status = e instanceof PanelError ? e.status : 0;
      tell(status === 409 ? w.busy : e instanceof PanelError && e.locked ? w.locked : status === 404 ? w.unknown
        : `${fill(w.failed)} ${e instanceof Error ? e.message : ''}`.trim(), true);
      go.textContent = w.again;
      go.hidden = false;
    } finally {
      busy = false;
      later.hidden = false;
      where.disabled = false;
      go.hidden = finished === t;
    }
  }

  return new Promise((resolve) => {
    go.addEventListener('click', () => void run());
    later.addEventListener('click', () => display.closePage());
    state();
    display.showPage(page, {
      id: `install:${info.package}`, title: w.title, closeLabel: w.close,
      onClose: () => {
        closed = true;
        opts.onClose?.();
        resolve(finished);
      },
    });
  });
}
