import { describe, expect, it, vi } from 'vitest';
import { httpPanel, PanelError, type PanelClient, type PanelInstaller, type PanelJob } from '../src/panel/client';
import { installPackage, type InstallTarget } from '../src/panel/install';

const flush = () => new Promise((r) => setTimeout(r, 0));
const wait = async (ok: () => boolean) => {
  for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 2));
};

function host() {
  const shown: { el: HTMLElement; title?: string; onClose?: () => void }[] = [];
  const display = {
    showPage: (el: HTMLElement, o: { title?: string; onClose?: () => void } = {}) => {
      shown.push({ el, ...o });
      return () => {};
    },
    closePage: vi.fn(() => shown.at(-1)?.onClose?.()),
  };
  return { display, shown };
}

function installer(over: Partial<PanelInstaller> = {}): PanelInstaller {
  let asked = 0;
  return {
    installed: vi.fn(() => Promise.resolve(false)),
    check: vi.fn(() => Promise.resolve({ checked: true, downgrades: [] })),
    install: vi.fn(() => Promise.resolve({ id: 'j1', state: 'running', lines: ['Collecting ludo'], next: 1 } as PanelJob)),
    job: vi.fn(() => Promise.resolve(
      ++asked < 2
        ? ({ id: 'j1', state: 'running', lines: ['Downloading'], next: 2 } as PanelJob)
        : ({ id: 'j1', state: 'done', returncode: 0, lines: ['Successfully installed ludo'], next: 3 } as PanelJob),
    )),
    ...over,
  };
}
const target = (id: string, inst: PanelInstaller, extra: Partial<InstallTarget> = {}): InstallTarget => ({
  id, label: id, panel: { installer: inst } as unknown as PanelClient, ...extra,
});
const info = { package: 'ovos-skill-ludo', title: 'Ludo', text: 'Ludo with your own board.', examples: ['play Ludo', 'red 1 out'] };
const button = (el: HTMLElement, text: string) =>
  [...el.querySelectorAll('button')].find((b) => b.textContent === text && !b.hidden) as HTMLButtonElement | undefined;

