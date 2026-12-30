/* The data: loading, saving, undo, backups, and working out what is still to get. Nothing here touches the page. */
(function () {
  'use strict';
  const PL = window.PL;
  const APP = 'pull-list', VERSION = 1;
  const K = PL.KEYS = { data: APP + '.data', meta: APP + '.meta', library: APP + '.library', private: APP + '.private', unread: APP + '.data.unread' };
  const TYPES = PL.TYPES = ['books', 'singles'];

  /* ---------- Checking data from this browser or a backup ---------- */
  const text = (v, n = 300) => typeof v === 'string' ? v.slice(0, n) : typeof v === 'number' ? String(v) : '';
  const num = (v) => typeof v === 'number' && isFinite(v) && Math.abs(v) < 1e5;
  const nums = (v) => PL.sortNums((Array.isArray(v) ? v : []).filter(num));
  const web = (v) => { try { return new URL(v).protocol === 'https:' ? String(v).slice(0, 600) : ''; } catch { return ''; } };
  const date = (v) => typeof v === 'string' && /^\d{4}(-\d\d(-\d\d)?)?$/.test(v) ? v : '';
  const pair = (v, f) => ({ books: f(v?.books), singles: f(v?.singles) });
  PL.cleanItem = (r) => {
    if (!r || !num(r.n)) return null;
    const o = { n: r.n };
    if (date(r.date)) o.date = r.date;
    if (web(r.img)) o.img = web(r.img);
    if (/^[\dX]{10,13}$/.test(r.isbn || '')) o.isbn = r.isbn;
    if (num(r.from) && num(r.to) && r.to >= r.from) { o.from = r.from; o.to = r.to; }
    if (r.out) o.out = 1;          /* out, though no date is known */
    if (r.seen) o.seen = 1;        /* was already out at an earlier check */
    if (r.mine) o.mine = 1;        /* added by hand */
    return o;
  };
  const items = (v) => [...new Map((Array.isArray(v) ? v : []).map(PL.cleanItem).filter(Boolean).map((i) => [i.n, i])).values()].sort((a, b) => a.n - b.n);
  const SOURCES = ['wiki', 'openlibrary', 'comicvine'];
  const source = (v) => v && SOURCES.includes(v.type) ? { type: v.type, ref: text(v.ref, 300), list: text(v.list, 200), name: text(v.name) } : null;
  PL.cleanSeries = (r) => {
    if (!r || !text(r.title).trim()) return null;
    return {
      id: text(r.id, 40) || PL.uid(), title: text(r.title).trim(), kind: r.kind === 'comic' ? 'comic' : 'manga',
      format: ['books', 'singles', 'mixed'].includes(r.format) ? r.format : 'books', following: r.following !== false, finished: !!r.finished,
      cover: web(r.cover), src: { books: source(r.src?.books), singles: source(r.src?.singles) }, komga: text(r.komga, 60),
      start: { books: num(r.start?.books) ? r.start.books : 1, singles: num(r.start?.singles) ? r.start.singles : 1 },
      books: items(r.books), singles: items(r.singles), have: pair(r.have, nums), skip: pair(r.skip, nums),
      keep: nums(r.keep),          /* books not wanted, because the chapters in them are here */
      swap: nums(r.swap)           /* books wanted even so */
    };
  };
  function check(raw) {
    if (!raw || raw.app !== APP || !Array.isArray(raw.series)) throw new Error('That file is not a backup from this app.');
    if (!(raw.version <= VERSION)) throw new Error('That backup is from a newer version of this app.');
    const seen = new Set(), series = raw.series.map(PL.cleanSeries).filter((s) => s && !seen.has(s.id) && seen.add(s.id));
    const news = (Array.isArray(raw.news) ? raw.news : []).filter((x) => x && seen.has(x.s) && TYPES.includes(x.t) && num(x.n)).map((x) => ({ s: x.s, t: x.t, n: x.n }));
    return { data: { app: APP, version: VERSION, auto: raw.auto !== false, since: date(raw.since), checked: date(raw.checked), news, series }, skipped: raw.series.length - series.length };
  }
  const blank = () => ({ app: APP, version: VERSION, auto: true, since: '', checked: '', news: [], series: [] });
  PL.uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  /* ---------- Loading and saving ---------- */
  PL.data = blank(); PL.meta = {}; PL.library = null; PL.private = { comicvine: '', komgaUrl: '', komgaKey: '' }; PL.problem = '';
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { PL.problem = 'This browser could not save your last change. Back up now so you do not lose it.'; return false; } };
  let past = [], future = [];
  PL.load = () => {
    past = []; future = []; PL.problem = ''; PL.data = blank();
    let raw = null;
    try { raw = localStorage.getItem(K.data); } catch { PL.problem = 'This browser is not letting the app save. Private windows can cause that.'; }
    PL.meta = read(K.meta) || {};
    PL.library = read(K.library); if (!PL.library || !Array.isArray(PL.library.series)) PL.library = null;
    PL.private = Object.assign({ comicvine: '', komgaUrl: '', komgaKey: '' }, read(K.private));
    if (!raw) return;
    try {
      const { data, skipped } = check(JSON.parse(raw));
      PL.data = data;
      if (skipped) throw new Error('skipped');
    } catch {
      /* Keep what could not be read, so that saving over it loses nothing. */
      try { localStorage.setItem(K.unread, raw); } catch { /* nothing more to do */ }
      PL.problem = 'Some saved data could not be read. Restore your last backup in Settings.';
    }
  };
  const save = () => { PL.meta.changedAt = Date.now(); put(K.meta, PL.meta); return put(K.data, PL.data); };
  PL.savePrivate = (change) => { Object.assign(PL.private, change); return put(K.private, PL.private); };
  PL.saveLibrary = (series) => { PL.library = { at: PL.today(), series }; return put(K.library, PL.library); };
  const snap = () => JSON.stringify(PL.data);
  /* Every change you make goes through here, so it can be undone. */
  PL.change = (fn) => { past.push(snap()); if (past.length > 40) past.shift(); future = []; fn(PL.data); return save(); };
  /* What a check brings in is not undone, and it starts the undo list over, so that undoing cannot bring back an old list. */
  PL.changeQuietly = (fn) => { fn(PL.data); past = []; future = []; return save(); };
  PL.canUndo = () => past.length > 0;
  PL.undo = () => { if (!past.length) return false; future.push(snap()); PL.data = JSON.parse(past.pop()); save(); return true; };
  PL.redo = () => { if (!future.length) return false; past.push(snap()); PL.data = JSON.parse(future.pop()); save(); return true; };
  PL.series = (id) => PL.data.series.find((s) => s.id === id);

  /* ---------- What is still to get ---------- */
  PL.itemOut = (i) => !!i.out || PL.isOut(i.date);
  const inBook = (b, n) => b.from != null && n >= b.from && n <= b.to;
  /* books and singles: numbers to get. offer: books that only repeat chapters or issues you already have. */
  PL.toGet = (s) => {
    const out = { books: [], singles: [], offer: [] };
    if (!s.following) return out;
    const haveB = new Set(s.have.books), haveS = new Set(s.have.singles), skipB = new Set(s.skip.books), skipS = new Set(s.skip.singles);
    const mapped = s.books.some((b) => b.from != null), lastB = Math.max(-Infinity, ...s.have.books);
    if (s.format !== 'singles') for (const b of s.books) {
      if (!PL.itemOut(b) || b.n < s.start.books || haveB.has(b.n) || skipB.has(b.n)) continue;
      if (s.format === 'mixed' && !s.swap.includes(b.n)) {
        if (s.keep.includes(b.n)) continue;
        const inside = b.from != null ? s.singles.filter((x) => inBook(b, x.n)) : [];
        const repeats = b.from != null ? inside.length > 0 && inside.every((x) => haveS.has(x.n)) : !mapped && s.have.singles.length > 0 && b.n > lastB;
        if (repeats) { out.offer.push(b.n); continue; }
      }
      out.books.push(b.n);
    }
    if (s.format !== 'books') {
      /* A chapter is not needed when a book that has it is here, skipped, or already on the list. */
      const covering = s.books.filter((b) => haveB.has(b.n) || (s.format === 'mixed' && (skipB.has(b.n) || out.books.includes(b.n))));
      for (const x of s.singles) if (PL.itemOut(x) && x.n >= s.start.singles && !haveS.has(x.n) && !skipS.has(x.n) && !covering.some((b) => inBook(b, x.n))) out.singles.push(x.n);
    }
    return out;
  };
  PL.isNew = (s, t, n) => PL.data.news.some((x) => x.s === s.id && x.t === t && x.n === n);
  /* What is new and still needed, newest first. */
  PL.news = () => {
    const out = [];
    for (const s of PL.data.series) {
      const need = PL.toGet(s);
      for (const t of TYPES) {
        const list = need[t].filter((n) => PL.isNew(s, t, n));
        for (const run of t === 'singles' ? PL.runs(list) : list.map((n) => [n])) out.push({ s, t, nums: run, date: s[t].find((i) => i.n === run[run.length - 1])?.date || '' });
      }
    }
    return out.sort((a, b) => (b.date || '9') > (a.date || '9') ? 1 : -1);
  };
  /* The next book or issue with a date still to come. */
  PL.next = (s) => TYPES.flatMap((t) => (s.format === 'mixed' || s.format === t) ? s[t].filter((i) => i.date && !PL.itemOut(i)).map((i) => ({ t, ...i })) : []).sort((a, b) => a.date < b.date ? -1 : 1)[0];

  /* ---------- Your changes ---------- */
  PL.mark = (id, t, list, how) => PL.change((d) => {
    const s = d.series.find((x) => x.id === id), other = how === 'have' ? 'skip' : 'have', gone = new Set(list);
    s[how][t] = PL.sortNums([...s[how][t], ...list]); s[other][t] = s[other][t].filter((n) => !gone.has(n));
  });
  PL.unmark = (id, t, list) => PL.change((d) => {
    const s = d.series.find((x) => x.id === id), gone = new Set(list);
    s.have[t] = s.have[t].filter((n) => !gone.has(n)); s.skip[t] = s.skip[t].filter((n) => !gone.has(n));
  });
  PL.edit = (id, fn) => PL.change((d) => fn(d.series.find((x) => x.id === id)));
  PL.addSeries = (raw) => { const s = PL.cleanSeries(raw); for (const t of TYPES) for (const i of s[t]) if (PL.itemOut(i)) i.seen = 1; PL.change((d) => d.series.push(s)); return s; };
  PL.removeSeries = (id) => PL.change((d) => { d.series = d.series.filter((s) => s.id !== id); d.news = d.news.filter((x) => x.s !== id); });

  /* ---------- After a check ---------- */
  /* Puts a fresh list in place of the old one. Keeps what you added by hand and what was already seen. */
  PL.merge = (old, fresh) => {
    const was = new Map(old.map((i) => [i.n, i])), now = new Map(items(fresh).map((i) => [i.n, i]));
    for (const [n, i] of now) if (was.get(n)?.seen) i.seen = 1;
    for (const [n, i] of was) if (i.mine && !now.has(n)) now.set(n, i);
    return [...now.values()].sort((a, b) => a.n - b.n);
  };
  /* results: Map of series id to { books, singles, finished }. Gives back how many new things to get turned up. */
  PL.applyCheck = (results) => {
    let found = 0;
    PL.changeQuietly((d) => {
      const today = PL.today();
      if (d.checked !== today) { d.since = d.checked; d.news = []; d.checked = today; }
      for (const s of d.series) {
        const r = results.get(s.id);
        if (r) for (const t of TYPES) if (r[t] && r[t].length) s[t] = PL.merge(s[t], r[t]);
        const need = PL.toGet(s);
        for (const t of TYPES) for (const i of s[t]) if (PL.itemOut(i) && !i.seen) {
          i.seen = 1;
          if (need[t].includes(i.n)) { d.news.push({ s: s.id, t, n: i.n }); found++; }
        }
      }
    });
    return found;
  };

  /* ---------- Komga ---------- */
  PL.libraryFor = (s) => {
    const all = PL.library?.series || [];
    if (s.komga === 'none') return null;
    if (s.komga) return all.find((x) => x.id === s.komga) || null;
    const k = PL.key(PL.bareTitle(s.title)), same = all.filter((x) => PL.key(PL.bareTitle(x.name)) === k);
    return same.length === 1 ? same[0] : null;
  };
  /* What of a series is in Komga. Plain numbers ("01 - Title") are read as issues, unless you only collect books and nothing else is there. */
  PL.ownedIn = (s, lib) => s.format === 'books' && !lib.books.length ? { books: lib.singles, singles: [] } : { books: lib.books, singles: lib.singles };
  /* Checks off everything Komga has. Gives back what was on the list until now: [{ s, t, nums }]. */
  PL.applyLibrary = () => {
    const done = [];
    PL.changeQuietly((d) => {
      for (const s of d.series) {
        const lib = PL.libraryFor(s); if (!lib) continue;
        const own = PL.ownedIn(s, lib), need = PL.toGet(s);
        for (const t of TYPES) {
          const got = need[t].filter((n) => own[t].includes(n));
          if (got.length) done.push({ s, t, nums: got });
          s.have[t] = PL.sortNums([...s.have[t], ...own[t]]);
          s.skip[t] = s.skip[t].filter((n) => !own[t].includes(n));
        }
      }
    });
    return done;
  };

  /* ---------- Backups and spreadsheets ---------- */
  PL.backupText = () => JSON.stringify({ ...PL.data, savedAt: new Date().toISOString() }, null, 1);
  PL.backedUp = () => { PL.meta.backedUpAt = Date.now(); put(K.meta, PL.meta); };
  PL.backupDue = () => { const { changedAt = 0, backedUpAt = 0 } = PL.meta; return PL.data.series.length > 0 && changedAt > backedUpAt && Date.now() - backedUpAt > 30 * 864e5; };
  PL.restore = (raw) => {
    let r; try { r = JSON.parse(raw); } catch { throw new Error('That file is not a backup from this app.'); }
    const { data, skipped } = check(r);
    PL.problem = '';
    PL.change(() => { PL.data = data; });
    return { count: data.series.length, skipped };
  };
  PL.word = (s, t, many) => t === 'books' ? (s.kind === 'manga' ? 'volume' : 'book') + (many ? 's' : '') : (s.kind === 'manga' ? 'chapter' : 'issue') + (many ? 's' : '');
  const cell = (v) => { let t = String(v ?? ''); if (/^[=+@\t\r]|^-(?!\d)/.test(t)) t = "'" + t; return /[",\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  PL.csv = () => {
    const rows = [['Series', 'Kind', 'Type', 'Number', 'Status', 'Release date', 'Following']];
    for (const s of PL.data.series) {
      const need = PL.toGet(s);
      for (const t of TYPES) {
        const info = new Map(s[t].map((i) => [i.n, i]));
        for (const n of PL.sortNums([...info.keys(), ...s.have[t], ...s.skip[t]])) {
          const i = info.get(n);
          const st = s.have[t].includes(n) ? 'Got' : s.skip[t].includes(n) ? 'Skipped' : need[t].includes(n) ? 'To get' : i && i.date && !PL.itemOut(i) ? 'Coming' : '';
          if (st) rows.push([s.title, s.kind === 'manga' ? 'Manga' : 'Comic', PL.word(s, t), n, st, i?.date || '', s.following ? 'Yes' : 'No']);
        }
      }
    }
    return '\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
  };
})();
