# ovos-gui-lite

A small, web-native [OVOS](https://openvoiceos.org) GUI-1 client. It shows the visage faces on a 2D canvas and the
GUI-1 templates as plain HTML, and it talks the GUI-1 adapter wire protocol, the same one that
[ovos-gui-visage](https://github.com/OscillateLabsLLC/ovos-gui-visage) talks.

**A prototype.** It exists to answer one question: is a GUI-1 client written for the web a lighter fit for
browser-first assistants like [Emkay](https://emkay.ai) than visage's Flutter web build? Visage stays the reference
client. Everything here follows its behaviour and the GUI-1 spec, and anything found here goes back to visage and the
spec as findings.

![The demo: the emkay face at rest, a status page with the face as a badge, a grid with the badge, and the same grid beside the full face on a wide screen](docs/screens.png)

**[Try the demo](https://andlo.github.io/ovos-gui-lite/).** It replays visage's recordings of `ovos-skill-gui1-demo`,
so it needs no OVOS.

## Why

Emkay runs OVOS in the browser, and visage is its face. On the web, Flutter costs something:

- **Weight.** The CanvasKit engine (WebAssembly) and fonts must load and start before anything shows.
- **An iframe.** Visage draws into its own canvas in an iframe, so Emkay needs a shim to pass taps, messages and
  picture-in-picture across the frame.
- **HTML inside a canvas.** Skills that send HTML (`SYSTEM_html`, `SYSTEM_url`) are shown in an iframe inside a canvas.
- **The web for free.** Screen readers, text selection, keyboard focus and browser zoom work with HTML as it is, but
  not with a canvas.

This client is plain TypeScript with no runtime dependencies. A host page can `mount()` it into its own DOM.

## Measured

`npm run measure` serves both builds with gzip and opens them in headless Chrome (480 × 800). It records what the
first open downloads and when the first frame shows (the first screenshot with anything drawn). It also records the
main-thread time each second over ten seconds at rest. Each figure is the median of three runs: visage `main` at
`b277443` (`flutter build web --release`) against this client, both resting with no OVOS connected.

| | downloaded (gzip) | requests | first frame | main thread at rest | JS heap |
|---|---|---|---|---|---|
| **Weak device** (CPU 4× slower, 9 Mbit/s, 60 ms) | | | | | |
| ovos-gui-lite | 18 KB | 8 | 376 ms | 145 ms/s | 1.7 MB |
| visage (Flutter web) | 2,553 KB | 13 | 5,626 ms | 997 ms/s | 19.6 MB |
| **Desktop** (no throttling) | | | | | |
| ovos-gui-lite | 18 KB | 8 | 138 ms | 39 ms/s | 2.0 MB |
| visage (Flutter web) | 2,553 KB | 12 | 1,583 ms | 814 ms/s | 20.2 MB |

Fair warnings:

- **Not the same screen at rest.** Visage rests on its clock, and this client rests on the face. Both are what each
  shows with nothing to do.
- **Not the whole of visage.** Visage does far more: every face style, media transport, the resting homescreen,
  legacy protocol support and native desktop builds. The numbers say what a browser pays for the Flutter route, not
  that visage is slow.
- **Not all memory.** The JS heap leaves out WebAssembly memory, so visage's real memory use is higher than shown.

The raw results are in `docs/measure-*.json`.

## What it does

- **GUI-1 client** (`src/gui1/`). It sends `hello`, waits for `welcome` and reconnects after a drop. It takes
  `template`, `session_update`, `activated`, `deactivated`, `idle`, `snapshot` and `status`, and sends `interaction`
  and `focus` frames. A frame for another session is reported and ignored, because `default` is a session and not a
  wildcard.
- **State** (`src/state.ts`). Per namespace it keeps one template and the full data last sent, never merged.
  `SYSTEM_idle` names no page, so the namespace beneath shows. It also keeps the `gui.ambient.*` payloads.
- **Face** (`src/face/`). It draws the `visage` and `emkay` presets, ported from visage: the lens eyes, the outline and
  smile mouths, visemes 0–6 with tweening, blink, widen, and the thinking squint. Listening shows the accent bars.
  Status topics drive it by their gui-1.md 5.3 names and their legacy aliases.
  - **Reduced motion.** The face holds still, and the mouth still switches visemes while speaking.
  - **Sleeping at rest.** Between blinks the face draws nothing.
  - **Sizing.** It fits any screen without stretching. On a narrow screen the page is full and the face is a badge in
    the corner; `emkay` uses the app icon's rounded square. On a wide screen the full face sits beside the page.
- **Templates** (`src/templates.ts`). Every gui-1.md 3.4 template has an HTML page.
  - Visage's interactive companions are included: `SYSTEM_confirm`, `SYSTEM_select` and `SYSTEM_input` (amendment A,
    drafted).
  - Faults are handled as in visage: a missing or mistyped key is reported, and the page shows what it has.
  - Images must be `http(s)` URLs or `data:image/` URIs.
  - A template this client does not know is declined as a no-op (gui-1.md 6.5), so the face stays.
- **Tap to talk.** A tap on the face sends `mycroft.mic.listen` on the core bus, as visage does.

Not done: media transport beyond play and pause, video, a real map, several pages per namespace (`focus` only keeps a
namespace alive), the resting homescreen with ambient chips, and the other visage face styles.

## Run it

```sh
npm install
npm run dev          # the demo at http://localhost:5173/
npm test             # unit tests (vitest)
npm run build        # dist/, about 12 KB gzipped
```

Settings come from the address:

| | |
|---|---|
| `?bus=ws://host:18182/gui1` | A GUI-1 adapter, such as [ovos-gui-plugin-visage](https://github.com/OscillateLabsLLC/ovos-gui-plugin-visage). Without it the demo plays. |
| `&core=ws://host:8181/core` | The core bus for tap to talk. The default is the bus host on port 8181. |
| `&face=emkay` or `visage` | Which face. |
| `&session=default` | The GUI-1 session this display shows. |
| `&captions=0` | Hide the spoken-line captions. |

In your own page:

```ts
import { mount } from './src/display';
import { WebSocketTransport } from './src/gui1/client';

mount(document.getElementById('face')!, {
  face: 'emkay',
  transport: () => new WebSocketTransport('ws://localhost:18182/gui1'),
  onTalk: () => bus.emit('mycroft.mic.listen'),
});
```

A host that already has the GUI frames, as Emkay does in the browser, can pass its own `Transport` and skip the
WebSocket.

## Credits

The face, the viseme shapes, the attention timing, the status topics and the demo recordings are ported from
[ovos-gui-visage](https://github.com/OscillateLabsLLC/ovos-gui-visage) by Oscillate Labs, Apache-2.0. See `NOTICE`.

Apache-2.0.
