/* The screens. */
(function () {
  'use strict';
  const PL = window.PL, $ = (id) => document.getElementById(id);
  /* el('p.mute', { props }, children). Text always goes in as text, never as HTML. */
  function el(tag, props, ...kids) {
    const [t, ...cls] = tag.split('.'), node = document.createElement(t);
    if (cls.length) node.className = cls.join(' ');
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) node.addEventListener(k.slice(2), v); else if (k in node && k !== 'list') node[k] = v; else node.setAttribute(k, v === true ? '' : v);
    }
    node.append(...kids.flat(3).filter((x) => x != null && x !== false && x !== ''));
    return node;
  }
  const btn = (text, onclick, kind = 'btn', props) => el('button.' + kind, { type: 'button', onclick, ...props }, text);
  const plural = (n, one, many) => `${n.toLocaleString()} ${n === 1 ? one : many || one + 's'}`;
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  /* "volumes 1-14", "issue 5", "chapters 126-181" */
  const say = (s, t, nums) => `${PL.word(s, t, nums.length > 1)} ${PL.sayRuns(nums)}`;
  const full = (s, t, nums) => t === 'books' && nums.length === 1 ? `${s.title} ${nums[0]}` : `${s.title} ${say(s, t, nums)}`;
  const shortSay = (s, t, nums) => (t === 'books' ? '' : s.kind === 'manga' ? 'Ch. ' : '#') + PL.sayRuns(nums);

  /* ---------- Covers: the book's own, then the series cover with the number on it, then a plain tile ---------- */
  function cover(s, t, nums, big) {
    const i = nums && s[t].find((x) => x.n === nums[nums.length - 1]), box = el('span.cover');
    const tile = el('span.name', {}, el('span', {}, s.title), nums ? el('b', {}, shortSay(s, t, nums)) : '');
    const tries = [];
    if (i && nums.length === 1 && i.img) tries.push({ url: big ? i.img.replace(/-M\.jpg$/, '-L.jpg') : i.img });
    if (i && nums.length === 1 && i.isbn) tries.push({ url: `https://covers.openlibrary.org/b/isbn/${i.isbn}-${big ? 'L' : 'M'}.jpg?default=false` });
    if (s.cover) tries.push({ url: s.cover, series: true });
    box.append(tile);
    const next = () => {
      const c = tries.shift(); if (!c) return;
      const img = el('img', { alt: '', loading: 'lazy', decoding: 'async', referrerPolicy: 'no-referrer' });
      const fail = () => { img.remove(); next(); };
      img.addEventListener('error', fail);
      /* Open Library sends a tiny empty picture for some covers it does not have. */
      img.addEventListener('load', () => { if (img.naturalWidth < 20) return fail(); if (c.series && nums) box.append(el('span.tag', {}, shortSay(s, t, nums))); });
      img.src = c.url; box.append(img);
    };
    next();
    return box;
  }

  /* ---------- Messages ---------- */
  let toastTimer;
  function toast(text, undo) {
    $('toast-text').textContent = text; $('toast-undo').hidden = !undo; $('toast').hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, 9000);
  }
  function undo() { if (PL.undo()) { render(); toast('Undone.'); } else toast('Nothing to undo.'); }
  const mark = (s, t, nums, how) => { PL.mark(s.id, t, nums, how); render(); toast(`${how === 'have' ? 'Got' : 'Skipped'} ${full(s, t, nums)}.`, true); };
  const stop = (s) => { PL.edit(s.id, (x) => { x.following = false; }); render(); toast(`Stopped following ${s.title}.`, true); };

  /* ---------- To get ---------- */
  let tab = 'get', opened = new Set(), busy = null, waiting = '';
  const TILES = 12;

  function hero() {
    const news = PL.news(), d = PL.data, count = news.reduce((n, x) => n + x.nums.length, 0), since = d.since || d.checked;
    const found = PL.meta.komgaSaid;
    if (!d.checked) return null;
    if (!news.length) return el('section.fresh.quiet', { 'aria-label': 'New since you last checked' }, el('div.say', {},
      el('h2', {}, d.news.length ? 'You have been through everything new' : d.since ? `Nothing new since ${PL.sayDate(d.since)}` : 'New releases will show up here'), found && el('p', {}, found), el('p', {}, `Last checked ${PL.sayDate(d.checked)}.`)));
    return el('section.fresh.big', { 'aria-label': 'New since you last checked' },
      el('div.say', {}, el('h2', {}, el('b', {}, String(count)), `new since ${PL.sayDate(since)}`),
        el('p', {}, count === 1 ? 'It stays on the list below until you get or skip it.' : 'They stay on the list below until you get or skip them.'), found && el('p', {}, found)),
      el('ul', {}, news.map(({ s, t, nums, date }) => el('li', {}, cover(s, t, nums, true), el('h3', {}, full(s, t, nums)),
        el('span.when', {}, date ? `Out ${PL.sayDate(date)}` : 'Out now'),
        el('div.two', {}, btn('Got it', () => mark(s, t, nums, 'have'), 'btn.go', { 'aria-label': `Got ${full(s, t, nums)}` }), btn('Skip', () => mark(s, t, nums, 'skip'), 'btn', { 'aria-label': `Skip ${full(s, t, nums)}` }))))));
  }

  /* Books one by one, chapters and issues in runs. New ones get a tile of their own. */
  function tilesFor(s, need) {
    const out = need.books.map((n) => ({ t: 'books', nums: [n], fresh: PL.isNew(s, 'books', n) }));
    const old = need.singles.filter((n) => !PL.isNew(s, 'singles', n)), fresh = need.singles.filter((n) => PL.isNew(s, 'singles', n));
    /* Single issues have covers of their own, so a short run of them is shown one by one. */
    const split = (list) => s.kind === 'comic' && list.length <= TILES ? list.map((n) => [n]) : PL.runs(list);
    return [...out, ...split(old).map((nums) => ({ t: 'singles', nums })), ...split(fresh).map((nums) => ({ t: 'singles', nums, fresh: true }))];
  }
  function offerBox(s, nums) {
    const books = nums.map((n) => s.books.find((b) => b.n === n)), mapped = books.every((b) => b.from != null);
    const many = nums.length > 1, part = PL.word(s, 'singles', true);
    const text = mapped ? `${many ? 'They collect' : 'It collects'} ${part} ${PL.sayRuns(s.singles.map((x) => x.n).filter((n) => books.some((b) => n >= b.from && n <= b.to)))}, which you already have, so ${many ? 'they are' : 'it is'} not on your list.`
      : `${many ? 'They' : 'It'} may repeat ${part} you already have, so ${many ? 'they are' : 'it is'} not on your list.`;
    const choose = (list, said) => () => { PL.edit(s.id, (x) => { x[list] = PL.sortNums([...x[list], ...nums]); }); render(); toast(said, true); };
    return el('div.offer', {}, el('b', {}, `${cap(say(s, 'books', nums))} ${many ? 'are' : 'is'} out`), el('p', {}, text),
      el('div.row', {}, btn(many ? `Get the ${PL.word(s, 'books', true)}` : `Get the ${PL.word(s, 'books')}`, choose('swap', `Added ${say(s, 'books', nums)}.`)), btn(`Keep ${part}`, choose('keep', `Keeping your ${part}.`), 'link')));
  }
  function panel(s) {
    const need = PL.toGet(s), all = tilesFor(s, need), open = opened.has(s.id) || all.length <= TILES, shown = open ? all : all.slice(0, TILES - 4);
    if (!all.length && !need.offer.length) return null;
    const tilesOf = (t) => all.filter((x) => x.t === t).length;
    const node = el('section.panel', {}, el('h3', {}, s.title), el('div.tiles', {},
      shown.map(({ t, nums, fresh }) => el(fresh ? 'div.tile.fresh-one' : 'div.tile', {}, cover(s, t, nums), fresh && el('i.new', {}, 'New'),
        el('div.what', {}, shortSay(s, t, nums)),
        btn('Got it', () => mark(s, t, nums, 'have'), 'btn', { 'aria-label': `Got ${full(s, t, nums)}` }),
        nums.length > 1 && btn('Got some', () => numbers(s, t), 'plain', { 'aria-label': `Pick which ${PL.word(s, t, true)} of ${s.title} you got` }),
        btn('Skip', () => mark(s, t, nums, 'skip'), 'plain', { 'aria-label': `Skip ${full(s, t, nums)}` }))),
      need.offer.length > 0 && offerBox(s, need.offer)),
    el('div.row.foot', {}, !open && btn(`Show all ${all.length}`, () => { opened.add(s.id); render(); }, 'link'),
      PL.TYPES.filter((t) => tilesOf(t) > 2).map((t) => btn(`Check off several ${PL.word(s, t, true)}`, () => numbers(s, t), 'link', { 'aria-label': `Check off several ${PL.word(s, t, true)} of ${s.title}` })),
      btn('Stop following', () => stop(s), 'link', { 'aria-label': `Stop following ${s.title}` })));
    const width = shown.length * 112 + 36 + (need.offer.length ? 280 : 0);
    node.style.flex = `${Math.max(1, shown.length + (need.offer.length ? 2 : 0))} 1 ${width}px`;
    return node;
  }
  function doneLines(how) {
    const list = PL.data.series.filter((s) => s[how].books.length || s[how].singles.length).sort(byTitle);
    if (!list.length) return el('p.empty', {}, how === 'have' ? 'Nothing checked off yet.' : 'Nothing skipped.');
    return el('ul.lines', {}, list.map((s) => el('li', {}, el('b', {}, s.title), el('span', {}, PL.TYPES.filter((t) => s[how][t].length).map((t) => cap(say(s, t, s[how][t]))).join('. ')),
      PL.TYPES.filter((t) => s[how][t].length).map((t) => btn(`Change ${PL.word(s, t, true)}`, () => numbers(s, t), 'link', { 'aria-label': `Change ${PL.word(s, t, true)} of ${s.title}` })))));
  }
  const byTitle = (a, b) => PL.key(a.title) < PL.key(b.title) ? -1 : 1;
  function getPage() {
    const d = PL.data;
    if (!d.series.length) return [el('div.page-head', {}, el('h1', {}, 'Follow your first series')), el('div.empty', {}, el('p', {}, 'Pick a comic or manga, say where you want to start, and what you still need shows up here. New releases go on top each time you check.'),
      el('div.row', {}, btn('Follow a series', () => addDialog(), 'btn.go'), el('a.link', { href: '#settings', style: 'line-height:44px' }, 'Connect Komga')))];
    const fresh = new Set(d.news.map((x) => x.s));
    const panels = d.series.filter((s) => s.following).sort((a, b) => fresh.has(b.id) - fresh.has(a.id) || byTitle(a, b)).map(panel).filter(Boolean);
    const T = { get: 'To get', have: 'Got', skip: 'Skipped' };
    return [hero(), el('div.row.list-head', {}, el('h2', {}, tab === 'get' ? 'Still to get' : T[tab]), el('div.seg', { role: 'group', 'aria-label': 'Show' }, Object.entries(T).map(([k, name]) => btn(name, () => { tab = k; render(); }, 'tab', { 'aria-pressed': String(tab === k) })))),
      tab !== 'get' ? doneLines(tab) : panels.length ? el('div.panels', {}, panels) : el('p.empty', {}, 'You have everything that is out in the series you follow.')];
  }

  /* ---------- Following ---------- */
  const FORMATS = (s) => { const b = PL.word(s, 'books', true), i = PL.word(s, 'singles', true); return { books: `${cap(b)} only`, mixed: `${cap(b)}, then ${i}`, singles: `${cap(i)} only` }; };
  const select = (options, value, onchange, props) => { const n = el('select.field', { onchange: (e) => onchange(e.target.value), ...props }, Object.entries(options).map(([v, t]) => el('option', { value: v }, t))); n.value = value; return n; };
  const startFields = (s, set) => PL.TYPES.filter((t) => s.format === 'mixed' || s.format === t).map((t) => el('label.over', {}, `Start at ${PL.word(s, t)}`,
    el('input.field.num', { type: 'number', step: 'any', value: String(s.start[t]), onchange: (e) => { const n = Number(e.target.value); if (e.target.value === '' || !isFinite(n)) { e.target.value = s.start[t]; return; } set(t, n); } })));
  function status(s) {
    const n = PL.next(s), have = PL.TYPES.filter((t) => s.have[t].length).map((t) => say(s, t, s.have[t])).join(' and ');
    return [have && `You have ${have}.`, n ? `Next is ${PL.word(s, n.t)} ${n.n}, ${PL.sayDate(n.date)}.` : s.finished ? 'Finished series.' : 'No date for the next one yet.'].filter(Boolean).join(' ');
  }
  const card = (s) => el('section.card', {}, cover(s), el('div', {}, el('h3', {}, s.title), el('p', {}, status(s)),
    el('div.row', {}, el('label.over', {}, 'Collect', select(FORMATS(s), s.format, (v) => { PL.edit(s.id, (x) => { x.format = v; }); render(); toast(`${s.title}: ${FORMATS(s)[v].toLowerCase()}.`, true); })),
      startFields(s, (t, n) => { PL.edit(s.id, (x) => { x.start[t] = n; }); render(); toast(`${s.title} starts at ${PL.word(s, t)} ${n}.`, true); })),
    el('div.row', {}, btn('More', () => editDialog(s.id), 'link', { 'aria-label': `More about ${s.title}` }), btn('Stop following', () => stop(s), 'link', { 'aria-label': `Stop following ${s.title}` }))));
  const offCard = (s) => el('section.card.off', {}, el('div', {}, el('h3', {}, `You stopped following ${s.title}`), el('p', {}, 'Its books are off your list. Follow it again and they come back.'),
    el('div.row', {}, btn('Follow again', () => { PL.edit(s.id, (x) => { x.following = true; }); render(); toast(`Following ${s.title} again.`, true); }), btn('Delete', () => remove(s), 'link', { 'aria-label': `Delete ${s.title}` }))));
  function remove(s) { PL.removeSeries(s.id); render(); toast(`Deleted ${s.title}.`, true); }
  function followingPage() {
    const on = PL.data.series.filter((s) => s.following).sort(byTitle), off = PL.data.series.filter((s) => !s.following).sort(byTitle);
    const box = el('input.field.wide', { type: 'search', id: 'add', placeholder: 'Search by title', autocomplete: 'off' });
    const used = new Set(PL.data.series.map((s) => PL.libraryFor(s)?.id)), rest = (PL.library?.series || []).filter((l) => !used.has(l.id));
    return [el('div.row.page-head', {}, el('h1', {}, on.length ? `Following ${plural(on.length, 'series', 'series')}` : 'Following'),
      el('form.row', { onsubmit: (e) => { e.preventDefault(); addDialog(box.value.trim()); } }, el('label', { htmlFor: 'add', style: 'font-weight:700' }, 'Follow a series'), box, el('button.btn.go', {}, 'Search'))),
    el('div.panels', {}, on.map(card), off.map(offCard)),
    rest.length > 0 && el('section.more', {}, el('h2', {}, 'In Komga, not followed'), el('p', {}, 'Follow the ones that may still get something new, or that you have not finished collecting.'),
      el('ul.lines', {}, rest.map((l) => el('li', {}, el('b', {}, l.name), el('span', {}, [l.books.length && plural(l.books.length, 'volume or book', 'volumes or books'), l.singles.length && plural(l.singles.length, 'chapter or issue', 'chapters or issues'), l.other && plural(l.other, 'other')].filter(Boolean).join(', ')),
        btn('Follow', () => addDialog(PL.bareTitle(l.name), l), 'link', { 'aria-label': `Follow ${l.name}` })))))];
  }

  /* ---------- Settings ---------- */
  function settingsPage() {
    const p = PL.private, said = el('p.said', { role: 'status' });
    const key = el('input.field', { type: 'password', value: p.comicvine, autocomplete: 'off', spellcheck: false }), url = el('input.field', { type: 'url', value: p.komgaUrl, placeholder: 'http://192.168.1.10:25600', autocomplete: 'off', spellcheck: false }), kkey = el('input.field', { type: 'password', value: p.komgaKey, autocomplete: 'off', spellcheck: false });
    const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: () => readFile(file, (t) => { const n = PL.restore(t); render(); toast(`Restored ${plural(n.count, 'series', 'series')}.`, true); }) });
    const kfile = el('input', { type: 'file', accept: '.json,application/json,text/plain', hidden: true, onchange: () => readFile(kfile, (t) => { gotLibrary(PL.komga.fromFile(t)); render(); toast(`Read ${plural(PL.library.series.length, 'series', 'series')} from Komga. ${PL.meta.komgaSaid || ''}`.trim()); }) });
    const link = (href, text) => el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);
    const last = PL.meta.backedUpAt;
    return [el('div.page-head', {}, el('h1', {}, 'Settings')),
      el('section.set', {}, el('h2', {}, 'Checking'), el('label.tick', {}, el('input', { type: 'checkbox', checked: PL.data.auto, onchange: (e) => { PL.change((d) => { d.auto = e.target.checked; }); } }), 'Check for new releases when I open the app, once a day at most'),
        el('p.mute', {}, 'Without it, the app only goes online when you press Check now, search for a series, or need a cover it has not shown before. Only titles and numbers are sent.')),
      el('section.set', {}, el('h2', {}, 'Comic Vine'), el('p', {}, 'For single issues and comic books, with store dates and covers. Get a free key at ', link('https://comicvine.gamespot.com/api/', 'comicvine.gamespot.com/api'), ' and paste it here. Without it, comics come from Open Library, which has collected books only and misses some.'),
        el('form.row', { onsubmit: async (e) => { e.preventDefault(); PL.savePrivate({ comicvine: key.value.trim() }); const out = e.target.querySelector('.said'); if (!key.value.trim()) { out.textContent = 'Key removed.'; return; } out.textContent = 'Trying it…'; try { await PL.sources.comicvine.search('Batman', 'comic'); out.textContent = 'It works.'; } catch (err) { out.textContent = err.message; } } }, el('label.over', {}, 'Your key', key), el('button.btn', {}, 'Save and try'), el('span.said', { role: 'status' }))),
      el('section.set', {}, el('h2', {}, 'Komga'), el('p', {}, 'Lets the app see what you have, so books are checked off once they are in your library. It only reads. ', PL.library ? `Last read ${PL.sayDate(PL.library.at)}, ${plural(PL.library.series.length, 'series', 'series')}.` : ''),
        el('ol', {}, el('li', {}, 'On the computer that runs Komga, open or create ', el('b', {}, 'application.yml'), ' in Komga\u2019s settings folder. On Windows that is usually the ', el('b', {}, '.komga'), ' folder inside your user folder. Add this, then restart Komga:', el('pre', {}, 'komga:\n  cors:\n    allowed-origins: "null"'), 'If the file already has a line that says komga:, put the other two lines under it. This lets pages opened from a file, like this app, talk to Komga. A web page could try the same while you are signed in to Komga, so only do it if Komga stays on your home network.'),
          el('li', {}, 'In Komga, open your account settings and make an API key.'), el('li', {}, 'Fill in both here. If the browser asks whether this page may reach devices on your local network, allow it.')),
        el('form', { onsubmit: async (e) => { e.preventDefault(); PL.savePrivate({ komgaUrl: url.value.trim(), komgaKey: kkey.value.trim() }); if (!PL.komga.ready()) { said.textContent = 'Fill in both the address and the key.'; return; } said.textContent = 'Reading your library…'; try { gotLibrary(await PL.komga.read()); render(); toast(`Read ${plural(PL.library.series.length, 'series', 'series')} from Komga.`); } catch (err) { said.textContent = err.message; } } },
          el('div.row', {}, el('label.over', {}, 'Komga address', url), el('label.over', {}, 'API key', kkey)), el('button.btn', {}, 'Save and read'), said),
        el('p', {}, el('b', {}, 'Rather not change Komga? '), 'Sign in to Komga in this browser, open ', p.komgaUrl && /^https?:\/\//i.test(p.komgaUrl) ? link(p.komgaUrl.replace(/\/+$/, '') + '/api/v1/books?unpaged=true', 'this list of your books') : el('b', {}, 'your Komga address followed by /api/v1/books?unpaged=true'), ', save the page as a file, and load it here whenever you want to update.'),
        btn('Load a file from Komga', () => kfile.click()), kfile),
      el('section.set', {}, el('h2', {}, 'Your data'), el('p', {}, `Everything is kept in this browser, on this computer. Clearing the browser\u2019s website data erases it, so back up now and then. ${last ? `Last backup ${new Date(last).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}.` : 'Not backed up yet.'}`),
        el('div.row', {}, btn('Back up', backup), btn('Restore a backup', () => file.click()), btn('Export spreadsheet', () => download(`pull-list-${PL.today()}.csv`, PL.csv(), 'text/csv')), file),
        el('p.mute', {}, 'A backup can be restored, here or on another computer. It leaves out your keys and your Komga address. The spreadsheet (CSV) opens in Numbers or Excel.')),
      el('section.set', {}, el('h2', {}, 'Where releases come from'), el('p', {}, 'Wikipedia (text under CC BY-SA), ', link('https://openlibrary.org', 'Open Library'), ', ', link('https://comicvine.gamespot.com', 'Comic Vine'), ' and ', link('https://anilist.co', 'AniList'), '. People keep these lists up by hand, so a date can be late or wrong. You can add a book or a date yourself: Following, More.'),
        el('p', {}, 'Shortcuts: Cmd+S backs up, Cmd+Z undoes, Shift+Cmd+Z redoes.'))];
  }
  async function readFile(input, fn) { const f = input.files[0]; input.value = ''; if (!f) return; try { fn(await f.text()); } catch (e) { toast(e.message); } }
  function download(name, text, type) { const a = el('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
  function backup() { download(`pull-list-${PL.today()}.json`, PL.backupText(), 'application/json'); PL.backedUp(); render(); toast('Backed up to your downloads.'); }
  function gotLibrary(series) {
    PL.saveLibrary(series);
    const done = PL.applyLibrary();
    const names = done.map(({ s, t, nums }) => full(s, t, nums)), shown = names.slice(0, 5).join(', ') + (names.length > 5 ? ` and ${names.length - 5} more` : '');
    PL.meta.komgaSaid = names.length ? `${shown} turned up in Komga, so ${names.length === 1 && done[0].nums.length === 1 ? 'it was' : 'they were'} checked off for you.` : '';
  }

  /* ---------- Checking for releases ---------- */
  async function check(quiet) {
    if (busy) return;
    if (navigator.onLine === false) { if (!quiet) toast('You are offline. Your list still works, and you can check again later.'); return; }
    const list = PL.data.series.filter((s) => s.following && (s.src.books || s.src.singles)), results = new Map(), errors = [];
    if (!list.length && !PL.komga.ready()) { if (!quiet) toast('Follow a series first.'); return; }
    busy = { at: 0, of: list.length }; bar();
    try { await PL.sources.wiki.prepare(list.flatMap((s) => PL.TYPES.map((t) => s.src[t])).filter((x) => x && x.type === 'wiki').map((x) => x.ref)); } catch { /* each series asks for itself, and says what is wrong */ }
    for (const s of list) { busy.at++; bar(); try { results.set(s.id, await PL.checkSeries(s)); } catch (e) { errors.push(`${s.title}: ${e.message}`); } }
    let found = 0;
    if (results.size) found = PL.applyCheck(results);
    PL.meta.komgaSaid = '';
    if (PL.komga.ready()) { busy.komga = true; bar(); try { gotLibrary(await PL.komga.read()); } catch (e) { errors.push(e.message); } }
    PL.meta.errors = errors; busy = null; waiting = '';
    if (!$('dialog').open) render(); else bar();
    toast(!results.size && list.length ? 'Nothing could be checked this time.' : found ? `${plural(found, 'new release')} found.` : 'Checked. Nothing new.');
  }
  PL.onwait = (site, s) => { waiting = `${site} is busy, waiting ${s} s`; bar(); setTimeout(() => { waiting = ''; bar(); }, s * 1000); };
  function bar() {
    const b = $('check'); b.disabled = !!busy;
    b.textContent = !busy ? 'Check now' : waiting || (busy.komga || !busy.of ? 'Reading Komga…' : `Checking ${Math.max(1, busy.at)} of ${busy.of}…`);
    $('backup').classList.toggle('due', PL.backupDue()); $('backup').title = PL.backupDue() ? 'It has been a while since your last backup' : '';
  }

  /* ---------- Dialogs ---------- */
  const dlg = $('dialog');
  function show(title, ...body) {
    dlg.replaceChildren(el('div.row', { style: 'margin-top:0' }, el('h2', { id: 'dialog-title' }, title), btn('Close', () => dlg.close())), ...body.flat().filter(Boolean));
    if (!dlg.open) dlg.showModal();
    dlg.scrollTop = 0;
  }
  let session = 0;
  dlg.addEventListener('close', () => { session++; render(); });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) { const r = dlg.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dlg.close(); } });

  /* Search, then set up. With `into`, the list that was picked is added to a series that is already followed. */
  let kind = 'manga';
  function addDialog(text = '', lib = null, into = null) {
    const me = ++session, out = el('div'), box = el('input.field.wide', { type: 'search', value: text, placeholder: 'Title', 'aria-label': 'Title', autocomplete: 'off' });
    if (into) kind = into.kind;
    const pickKind = (k) => { kind = k; seg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === k))); if (box.value.trim()) go(); };
    const seg = el('div.seg', { role: 'group', 'aria-label': 'Kind' }, [['manga', 'Manga'], ['comic', 'Comics']].map(([k, n]) => btn(n, () => pickKind(k), 'tab', { 'aria-pressed': String(kind === k), 'data-k': k })));
    let run = 0;
    async function go() {
      const q = box.value.trim(), mine = ++run, k = kind; if (!q) return;
      out.replaceChildren(el('p', { role: 'status' }, 'Searching…'));
      const S = PL.sources, jobs = [k === 'manga' && S.anilist.search(q), S.comicvine.ready() && S.comicvine.search(q, k), S.openlibrary.search(q, k)].filter(Boolean);
      const got = await Promise.allSettled(jobs); if (mine !== run || me !== session) return;
      const found = got.flatMap((g) => g.status === 'fulfilled' ? g.value : []), bad = got.filter((g) => g.status === 'rejected').map((g) => g.reason.message), want = PL.key(q);
      found.forEach((r, i) => { r.rank = i + (PL.key(PL.bareTitle(r.title)) === want ? -100 : 0); }); found.sort((a, b) => a.rank - b.rank);
      out.replaceChildren(...[found.length ? el('ul.found', {}, found.map((r) => el('li', {}, el('button', { type: 'button', onclick: () => choose(r) }, cover({ title: r.title, cover: r.cover, books: [], singles: [] }), el('span', {}, el('b', {}, r.title), el('small', {}, r.about)))))) : el('p', {}, 'Nothing found. Try fewer words.'),
        ...bad.map((m) => el('p.bad', {}, m)), k === 'comic' && !S.comicvine.ready() && el('p.mute', {}, 'Single issues need a free Comic Vine key. You can add one in Settings.'),
        !into && btn(`Follow \u201c${q}\u201d without a release list`, () => setup({ title: q, kind: k, books: [], singles: [], src: {} }), 'link')].filter(Boolean));
    }
    async function choose(r) {
      out.replaceChildren(el('p', { role: 'status' }, `Looking up releases for ${r.title}…`));
      try {
        if (r.gives === 'wiki') {
          const w = await PL.sources.wiki.find([...new Set([r.title, ...r.titles.filter(Boolean)])]); if (me !== session) return;
          if (!w) {
            const alt = await PL.sources.openlibrary.search(r.title, r.kind).catch(() => []); if (me !== session) return;
            const best = alt[0]; if (into && !best) throw new Error('No release list was found for it.');
            setup({ ...r, books: best?.books || [], singles: [], src: best ? { books: best.src } : {}, note: best ? 'Wikipedia has no list for this one, so its volumes come from Open Library. Some dates and covers may be missing.' : 'No release list was found. You can follow it and add volumes yourself.' }); return;
          }
          const use = (l) => setup({ ...r, books: l.books, singles: l.singles, src: { books: { type: 'wiki', ref: w.ref, list: l.name }, singles: l.singles.length ? { type: 'wiki', ref: w.ref, list: l.name } : null }, note: l.english ? '' : 'Wikipedia lists no English dates for this one, so its volumes will not show up until it does. Chapters will.' });
          if (w.lists.length === 1) use(w.lists[0]);
          else out.replaceChildren(el('p', { style: 'font-weight:700' }, 'Which edition?'), el('ul.found', {}, w.lists.map((l) => { const d = l.books.map((b) => b.date).filter(Boolean).sort(); return el('li', {}, el('button', { type: 'button', onclick: () => use(l) }, el('span', {}, el('b', {}, l.name), el('small', {}, `${plural(l.books.length, 'volume')}${d.length ? `, in English ${d[0].slice(0, 4)} to ${d[d.length - 1].slice(0, 4)}` : ''}`)))); })));
        } else {
          let books = r.books || [], singles = [];
          if (r.src.type === 'comicvine') { const g = await PL.sources.comicvine.check(r.src, 'books'); if (me !== session) return; if (r.gives === 'books') books = g.books; else singles = g.books; }
          setup({ ...r, books, singles, src: { [r.gives]: r.src } });
        }
      } catch (e) { if (me === session) out.replaceChildren(el('p.bad', {}, e.message), btn('Back to the results', go, 'link')); }
    }
    function setup(r) {
      if (into) {
        const add = (x) => { for (const t of PL.TYPES) if (r[t].length) { x[t] = PL.merge(x[t].filter((i) => i.mine), r[t]).map((i) => PL.itemOut(i) ? { ...i, seen: 1 } : i); x.src[t] = { type: '', ref: '', list: '', name: '', ...r.src[t] }; } };
        const flip = () => { [r.books, r.singles] = [r.singles, r.books]; r.src = { books: r.src.singles, singles: r.src.books }; setup(r); };
        const t = r.books.length && r.singles.length ? null : r.books.length ? 'books' : 'singles';
        out.replaceChildren(el('p', {}, el('b', {}, r.title), `: ${PL.TYPES.filter((x) => r[x].length).map((x) => `${r[x].length} ${PL.word(into, x, r[x].length !== 1)}`).join(', ')}.`), ...[r.either && t && btn(`These are ${PL.word(into, t === 'books' ? 'singles' : 'books', true)}, not ${PL.word(into, t, true)}`, flip, 'link')].filter(Boolean),
          el('div.row.end', {}, btn(`Use it for ${into.title}`, () => { PL.edit(into.id, add); editDialog(into.id); }, 'btn.go'))); return;
      }
      const s = PL.cleanSeries({ id: PL.uid(), title: lib ? PL.bareTitle(lib.name) : r.title, kind: r.kind, cover: r.cover, finished: r.finished, books: r.books, singles: r.singles, src: r.src, komga: lib ? lib.id : '' });
      const from = PL.libraryFor(s);
      if (from) s.komga = from.id;
      const both = s.books.length && s.singles.length;
      s.format = from && from.books.length && from.singles.length ? 'mixed' : from && from.singles.length && s.singles.length ? (both ? 'mixed' : 'singles') : s.books.length || !s.singles.length ? 'books' : 'singles';
      const starts = () => { const own = from ? PL.ownedIn(s, from) : { books: [], singles: [] }; s.have = { books: [...own.books], singles: [...own.singles] }; for (const t of PL.TYPES) s.start[t] = own[t].length ? Math.min(...own[t]) : Math.min(1, ...s[t].map((i) => i.n)); if (own.books.length && !own.singles.length && s.format === 'mixed' && !s.books.some((b) => b.from != null)) s.start.singles = Math.max(1, ...s.singles.map((i) => i.n)) + 1; };
      starts();
      const draw = () => {
        const need = PL.toGet(s), n = need.books.length + need.singles.length, has = (t) => s[t].length > 0;
        const lists = PL.TYPES.filter(has).map((t) => { const o = s[t].filter(PL.itemOut); return o.length ? `${PL.word(s, t, o.length > 1)} ${PL.sayRuns(o.map((i) => i.n))}` : ''; }).filter(Boolean).join(' and ');
        out.replaceChildren(...[
          el('div.row', { style: 'align-items:flex-start;flex-wrap:nowrap' }, el('div', { style: 'flex:none;width:110px' }, cover(s)), el('div', {}, el('h3', { style: 'font-size:22px' }, s.title), el('p', { style: 'margin-top:6px' }, lists ? `Out so far: ${lists}.` : 'No releases listed yet.'), r.note && el('p.mute', { style: 'margin-top:6px' }, r.note), from && el('p', { style: 'margin-top:6px' }, `In Komga: ${PL.TYPES.filter((t) => s.have[t].length).map((t) => say(s, t, s.have[t])).join(' and ') || 'nothing with a number'}.`))),
          r.either && el('div.row', {}, btn(has('singles') ? `These are ${PL.word(s, 'books', true)}, not ${PL.word(s, 'singles', true)}` : `These are ${PL.word(s, 'singles', true)}, not ${PL.word(s, 'books', true)}`, () => { [s.books, s.singles] = [s.singles, s.books]; s.src = { books: s.src.singles, singles: s.src.books }; s.format = s.books.length ? 'books' : 'singles'; starts(); draw(); }, 'link')),
          el('div.row.base', {}, el('label.over', {}, 'Collect', select(FORMATS(s), s.format, (v) => { s.format = v; starts(); draw(); })), startFields(s, (t, x) => { s.start[t] = x; draw(); })),
          s.format !== 'books' && !has('singles') && el('p.mute', {}, `This list has no ${PL.word(s, 'singles', true)}. After you follow it, use More to add a list that does.`),
          s.format !== 'singles' && !has('books') && el('p.mute', {}, `This list has no ${PL.word(s, 'books', true)}. After you follow it, use More to add a list that does.`),
          el('p', { role: 'status', style: 'font-weight:700' }, n ? `This puts ${n.toLocaleString()} on your list.` : 'Nothing goes on your list yet.'),
          el('div.row.end', {}, btn('Back', () => { if (box.value.trim()) go(); else out.replaceChildren(); }), btn('Follow', () => { const a = PL.addSeries(s); dlg.close(); render(); toast(`Following ${a.title}.`, true); }, 'btn.go'))].filter(Boolean));
      };
      draw();
    }
    show(into ? `Find a list for ${into.title}` : 'Follow a series', el('form.row', { onsubmit: (e) => { e.preventDefault(); go(); } }, into ? null : seg, box, el('button.btn.go', {}, 'Search')), out);
    box.focus(); if (text) go();
  }

  function editDialog(id) {
    const s = PL.series(id); if (!s) return;
    session++;
    const lib = PL.libraryFor(s), again = () => editDialog(id);
    const title = el('input.field.wide', { value: s.title, 'aria-label': 'Title' });
    const type = select({ books: cap(PL.word(s, 'books')), singles: cap(PL.word(s, 'singles')) }, s.format === 'singles' ? 'singles' : 'books', () => {}, {}), ns = el('input.field.num', { placeholder: '7 or 7-9' }), day = el('input.field', { type: 'date' });
    const komga = { '': 'Find by title', none: 'Not in Komga' }; for (const l of PL.library?.series || []) komga[l.id] = l.name;
    show(s.title,
      el('form.row', { onsubmit: (e) => { e.preventDefault(); const t = title.value.trim(); if (t) { PL.edit(id, (x) => { x.title = t; }); again(); } } }, title, el('button.btn', {}, 'Rename')),
      el('h3', {}, 'Release lists'),
      el('ul.lines', { style: 'margin:10px 0' }, PL.TYPES.map((t) => el('li', {}, el('b', {}, cap(PL.word(s, t, true))), el('span', {}, s.src[t] ? `${PL.sourceName[s.src[t].type]}: ${s.src[t].name || s.src[t].ref}${s.src[t].list && !/^volumes$/i.test(s.src[t].list) ? `, ${s.src[t].list}` : ''}` : 'None'),
        s[t].length + s.have[t].length > 0 && btn('See all', () => numbers(s, t), 'link', { 'aria-label': `See all ${PL.word(s, t, true)}` })))),
      btn('Find another list', () => addDialog(PL.bareTitle(s.title), null, s), 'link'),
      el('h3', { style: 'margin-top:16px' }, 'Add one yourself'),
      el('form.row.base', { onsubmit: (e) => { e.preventDefault(); const list = PL.readNums(ns.value); if (!list.length) { ns.focus(); return; } const t = type.value; PL.edit(id, (x) => { x[t] = PL.sortNums([...x[t].map((i) => i.n), ...list]).map((n) => list.includes(n) ? { ...x[t].find((i) => i.n === n), n, mine: 1, seen: 1, ...(day.value ? { date: day.value, out: undefined } : { out: 1 }) } : x[t].find((i) => i.n === n)); }); again(); toast(`Added ${say(s, t, list)}.`, true); } },
        el('label.over', {}, 'Type', type), el('label.over', {}, 'Number', ns), el('label.over', {}, 'Release date, if you know it', day), el('button.btn', {}, 'Add')),
      PL.library && [el('h3', {}, 'Komga series'), el('div.row', {}, select(komga, s.komga, (v) => { PL.edit(id, (x) => { x.komga = v; }); PL.applyLibrary(); again(); }, { 'aria-label': 'Komga series', style: 'max-width:100%' }), el('span.mute', {}, lib ? `Reading ${lib.name}` : 'No match'))].flat(),
      (s.keep.length > 0 || s.swap.length > 0) && el('div.row', {}, btn(`Ask me again about ${PL.word(s, 'books', true)} that repeat ${PL.word(s, 'singles', true)}`, () => { PL.edit(id, (x) => { x.keep = []; x.swap = []; }); again(); }, 'link')),
      el('div.row.end', {}, btn('Delete this series', () => { dlg.close(); remove(s); }, 'link')));
  }

  /* Every volume or chapter as a button: pick some, then say what they are. */
  function numbers(s0, t) {
    session++;
    const s = PL.series(s0.id), all = PL.sortNums([...s[t].filter(PL.itemOut).map((i) => i.n), ...s.have[t], ...s.skip[t]]), picked = new Set();
    const chips = el('div.chips', { role: 'group', 'aria-label': cap(PL.word(s, t, true)) }), range = el('input.field', { placeholder: '182-190', 'aria-label': 'Pick a range' });
    const count = el('span', { role: 'status', style: 'font-weight:700' });
    const sync = () => { chips.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(picked.has(+b.dataset.n)))); count.textContent = picked.size ? `${picked.size} picked` : ''; acts.forEach((b) => { b.disabled = !picked.size; }); };
    chips.append(...all.map((n) => { const st = s.have[t].includes(n) ? 'have' : s.skip[t].includes(n) ? 'skip' : ''; return btn(String(n), () => { if (!picked.delete(n)) picked.add(n); sync(); }, st || 'no', { 'data-n': n, 'aria-label': `${PL.word(s, t)} ${n}${st === 'have' ? ', got' : st === 'skip' ? ', skipped' : ''}` }); }));
    const act = (text, fn, k) => btn(text, () => { const list = PL.sortNums([...picked]); fn(list); numbers(s0, t); toast(`${text}: ${full(s, t, list)}.`, true); }, k);
    const acts = [act('Got', (l) => PL.mark(s.id, t, l, 'have'), 'btn.go'), act('Skip', (l) => PL.mark(s.id, t, l, 'skip')), act('Put back', (l) => PL.unmark(s.id, t, l))];
    show(`${s.title}: ${PL.word(s, t, true)}`, el('p', {}, 'Pick some, then choose what they are. Black ones you have, crossed-out ones you skipped.'),
      el('form.row', { onsubmit: (e) => { e.preventDefault(); const want = new Set(PL.readNums(range.value)); all.forEach((n) => { if (want.has(n)) picked.add(n); }); sync(); chips.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' }); } }, range, el('button.btn', {}, 'Pick range'), btn('Pick none', () => { picked.clear(); sync(); }, 'link')),
      chips, el('div.row.end', {}, count, acts));
    sync();
  }

  /* ---------- Drawing ---------- */
  const PAGES = { get: getPage, following: followingPage, settings: settingsPage };
  const page = () => PAGES[location.hash.slice(1)] ? location.hash.slice(1) : 'get';
  function render() {
    const errors = PL.meta.errors || [], main = $('main'), y = scrollY, p = page();
    main.replaceChildren(...[PL.problem && el('p.notice', { role: 'alert' }, PL.problem),
      p === 'get' && errors.length > 0 && el('div.notice', {}, el('div.row', {}, el('span', { style: 'margin-right:auto' }, errors.length === 1 ? 'One thing could not be checked' : `${errors.length} things could not be checked`), btn('Hide', () => { PL.meta.errors = []; render(); }, 'link')), el('ul', {}, errors.slice(0, 8).map((e) => el('li', {}, e)), errors.length > 8 && el('li', {}, `And ${errors.length - 8} more.`))),
      ...PAGES[p]()].flat().filter(Boolean));
    document.querySelectorAll('.bar nav a').forEach((a) => { if (a.hash === '#' + p) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    bar(); scrollTo(0, y);
  }

  PL.load();
  addEventListener('hashchange', () => { if (dlg.open) dlg.close(); render(); scrollTo(0, 0); });
  $('backup').addEventListener('click', backup);
  $('check').addEventListener('click', () => check());
  $('toast-undo').addEventListener('click', undo);
  addEventListener('keydown', (e) => {
    if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
    const k = e.key.toLowerCase(), typing = /^(input|select|textarea)$/i.test(e.target.tagName);
    if (k === 's') { e.preventDefault(); backup(); }
    if (k === 'z' && !typing && !dlg.open) { e.preventDefault(); if (e.shiftKey) { if (PL.redo()) { render(); toast('Redone.'); } } else undo(); }
  });
  /* The same list open in another tab. */
  addEventListener('storage', (e) => { if (e.key === PL.KEYS.data && !busy) { PL.load(); if (!dlg.open) render(); } });
  render();
  if (PL.data.auto && PL.data.series.length && PL.data.checked !== PL.today() && navigator.onLine !== false) check(true);
})();
