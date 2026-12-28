'use strict';
// The screen. Reading is in read.js and spectra.js, runs in scans.js, comparing in match.js and the drawing in figure.js.
const sources = []; // what is open: { run, range, background, zoom, fragment } or { spectrum }
const shelf = [];   // libraries: { lib, id, on, own }
let source = null, hits = [], compared = 0, chosen = null, message = null, errors = [], mass = null, drawn = null, drawnTotal = null, browsing = false, busy = null, search = '', closed = false; // closed: a file is open, so the browser refuses connections
const ask = { kind: 'ei', by: 'both', lowest: null, precursor: null, tol: 0.02, unit: 'Da', ...recall('ask', {}) };
const fig = { title: '', width: 16, height: 10, font: 9, bw: false, credit: true, ...recall('figure', {}) };

const decimal = (s) => { const v = Kit.number(s); return v !== null && Number.isFinite(v) ? v : null; };
const fixed = (v, d) => v.toLocaleString(lang === 'nl' ? 'nl-NL' : 'en-GB', { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: false });
const plain = (v, d = 4) => (v === null || v === undefined ? '' : String(Number(v.toFixed(d))).replace('.', lang === 'nl' ? ',' : '.'));
const pause = () => new Promise((r) => { setTimeout(r, 20); });

// ---------- libraries on this computer ----------
// Kept in the browser's own database, so that a library has to be added only once.
const Store = {
  db: null,
  async open() { this.db ??= await new Promise((yes, no) => { const r = indexedDB.open(TOOL.id, 1); r.onupgradeneeded = () => r.result.createObjectStore('libraries', { keyPath: 'id' }); r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); }); return this.db; },
  async run(mode, work) { const db = await this.open(); return new Promise((yes, no) => { const tx = db.transaction('libraries', mode), r = work(tx.objectStore('libraries')); tx.oncomplete = () => yes(r.result); tx.onerror = tx.onabort = () => no(tx.error); }); },
};
const active = () => shelf.filter((s) => s.on).map((s) => s.lib);
const known = (id) => LIBRARIES.find((l) => l.id === id);
async function addLibrary(lib, bytes) {
  const { id } = lib.about, old = shelf.findIndex((s) => s.id === id), item = { lib, id, on: true, own: !known(id) };
  if (old >= 0) shelf[old] = item; else shelf.push(item);
  try { await Store.run('readwrite', (s) => s.put({ id, bytes: bytes ?? new Uint8Array(0) })); } catch { errors.push([lib.about.name, 'e_notKept']); }
}
async function loadLibraries() {
  const bytes = Uint8Array.from(atob(BUILT_IN), (c) => c.charCodeAt(0)), off = recall('off', []);
  shelf.push({ lib: await Library.unpack(bytes), id: LIBRARIES[0].id, on: !off.includes(LIBRARIES[0].id), own: false });
  render();
  try {
    for (const r of await Store.run('readonly', (s) => s.getAll())) { const lib = await Library.unpack(r.bytes); shelf.push({ lib, id: r.id, on: !off.includes(r.id), own: !known(r.id) }); }
  } catch { /* no database in this browser, or a broken one: the built-in library still works */ }
  look();
}
async function fetchLibrary(about) {
  busy = about.id; errors = []; render();
  try {
    const r = await fetch(`https://raw.githubusercontent.com/svgbml/${TOOL.id}/program/${about.id}.mslib`, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!r.ok) throw new Error(r.status);
    const bytes = new Uint8Array(await r.arrayBuffer()), hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
    if (hash !== about.sha256) throw new Error('incomplete');
    await addLibrary(await Library.unpack(bytes), bytes);
    message = ['libraryAdded', { name: about.name }];
  } catch { errors.push([about.name, 'e_download']); }
  busy = null;
  look();
}
async function toLibrary(name, spectra) {
  const lib = Library.make({ id: `own:${name}`, name }, spectra);
  await addLibrary(lib, await Library.pack(lib));
  message = ['libraryAdded', { name }];
}
function renderShelf() {
  const card = (about, item) => {
    const n = item ? item.lib.n : about.spectra, li = el('li', { className: item?.on ? 'on' : '' });
    if (item) {
      const box = el('input', { type: 'checkbox', checked: item.on });
      box.onchange = () => { item.on = box.checked; remember('off', shelf.filter((s) => !s.on).map((s) => s.id)); look(); };
      li.append(el('label', { className: 'check' }, box, el('span', {}, about.name)));
    } else li.append(el('strong', {}, about.name));
    li.append(el('span', { className: 'dim' }, `${num(n)} ${t('spectra')}${known(about.id) ? `. ${t(`lib_${about.id.replace('-', '_')}`)}` : ''}`));
    if (!item) {
      const get = el('button', { type: 'button', disabled: busy !== null || closed }, busy === about.id ? t('busy') : t('download', { mb: num(about.bytes / 1e6, 1) }));
      get.onclick = () => fetchLibrary(about);
      li.append(get);
      if (closed) li.append(el('span', { className: 'dim' }, t('downloadSealed')));
    } else if (item.id !== LIBRARIES[0].id) {
      const away = el('button', { type: 'button' }, t('remove'));
      away.onclick = async () => { shelf.splice(shelf.indexOf(item), 1); try { await Store.run('readwrite', (s) => s.delete(item.id)); } catch { /* it was not stored */ } look(); };
      li.append(away);
    }
    return li;
  };
  $('libraries').replaceChildren(...LIBRARIES.map((l) => card(l, shelf.find((s) => s.id === l.id))), ...shelf.filter((s) => s.own).map((s) => card(s.lib.about, s)));
}

