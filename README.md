# <img src='https://raw.githubusercontent.com/emkay-voice/ovos-gui-web/main/icon.png' card_color='#000000' width='50' height='50' style='vertical-align:bottom'/> ovos-gui-web

> **Alpha** – it is [Emkay](https://emkay.ai)'s screen, and it may still change.
> Versions are `0.2.0a1`, `0.2.0a2` … until it settles; then `0.2.0`.
> How it looks and how a skill uses it, told from the start: [the manual's chapter on the screen](https://emkay.ai/manual/04-the-screen.html).

Emkay's screen, written for the web: the face, and what skills show, in a few kilobytes. Made for [Emkay](https://emkay.ai), works on any OpenVoiceOS.

A web-native [OVOS](https://openvoiceos.org) GUI-1 client. Faces come as packs drawn on a 2D canvas, the GUI-1
templates are plain HTML, and it talks the GUI-1 adapter wire protocol that
[ovos-gui-visage](https://github.com/OscillateLabsLLC/ovos-gui-visage) talks.

**Early.** It started as a prototype to answer one question: is a GUI-1 client written for the web a lighter fit for
browser-first assistants like [Emkay](https://emkay.ai) than visage's Flutter web build? The answer so far is yes
(below). Visage stays the reference client. Everything here follows its behaviour and the GUI-1 spec, and anything
found here goes back to visage and the spec as findings.

![The demo: the emkay face at rest, a status page with the face as a badge, a grid with the badge, and the same grid beside the full face on a wide screen](https://raw.githubusercontent.com/emkay-voice/ovos-gui-web/main/docs/screens.png)

**[Try the demo](https://emkay.ai/ovos-gui-web/).** On a big screen it shows a phone and a screen lying down side by side. It replays recordings – speech bubbles, questions with buttons, pages, markdown, the player, and visage's recordings of `ovos-skill-gui1-demo` –
so it needs no OVOS. The menu in the corner switches between the bundled faces.

## Faces are packs

A face is a pack: a manifest saying which eyes and mouth to draw, where they go, the shape of the small face and the
colours. [docs/FACE_PACKS.md](https://github.com/emkay-voice/ovos-gui-web/blob/main/docs/FACE_PACKS.md) describes the format, `ovos-face/1`.

| Pack | Kind | |
|---|---|---|
| `visage` | data | visage's face: lens eyes and the outline mouth. |
| `emkay` | data | The Emkay app icon: visage's parts placed as on the icon, a deeper smile and a rounded-square badge. |
| `mark1` | code | The Mycroft Mark 1: the faceplate, 12-LED rings and the 32 × 8 matrix mouth with the firmware's bitmaps. Loaded only when chosen. |
| `scanner` `robot` `retro` `hybrid` `camera` `pod` `led` `orbit` `buddy` | code | visage's other presets, from its eye and mouth styles (packs/visage-styles). Loaded only when chosen. |

![The three packs at rest, listening, speaking and as the badge over a page](https://raw.githubusercontent.com/emkay-voice/ovos-gui-web/main/docs/packs.png)

- **Data packs** are JSON and run no code, so they may come from anywhere:
  `?face=https://example.org/owl/pack.json`.
- **Code packs** add new styles. They load only from the page's own origin or from an origin the host trusts.

### Expressions

The `emkay` face keeps its eyes round: a lid to blink and when sleepy, a look up while thinking, the highlight
spinning while it waits, ^^ when happy. The sheet below is where the expressions are going – each should read
without its name. It is drawn in [emkay-voice/design](https://github.com/emkay-voice/design/tree/main/faces)
(`tools/make_expressions.py`); the `emkay` face draws **every face on the sheet** – laughing, proud, wink, singing, loving, dizzy, crazy, evil and the
rest (`src/face/sheet.ts`). A face pack without expressive eyes gets the sheet's fallback instead (proud → happy,
crazy → dizzy → cross-eyed → surprised, evil → skeptical …), so a skill can use any name on the sheet with any face.
While Emkay speaks, the eyes keep the expression and the mouth follows the speech. When nothing could answer
(`ovos.intent.unmatched`, legacy `complete_intent_failure`), the face is sad for a moment.

![The emkay face in every expression](https://raw.githubusercontent.com/emkay-voice/design/main/faces/emkay-expressions.png)

## Speech bubbles

The face talks in speech bubbles. When no skill shows a page, what Emkay says is written in a bubble from the face,
so a child can read along, and a long answer is easier to follow when you can see it. Questions come in the bubble
too, with their answers as buttons.

![A long answer in a speech bubble from the face; a yes/no question with its answers as buttons in the bubble; a question asked over a teacher's page](https://raw.githubusercontent.com/emkay-voice/ovos-gui-web/main/docs/bubbles.png)

- **What is said.** A line appears when its audio starts, and its words come in with the speech (its visemes), never
  ahead of it – so a joke's punchline shows as it is said. A few words, an answer or a punchline, are written big. A
  line right after another continues the bubble; the bubble goes 8 s after the last line, or at once on a new
  question, stop or a skill's own page. A skill that wants its face seen big once the line is said adds
  `"show": true` to `ovos.face.expression`; then a bubble that is only lingering goes at once.
- **Where it points.** On a narrow screen the tail points at the face, small in the corner; on a wide screen at the
  face beside it.
- **Questions with answers.** `SYSTEM_confirm` and `SYSTEM_select` put the question and its answers as buttons in the
  bubble – tap, or just say it.
- **A question over a page.** A spoken question (`speak` with `expect_response`: `get_response`, `ask_yesno`) while
  a skill's page is on the screen comes in a bubble over the page, so it is plain that an answer is awaited. The
  page stays the skill's own (a teacher's picture, say), and a question the page already says word for word is not
  shown twice. It goes with the answer, stop, another line, another page or a tap.
- **A picture in a frame.** `SYSTEM_ImageFrame` with `"frame": true` puts the picture in a frame at the top of the
  page instead of filling it, and while it is up everything said comes in the face's bubble beside it – the picture
  and the words at once (a brick and its element number, a product). Other GUIs simply show the picture.
- **Pictures to choose from.** `SYSTEM_select` items with an `image` are shown as framed cards to tap, and the
  question goes in the face's bubble; items with words only keep their buttons in the bubble.

![A brick in a frame with the face's speech bubble under it; three sets to choose from as pictures, the question in the bubble – on a phone and on a wide screen](https://raw.githubusercontent.com/emkay-voice/ovos-gui-web/main/docs/framed.png)

- **When.** `speech: 'off' | 'long' | 'always'` – off, only long answers (the default) or always (as Emkay has it);
  `setSpeech()` changes it.

In the demo: [what is said](https://emkay.ai/ovos-gui-web/?demo=speech),
[a question with buttons](https://emkay.ai/ovos-gui-web/?demo=system_confirm),
[a question over a page](https://emkay.ai/ovos-gui-web/?demo=question_en).

## Tested against a real OVOS

`e2e/` runs the built client in headless Chrome against a real OVOS GUI stack. The stack is `ovos-messagebus`,
`ovos-gui` 1.6 and visage's GUI-1 adapter `ovos-gui-plugin-visage`, pinned in `e2e/requirements.txt`.
`e2e/skill.py` plays a skill and the listener with OVOS' own `GUIInterface` and bus messages. It covers:

- the GUI-1 handshake;
- a tap on the face reaching the bus as `mycroft.mic.listen`;
- the listening, thinking and speaking face;
- `show_text` and a `SYSTEM_list` built from `gui[...]` values;
- a `SYSTEM_confirm` answer arriving back at the skill as `gui.interaction`;
- the resting face after `release`.

It runs in CI on every push.

```sh
pip install -r e2e/requirements.txt
e2e/stack.sh          # starts ovos-messagebus and ovos-gui with the adapter
npm run build && npm run e2e
```

![The end-to-end run: rest, listening, thinking, a text page, a list while speaking, and a confirm question](https://raw.githubusercontent.com/emkay-voice/ovos-gui-web/main/docs/e2e.png)

## Measured

`npm run measure` serves both builds with gzip and opens them in headless Chrome (480 × 800). It records what the
first open downloads and when the first frame shows (the first screenshot with anything drawn). It also records the
main-thread time each second over ten seconds at rest. Each figure is the median of three runs: visage `main` at
`b277443` (`flutter build web --release`) against this client (with the emkay face), both resting with no OVOS connected.

| | downloaded (gzip) | requests | first frame | main thread at rest | JS heap |
|---|---|---|---|---|---|
| **Weak device** (CPU 4× slower, 9 Mbit/s, 60 ms) | | | | | |
| ovos-gui-web | 20 KB | 8 | 418 ms | 138 ms/s | 1.6 MB |
| visage (Flutter web) | 2,553 KB | 13 | 5,451 ms | 994 ms/s | 19.5 MB |
| **Desktop** (no throttling) | | | | | |
| ovos-gui-web | 20 KB | 8 | 155 ms | 39 ms/s | 1.8 MB |
| visage (Flutter web) | 2,553 KB | 12 | 1,523 ms | 754 ms/s | 20.1 MB |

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
- **Face** (`src/face/`). It draws face packs with the animation ported from visage: visemes 0–6 with tweening,
  blink, widen and the thinking squint. Listening shows the accent bars.
  - **Finer mouths from the sounds.** Next to the codes, a voice may send its sounds in `phonemes`: pairs of
    `[IPA, end]`, on the sounds' own times. The sounds are the same the world over, so the face chooses its own mouths
    for them (`SOUNDS` in `src/face/visemes.ts`): `open` (a), `open_mid` (ɛ æ), `wide` (i e), `relaxed` (ə and most
    consonants), `tongue` (θ ð), `pushed` (ʃ ʒ), `round` (o ø), `small_round` (u y w), `closed` (p b m) and
    `lip_teeth` (f v). It times them too: each mouth starts 40 ms before its sound and is held at least 70 ms, long
    enough to reach its shape. Without `phonemes` it draws the codes as before, and the codes stay what they are, so
    a Mark II and other faces draw them as before. Every mouth, large and as the badge: `npm run dev`, then
    `/tools/mouths.html`.
  Status topics drive it by their gui-1.md 5.3 names and their legacy aliases. A skill asks for an expression with
  `ovos.face.expression` (or visage's `visage.face.expression`) and `{"name": <a name on the expressions sheet>,
  "seconds": <how long to hold it, optional>}`, e.g. from a skill:
  `self.bus.emit(Message("ovos.face.expression", {"name": "proud", "seconds": 3}))`. While it speaks the face looks
  ahead and smiles; the pose comes back when it stops, if its seconds are not up. The `emkay` face has expressive eyes: they keep their round shape (see docs/FACE_PACKS.md).
  - **Reduced motion.** The face holds still, and the mouth still switches visemes while speaking.
  - **Sleeping at rest.** Between blinks the face draws nothing.
  - **Sizing.** It fits any screen without stretching. On a narrow screen the page is full and the face is a badge in
    the corner, in the shape the pack gives (a disc, or the app icon's rounded square for `emkay`). On a wide screen the full face sits beside the page.
- **Templates** (`src/templates.ts`). Every gui-1.md 3.4 template has an HTML page.
  - Visage's interactive companions are included: `SYSTEM_confirm`, `SYSTEM_select` and `SYSTEM_input` (amendment A,
    drafted).
  - Faults are handled as in visage: a missing or mistyped key is reported, and the page shows what it has.
  - Images must be `http(s)` URLs or `data:image/` URIs.
  - A `SYSTEM_` template this client does not know is declined as a no-op (gui-1.md 6.5), so the face stays.
- **Skill pages** (`src/skills.ts`). The skills OVOS ships with show their own QML pages, not templates. This client
  draws them from the same session data, as visage does: the clock and date of `ovos-skill-date-time`, the weather
  pages of `ovos-skill-weather`, timers, alarms and lists of `ovos-skill-alerts` (with their cancel and snooze buttons), and OCP's player, search results and home.
  `registerSkillPage('<skill_id>/<page>', …)` adds one. Any other page shows what it can read (an image, or a title
  and a text); with nothing to read it is declined and the face stays. A skill can bring its own page, as data
  (next point).
- **Pages as data** (`src/pages.ts`, issue #4). `ovos-page/1`: a page is a small JSON tree of blocks bound to the
  skill's data with `{{key}}`, so it runs no code. A skill ships `gui/web/<Page>.json` (the host hands it over with
  `pageSource`), or sends it in its data as `SYSTEM_page`. A skill's own page comes before the ones this client
  brings. [docs/PAGES.md](https://github.com/emkay-voice/ovos-gui-web/blob/main/docs/PAGES.md) describes it.
- **Markdown** (`src/markdown.ts`, issue #2). `SYSTEM_text` with `"format": "markdown"`, or a `markdown` part on a
  page: headings, lists, tables, code, links and pictures – a safe part of it, built as elements, never read as HTML.
- **Speech bubbles** (`src/speech.ts`) and **questions in the bubble** – see [Speech bubbles](#speech-bubbles) above.
- **Pages that change often** (jamband's chords, each bar) are drawn in place – no fade in each time, at most every
  50 ms, the scroll kept – and while a finger is on the page new data waits, so the button under it is not swapped
  and the tap becomes a click.
- **Screensavers** fill the screen with no face over them: a page whose data has `"fullscreen": true`, and
  `ovos-skill-hygge` and `ovos-skill-photo-frame` until they say it themselves. A touch shows the face for a moment, to
  talk; a page in a frame of its own asks with `parent.postMessage({type: "mycroft.mic.listen"})`, as hygge does, and tells its own skill something with `parent.postMessage({type: "ovos.gui.event", event: "channel", data: {…}})`, as ovos-skill-archive-tv does. A host can turn it off (`mount(…, { fullscreen: false })` or `setFullscreen(false)`): then the face stays as the
  badge over them.
- **Shell places** (`src/shell.ts`, issue #1). `display.shell` has six places around the page – the four corners,
  the top and the bottom – for a host's own icons and bars: `shell.icon('top-right', { label, icon, onClick })` or
  `shell.place('bottom', element)`. What is placed sets the free edges (`--gui1-inset-top` / `-bottom`), measured, so
  the page and the badge keep clear of it; an empty edge is left to the host. Panels behind an icon and shell packs as
  data come next.
- **Just the face** (`faceOnly(canvas, face)`): the face on a canvas of the host's own, with no GUI-1 connection –
  for a start screen before OVOS is up. `express('waiting')` spins the highlight round the eyes at once.
- **Tap to talk.** A tap on the face, or on a page where nothing is to be pressed, listens (`onTalk`; the demo sends
  `mycroft.mic.listen` on the core bus, as visage does). A swipe sideways over a page goes back (`onBack`).
- **Slow devices.** `motion: 'cut'` draws still frames, as reduced motion does.

OCP's player page (`OVOSSyncPlayer`) is a whole media player: a seek bar to drag (`seek` {seekValue: ms}, sent when
it is let go, and the page waits while it is dragged), previous / play-pause / next, shuffle and repeat
(`shuffle.toggle`, `repeat.toggle`, from `shuffleStatus` and `loopStatus`), the volume when the host gives one
(`volume`, 0–1; sends `volume.set` {percent}), and the queue to pick from (`playlist`, `playlistPosition`; a tap sends
`play` {media, playlist}). `?demo=player` shows it.

A namespace with several pages (`index`, `page_count`) gets a pager: dots to tap, arrows, and a swipe turn the pages,
sent as `focus` (the legacy bridge shows the page at once, as mycroft-gui turns its own pages).

The screen is also OVOS' media player, as mycroft-gui is: a GUI video backend of ovos-media (Emkay's is
`ovos-media-video-plugin-screen` in [ovos-audio-plugin-browser](https://github.com/emkay-voice/ovos-audio-plugin-browser))
sends `gui.player.media.service.play` / pause / resume / stop, and a <video> on OCP's `OVOSVideoPlayer` page plays the
track and answers with `…sync.status`, `…current.media.status` and `…get.meta` (the legacy bridge passes just these
between the screen and the core bus). The video page looks like the music player – the video where the cover is,
the same title, seek bar and buttons, and full screen; a redraw never pauses it. `PlaylistView`, the page beside it,
is the queue.

visage's other faces are bundled too, as one code pack loaded when one is chosen (packs/visage-styles): scanner, robot,
retro, hybrid, camera, pod, led, orbit and buddy, with visage's eye styles (block, visor, aperture, mono, oval, pixel,
dot) and mouths (solid, waveform, bars, grille, orb, none) for other packs to use. They follow the face's look and lid,
so they glance, get tired and sleep too.

The face can be changed over the bus, as visage's can (face/spec.ts): `ovos.face.set` with any of `preset` (a bundled
face or a pack's address), `eyes`, `mouth`, `mouthSize` (`regular`, `large`) and `colours` (a colourway – visage,
ember, mint, rose, ice, mark1 – or `#RRGGBB` tokens); `ovos.face.get` asks; `ovos.face.state` answers both, with the
names there are for each part and every expression; `ovos.face.picker` asks the host for its picker (`onFacePicker`).
visage's `visage.face.*` names work too, so a skill made for visage (Emkay Blocks' face blocks) works here. The host
keeps a changed face with `onFaceChange` and starts with it again as `faceSpec`.
`ovos.face.set` also takes a whole data pack, `{"pack": {…ovos-face/1…}}` – no code, so anyone on the bus may – and
`ovos.face.expression` an expression in steps, `{"steps": [{"name": "look-up", "seconds": 0.5}, {"name": "happy"}]}`,
played in order and back to rest (a new question stops it). The face is a library on its own too (`FaceController`,
`FaceView`, `buildFace`), for a preview next to a face being made.

`SYSTEM_map` is a real map: OpenStreetMap's tiles laid out around the place (`latitude`, `longitude`, `zoom`, 13 by
default), its pin, + and − to zoom, and the tiles' credit. A host sets its own tiles with `setMapTiles(url, credit)`, or
`setMapTiles(null)` for the place's name and coordinates only (a device kept off the internet, say). The resting homescreen with ambient chips is left out on purpose: a screensaver skill does that, and the face itself
lives while it waits – after a while it glances about now and then, blinks twice, and the longer nothing happens the more
it yawns and gets tired eyes (`FaceView.idleLife`, on by default; `yawning` and `tired` are expressions a skill can ask
for too). When the room is dark (`ovos.face.dark` {dark: true} on the bus, from a light sensor or the host's idea of
night; {dark: false} undoes it) a resting face falls fast asleep: eyes shut and a slow Zzz where the mouth is, until it
is spoken to. OVOS' own sleep (`recognizer_loop:sleep`, naptime) looks the same.

## The control panel's pages on the screen

The pages a skill or plugin describes for [ovos-control-panel](https://github.com/OpenVoiceOS/ovos-control-panel)
(`controlpanel.json`, format 1) are data, so the screen can draw them too, in its own look – the same blocks (text,
status, list, actions, form, choice, upload, module, qr, provider, job; a list's search box), the same requests and the same rules as the
panel's own page, through the panel's API ([for other user interfaces](https://github.com/OpenVoiceOS/ovos-control-panel/blob/main/docs/for-other-uis.md)).
A host's own menus and windows can be such pages too: a distribution adds its settings as pages, and the screen draws
them without knowing whose they are.

```js
import { httpPanel, drawPanelMenu, openPanelPage } from './ovos-gui-web.js';
const panel = httpPanel('panel/', { token: () => localStorage.getItem('token') });
const menu = await drawPanelMenu(panel, { lang: 'da-DK', onOpen: async (p) => {
  const page = await openPanelPage(panel, p.id, { lang: 'da-DK', onLocked: unlock });
  page ? show(page.el) : openThePanelItself(p.path);   // a page not described is the host's to open
} });
```

- **The menu** is the panel's: its groups and order (`webui.pages`, `webui.groups`), pinned pages first, the advanced
  groups folded. It is read from `/api/nav`, or from the menu every page of the panel carries.
- **Nothing asks the browser for a dialog**: a confirmation is asked on the page, and a word to type for what can't
  be undone. What a skill answers is shown as text, never as HTML.
- **A change that needs the token** says so, and `onLocked` lets the host offer to unlock.
- **A button the host does itself**: `onTap(send, {key, data})` is called in the tap, before anything goes to the
  panel. The browser allows some things only in a tap – full screen, installing as an app, asking for the
  microphone – and an answer back over the panel and the bus could come too late. Return `true` and nothing is sent.
- **A button whose answer is an address** (`"open"` in the panel's action): a window is opened in the tap and goes
  there once the answer comes – a login on another service, an editor on another port; where the browser opens none,
  the address is a link under the button. `onOpen(url)` lets the host open it itself; return `true`.
- **On the screen like a skill's page**: `display.showPage(el, {title, onClose})` shows a page of the host's own – a
  panel page, a settings page – as a skill's page is shown, the face as the badge, × at the top; a tap on it doesn't
  listen, a swipe sideways closes it. A skill's page that comes right after a tap on it (*Start on the device*)
  takes its place, so what was started is seen; otherwise skills' pages wait under it. With `onBack` there is a ‹
  beside the title too, back to where the page was opened from (a menu) – the host says where.
- **The settings shell** (`createSettings(display, {panel, lang, words, lock, tile, extraTiles, around, openFrame, onTap, onOpen})`):
  ⚙ as the pinned pages and *All settings*, the panel's whole menu, pages and parts of pages on the screen, ‹ one
  step back with the face staying at the side, full screen and installing done in the tap, and a page the screen
  can't draw handed to the host. The same for every host; a host gives its lock, its look for a tile and tiles and
  pages of its own (#8).
- **The settings shell with no face** (`mountPages(root, {front, onEmpty})`): the same pages on a web page of the
  host's own – a house server's page, a setup page in a browser – with no face and no GUI-1: a page fills it with ‹,
  its title and ×, ⚙ is the front (no ×; `front` may name more, as a sign-in) with the distribution's logo and name,
  and a closed page goes back to it.
  `createSettings` takes it as it takes a screen. `unlock()` shows the lock's page first, for a host whose sign-in
  comes before anything is drawn; a lock whose words give no `keep` has no tick. `frameUrl` says where the panel's own
  pages are for a frame when its API is proxied under the host's address.
- **A distribution's look**: the settings shell wears the panel's `webui.branding` (`/static/branding.json`): the
  dark colours on the screen's own variables (bg, card, ink, muted, line, accent, ok, warn, bad), only plain colour
  values. `display.brand(...)` for a host that brands it itself (`brand: false`).
- **The Screen page** (`python/`, the `ovos-gui-web` package): installed beside the control panel (and named in its
  `webui.pages.packages`), the panel has a page for how the screen looks – the face, speech bubbles, screensavers and
  the night – the same page as ovos-gui-tui's (id `screen`, #9). The screen answers it itself on the bus
  (`ovos.screen.settings.get` / `.set`) and keeps the settings in
  the browser on the device, or a host keeps them (`DisplayOptions.screen`). Without a host's, the screen also does
  the night itself: the face sleeps between the two times once nothing has happened for ten minutes.
- **Locked**: where the panel can't be read without the code, ⚙ asks for it first, as the menu and the pages do – in
  the pages' look – with the host's `openTiles` (what is never locked: the screen, the sound) under it, so a locked ⚙ is
  never just a lock.
- **Corners as data** (`settings.corners(spec)`): the corners' spec (see [Corners](#corners)) –
  `"activity,listen,settings"` or a list of `{name, slot, icon, label}` – places the live chips and the buttons to ⚙,
  the menu and panel pages together.
- **A host's settings**: `drawPinnedMenu(client, {lang, title, max, all, look, onOpen})` draws only the pinned pages
  (`webui.pages.pinned`, in the panel's order, at most `max`) as one grid, and last a tile for the whole menu. `look`
  gives a tile the host's own name, picture and a line on how it is now, or leaves it out.
- **A passphrase**: a download with `lock` asks for one under its button and locks the file in the browser before
  it is saved (`.ovosbackup`); an upload with `unlock` opens such a file before it is sent. The device never sees
  the passphrase, and the file is the control panel's own, so it opens on either.
- **Locked**: `canChange()` says whether changes can be made now (the access token is there). While they can't,
  the buttons that need it are greyed out, with a bar on top that says so and `onUnlock` behind its button.
  In `createSettings`, a host whose lock keeps the whole panel shut gives `lock.locked()` and `lock.tryCode(code,
  keep)`: a page then asks for the code where it would be, in the pages' own look, and is drawn once it is right
  – the same for ⚙'s tiles, the whole menu and its pages. The whole menu leaves out the favourites ⚙ shows.
  With no code set yet, `lock.setCode(code, keep)` lets `settings.newCode()` ask for the first one the same way.
- **The Setup guide**: `settings.guide(title)` walks the panel's Setup guide on one page, in the order the panel
  gives (`/api/setup/guide`): the panel's own steps from its Setup page, a distribution's own as their pages – the
  first start of a device with no browser near it.
- **Only what the screen draws**: when the panel says `webui.screen.frame_pages: "one"` (a distribution's
  choice, in `/api/nav` as `screen.frame_pages`), the whole menu lists only the described pages and ends with one
  row, `words.panel` (picture `panelImage`, else `allImage`), that opens the whole panel in the host's frame
  (`openFrame('')`), asked for the code first where it is locked. Otherwise every page is listed, as before.
- **The panel in a page**: with `frameInPage: true`, a page the screen can't draw, and the whole panel's row, show
  the panel itself in a frame inside one of the screen's pages – its title, ‹ back and × close, as every other page
  – instead of going to the host's `openFrame`.
- **Part of a page**: `only(block, index)` draws only some of a page's blocks – one part of a long page in a simple
  menu, with the whole page in the panel's own menu. `labelKey(block.heading)` reads a block's heading.
- **A front of the host's own**: `leaveOut(page)` keeps pages the host has under a tile of its own out of the whole
  menu. What `around` lends ⚙ goes back (`closed`) whenever ⚙ goes – closed, drawn anew, or its code page in its place.
- **Install one package**: `installPackage(display, {info, targets})` is a store's "Get" on one page – the
  package's name, text, picture and example sentences (`info`, from the host), and one Install button. With more
  than one `targets` (this device, a house it belongs to: each its own panel client and lock), it asks where; a
  place where the package doesn't work is greyed out (`unavailable`), one where it is installed says so. The tap
  runs the panel's own installer (`client.installer`: `/api/plugins/check`, `install`, `jobs`) – older versions
  asked about first, as on the panel's Plugins page – then shows how far it is, and ends with what to say to it.
  Nothing installs without that tap. Where someone else has to say yes first, a target's own installer says so:
  the button is its `action` ("Ask the house"), and the job's `note` is shown while it waits, or when it was refused.
- `?panel=demo` shows the menu and two pages (the system plugin's and the jam band's) with a panel made up in the
  page.

## Corners

The screen's corners are data: a short spec of what goes where, as a distribution says it in its configuration
or the standalone page takes it from its address (#13).

```
?corners=activity,listen                          two live chips
activity,listen,settings                          … and ⚙, where a control panel is reached
listen>page:emkay-where,activity                  a tap on the listening chip opens a panel page
[{"name": "activity"}, {"name": "page:privacy", "slot": "top-right", "icon": "/logo.svg", "label": "Privacy"}]
```

| Name | What it is |
|---|---|
| `listen` | Where it hears, speaks and thinks (top right): eyes in a phone (this device), a house (your home: a house over HiveMind, Home Assistant, your own server), a cloud in amber (elsewhere). Faint at rest; while it listens or speaks it opens with where that goes. Local only (ovos-PHAL-plugin-netpolicy: `ovos.local_only.*`) is a green shield. A tap shows the three lines. |
| `activity` | "What happened?" (top left): after a question, what was heard and a mark for how it went (✓, ?, ✗). A tap lists the last questions: who answered and what was said. |
| `badge:<id>` | A picture and a word that somebody on the bus keeps, and a tap back to them (top middle). Nothing is there until they say so. See below. |
| `settings`, `menu`, `page:<id>`, `pages:<a>+<b>` | Buttons to ⚙, the control panel's menu or its pages – with the settings shell (`createSettings(…).corners(spec)`), which reaches a panel. The standalone page reaches one with `&panel=` (a device's `/panel/`); without it they are left out. |
| your own | A chip: `registerCorner('name', (ctx) => ({el, slot}))`; `ctx` has the words, the bus (`onBus`, `sendBus`) and `openPage`. A button: any name with an `open`. |

Each takes a place of its own (`activity@bottom-left`, or `slot` in a list), a button its own picture and name
(`icon`, `label`), and anything an `id`. `open` says what a tap opens instead – `settings`, `menu`, `page:<id>`, or,
from code, a function – so the listening chip can open a distribution's own privacy page; in the short spec it is
`name>open` (`listen>page:emkay-where@top-right`). A page opened from a corner is titled as the page is and has only ×. The chips' words come in
14 languages (`&lang=`), or the host's own (`t`); `mountCorners(…).render()` draws them again in a new language.

Emkay's corners are made this way too: `activity` opening Emkay's own What happened?, `listen` its privacy page and
`settings` its ⚙, with what only Emkay knows – where its speech plugins run – said on the bus as `ovos.gui-web.where`.

The chips read the bus topics the face follows, so they work wherever the speech is done: on this device, in a
house over HiveMind (the device's listener and voice, and the house's answers on the device's bus), or Home
Assistant's voice turned into those topics (Emkay Assist). Words heard after a question started thinking count as
that question's. Where things go comes from the address (`hear`, `voice`, `think`: `device`, `house`, `ha`,
`public`, `own:<host>`, `server:<host>`; default where the bus is), or from a service on the bus:
`ovos.gui-web.where` `{hear, voice, think}`.

**A badge** is for whatever a plugin, a skill or a service wants to have in view: who is using the screen, how many letters
there are, that the oven is on. The screen draws it and passes the tap on; it knows nothing more. With `badge:oven` in the
corners it asks `ovos.gui-web.badge.get` `{id: "oven"}`, and shows what comes as

```json
{"type": "ovos.gui-web.badge", "data": {"id": "oven", "icon": "🔥", "label": "200°", "title": "The oven is on", "quiet": false}}
```

`icon` is a glyph or a picture's address, and `quiet` keeps it faint. Sent again it changes, and with only the `id` it goes away.
A tap says `ovos.gui-web.badge.tap` `{id: "oven"}` on the bus, and whoever keeps the badge can show a [page](docs/PAGES.md).

What happened's reading of a question (`summarize`, `skillName`) and the listening chip's places (`partLabel`,
`whereOf`, `LISTEN_ICONS`) are exported too, for a host's own views of the same things (Emkay's What happened? page).

## Run it

```sh
npm install
npm run dev          # the demo at http://localhost:5173/
npm test             # unit tests (vitest)
npm run build        # dist/, about 14 KB gzipped, plus 2 KB for the Mark 1 pack when it is chosen
```

Settings come from the address:

| | |
|---|---|
| `?bus=ws://host:18182/gui1` | A GUI-1 adapter, such as [ovos-gui-plugin-visage](https://github.com/OscillateLabsLLC/ovos-gui-plugin-visage). Without it the demo plays. |
| `&core=ws://host:8181/core` | The core bus for tap to talk. The default is the bus host on port 8181. |
| `&face=emkay` | A bundled face (`visage`, `emkay`, `mark1`, `robot` …) or the address of a face pack. |
| `&session=default` | The GUI-1 session this display shows. |
| `&captions=0` | Hide the spoken-line captions. |
| `&corners=listen,activity` | The corners (below). A place of its own: `activity@bottom-left`. |
| `&hear=house&voice=house&think=house` | Where the chips say things go: `device`, `house`, `ha`, `public`, `own:<host>`, `server:<host>`. Default: where the bus is. |
| `&panel=/panel/` | A control panel (its `/panel/api`) for the corners' ⚙, menu and pages, drawn on the screen with the settings shell. |
| `&lang=da-DK` | The chips' language. Default: the browser's. |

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

A host that already has the GUI frames can pass its own `Transport` and skip the WebSocket.

**An OVOS without a GUI-1 adapter.** `LegacyBridge` reads ovos-gui's legacy GUI protocol (ovos-gui before 1.6) and
hands the client the GUI-1 frames an adapter would send. It does this the way visage reads the protocol, and the
end-to-end test runs it against ovos-gui 1.5.4a1. On the page: `?legacy=ws://host:8181/core`. Emkay in the browser
gives the bridge its own channels to the OVOS in its worker.

**As a library.** `npm run build:lib` makes `dist-lib/`: `ovos-gui-web.js`, `ovos-gui-web.css` (every rule scoped
to `.gui1-display`) and the Mark 1 pack as its own chunk. A host with buttons of its own over the display keeps
edges free with `--gui1-inset-top`, `-right`, `-bottom` and `-left`: pages pad by them and the badge sits inside
them. A tag `vX.Y.Z` releases it as `ovos-gui-web.tar.gz`.

## Questions and ideas

Ask, share an idea or show what you made in [Emkay's discussions](https://github.com/orgs/emkay-voice/discussions) – reading needs no account. Something that doesn't work goes in this repo's [issues](https://github.com/emkay-voice/ovos-gui-web/issues).

## License

Apache-2.0. Made by [emkay-voice](https://github.com/emkay-voice), maintained by Andreas Lorensen.

Jaxie helped with the design of the face's expressions: the open mouth when it speaks, and the crazy and evil faces.

The faces (including the Mark 1 faceplate and bitmaps), the viseme shapes, the attention timing, the status topics
and the demo recordings are ported from
[ovos-gui-visage](https://github.com/OscillateLabsLLC/ovos-gui-visage) by Oscillate Labs, Apache-2.0. See [NOTICE](https://github.com/emkay-voice/ovos-gui-web/blob/main/NOTICE).
