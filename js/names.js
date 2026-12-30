/* Titles, numbers and dates. Nothing here touches the page, the network or saved data. */
(function () {
  'use strict';
  const PL = window.PL = window.PL || {};

  /* ---------- Dates: "YYYY", "YYYY-MM" or "YYYY-MM-DD", kept as text so time zones never move one ---------- */
  const pad = (n) => String(n).padStart(2, '0');
  PL.today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  /* Finds the first date written in a text, or ''. */
  PL.readDate = (text) => {
    const t = String(text || '');
    let m = t.match(/\b(\d{4})-(\d\d)-(\d\d)\b/);
    if (m) return +m[2] ? (+m[3] ? m[0] : m[0].slice(0, 7)) : m[1];
    m = t.match(/\b([A-Z][a-z]{2,8})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/) || null;
    let month = m && MONTHS.findIndex((x) => x.startsWith(m[1].toLowerCase()));
    if (m && month >= 0) return `${m[3]}-${pad(month + 1)}-${pad(m[2])}`;
    m = t.match(/\b(\d{1,2})\s+([A-Z][a-z]{2,8})\.?,?\s+(\d{4})\b/);
    month = m && MONTHS.findIndex((x) => x.startsWith(m[2].toLowerCase()));
    if (m && month >= 0) return `${m[3]}-${pad(month + 1)}-${pad(m[1])}`;
    m = t.match(/\b([A-Z][a-z]{2,8})\.?,?\s+(\d{4})\b/);
    month = m && MONTHS.findIndex((x) => x.startsWith(m[1].toLowerCase()));
    if (m && month >= 0) return `${m[2]}-${pad(month + 1)}`;
    m = t.match(/\b(1[89]\d\d|20\d\d)\b/);
    return m ? m[1] : '';
  };
  /* A date with no day counts as out once its month or year has begun. */
  PL.isOut = (date) => !!date && date <= PL.today().slice(0, date.length);
  PL.sayDate = (date) => {
    if (!date) return '';
    const [y, m, d] = date.split('-').map(Number);
    if (!m) return String(y);
    const near = Math.abs(new Date(y, m - 1, d || 1) - new Date()) < 180 * 864e5;
    return new Date(y, m - 1, d || 1).toLocaleDateString('en-US', Object.assign({ month: 'long' }, d ? { day: 'numeric' } : {}, near && d ? {} : { year: 'numeric' }));
  };

  /* ---------- Titles ---------- */
  PL.key = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['\u2019]/g, '').replace(/&/g, ' and ').replace(/\u00d7/g, 'x').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/^(the|a|an) (?=.)/, '');
  /* "Ghost Rider - Vol. 2 (1990-1998)" is the series "Ghost Rider", second run. */
  PL.bareTitle = (s) => String(s || '').replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/[\s,:-]+vol(?:ume)?\.?\s*\d+\s*$/i, '').replace(/\s+/g, ' ').trim();
  PL.titleYear = (s) => { const m = String(s || '').match(/\((\d{4})/); return m ? +m[1] : 0; };

  /* ---------- Numbers ---------- */
  PL.sortNums = (list) => [...new Set(list)].sort((a, b) => a - b);
  /* Splits numbers into runs. A run may step over nothing but fractions, so 5, 5.1, 6 is one run. */
  PL.runs = (list) => {
    const out = [];
    for (const n of PL.sortNums(list)) { const r = out[out.length - 1]; if (r && n - r[r.length - 1] <= 1) r.push(n); else out.push([n]); }
    return out;
  };
  PL.sayRuns = (list) => PL.runs(list).map((r) => r.length === 1 ? `${r[0]}` : r.length === 2 ? `${r[0]}, ${r[1]}` : `${r[0]}\u2013${r[r.length - 1]}`).join(', ');
  /* "1-5, 7" to [1, 2, 3, 4, 5, 7]. */
  PL.readNums = (text) => {
    const out = [];
    for (const part of String(text).split(/[,;\s]+(?![-\u2013]\s)/)) {
      const m = part.match(/^#?(\d+(?:\.\d+)?)(?:\s*[-\u2013]\s*(\d+))?$/);
      if (!m) continue;
      const a = +m[1], b = m[2] ? Math.min(+m[2], a + 2000) : a;
      for (let n = a; n <= b; n++) out.push(n);
    }
    return PL.sortNums(out);
  };

  /* ---------- What a Komga file is ----------
     Komga's own number is often just the place in the folder, so this reads the file name.
     Gives { type: 'books' | 'singles', n } or null for annuals, specials and names with no number. */
  const words = (s) => PL.bareTitle(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  PL.readFile = (name, series) => {
    let t = String(name || '').replace(/\.(cbz|cbr|cb7|zip|rar|pdf|epub)$/i, '').replace(/\([^)]*\)|\[[^\]]*\]|\{[^}]*\}/g, ' ').replace(/_/g, ' ');
    const w = words(series);
    if (w.length) t = t.replace(new RegExp('(^|[^\\p{L}\\p{N}])' + w.join('[^\\p{L}\\p{N}]+') + '(?![\\p{L}\\p{N}])[!?.]*', 'iu'), '$1 ');
    t = t.replace(/\s+/g, ' ').trim();
    if (/\b(annual|special|returns|one-?shot|extra|artbook|guidebook|preview|fcbd)\b/i.test(t)) return null;
    const N = '(-?\\d+(?:\\.\\d+)?)';
    /* "v1 05.1" is issue 5.1 of the first run, not volume 1. */
    let m = t.match(new RegExp('\\bv(?:ol(?:ume)?)?\\.?\\s*\\d+\\s+(?:#|no\\.?\\s*|issue\\s*)?' + N + '(?![\\d.]*\\w)', 'i'));
    if (m) return { type: 'singles', n: Math.abs(+m[1]) === +m[1] ? +m[1] : +m[1] };
    m = t.match(/\b(?:c|ch|chap|chapter|issue|no)\.?\s*#?(\d+(?:\.\d+)?)\b/i) || t.match(/#\s*(-?\d+(?:\.\d+)?)/);
    if (m && !/\b(?:v|vol|volume|tpb|book|bk|hc|omnibus)\.?\s*\d/i.test(t)) return { type: 'singles', n: +m[1] };
    m = t.match(/\b(?:v|vol|volume|tpb|book|bk|hc|omnibus)\.?\s*#?(\d+(?:\.\d+)?)\b/i);
    if (m) return { type: 'books', n: +m[1] };
    m = t.match(/(^|\s)(-?)(\d+(?:\.\d+)?)(?=$|[\s,:-])/);
    return m ? { type: 'singles', n: m[2] ? -m[3] : +m[3] } : null;
  };
  /* Komga's books, gathered by series: [{ id, name, books: [n], singles: [n], other }]. */
  PL.readLibrary = (books) => {
    const by = new Map();
    for (const b of books) {
      if (!b || !b.seriesId || b.deleted) continue;
      const s = by.get(b.seriesId) || { id: String(b.seriesId), name: String(b.seriesTitle || ''), books: [], singles: [], other: 0 };
      by.set(b.seriesId, s);
      const f = PL.readFile(b.name, b.seriesTitle);
      if (f) s[f.type].push(f.n); else s.other++;
    }
    return [...by.values()].map((s) => ({ ...s, books: PL.sortNums(s.books), singles: PL.sortNums(s.singles) })).sort((a, b) => PL.key(a.name) < PL.key(b.name) ? -1 : 1);
  };
})();