// ---------- opening ----------
function addRun(run, more = {}) {
  sources.push({ run, range: run.select ?? (run.t.length ? Scans.top(run) : null), background: null, zoom: null, fragment: run.t.length ? null : 0, ...more });
}
async function open(list, asLibrary = false) {
  if (sources.some((s) => s.example)) { sources.length = 0; source = null; }
  errors = [];
  const before = sources.length;
  let books = 0;
  for (const file of list) {
    message = ['reading', { name: file.name }];
    $('status').textContent = t(...message);
    await pause();
    try {
      const found = await Read.file(file.name, new Uint8Array(await file.arrayBuffer())), name = file.name.replace(/\.(zip|gz)$/i, '').replace(/\.[^.]+$/, '');
      for (const lib of found.libraries) { await addLibrary(lib, await Library.pack(lib)); message = ['libraryAdded', { name: lib.about.name }]; books++; }
      if (asLibrary && !found.spectra.length && !found.libraries.length) { errors.push([file.name, 'e_noLibrary']); continue; }
      if (asLibrary || found.spectra.length > 300) { if (found.spectra.length) { await toLibrary(name, found.spectra); books++; } } else for (const s of found.spectra) sources.push({ spectrum: s, file: file.name });
      if (!asLibrary) for (const r of found.runs) addRun(r);
    } catch (e) { errors.push([file.name, `e_${e instanceof ReadError ? e.code : 'other'}`]); }
  }
  if (!books) message = null;
  if (sources.length > before) choose(sources[before]); else look();
}
function choose(s) {
  source = s; mass = null; search = ''; $('find').value = '';
  const q = measured();
  if (q) { ask.kind = q.kind === 'ms2' ? 'ms2' : 'ei'; ask.precursor = q.precursor; }
  look();
}
// The spectrum that is on the screen, from whatever is open.
let cache = null;
function measured() {
  if (!source) return null;
  if (source.spectrum) return source.spectrum;
  const { run, range, background, fragment } = source, key = [sources.indexOf(source), range, background, fragment].join('|');
  if (cache?.key === key) return cache.s;
  let s;
  if (fragment !== null) { const f = run.fragments[fragment]; s = { ...f, kind: 'ms2', name: `${run.name}, ${fixed(f.t, 2)} min` }; if (Scans.kind({ t: [0], start: [0, f.mz.length], mz: f.mz, int: f.int }).profile) [s.mz, s.int] = Scans.centroid([...f.mz], [...f.int]); } else s = { kind: 'ei', precursor: null, name: `${run.name}, ${fixed((range[0] + range[1]) / 2, 2)} min`, ...Scans.spectrum(run, range, background) };
  cache = { key, s };
  return s;
}

