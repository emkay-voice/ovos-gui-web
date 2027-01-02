# Face packs, format `ovos-face/1`

A face pack describes a face: which eyes and which mouth to draw, where they sit, the shape of the small face and
the colours. A GUI-1 client that reads packs can show any face without a change to the client. This file is a
proposal, meant to be shared with ovos-gui-visage so that one pack works in both clients.

There are two kinds of pack:

- **Data pack:** a JSON manifest. It runs no code, so a client may load it from anywhere. It uses the styles the
  client already has. `packs/visage/pack.json` and `packs/emkay/pack.json` are data packs.
- **Code pack:** a JavaScript module that registers new styles and returns its manifest. It runs inside the client,
  so a client loads it only from a source it trusts. `packs/mark1/` is a code pack.

## Coordinates

Everything is placed on visage's frame: 480 wide and 800 tall, with y going down. A client scales that to its own
screen without stretching.

## The manifest

```json
{
  "format": "ovos-face/1",
  "name": "emkay",
  "title": "Emkay",
  "author": "Andreas Lorensen (emkay.ai)",
  "license": "Apache-2.0",
  "eyes": "lens",
  "mouth": { "style": "outline", "stroke": 21, "lift": 13 },
  "layout": {
    "full": {
      "eyes": [{ "x": 127.5, "y": 252.5, "r": 87.193 }, { "x": 352.5, "y": 252.5, "r": 87.193 }],
      "mouth": { "x": 240, "y": 461.25, "w": 312.5 }
    }
  },
  "box": { "x": 0, "y": 75, "w": 480, "h": 470 },
  "badge": { "shape": "rounded", "centre": [240, 310], "radius": 320, "corner": 120 },
  "palette": { "accent": "#22A7F0" }
}
```

| Key | Required | Meaning |
|---|---|---|
| `format` | yes | Always `ovos-face/1`. A client refuses a format it does not know. |
| `name` | yes | Lower-case letters, digits, `-` and `_`. This is the name a user or a setting picks the face by. |
| `title`, `author`, `license` | no | Shown in pickers. |
| `eyes`, `mouth` | yes | A style name, or `{ "style": name, …options }`. The options belong to the style. |
| `backdrop` | no | `{ "style": name, …options }`, painted behind the full face (not in the badge). |
| `layout.full` | yes | `eyes`: one or more slots `{x, y, r}`. `mouth`: `{x, y, w}`, the 200 × 100 viseme box scaled to width `w` and centred on (x, y). |
| `layout.compact` | no | Slots for the badge, when the face must be rearranged to read small (Mark 1). Without it, the badge is the full layout scaled down. |
| `box` | no | `{x, y, w, h}`, the part of the frame the full face covers. A client fits this box to the screen. Default `{0, 75, 480, 470}`. |
| `badge` | no | The small face: `shape` `circle` or `rounded`, `centre` (default `[240, 310]`), `radius` (half the side for `rounded`) and `corner`. Default: a disc of radius 363. |
| `palette` | no | Any of `eye`, `eyeDim`, `mouth`, `accent`, `led`, `matrix`, `matrixGlow` as `#RRGGBB`. The rest are visage's colours. |

## Styles every client has

| Kind | Name | Options |
|---|---|---|
| eyes | `lens` | `expressive` (default false). visage's eyes: a grey ring with a white arc on top, the ring 57 and the stroke 28 of a slot radius of 71. Without `expressive` they squash to blink and think, as visage's do. With it they stay round: a lid slides down to blink and droops when sleepy, thinking looks up and aside, thinking longer than 2.5 s spins the highlight round the ring (waiting), and `happy` closes them to ^^ with a deeper smile. |
| mouth | `outline` | `stroke`: line width in viseme box units, 15.1 by default. `lift`: extra lift at the corners, growing with the distance from the centre (13 gives the Emkay icon's smile). Listening shows seven accent bars. |
| backdrop | `image` | `image`: a picture relative to the pack. `x`, `y`, `w`, `h`: where it goes on the frame. |

A client may offer more styles, as visage does. A pack that names a style the
client lacks is refused with the reason, and the client keeps its current face.

## What a style gets

Every style paints in frame coordinates and is given a frame with these fields:

- `mode`: `rest`, `listening`, `thinking` or `speaking`.
- `eyeOpen` (1 is open; a blink goes to 0.08, thinking to 0.62) and `eyeScale` (1.18 when surprised).
- `lips`: the tweened viseme outline in the viseme box.
- `viseme`: the current code, 0 to 6, where 4 is rest.
- `mouth`: the face's finer mouth (`wide`, `pushed`, `tongue` …) when the voice sent its sounds (see the README),
  else the code as text. A style that draws only the seven codes can ignore it.
- `tongue` and `pout`: 0 to 1, tweened: the tongue between the teeth (θ ð) and the lips pushed forward (ʃ ʒ). The
  `outline` mouth draws them; `lips` already has their shape.
- `elapsed`: seconds, for a style's own animation.
- `compact`: true while it is drawn as the badge.
- `palette`.

A style that animates in a mode by itself, such as the listening bars or the Mark 1 matrix, says so, so the client
keeps drawing. Otherwise a resting face draws nothing between blinks.

## Code packs (ovos-gui-web)

```ts
import type { CodePack } from 'ovos-gui-web/src/face/pack';

const pack: CodePack = {
  manifest: { format: 'ovos-face/1', name: 'robot', eyes: 'robot-block', mouth: 'outline', layout: { … } },
  register(api) {
    api.eyes('robot-block', { paint(ctx, eyes, frame) { … } });
  },
};
export default pack;
```

`api` has `eyes`, `mouth` and `backdrop` to register styles, and `visemes` (the viseme box centre and its spline)
for mouths. Prefix style names with the pack's name, so two packs do not clash.

A code pack is JavaScript for this client. visage would need the same styles written in Dart, so in visage a code
pack would be a style added to visage and a data pack that uses it. That is why most faces should be data packs.

## Loading

- `?face=emkay`: a face bundled with the client, by name.
- `?face=https://example.org/faces/owl/pack.json`: a data pack, from anywhere. Its files are resolved relative to the
  manifest.
- `?face=/faces/robot/index.js`: a code pack, only from the page's own origin or from an origin the host lists in
  `trustedOrigins`.
