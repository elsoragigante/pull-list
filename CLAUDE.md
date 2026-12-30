# Pull List

What is new, and what is still to get, in the comics and manga someone follows. Opened from disk (`file://`) by double-clicking `index.html`. It is not a catalog: Komga is.

## Constraints
- Must work from `file://` in Safari and Chrome. Classic `<script src>` files only: no ES modules and no `fetch()` of local files.
- No server, npm, build step or dependencies. The font is in `fonts`.
- The page's origin is `null`, so a source is only usable if it answers any origin (or JSONP). These do not: Metron, MangaDex, MangaUpdates, Anime News Network.
- The repository is public. Never commit keys, a Komga address, backups, or anyone's real list.
- Text from outside goes in with `el()` as text, never as HTML. Comic Vine's JSONP script runs in a sandboxed iframe, so it cannot reach the page or localStorage. Keep it there.

## Layout
`js/names.js` (dates, number runs, reading Komga file names), `js/store.js` (data, undo, what is to get, backups), `js/sources.js` (Wikipedia, Open Library, Comic Vine, AniList, Komga), `js/app.js` (the screens). They load in that order and share `window.PL`.

## Data
localStorage `pull-list.data`, and backups: `{ app, version: 1, auto, since, checked, news: [{ s, t, n }], series: [...] }`. `PL.cleanSeries` in `store.js` lists every field.
- `books` are volumes or collected books, and `singles` are chapters or issues. `format` is `books`, `singles` or `mixed`.
- `pull-list.private` holds the keys and the Komga address, and must stay out of backups. `pull-list.library` is the last Komga read. `pull-list.data.unread` keeps a copy of anything that could not be read.
- These keys hold real user data. A new version must keep reading what older versions saved.

## Rules worth knowing
- `PL.toGet` decides the list. In `mixed`, a chapter inside a book that is owned, skipped or listed is left off, and a book whose chapters are all owned is offered, not listed.
- Something is new if it was not out at an earlier check (`seen`). `since` is the date of the check before today's.
- Wikipedia: English dates come from `LicensedRelDate`. `RelDate` and `ISBN` are Japanese. Its "too busy" answer has no CORS header, so it looks like a failed request: wait and retry.