// ---------- searching ----------
function find(text) { // by name, formula, CAS number or record number
  const want = text.toLowerCase(), found = new Map();
  for (const lib of active()) {
    const { name, other, formula, cas, id, key, kind } = lib.meta;
    for (let i = 0; i < lib.n; i++) {
      if (kind[i] !== ask.kind) continue;
      const n = name[i].toLowerCase(), rank = n === want || cas[i] === text ? 0 : n.startsWith(want) ? 1 : formula[i].toLowerCase() === want || id[i].toLowerCase() === want ? 2 : n.includes(want) ? 3 : other[i].toLowerCase().includes(want) ? 4 : -1;
      if (rank < 0) continue;
      const k = key[i] || n, old = found.get(k);
      if (!old) found.set(k, { lib, i, rank, spectra: 1 }); else { old.spectra++; if (rank < old.rank) Object.assign(old, { lib, i, rank }); }
    }
  }
  return [...found.values()].sort((a, b) => a.rank - b.rank || a.lib.meta.name[a.i].length - b.lib.meta.name[b.i].length);
}
function look() {
  const q = measured(), libs = active();
  hits = []; compared = 0;
  if (search.length > 1) {
    hits = find(search);
    compared = hits.length;
    if (q?.mz.length) { // the list holds the compounds with that name; the spectrum is still compared with each of them
      const wanted = new Set(hits.map((h) => group(h.lib, h.i))), scored = new Map();
      for (const h of Match.search(q, libs, { ...options(), precursor: null, polarity: '', only: wanted, most: 1e6 }).hits) scored.set(group(h.lib, h.i), h);
      hits = hits.map((h) => scored.get(group(h.lib, h.i)) ?? h).sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
    }
    hits = hits.slice(0, 100);
  } else if (q?.mz.length && libs.length) ({ hits, compared } = Match.search(q, libs, options()));
  chosen = hits[0] ?? null;
  render();
}
const options = () => ({ kind: ask.kind, by: ask.by, low: ask.kind === 'ei' ? ask.lowest : null, tol: ask.tol, unit: ask.unit, precursor: ask.precursor, polarity: measured()?.polarity ?? '', most: 50 });