describe('installing one package', () => {
  it('one tap installs it, follows the job, and says what to say to it', async () => {
    const { display, shown } = host();
    const inst = installer();
    const onInstalled = vi.fn();
    const done = installPackage(display, { info, targets: [target('here', inst)], onInstalled, every: 1 });
    await flush();
    const page = shown[0].el;
    expect(page.querySelector('h2')!.textContent).toBe('Ludo');
    expect(page.querySelector('.cp-where legend')).toBeNull();   // one place: no question where
    expect(inst.install).not.toHaveBeenCalled();                 // nothing before the tap
    button(page, 'Install')!.click();
    await wait(() => onInstalled.mock.calls.length > 0);
    expect(inst.check).toHaveBeenCalledWith('ovos-skill-ludo');
    expect(inst.install).toHaveBeenCalledWith('ovos-skill-ludo');
    expect(page.querySelector('.cp-msg')!.textContent).toBe('Ludo is installed.');
    expect(page.querySelector('pre')!.textContent).toBe('Collecting ludo\nDownloading\nSuccessfully installed ludo');
    expect((page.querySelector('.cp-say') as HTMLElement).hidden).toBe(false);
    expect([...page.querySelectorAll('.cp-examples li')].map((l) => l.textContent)).toEqual(['“play Ludo”', '“red 1 out”']);
    expect(button(page, 'Install')).toBeUndefined();
    button(page, 'Close')!.click();
    expect((await done)?.id).toBe('here');
  });

  it('asks where, with more than one place, and installs there', async () => {
    const { display, shown } = host();
    const here = installer(), house = installer();
    void installPackage(display, {
      info, every: 1, targets: [target('here', here, { hint: 'This browser' }), target('house', house, { label: 'The house' })],
    });
    await flush();
    const page = shown[0].el;
    expect(page.querySelector('.cp-where legend')!.textContent).toBe('Where should it go?');
    const radios = [...page.querySelectorAll<HTMLInputElement>('input[type=radio]')];
    expect(radios.map((r) => r.checked)).toEqual([true, false]);
    radios[1].checked = true;
    radios[1].dispatchEvent(new Event('change'));
    button(page, 'Install')!.click();
    await wait(() => (house.install as ReturnType<typeof vi.fn>).mock.calls.length > 0);
    expect(here.install).not.toHaveBeenCalled();
  });

  it('waits for a yes elsewhere, saying so, and stops asking when it is closed', async () => {
    const { display, shown } = host();
    let state: Partial<PanelJob> = { state: 'running', note: 'The house is asked' };
    const answer = () => Promise.resolve({ id: 'a1', lines: [], next: 0, ...state } as PanelJob);
    const inst = installer({ install: vi.fn(answer), job: vi.fn(answer) });
    void installPackage(display, { info, every: 1, targets: [target('house', inst, { action: 'Ask the house' })] });
    await flush();
    const page = shown[0].el;
    const said = () => page.querySelector('.cp-msg')!.textContent;
    button(page, 'Ask the house')!.click();
    await wait(() => said() === 'The house is asked');
    state = { state: 'running' };
    await wait(() => said() === 'Installing Ludo …');
    expect(said()).toBe('Installing Ludo …');
    state = { state: 'failed', note: 'The house said no' };
    await wait(() => said() === 'The house said no');
    expect(said()).toBe('The house said no');
    state = { state: 'running', note: 'The house is asked' };
    button(page, 'Try again')!.click();
    await wait(() => said() === 'The house is asked');
    shown[0].onClose!();
    await new Promise((r) => setTimeout(r, 10));
    const asked = (inst.job as ReturnType<typeof vi.fn>).mock.calls.length;
    await new Promise((r) => setTimeout(r, 20));
    expect((inst.job as ReturnType<typeof vi.fn>).mock.calls.length).toBe(asked);
  });

  it('a place it does not work is greyed out, and already installed shows no button', async () => {
    const { display, shown } = host();
    const here = installer({ installed: vi.fn(() => Promise.resolve(true)) });
    void installPackage(display, {
      info, targets: [target('house', installer(), { unavailable: 'Not tested in the house' }), target('here', here)],
    });
    await flush();
    await flush();
    const page = shown[0].el;
    const radios = [...page.querySelectorAll<HTMLInputElement>('input[type=radio]')];
    expect(radios[0].disabled).toBe(true);
    expect(radios[1].checked).toBe(true);
    expect(page.querySelector('.cp-msg')!.textContent).toBe('It is already installed here.');
    expect(button(page, 'Install')).toBeUndefined();
  });

  it('older versions: asks first, and Cancel installs nothing', async () => {
    const { display, shown } = host();
    const inst = installer({ check: vi.fn(() => Promise.resolve({ checked: true, downgrades: [{ name: 'ovos-utils', from: '0.9', to: '0.8' }] })) });
    void installPackage(display, { info, targets: [target('here', inst)] });
    await flush();
    const page = shown[0].el;
    button(page, 'Install')!.click();
    await wait(() => !(page.querySelector('.cp-ask') as HTMLElement).hidden);
    expect(page.querySelector('.cp-ask li')!.textContent).toBe('ovos-utils 0.9 → 0.8');
    button(page, 'Cancel')!.click();
    await wait(() => !!button(page, 'Install'));
    expect(inst.install).not.toHaveBeenCalled();
  });

  it('locked: unlocks first; a refused unlock installs nothing', async () => {
    const { display, shown } = host();
    const inst = installer();
    const unlock = vi.fn(() => Promise.resolve(false));
    void installPackage(display, { info, targets: [target('here', inst, { canChange: () => false, unlock })] });
    await flush();
    const page = shown[0].el;
    button(page, 'Install')!.click();
    await wait(() => unlock.mock.calls.length > 0);
    await flush();
    expect(inst.install).not.toHaveBeenCalled();
    expect(page.querySelector('.cp-msg')!.textContent).toBe('The settings are locked there. Unlock them to install.');
  });

  it('busy and failed say so, and offer to try again', async () => {
    const { display, shown } = host();
    const inst = installer({ install: vi.fn(() => Promise.reject(new PanelError(409, 'busy'))) });
    void installPackage(display, { info, targets: [target('here', inst)] });
    await flush();
    const page = shown[0].el;
    button(page, 'Install')!.click();
    await wait(() => !!button(page, 'Try again'));
    expect(page.querySelector('.cp-msg')!.textContent).toMatch(/Something else is being installed/);
  });
});

describe('the panel client’s installer', () => {
  it('asks the panel’s plugins API, with the token', async () => {
    const calls: [string, RequestInit | undefined][] = [];
    const fetch = vi.fn((u: RequestInfo | URL, init?: RequestInit) => {
      calls.push([String(u), init]);
      const body = String(u).includes('search') ? { results: [{ name: 'OVOS_Skill.Ludo', installed: true }] }
        : String(u).includes('jobs') ? { id: 'j', state: 'done', lines: [], next: 0 }
          : { id: 'j', state: 'running', lines: [], next: 0 };
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
    });
    const p = httpPanel('panel/', { token: () => 'tok', fetch: fetch as unknown as typeof globalThis.fetch });
    expect(await p.installer!.installed('ovos-skill-ludo')).toBe(true);
    await p.installer!.install('ovos-skill-ludo');
    await p.installer!.job('j', 4);
    expect(calls.map((c) => c[0])).toEqual([
      'panel/api/plugins/search?q=ovos-skill-ludo', 'panel/api/plugins/install', 'panel/api/plugins/jobs/j?since=4',
    ]);
    expect(calls[1][1]!.method).toBe('POST');
    expect(calls[1][1]!.body).toBe('{"package":"ovos-skill-ludo"}');
    expect((calls[1][1]!.headers as Record<string, string>).Authorization).toBe('Bearer tok');
  });

  it('a check the panel can’t make is not an error', async () => {
    const fetch = vi.fn(() => Promise.resolve(new Response('{}', { status: 404 })));
    const p = httpPanel('panel/', { fetch: fetch as unknown as typeof globalThis.fetch });
    expect(await p.installer!.check('x')).toEqual({ checked: false });
    expect(await p.installer!.installed('x')).toBeNull();
  });
});
