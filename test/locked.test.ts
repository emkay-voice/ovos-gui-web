import { describe, expect, it } from 'vitest';
import { lock, lockedName, plainName, readLocked, unlock } from '../src/panel/locked';

const url = (p: string) => p;
// locked by ovos-control-panel's static/locked.js, passphrase "secret"
const PANEL_MADE = '{"ovos":"backup","v":1,"name":"b.tar.gz","type":"application/gzip","iter":600000,"salt":"39WeAEmCmk6vE1FRH2/BnA==","iv":"HSQHUKvZIc9vIa8W","data":"l9kpnrZAeP9+NvOl3HXfSFtI+Wb0uT4GJuYhznTTAwgZ"}';

describe('a file locked with a passphrase', () => {
  it('opens with its passphrase, as it was, and not with another', async () => {
    const text = await lock(new TextEncoder().encode('hello backup'), 'pw', 'ovos-backup-settings-1.tar.gz', 'application/gzip', url);
    const f = readLocked(text)!;
    expect(f.ovos).toBe('backup');
    const o = await unlock(f, 'pw', 'x.ovosbackup', url);
    expect(new TextDecoder().decode(o.bytes)).toBe('hello backup');
    expect(o.name).toBe('ovos-backup-settings-1.tar.gz');
    await expect(unlock(f, 'nope', 'x.ovosbackup', url)).rejects.toThrow('wrong');
  }, 30000);

  it('opens a file the control panel locked', async () => {
    const o = await unlock(readLocked(PANEL_MADE)!, 'secret', 'b.ovosbackup', url);
    expect(new TextDecoder().decode(o.bytes)).toBe('made by the panel');
  }, 30000);

  it('is named and read as the Backup page always made it', () => {
    expect(lockedName('ovos-backup-settings-1.tar.gz')).toBe('ovos-backup-settings-1.ovosbackup');
    expect(lockedName('song.mid')).toBe('song.ovosbackup');
    // an older file carries no name: a backup, .tar.gz
    expect(plainName({}, 'ovos-backup-x.ovosbackup')).toBe('ovos-backup-x.tar.gz');
    expect(plainName({ name: '../../evil' }, 'x')).toBe('.._.._evil');
    expect(readLocked('{"ovos":"other"}')).toBeNull();
    expect(readLocked('not json')).toBeNull();
  });
});