// ---------- drawing ----------
const title = (h) => { const m = h.lib.meta; return `${m.name[h.i]}${m.form[h.i] ? `, ${m.form[h.i]}` : ''}`; };
function credit(h) {
  const m = h.lib.meta, i = h.i;
  return [h.lib.about.name, m.id[i], m.by[i], m.licence[i]].filter(Boolean).join('. ').replace(/\.\. /g, '. ');
}
const exact = (s) => !s.whole && s.mz.some((m) => Math.abs(m - Math.round(m * 10) / 10) > 0.011);
function layers() {
  const q = measured(), h = chosen, l = h && Library.get(h.lib, h.i);
  const [a, b] = q && l ? Match.shared(q, l, options()) : [null, null], low = ask.kind === 'ei' ? ask.lowest : null;
  const up = q && { ...q, name: q.name || t('measured'), shared: a }, down = l && { ...l, name: title(h), shared: b };
  const all = [...(q?.mz ?? []), ...(l?.mz ?? [])];
  const lo = all.reduce((x, y) => Math.min(x, y), Infinity), hi = all.reduce((x, y) => Math.max(x, y), 0);
  return { up: up || down, down: up ? down : null, alone: !up, low, from: mass?.[0] ?? Math.max(0, Math.floor(lo / 10) * 10 - 5), to: mass?.[1] ?? Math.ceil((hi + 6) / 10) * 10 };
}
function paint(l, o) {
  const digits = (s) => (!s ? 0 : exact(s) ? 4 : s.whole || s.kind === 'ei' ? 0 : 1);
  const number = (v, d) => fixed(d === 0 ? Match.whole(v) : v, d);
  return Figure.mirror(l.up, l.down, { from: l.from, to: l.to, number, massDigits: [digits(l.up), digits(l.down)], xTitle: 'm/z', yTitle: t('relative'), alt: l.down ? t('altMirror', { a: l.up.name, b: l.down.name }) : t('altOne', { a: l.up.name }), ...o });
}
function colours() { // light-dark() cannot be used inside an SVG that is saved, so ask the browser for the real colours
  const probe = el('i');
  document.body.append(probe);
  const get = (v) => { probe.style.color = `var(${v})`; return getComputedStyle(probe).color; };
  const c = Object.fromEntries(['up', 'down', 'ink', 'dim', 'rule', 'sheet', 'wash', 'back'].map((k) => [k, get(`--${k}`)]));
  probe.remove();
  return c;
}
function drawChart() {
  const l = layers();
  $('spectrum').hidden = !l.up;
  if (!l.up) return;
  const c = colours(), W = Math.max(320, $('chart').clientWidth), H = Math.max(300, Math.min(560, Math.round(W * 0.56)));
  if (l.alone) c.up = c.down;
  drawn = paint(l, { W, H, font: 13, line: 1.3, up: c.up, down: c.down, faint: 0.4, ink: c.ink, dim: c.dim, rule: c.rule, surface: c.sheet, labels: 24, family: 'inherit' });
  drawn.layers = l;
  $('chart').innerHTML = drawn.svg;
  renderSame();
  $('credit').textContent = chosen ? t('creditLine', { s: credit(chosen) }) : '';
  $('low').value = plain(l.from, 2); $('high').value = plain(l.to, 2);
  $('whole').disabled = !mass;
  $('saveMsp').hidden = l.alone;
}
// Every spectrum of the chosen compound, to choose another one than the best.
const group = (lib, i) => lib.meta.key[i] || lib.meta.name[i].toLowerCase();
function renderSame() {
  const all = [];
  if (chosen) { const k = group(chosen.lib, chosen.i); for (const lib of active()) for (let i = 0; i < lib.n; i++) if (lib.meta.kind[i] === ask.kind && group(lib, i) === k) all.push({ lib, i }); }
  $('same').parentElement.hidden = all.length < 2;
  if (all.length < 2) return;
  fill('same', all.map(({ lib, i }, n) => [n, [title({ lib, i }), lib.meta.ion[i], lib.meta.energy[i], lib.meta.id[i] || lib.about.name].filter(Boolean).join(' · ')]), all.findIndex((s) => s.lib === chosen.lib && s.i === chosen.i));
  $('same').onchange = () => {
    const { lib, i } = all[$('same').value], q = measured();
    Object.assign(chosen, { lib, i });
    if (q?.mz.length) { const s = Match.search(q, [lib], { ...options(), precursor: null, polarity: '', at: i }).hits[0]; Object.assign(chosen, s ? { ...s, spectra: chosen.spectra } : { score: 0, forward: 0, reverse: 0, common: 0 }); }
    renderList(); drawChart();
  };
}
function drawTotal() {
  const s = source, show = !!s?.run;
  $('fragmentField').hidden = !(show && s.run.fragments.length);
  $('run').hidden = !source || (!show && sources.length < 2);
  for (const id of ['total', 'dragField', 'timeField', 'zoomTime', 'scans']) $(id).hidden = !(show && s.run.t.length > 1);
  $('noBack').hidden = !(show && s.background);
  if (!show || s.run.t.length < 2) return;
  const c = colours(), { run } = s, [from, to] = s.zoom ?? [run.t[0], run.t.at(-1)];
  drawnTotal = Figure.total(run, { W: Math.max(320, $('totalChart').clientWidth), H: 150, font: 13, ink: c.ink, dim: c.dim, wash: c.wash, back: c.back, mark: c.up, from, to, range: s.fragment === null ? s.range : null, background: s.background,
    ticks: run.fragments.length <= 3000 ? run.fragments.map((f, i) => ({ t: f.t, on: i === s.fragment })) : [], number: fixed, alt: t('altTotal', { name: run.name }), xTitle: t('minutes') });
  $('totalChart').innerHTML = drawnTotal.svg;
  $('from').value = plain(s.range[0], 3); $('until').value = plain(s.range[1], 3);
  $('zoomTime').textContent = t(s.zoom ? 'wholeRun' : 'zoomTime');
  const q = measured();
  $('scans').textContent = s.fragment !== null ? '' : `${t(q.scans === 1 ? 'oneScan' : 'meanScans', { n: q.scans })} ${s.background ? t('withBack', { a: fixed(s.background[0], 2), b: fixed(s.background[1], 2) }) : t('noBackYet')}`;
}
function drawHero() {
  const item = shelf[0];
  if (!item || !$('start').offsetWidth) return;
  const { lib } = item, at = (id) => lib.meta.id.indexOf(id), c = colours(), a = Library.get(lib, at('MSBNK-Osaka_Univ-OUF00133')), b = Library.get(lib, at('MSBNK-RIKEN-PR010011'));
  const [x, y] = Match.shared(a, b, { kind: 'ei' }), W = Math.max(320, $('hero').clientWidth);
  $('hero').innerHTML = Figure.mirror({ ...a, shared: x, name: 'Osaka University' }, { ...b, shared: y, name: 'RIKEN' }, { W, H: Math.max(280, Math.round(W * 0.6)), font: 13, line: 1.6, up: c.up, down: c.down, faint: 0.4, ink: c.ink, dim: c.dim, rule: c.rule, surface: c.sheet, labels: 10, family: 'inherit', from: 55, to: 205, number: (v, d) => fixed(d === 0 ? Match.whole(v) : v, d), massDigits: [0, 0], xTitle: 'm/z', yTitle: t('relative'), title: t('hero') }).svg;
}

