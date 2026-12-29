# Pages as data: `ovos-page/1`

A skill's screen without code. A page is a small tree of building blocks in JSON, bound to the skill's session data
with `{{key}}`. It runs nothing, so a client can take it from anywhere.

```json
{
  "format": "ovos-page/1",
  "children": [
    { "type": "heading", "text": "{{location}}" },
    { "type": "big", "text": "{{temperature}}°" },
    { "type": "text", "text": "Feels like {{feels}}°", "muted": true, "if": "{{feels}}" },
    { "type": "list", "style": "tiles", "each": "{{days}}",
      "item": { "label": "{{.day}}", "title": "{{.high}}°", "subtitle": "{{.low}}°" } },
    { "type": "buttons", "children": [
      { "type": "button", "label": "Tomorrow", "event": "tomorrow" } ] }
  ]
}
```

## Where a page comes from

ovos-gui-web looks in this order, for a page a skill shows:

1. **The skill's own page.** A skill ships `gui/web/<Page>.json` next to `gui/qt5/<Page>.qml`. OVOS copies every
   folder in a skill's `gui/` to its GUI cache, so the file is at `<cache>/<skill_id>/web/<Page>.json`; the host
   hands it over (`mount(…, { pageSource })`, or `pagesOverHttp(base)` for a device that serves the cache).
   This goes for the GUI-1 templates too: a skill that shows `SYSTEM_ImageFrame` can ship `web/SYSTEM_image.json`
   for a richer page on ovos-gui-web, while other GUIs still show its picture.
2. **A page ovos-gui-web brings** for the skills OVOS ships with (`src/skills.ts`): clock, weather, timers, OCP.
3. **The readable default**: an image, or a title and a text, from the data. With nothing to read the face stays.

A skill can also send the page in its data: show `SYSTEM_page` with `page` set to the tree and its values beside it.
That needs nothing on disk – handy for a quick screen from a script or Emkay Blocks.

## Bindings

- `{{key}}`, `{{key.sub}}` – a value from the session data. In a string it becomes text; `None`, null and missing
  become empty.
- A binding that is the whole value keeps its type: `"each": "{{days}}"` is the list itself.
- Inside a `list`, `{{.key}}` is the current item's own; `{{key}}` still reaches the page's data.
- `"if": "{{key}}"` on any block shows it only when the value is not empty, false, 0, `None` or an empty list.

## Blocks

| type | fields | |
|---|---|---|
| `heading` | `text` | the page's title |
| `text` | `text`, `muted`, `size: "large"` | a paragraph |
| `markdown` | `text` | markdown, bound first (see below) |
| `big` | `text` | a big number or word – a time, a temperature |
| `image` | `src`, `alt`, `fit: "contain" \| "cover"` | http(s) or `data:image/` only, as GUI-1 asks |
| `chips` | `items: [{value, label}]` | small cards in a row |
| `list` | `each`, `item: {label, title, subtitle, image, on, event, data}`, `style: "tiles" \| "grid" \| "gauges" \| "tabs"` | one entry per element; tiles sit in a row (wrapping), a grid wraps three to a row (or `columns`: 2 to 8, or `[4, 6]` for an upright screen and one lying down), tabs are one row of pills that never wraps (it scrolls sideways if it must) – a page's own tabs, the current one `on` –, gauges are meters – a half ring filled from `min` to `max` by `value`, with `title` (the reading) in it, `label` and `subtitle` under it. An item with `event` is tapped like a button (sends `event` with its `data`, bound); `on` lights it – an instrument that plays, a chosen answer – and dims the others, unless the list says `"dim": false` |
| `row`, `column` | `children` | layout |
| `buttons` | `children` | a row of buttons |
| `button` | `label`, `event`, `data` | sends `event` with `data` (bound) back to the skill, as a QML page's `triggerGuiEvent` does |
| `spacer` | | pushes what follows to the end |

The page itself can say `"align": "top"` (default: centred). A block a client does not know is left out and reported,
so pages can grow without breaking older clients.

## Why not HTML

HTML can do anything – which is the problem: a skill's page would run in the display's own page, next to the
settings people keep there. `SYSTEM_html` stays for the rare page that needs it, in a sandboxed frame. Most screens
are a title, a number, a list and a couple of buttons, and those are safe as data.

## Markdown

A skill that only wants a heading, a short list and maybe a picture doesn't need a page of its own. It can send
`SYSTEM_text` with `"format": "markdown"`, or put a `markdown` part on a page:

```json
{"template": "SYSTEM_text", "data": {"title": "Shopping", "text": "- milk\n- **bread**", "format": "markdown"}}
{"type": "markdown", "text": "## {{title}}\n\n{{body}}"}
```

A client that doesn't know `format` shows the text as it is, and markdown reads fine that way, so nothing breaks.

What is drawn: headings (`#` and underlined), paragraphs, **bold**, *italic*, ~~struck~~, `code` and code blocks,
lists (bullets and numbers, nested), quotes, a line across (`---`), tables (with `:--:` alignment), links and
pictures. That is all.

It is safe to show text from anywhere:

- **No HTML, ever.** The text is built as elements and plain text, never read as HTML, so `<b>` or `<script>` shows
  as the letters it is.
- **Links** go to `http(s)://` and `mailto:` only, and open outside the screen; any other link is plain text.
- **Pictures** follow GUI-1's rule: `http(s)://` or `data:image/`. Any other picture shows its alt text, and the
  skill is told (a fault).
