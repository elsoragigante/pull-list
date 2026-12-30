/* Where releases come from. Only the title being looked up is sent (and your key, to the site it belongs to).
   Wikipedia   manga volumes with English dates, and which chapters are in each. No key.
   Open Library books of any kind, with dates and covers. No key, and it has gaps.
   Comic Vine  comic issues and books, with in-store dates and covers. Needs your free key.
   AniList     manga titles and series covers. No key. */
(function () {
  'use strict';
  const PL = window.PL;

  /* ---------- Asking politely ---------- */
  const last = {}, down = {}, sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
  async function turn(site, gap) { const at = Math.max(Date.now(), (last[site] || 0) + gap); last[site] = at; await sleep(at - Date.now()); }
  async function ask(site, url, opts, tries = 3) {
    /* A site that just failed is left alone for a minute, so the rest of a check does not wait for it again. */
    if (down[site] > Date.now()) throw new Error(`${site} is not answering. It may be busy, so try again in a few minutes.`);
    await turn(site, 1000);
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 25000);
    let r;
    try { r = await fetch(url, Object.assign({ signal: stop.signal, credentials: 'omit', referrerPolicy: 'no-referrer' }, opts)); }
    catch {
      if (navigator.onLine === false) throw new Error('You are offline.');
      /* When Wikipedia is busy its answer looks to a browser like no answer at all, so wait and ask again. */
      if (tries > 1) { const wait = tries === 3 ? 6 : PL.busyWait || 40; PL.onwait?.(site, wait); await sleep(wait * 1000); return ask(site, url, opts, tries - 1); }
      down[site] = Date.now() + 60000; throw new Error(`${site} is not answering. It may be busy, so try again in a few minutes.`);
    }
    finally { clearTimeout(t); }
    if ((r.status === 429 || r.status === 503) && tries > 1) {
      const wait = Math.min(60, Math.max(3, Number(r.headers.get('Retry-After')) || 8));
      PL.onwait?.(site, wait); await sleep(wait * 1000 + 300);
      return ask(site, url, opts, tries - 1);
    }
    if (!r.ok) throw new Error(r.status === 429 ? `${site} is busy. Try again in a few minutes.` : `${site} answered with an error (${r.status}).`);
    try { return await r.json(); } catch { throw new Error(`${site} sent something unreadable.`); }
  }
  const query = (o) => new URLSearchParams(o).toString();
  const isbn = (s) => (String(s || '').replace(/[-\s]/g, '').match(/97[89]\d{10}|\b\d{9}[\dX]\b/) || [''])[0];

  /* ---------- Wikipedia ---------- */
  /* Cuts notes and comments out of wiki text. */
  const bare = (t) => t.replace(/<!--[\s\S]*?-->/g, '').replace(/<ref\b[^>]*\/>/gi, '').replace(/<ref\b[\s\S]*?<\/ref>/gi, '');
  /* The end of the {{template}} that starts at `at`. */
  function endOf(t, at) { let deep = 0; for (let i = at; i < t.length - 1; i++) { const two = t.substr(i, 2); if (two === '{{') { deep++; i++; } else if (two === '}}') { deep--; i++; if (!deep) return i + 1; } } return t.length; }
  /* The | parts of a template, leaving nested templates, links and tables whole. */
  function parts(t) {
    const out = []; let deep = 0, from = 0;
    for (let i = 0; i < t.length; i++) {
      const two = t.substr(i, 2);
      if (two === '{{' || two === '[[') { deep++; i++; } else if (two === '}}' || two === ']]') { deep--; i++; } else if (t[i] === '|' && !deep) { out.push(t.slice(from, i)); from = i + 1; }
    }
    out.push(t.slice(from)); return out;
  }
  const templates = (t, name) => { const re = new RegExp('\\{\\{\\s*' + name + '\\s*(?=[|}\\n])', 'gi'), out = []; let m; while ((m = re.exec(t))) { const end = endOf(t, m.index); out.push({ at: m.index, end, body: t.slice(m.index + 2, end - 2) }); re.lastIndex = end; } return out; };
  const fields = (body) => { const f = {}; for (const p of parts(body).slice(1)) { const i = p.indexOf('='); if (i > 0) f[p.slice(0, i).trim().toLowerCase()] = p.slice(i + 1).trim(); } return f; };
  /* The chapter numbers named in a list, in any of the ways Wikipedia writes them. */
  function chapters(t) {
    const out = [];
    let rest = t;
    for (const l of templates(t, 'numbered list')) {
      const args = parts(l.body).slice(1);
      const named = (a) => /^\s*[a-z_ -]+\d*\s*=/i.test(a);
      const start = args.map((a) => a.match(/^\s*start\s*=\s*(\d+)/i)).find(Boolean);
      if (!start) continue;
      args.filter((a) => !named(a) && a.trim()).forEach((_, i) => out.push(+start[1] + i));
      rest = rest.replace(t.slice(l.at, l.end), '\n');
    }
    for (const line of rest.split('\n')) {
      if (/^\W*(short|extra|special|side|bonus|one-?shot|omake|volume|vol)\b/i.test(line)) continue;
      const m = line.match(/^\s*(?:[*#:|]+|<li[^>]*>)?\s*(?:\{\{unbulleted list\|)?\s*(?:[A-Za-z]+\.?\s*:?\s*)?#?(\d{1,4}(?:\.\d)?)(?:\s*(?:[\u2013\u2014-]|&ndash;|to)\s*(\d{1,4}))?\s*(?=[.:,;)\u2013"']|\{\{|$)/);
      if (!m) continue;
      const a = +m[1], b = m[2] ? +m[2] : a;
      if (b < a || b - a > 60) continue;
      for (let n = a; n <= b; n++) out.push(n);
    }
    return PL.sortNums(out);
  }
  /* A page can hold several lists, one after another: the series, a spin-off, a deluxe edition. */
  PL.readWiki = (wikitext) => {
    const t = bare(wikitext), lists = [];
    let list = null;
    const vols = templates(t, 'graphic novel list');
    vols.forEach((v, i) => {
      const f = fields(v.body), n = parseFloat(String(f.volumenumber || '').replace(/[^\d.].*$/, ''));
      if (!isFinite(n)) return;
      const heads = [...t.slice(0, v.at).matchAll(/^==+\s*(.*?)\s*==+\s*$/gm)], head = heads.length ? heads[heads.length - 1][1].replace(/'{2,}|\[\[|\]\]|\{\{[^}]*\}\}/g, '') : '';
      if (!list || n <= list.lastN) { list = { name: head, books: [], singles: new Set(), from: v.at, to: 0, lastN: 0 }; lists.push(list); }
      list.lastN = n; list.to = v.end;
      const text = Object.keys(f).filter((k) => k.startsWith('chapterlist')).map((k) => f[k]).join('\n'), ch = chapters(text);
      const book = { n, date: PL.readDate(f.licensedreldate), isbn: isbn(f.licensedisbn), original: PL.readDate(f.originalreldate || f.reldate) };
      if (ch.length) { book.from = ch[0]; book.to = ch[ch.length - 1]; ch.forEach((x) => list.singles.add(x)); }
      list.books.push(book);
      const next = vols[i + 1] ? vols[i + 1].at : t.length;
      /* "Chapters not yet in tankobon format", after the last volume of this list. */
      const between = t.slice(v.end, next), h = between.match(/^==+[^=\n]*chapters?\b[^=\n]*\b(?:not|yet|un\w+)\b[^=\n]*==+\s*$/im);
      if (h) { const after = between.slice(h.index + h[0].length); chapters(after.split(/^==/m)[0]).forEach((x) => list.singles.add(x)); }
    });
    const used = {};
    for (const l of lists) { used[l.name] = (used[l.name] || 0) + 1; if (used[l.name] > 1) l.name += ` (list ${used[l.name]})`; }
    return lists.map((l) => ({ name: l.name, english: l.books.some((b) => b.date), singles: PL.sortNums([...l.singles]).map((n) => ({ n, out: 1 })),
      books: l.books.map((b) => { const o = { n: b.n, date: b.date, isbn: b.isbn, from: b.from, to: b.to }; if (!b.date) delete o.date; if (b.from == null) { delete o.from; delete o.to; } return o; }) }));
  };
  async function pages(titles, byName) {
    const d = await ask('Wikipedia', 'https://en.wikipedia.org/w/api.php?' + query({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', redirects: 1, format: 'json', formatversion: 2, origin: '*', titles: titles.slice(0, 20).join('|') }));
    const got = ((d.query || {}).pages || []).filter((p) => !p.missing && p.revisions).map((p) => ({ title: p.title, text: p.revisions[0].slots.main.content }));
    return byName ? new Map(got.map((p) => [p.title, p])) : got;
  }
  /* A long series is split over several pages. */
  async function whole(page) {
    if (templates(page.text, 'graphic novel list').length > 2) return PL.readWiki(page.text);
    const more = [...new Set([...page.text.matchAll(/(?:\[\[|\{\{:)(List of [^|\]}#]*chapters[^|\]}#]*)/gi)].map((m) => m[1].trim()))].filter((t) => t !== page.title);
    if (!more.length) return PL.readWiki(page.text);
    const got = await pages(more), order = more.map((t) => got.find((g) => g.title === t)).filter(Boolean), out = [];
    for (const g of order) for (const l of PL.readWiki(g.text)) {
      const prev = out[out.length - 1];
      if (prev && l.books[0].n === prev.books[prev.books.length - 1].n + 1) { prev.books.push(...l.books); prev.singles.push(...l.singles); prev.english = prev.english || l.english; } else out.push(l);
    }
    return out;
  }
  /* A check asks for ten pages at a time, to go easy on Wikipedia. */
  let ready = new Map();
  const pick = (lists, name) => (name && lists.find((l) => l.name === name)) || lists[0];
  const wiki = {
    async prepare(refs) { ready = new Map(); const all = [...new Set(refs)]; for (let i = 0; i < all.length; i += 10) { const want = all.slice(i, i + 10), d = await pages(want, true); want.forEach((t) => { if (d.has(t)) ready.set(t, d.get(t)); }); } },
    /* The release list for a manga, by any of its titles: { ref, lists } or null. */
    async find(titles) {
      const names = [...new Set(titles.filter(Boolean).map((t) => t.trim()))].slice(0, 4);
      const tries = names.flatMap((t) => [`List of ${t} chapters`, `List of ${t.replace(/ x /gi, ' \u00d7 ')} chapters`, `${t} (manga)`, t]);
      let got = await pages([...new Set(tries)]), best = null;
      const look = async (list) => { for (const p of list.sort((a, b) => /^Lists? of/.test(b.title) - /^Lists? of/.test(a.title))) { const lists = await whole(p); if (lists.length && lists[0].books.length > (best ? best.lists[0].books.length : 0)) { best = { ref: p.title, lists }; if (/^Lists? of/.test(p.title)) return; } } };
      await look(got);
      if (!best) {
        const d = await ask('Wikipedia', 'https://en.wikipedia.org/w/api.php?' + query({ action: 'query', list: 'search', srsearch: `intitle:"${names[0].replace(/"/g, '')}" chapters manga`, srlimit: 5, format: 'json', formatversion: 2, origin: '*' }));
        const near = ((d.query || {}).search || []).map((x) => x.title).filter((t) => names.some((n) => PL.key(t).includes(PL.key(n))));
        if (near.length) { got = await pages(near); await look(got); }
      }
      return best;
    },
    async check(src) {
      const p = ready.get(src.ref) || (await pages([src.ref]))[0]; if (!p) throw new Error('Its Wikipedia page is gone.');
      const lists = await whole(p); if (!lists.length) throw new Error('Its Wikipedia page has no release list any more.');
      const l = pick(lists, src.list); return { books: l.books, singles: l.singles };
    }
  };

  /* ---------- Open Library ---------- */
  const OL = 'https://openlibrary.org/search.json?';
  const GOOD = /viz|kodansha|yen press|seven seas|dark horse|tokyopop|vertical|titan|square enix|denpa|udon|dc comics|\bdc\b|marvel|image|idw|boom|dynamite|valiant|rebellion|2000 ?ad|vault|oni press|fantagraphics|archie|skybound|abrams|penguin|random house|simon/i;
  const VOL = /^(.*?\S)[\s,:;(\u2013-]*(?:\b(?:vol(?:ume)?|book|bk|tome)\b\.?|#)\s*\(?(\d{1,3})\)?(?:\s*[:(,\u2013-].*)?$/i, PLAIN = /^(.*?[a-z)]!?)[\s,]+(\d{1,3})$/i;
  const split = (title) => { const t = String(title || '').replace(/\s+/g, ' ').trim(), m = t.match(VOL) || t.match(PLAIN); return m ? { name: m[1].replace(/[\s,:;(\u2013-]+$/, ''), n: +m[2] } : null; };
  async function editions(title) {
    const d = await ask('Open Library', OL + query({ q: title, limit: 100, fields: 'key,title,cover_i,publisher,publish_date,first_publish_year,isbn,subject' }));
    const sets = new Map(), want = PL.key(title).split(' ');
    for (const b of d.docs || []) {
      const v = split(b.title); if (!v || !v.n) continue;
      const k = PL.key(v.name); if (!want.every((w) => k.split(' ').includes(w))) continue;
      const s = sets.get(k) || { name: v.name, books: new Map(), good: 0 }; sets.set(k, s);
      const good = (b.publisher || []).some((p) => GOOD.test(p)); if (good) s.good++;
      const full = (b.publish_date || []).map(PL.readDate).filter((x) => x.length === 10).sort();
      const book = { n: v.n, date: full[0] || (b.first_publish_year ? String(b.first_publish_year) : ''), img: b.cover_i > 0 ? `https://covers.openlibrary.org/b/id/${b.cover_i}-M.jpg` : '', good };
      if (!book.date) book.out = 1;
      const old = s.books.get(v.n);
      if (!old || (good && !old.good) || (good === old.good && !old.img && book.img)) s.books.set(v.n, book);
    }
    return [...sets.values()].map((s) => ({ name: s.name, good: s.good, books: [...s.books.values()].sort((a, b) => a.n - b.n) }));
  }
  /* Open Library misses volumes. When 1, 2 and 5 are there, 3 and 4 must exist too. */
  const fill = (books) => { const have = new Map(books.map((b) => [b.n, b])), top = Math.max(0, ...have.keys()); for (let n = 1; n < top; n++) if (!have.has(n)) have.set(n, { n, out: 1 }); return [...have.values()].sort((a, b) => a.n - b.n); };
  const openlibrary = {
    async search(text, kind) {
      return (await editions(text)).filter((s) => s.books.length > 1 || s.good).sort((a, b) => b.good - a.good || b.books.length - a.books.length).slice(0, 8).map((s) => {
        const books = fill(s.books), top = books[books.length - 1].n;
        return { title: s.name, kind, about: `${top} ${top === 1 ? 'book' : 'books'}, Open Library`, cover: (s.books.find((b) => b.img) || {}).img || '', src: { type: 'openlibrary', ref: s.name, name: s.name }, gives: 'books', books };
      });
    },
    async check(src) {
      const s = (await editions(src.ref)).find((x) => PL.key(x.name) === PL.key(src.ref));
      if (!s) throw new Error('Open Library did not find it this time.');
      return { books: fill(s.books) };
    }
  };

  /* ---------- Comic Vine ----------
     It only answers a page like this one with a script. That script runs in a sealed frame, where it can reach
     neither this page nor your data, and only its answer comes back. */
  async function vine(path, params) {
    const key = PL.private.comicvine.trim(); if (!key) throw new Error('Add your Comic Vine key in Settings first.');
    await turn('Comic Vine', 1200);
    const url = `https://comicvine.gamespot.com/api/${path}/?` + query(Object.assign({ api_key: key, format: 'jsonp', json_callback: 'answer' }, params));
    const id = PL.uid(), frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts'); frame.hidden = true; frame.setAttribute('aria-hidden', 'true');
    const safe = JSON.stringify(url).replace(/</g, '\\u003c');
    frame.srcdoc = `<!DOCTYPE html><meta name="referrer" content="no-referrer"><script>const send=(o)=>parent.postMessage(Object.assign({id:${JSON.stringify(id)}},o),'*');window.answer=(d)=>send({data:JSON.stringify(d)});const s=document.createElement('script');s.src=${safe};s.onerror=()=>send({failed:1});s.onload=()=>setTimeout(()=>send({failed:1}),500);document.head.append(s);<\/script>`;
    const d = await new Promise((ok, no) => {
      const done = (f, v) => { clearTimeout(t); removeEventListener('message', hear); frame.remove(); f(v); };
      const hear = (e) => { if (e.source !== frame.contentWindow || !e.data || e.data.id !== id) return; if (e.data.data) { try { done(ok, JSON.parse(e.data.data)); } catch { done(no, new Error('Comic Vine sent something unreadable.')); } } else done(no, new Error('Comic Vine did not answer. Check your key in Settings, or try again in an hour if you have looked up a lot.')); };
      const t = setTimeout(() => done(no, new Error('Comic Vine took too long to answer.')), 30000);
      addEventListener('message', hear); document.body.append(frame);
    });
    if (d.status_code !== 1) throw new Error(d.status_code === 100 ? 'Comic Vine did not accept your key. Check it in Settings.' : d.status_code === 107 ? 'Comic Vine has had enough requests for now. Try again in an hour.' : `Comic Vine said: ${String(d.error || 'something went wrong').slice(0, 120)}`);
    return d;
  }
  const picture = (i) => i && !/blank|no_image|image_not/i.test(i.original_url || '') ? String(i.small_url || i.medium_url || '').replace(/^http:/, 'https:') : '';
  const comicvine = {
    ready: () => !!PL.private.comicvine.trim(),
    async search(text, kind) {
      const d = await vine('search', { query: text, resources: 'volume', limit: 10, field_list: 'id,name,start_year,publisher,count_of_issues,image' });
      return (Array.isArray(d.results) ? d.results : []).map((v) => ({ title: v.name + (v.start_year ? ` (${v.start_year})` : ''), kind, cover: picture(v.image), gives: kind === 'manga' ? 'books' : 'singles', either: true,
        about: [`${v.count_of_issues} ${v.count_of_issues === 1 ? 'issue' : 'issues or books'}`, (v.publisher || {}).name, 'Comic Vine'].filter(Boolean).join(', '), src: { type: 'comicvine', ref: String(v.id), name: v.name + (v.start_year ? ` (${v.start_year})` : '') } }));
    },
    async check(src, type) {
      const out = [];
      for (let offset = 0, total = 1; offset < total && offset < 2000; offset += 100) {
        const d = await vine('issues', { filter: `volume:${Number(src.ref)}`, sort: 'cover_date:asc', limit: 100, offset, field_list: 'id,issue_number,store_date,cover_date,image' });
        total = Number(d.number_of_total_results) || 0;
        for (const i of Array.isArray(d.results) ? d.results : []) {
          const m = String(i.issue_number || '').trim().match(/^-?\d+(\.\d+)?/); if (!m) continue;
          const it = { n: +m[0], date: PL.readDate(i.store_date || i.cover_date), img: picture(i.image) }; if (!it.date) it.out = 1; out.push(it);
        }
      }
      if (!out.length) throw new Error('Comic Vine lists nothing for it.');
      return { [type]: out };
    }
  };

  /* ---------- AniList ---------- */
  const anilist = {
    async search(text) {
      const d = await ask('AniList', 'https://graphql.anilist.co', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ query: 'query($s:String){Page(perPage:8){media(search:$s,type:MANGA,format_not:NOVEL,isAdult:false){title{romaji english} synonyms status startDate{year} coverImage{large}}}}', variables: { s: text } }) });
      return (((d.data || {}).Page || {}).media || []).map((m) => { const t = m.title.english || m.title.romaji; return { title: t, kind: 'manga', titles: [m.title.english, m.title.romaji, ...(m.synonyms || []).filter((x) => /^[\x20-\x7e]+$/.test(x))], about: [(m.startDate || {}).year, m.status === 'FINISHED' ? 'finished' : m.status === 'RELEASING' ? 'still running' : '', m.title.romaji !== t ? m.title.romaji : ''].filter(Boolean).join(', '), cover: (m.coverImage || {}).large || '', finished: m.status === 'FINISHED', gives: 'wiki' }; });
    }
  };

  PL.sources = { wiki, openlibrary, comicvine, anilist };
  PL.sourceName = { wiki: 'Wikipedia', openlibrary: 'Open Library', comicvine: 'Comic Vine' };

  /* Asks for fresh lists for one series: { books, singles }. */
  PL.checkSeries = async (s) => {
    const out = {}, done = {};
    for (const t of PL.TYPES) {
      const src = s.src[t]; if (!src || (s.format !== 'mixed' && s.format !== t && src.type !== 'wiki')) continue;
      const k = src.type + src.ref + src.list;
      const got = done[k] || (done[k] = await PL.sources[src.type].check(src, t));
      if (got[t]) out[t] = got[t];
    }
    return out;
  };

  /* ---------- Komga ---------- */
  PL.komga = {
    ready: () => !!(PL.private.komgaUrl && PL.private.komgaKey),
    async read() {
      const base = PL.private.komgaUrl.trim().replace(/\/+$/, ''), h = { 'X-API-Key': PL.private.komgaKey.trim(), Accept: 'application/json' };
      if (location.protocol === 'https:' && /^http:/i.test(base)) throw new Error('A page on the web (https) may not read a Komga at an http address. Open the app from its folder on your computer instead.');
      const go = async (page) => {
        const stop = new AbortController(), t = setTimeout(() => stop.abort(), 20000);
        try { return await fetch(`${base}/api/v1/books/list?size=1000&page=${page}`, { method: 'POST', body: '{}', headers: { ...h, 'Content-Type': 'application/json' }, credentials: 'omit', signal: stop.signal }); }
        catch { throw new Error('Komga could not be reached. Either it is off or you are away from home, or it does not allow this app yet (see the steps in Settings).'); }
        finally { clearTimeout(t); }
      };
      const all = [];
      for (let page = 0, last = false; !last && page < 100; page++) {
        const r = await go(page);
        if (r.status === 401 || r.status === 403) throw new Error('Komga did not accept the API key. Check it in Settings.');
        if (!r.ok) throw new Error(`Komga answered with an error (${r.status}).`);
        const d = await r.json(); all.push(...(d.content || [])); last = d.last !== false;
      }
      return PL.readLibrary(all);
    },
    /* A file saved from Komga, for when the app cannot read it directly. */
    fromFile(text) { let d; try { d = JSON.parse(text); } catch { d = null; } const list = Array.isArray(d) ? d : d && d.content; if (!Array.isArray(list) || !list.some((b) => b && b.seriesId)) throw new Error('That is not a list of books from Komga.'); return PL.readLibrary(list); }
  };
})();