// ---------- the page ----------
const fill = (id, list, value) => { $(id).replaceChildren(...list.map(([v, s]) => el('option', { value: v }, s))); $(id).value = value; };
function renderList() {
  const q = measured(), scored = !!q?.mz.length;
  $('found').textContent = !active().length ? t('noLibrary') : search.length > 1 ? t('foundName', { n: num(compared), s: search }) : !scored ? t('typeName') : ask.kind === 'ms2' && ask.precursor && !hits.length ? t('noPrecursor', { n: num(compared) }) : t('foundSpectra', { n: num(compared) });
  $('hitsTitle').textContent = t(search.length > 1 || !scored ? 'results' : 'hits');
  $('saveHits').hidden = !(hits.length && scored);
  $('listBox').hidden = !hits.length;
  const pct = (v) => (v === undefined ? '' : fixed(v * 100, 0));
  $('list').replaceChildren(...hits.map((h) => {
    const m = h.lib.meta, name = el('button', { type: 'button' }, title(h));
    const row = el('tr', {}, el('td', {}, name, el('small', {}, [m.formula[h.i], m.cas[h.i] && `CAS ${m.cas[h.i]}`, m.kind[h.i] === 'ms2' && [m.ion[h.i], m.energy[h.i]].filter(Boolean).join(' '), h.spectra > 1 && t('replicates', { n: h.spectra })].filter(Boolean).join(' · '))),
      el('td', { className: 'n big' }, pct(h.score)), el('td', { className: 'n' }, pct(h.forward)), el('td', { className: 'n' }, pct(h.reverse)));
    row.ariaSelected = String(h === chosen);
    row.onclick = () => { chosen = h; for (const r of $('list').children) r.ariaSelected = String(r === row); drawChart(); };
    return row;
  }));
}
function render() {
  const working = sources.length > 0 || browsing;
  $('start').hidden = working; $('work').hidden = !working;
  $('clear').disabled = !working && !errors.length;
  $('status').textContent = message ? t(...message) : '';
  $('errors').hidden = !errors.length;
  $('errors').replaceChildren(...errors.map(([name, k]) => el('li', {}, `${name}: ${t(k)}`)));
  for (const [id, key] of [['use', 'use'], ['scoring', 'scoring'], ['kinds', 'kinds']]) $(id).replaceChildren(...TEXT[lang][key].map((x) => el('li', {}, x)));
  renderShelf();
  if (!working) { drawHero(); return; }
  fill('source', sources.map((s, i) => [i, s.run ? s.run.name : s.spectrum.name || s.file]), sources.indexOf(source));
  $('source').parentElement.hidden = sources.length < 2;
  if (source?.run) fill('fragment', [...(source.run.t.length ? [['', t('fullScan')]] : []), ...source.run.fragments.map((f, i) => [i, `${fixed(f.t, 2)} min${f.precursor ? `, m/z ${plain(f.precursor)}` : ''}${f.energy ? `, ${plain(f.energy, 1)} eV` : ''}`])], source.fragment ?? '');
  fill('kind', [['ei', t('kindEi')], ['ms2', t('kindMs2')]], ask.kind);
  fill('by', [['both', t('byBoth')], ['forward', t('byForward')], ['reverse', t('byReverse')]], ask.by);
  document.querySelectorAll('.ei').forEach((e) => { e.hidden = ask.kind !== 'ei'; });
  document.querySelectorAll('.ms2').forEach((e) => { e.hidden = ask.kind !== 'ms2'; });
  $('lowest').value = plain(ask.lowest); $('precursor').value = plain(ask.precursor); $('tol').value = plain(ask.tol); $('unit').value = ask.unit;
  drawTotal(); renderList(); drawChart();
}

// ---------- controls ----------
$('source').onchange = () => choose(sources[Number($('source').value)]);
$('fragment').onchange = () => { source.fragment = $('fragment').value === '' ? null : Number($('fragment').value); choose(source); };
const setAsk = (k, v) => { ask[k] = v; const { kind, precursor, lowest, ...rest } = ask; remember('ask', rest); look(); };
$('kind').onchange = () => { mass = null; setAsk('kind', $('kind').value); };
$('by').onchange = () => setAsk('by', $('by').value);
$('unit').onchange = () => { ask.tol = $('unit').value === 'ppm' ? 10 : 0.02; setAsk('unit', $('unit').value); };
$('lowest').onchange = () => setAsk('lowest', decimal($('lowest').value));
$('precursor').onchange = () => setAsk('precursor', decimal($('precursor').value));
$('tol').onchange = () => { const v = decimal($('tol').value); setAsk('tol', v > 0 ? v : ask.tol); };
let waiting = 0;
$('find').oninput = () => { clearTimeout(waiting); waiting = setTimeout(() => { search = $('find').value.trim(); mass = null; look(); }, 200); };
$('browse').onclick = () => { browsing = true; render(); $('find').focus(); };
$('addLibrary').onchange = async (e) => { const list = [...e.target.files]; e.target.value = ''; if (list.length) await open(list, true); };

// Dragging sideways over a chart chooses a part of it; a click is one scan, or the nearest peak.
function draggable(box, band, done, click) {
  let from = null;
  const x = (e) => { const r = $(box).getBoundingClientRect(); return e.clientX - r.left; };
  $(box).addEventListener('pointerdown', (e) => { if (e.button) return; from = x(e); $(box).setPointerCapture(e.pointerId); });
  $(box).addEventListener('pointermove', (e) => { if (from === null) return; const a = Math.min(from, x(e)), b = Math.max(from, x(e)); $(band).hidden = b - a < 5; $(band).style.left = `${a}px`; $(band).style.width = `${b - a}px`; });
  const stop = (e) => { if (from === null) return; const a = Math.min(from, x(e)), b = Math.max(from, x(e)); from = null; $(band).hidden = true; if (e.type === 'pointercancel') return; if (b - a < 5) click(b); else done(a, b); };
  $(box).addEventListener('pointerup', stop); $(box).addEventListener('pointercancel', stop);
}
function setRange(a, b, click) {
  const back = document.querySelector('[name=drag]:checked').value === 'background', { run } = source;
  source.fragment = null;
  if (click) { const i = Scans.near(run, a); a = b = run.t[i]; }
  if (back) { source.background = [a, b]; document.querySelector('[name=drag][value=range]').checked = true; } else source.range = [a, b];
  ask.kind = 'ei'; ask.precursor = null;
  look();
}
draggable('total', 'totalBand', (a, b) => setRange(drawnTotal.toTime(a), drawnTotal.toTime(b)), (x) => setRange(drawnTotal.toTime(x), 0, true));
for (const id of ['from', 'until']) $(id).onchange = () => { const a = decimal($('from').value), b = decimal($('until').value); if (a !== null && b !== null) { source.range = [Math.min(a, b), Math.max(a, b)]; source.fragment = null; } look(); };
$('noBack').onclick = () => { source.background = null; look(); };
$('zoomTime').onclick = () => {
  if (source.zoom) source.zoom = null; else { const { run } = source, [a, b] = source.range, room = Math.max((b - a) * 6, (run.t.at(-1) - run.t[0]) / 25); source.zoom = [Math.max(run.t[0], a - room), Math.min(run.t.at(-1), b + room)]; }
  drawTotal();
};
draggable('plot', 'band', (a, b) => { mass = [drawn.toMass(a), drawn.toMass(b)]; if (mass[1] - mass[0] < 1) mass = null; $('tip').hidden = true; drawChart(); }, () => {});
$('whole').onclick = () => { mass = null; drawChart(); };
for (const id of ['low', 'high']) $(id).onchange = () => { const a = decimal($('low').value), b = decimal($('high').value); if (a !== null && b !== null && b > a) mass = [a, b]; drawChart(); };
$('plot').addEventListener('pointermove', (e) => {
  if (!drawn || e.buttons) return;
  const r = $('plot').getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, part = !drawn.layers.down || y < drawn.zero ? 'up' : 'down';
  let best = null;
  for (const s of drawn.spots) if (s.part === part && Math.abs(s.x - x) < 9 && (!best || Math.abs(s.x - x) < Math.abs(best.x - x) - 0.4 || (Math.abs(Math.abs(s.x - x) - Math.abs(best.x - x)) <= 0.4 && Math.abs(s.y - drawn.zero) > Math.abs(best.y - drawn.zero)))) best = s;
  $('tip').hidden = !best;
  if (!best) return;
  const s = drawn.layers[part], top = s.int.reduce((p, q) => Math.max(p, q), 0), lines = [`m/z ${fixed(s.mz[best.i], exact(s) ? 4 : s.whole ? 1 : 0)}`, `${fixed(s.int[best.i] / top * 100, 1)}%`];
  if (s.precursor && s.precursor - s.mz[best.i] > 0.5) lines.push(t('loss', { v: fixed(s.precursor - s.mz[best.i], 4) }));
  $('tip').textContent = lines.join('\n');
  $('tip').style.left = `${Math.min(best.x + 12, r.width - $('tip').offsetWidth - 4)}px`;
  $('tip').style.top = `${Math.max(4, Math.min(y - 20, r.height - 80))}px`;
});
$('plot').addEventListener('pointerleave', () => { $('tip').hidden = true; });

// ---------- pasting ----------
$('paste').onclick = () => { $('pasteState').textContent = ''; $('paper').showModal(); };
$('pasteGo').onclick = () => {
  let found = [];
  try { found = Spectra.parse($('pastePeaks').value); } catch { /* reported below */ }
  if (!found.length) { $('pasteState').textContent = t('pasteBad'); return; }
  seal(); closed = true;
  if (sources.some((s) => s.example)) sources.length = 0;
  if ($('pasteName').value.trim()) found[0].name = $('pasteName').value.trim();
  const first = sources.length;
  for (const s of found) sources.push({ spectrum: s, file: t('pasted') });
  $('paper').close(); $('pastePeaks').value = ''; $('pasteName').value = '';
  message = null; errors = [];
  choose(sources[first]);
};

// ---------- saving ----------
$('saveHits').onclick = () => download(`${t('outHits')}.csv`, Kit.toCsv([['compound', 'form', 'formula', 'cas', 'score', 'forward', 'reverse', 'common', 'library', 'record', 'by', 'licence'].map((k) => t(`col_${k}`)),
  ...hits.map((h) => { const m = h.lib.meta, i = h.i, p = (v) => (v === undefined ? '' : Math.round(v * 1000) / 10); return [m.name[i], m.form[i], m.formula[i], m.cas[i], p(h.score), p(h.forward), p(h.reverse), h.common ?? '', h.lib.about.name, m.id[i], m.by[i], m.licence[i]]; })], lang));
$('saveMsp').onclick = () => {
  const q = measured(), top = q.int.reduce((p, x) => Math.max(p, x), 0);
  download(`${t('outSpectrum')}.msp`, `Name: ${q.name || t('measured')}\r\n${q.precursor ? `PrecursorMZ: ${q.precursor}\r\n` : ''}Num Peaks: ${q.mz.length}\r\n${[...q.mz].map((m, i) => `${Number(m.toFixed(4))} ${Number((q.int[i] / top * 999).toFixed(1))}`).join('\r\n')}\r\n\r\n`, 'text/plain');
};
const CM = 96 / 2.54;
function figureSvg() {
  const W = fig.width * CM, H = fig.height * CM, l = layers();
  return paint(l, { W: Math.round(W * 10) / 10, H: Math.round(H * 10) / 10, size: [`${fig.width}cm`, `${fig.height}cm`], font: fig.font * 96 / 72, line: 1.2, up: fig.bw ? '#111' : l.alone ? '#c03500' : '#0a4fa8', down: fig.bw ? '#111' : '#c03500', faint: 0.4,
    ink: '#191919', dim: '#444', rule: '#e2e2e2', surface: '#fff', labels: 16, title: fig.title, note: fig.credit && chosen ? credit(chosen) : '', family: 'Arial, Helvetica, sans-serif', id: 'Figure' }).svg;
}
function preview() { $('preview').innerHTML = figureSvg(); $('exportState').textContent = ''; }
$('figure').onclick = () => {
  for (const [id, k] of [['figWidth', 'width'], ['figHeight', 'height'], ['figFont', 'font']]) $(id).value = plain(fig[k]);
  $('figTitle').value = fig.title; $('figBw').checked = fig.bw; $('figCredit').checked = fig.credit;
  preview();
  $('copyPng').hidden = !(navigator.clipboard?.write && globalThis.ClipboardItem);
  $('export').showModal();
};
const keep = () => { const { title: _, ...rest } = fig; remember('figure', rest); preview(); }; // a title can be private, so it is not stored
$('figTitle').oninput = () => { fig.title = $('figTitle').value.trim(); preview(); };
for (const [id, k, min, max] of [['figWidth', 'width', 6, 60], ['figHeight', 'height', 5, 60], ['figFont', 'font', 5, 30]]) $(id).onchange = () => { fig[k] = Math.min(max, Math.max(min, decimal($(id).value) ?? fig[k])); $(id).value = plain(fig[k]); keep(); };
for (const [id, k] of [['figBw', 'bw'], ['figCredit', 'credit']]) $(id).onchange = () => { fig[k] = $(id).checked; keep(); };
async function png() {
  const dpi = 300, image = new Image(), canvas = el('canvas', { width: Math.round(fig.width / 2.54 * dpi), height: Math.round(fig.height / 2.54 * dpi) }), c = canvas.getContext('2d');
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(figureSvg())}`;
  await image.decode();
  c.fillStyle = '#fff'; c.fillRect(0, 0, canvas.width, canvas.height); c.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((r) => { canvas.toBlob(r, 'image/png'); });
  return new Blob([Figure.pngSize(new Uint8Array(await blob.arrayBuffer()), dpi)], { type: 'image/png' });
}
const done = (name) => { $('exportState').textContent = t('saved', { name }); };
$('savePng').onclick = async () => { const name = `${t('outFigure')}.png`; download(name, await png(), 'image/png'); done(name); };
$('saveSvg').onclick = () => { const name = `${t('outFigure')}.svg`; download(name, figureSvg(), 'image/svg+xml'); done(name); };
$('copyPng').onclick = async () => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': png() })]); $('exportState').textContent = t('copied'); } catch { $('exportState').textContent = t('copyFail'); } };

$('example').onclick = async () => { while (!shelf.length) await pause(); addRun(Example.run(shelf[0].lib, t('exampleName')), { example: true }); message = ['exampleOpen']; choose(sources[0]); };
onFiles((files) => { closed = true; return open(files, files.every((f) => /\.mslib$/i.test(f.name))); });
start();
$('theme').addEventListener('change', render); // after kit.js has set the theme
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', render);
let resizing = 0;
addEventListener('resize', () => { clearTimeout(resizing); resizing = setTimeout(() => { if (sources.length || browsing) { drawTotal(); drawChart(); } else drawHero(); }, 150); });
loadLibraries();
