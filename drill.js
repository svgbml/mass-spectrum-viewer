'use strict';
// The screen of the practice mode. Which substance and which answers: practice.js. Drawing and hovering are shared with app.js.
const drill = { on: false, level: 1, from: 'set', q: null, answers: [], shown: null, zoom: null, drawn: null, had: [], score: recall('practice', {}), turn: 0 };
const pools = new Map(); // library: the substances in it that can be asked for
const drillPool = (id) => {
  const lib = shelf.find((s) => s.id === (id === 'set' ? LIBRARIES[0].id : id))?.lib;
  if (!lib) return [];
  if (!pools.has(lib)) pools.set(lib, {});
  return pools.get(lib)[id === 'set' ? 'set' : 'all'] ??= Practice.pool[id === 'set' ? 'set' : 'library'](lib);
};
const drillName = (x) => x.names?.[lang] ?? x.label;
const subscript = (f) => el('span', {}, ...f.split(/(\d+)/).map((p, i) => (i % 2 ? el('sub', {}, p) : p)));
const hill = (f) => ['C', 'H', ...Object.keys(f).filter((e) => e !== 'C' && e !== 'H').sort()].filter((e) => f[e]).map((e) => e + (f[e] > 1 ? f[e] : '')).join('');
const drillDone = () => drill.q && drill.answers.length === drill.q.steps.length;

async function drillNext() {
  const turn = ++drill.turn;
  Object.assign(drill, { q: null, answers: [], shown: null, zoom: null, busy: true, empty: false });
  render();
  while (!shelf.length) await pause();
  await pause();
  if (turn !== drill.turn) return;
  const list = drillPool(drill.from);
  if (list.length >= 8) drill.q = drill.level === 3 ? Practice.judge(list, active(), Math.random, drill.had) : Practice.read(list, drill.level, Math.random, drill.had);
  drill.busy = false; drill.empty = !drill.q;
  if (drill.q) { drill.had.push(drill.q.x); if (drill.had.length > Math.min(40, list.length / 2)) drill.had.shift(); }
  render();
}
function drillAnswer(value, good) {
  drill.answers.push({ value, good });
  const s = drill.score[drill.level] ??= { n: 0, good: 0 };
  s.n++; if (good) s.good++;
  remember('practice', drill.score);
  if (value?.s && (!good || drill.level === 3)) drill.shown = value;
  if (drillDone()) drill.zoom = null;
  render();
  ($('ask').querySelector('input, button') ?? $('drillNext')).focus();
}

// ---------- questions ----------
const say = (good, ...more) => el('p', {}, el('strong', { className: good ? 'good' : 'bad' }, t(good ? 'right' : 'wrong')), ' ', ...more);
const ratio = (list) => list.slice(0, 3).map((v) => fixed(v * 100, 0)).join(' : ');
const STEPS = {
  ion: {
    ask() {
      const box = el('input', { type: 'text', inputMode: 'decimal', id: 'ionMass' }), go = el('button', { type: 'submit', className: 'act' }, t('check')), none = el('button', { type: 'button' }, t('ionNone')), { see } = drill.q.x;
      const form = el('form', { className: 'row' }, el('label', { className: 'field short' }, el('span', {}, 'm/z'), box), go, none);
      form.onsubmit = (e) => { e.preventDefault(); const v = decimal(box.value); if (v !== null) drillAnswer(v, see.seen === 'yes' && Math.round(v) === see.m); };
      none.onclick = () => drillAnswer(null, see.seen === 'no');
      return [form];
    },
    told({ value, good }) {
      const { see, bin } = drill.q.x, at = bin.m.indexOf(Math.round(value)), heavy = see.seen === 'yes' && at >= 0 && value > see.m && value <= see.m + 6 && bin.v[at] > 9;
      return [say(good, t(see.seen === 'yes' ? 'ionYes' : 'ionNo', { m: see.m, h: fixed(see.h * 100, 0) }), heavy ? ` ${t('ionHeavy')}` : '')];
    },
  },
  halogen: {
    ask() { return [el('div', { className: 'options' }, ...Practice.HALOGENS.map((k) => { const b = el('button', { type: 'button' }, t(`hal_${k}`)); b.onclick = () => drillAnswer(k, k === drill.q.x.see.halogens); return b; }))]; },
    told({ value, good }) {
      const { see } = drill.q.x, more = see.halogens === 'none' ? t('halNone', { m: see.m + 2 }) : t('halRatio', { ms: see.expected.slice(0, 3).map((_, i) => see.m + 2 * i).join(', '), a: ratio(see.isotopes), b: ratio(see.expected) });
      return [say(good, `${t(`hal_${see.halogens}`)}. ${more}`, good ? '' : ` ${t('youSaid', { s: t(`hal_${value}`) })}`)];
    },
  },
  name: {
    ask() { return [el('div', { className: 'options one' }, ...drill.q.options.map((x) => { const b = el('button', { type: 'button' }, el('span', {}, drillName(x)), subscript(x.formula)); b.onclick = () => drillAnswer(x, x === drill.q.x); return b; }))]; },
    told({ value, good }) { return [say(good, good ? '' : t('youSaid', { s: drillName(value) })), ...solution()]; },
  },
  judge: {
    ask() {
      const q = drill.q, yes = el('button', { type: 'button', className: 'act', disabled: !drill.shown }, t('judgeThis')), no = el('button', { type: 'button' }, t('judgeNone'));
      yes.onclick = () => drillAnswer(drill.shown, Boolean(drill.shown.right));
      no.onclick = () => drillAnswer(null, !q.present);
      return [drillTable(true), el('div', { className: 'row' }, yes, no)];
    },
    told({ value, good }) {
      const q = drill.q, { see } = q.x, real = q.options.find((o) => o.right);
      return [drillTable(false), say(good, value ? t('youSaid', { s: value.label }) : t('youSaid', { s: t('judgeNone') })),
        el('p', {}, t('ionYes', { m: see.m, h: fixed(see.h * 100, 0) }), ' ', real ? t('judgeIn', { s: real.label, m: real.m }) : t('judgeOut', { m: see.m }), value && !value.right && value.m !== see.m ? ` ${t('judgeMass', { s: value.label, m: value.m })}` : ''), ...solution()];
    },
  },
};
function drillTable(open) {
  const rows = drill.q.options.map((h) => {
    const row = el('tr', {}, el('td', {}, el('button', { type: 'button' }, h.name), el('small', {}, subscript(h.formula))), el('td', { className: 'n big' }, fixed(h.score * 100, 0)));
    row.ariaSelected = String(drill.shown === h);
    row.onclick = () => { drill.shown = h; const at = drill.q.options.indexOf(h); if (open) renderAsk(); drawDrill(); if (open) $('ask').querySelectorAll('tbody button')[at].focus(); else for (const r of row.parentElement.children) r.ariaSelected = String(r === row); };
    return row;
  });
  return el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, t('compound')), el('th', { className: 'n' }, t('score')))), el('tbody', {}, ...rows));
}
function solution() {
  const { x } = drill.q, { f, m } = x.see, out = [el('p', {}, el('strong', {}, drillName(x)), ', ', subscript(x.formula), `. ${t('mass', { m })}`)];
  if (x.parts) {
    const rows = x.parts.map((p) => { const q = Practice.parse(p), left = Object.fromEntries(Object.entries(f).map(([e, n]) => [e, n - (q[e] ?? 0)])); return { p, m: Practice.mass(q), left: hill(left) }; }).sort((a, b) => b.m - a.m);
    out.push(el('table', { className: 'parts' }, el('thead', {}, el('tr', {}, el('th', { className: 'n' }, 'm/z'), el('th', {}, t('fragmentIon')), el('th', {}, t('lost')))),
      el('tbody', {}, ...rows.map((r) => el('tr', {}, el('td', { className: 'n' }, r.m), el('td', {}, subscript(r.p), '⁺'), el('td', {}, subscript(r.left)))))), el('p', { className: 'dim' }, t('partsNote')));
  }
  return out;
}

// ---------- the page ----------
function renderAsk() {
  const { q, answers } = drill;
  $('told').replaceChildren(...answers.map((a, i) => el('section', {}, el('h3', {}, t(`step_${q.steps[i]}`)), ...STEPS[q.steps[i]].told(a))));
  const step = q && !drillDone() ? q.steps[answers.length] : null;
  $('ask').replaceChildren(...(step ? [el('h3', {}, t(`step_${step}`)), el('p', { className: 'dim' }, t(`hint_${step}`)), ...STEPS[step].ask()] : []));
}
function renderDrill() {
  $('drill').hidden = !drill.on;
  $('practice').textContent = t(drill.on ? 'practiceStop' : 'practice');
  if (!drill.on) return;
  document.querySelector(`[name=level][value="${drill.level}"]`).checked = true;
  const libs = shelf.filter((s) => s.on && s.lib.meta.kind.includes('ei'));
  const list = [...(drill.level < 3 ? [['set', t('fromSet', { n: Practice.SET.length })]] : []), ...libs.map((s) => [s.id, s.lib.about.name])];
  if (list.length && !list.some(([v]) => v === drill.from)) drill.from = list[0][0];
  fill('drillFrom', list, drill.from);
  $('levelText').textContent = t(`level${drill.level}`);
  $('drillState').textContent = drill.busy ? t('drillBusy') : drill.empty ? t('drillEmpty') : '';
  renderAsk();
  const s = drill.score[drill.level];
  $('drillScore').textContent = s ? t('drillScore', { good: num(s.good), n: num(s.n) }) : '';
  showProgress($('drillScore').parentElement, [1, 2, 3].filter((l) => drill.score[l]).map((l) => [...['nl', 'en'].map((x) => `${TEXT[x].level} ${l}: ${TEXT[x][`levelName${l}`]}`), drill.score[l].good, drill.score[l].n]));
  $('drillNext').hidden = !drillDone();
  drawDrill();
}
function drawDrill() {
  const { q, shown } = drill;
  $('drillPlot').hidden = !q;
  $('drillWhole').hidden = !drill.zoom;
  $('drillCredit').textContent = '';
  if (!q) return;
  const whole = (x) => ({ mz: x.bin.m, int: x.bin.v, kind: 'ei' }), s = whole(q.x), l = shown && whole(shown), // whole masses, to calculate with
     [a, b] = l ? Match.shared(s, l, { kind: 'ei' }) : [null, null], all = [...s.mz, ...(l?.mz ?? [])];
  const lo = all.reduce((x, y) => Math.min(x, y), Infinity), hi = all.reduce((x, y) => Math.max(x, y), 0), c = colours(), W = Math.max(320, $('drillChart').clientWidth), done = drillDone();
  const layers = { up: { ...s, name: done ? drillName(q.x) : t('unknown'), shared: a }, down: l ? { ...l, name: drillName(shown), shared: b } : null, from: drill.zoom?.[0] ?? Math.max(0, Math.floor(lo / 10) * 10 - 5), to: drill.zoom?.[1] ?? Math.ceil((hi + 6) / 10) * 10 };
  drill.drawn = paint(layers, { W, H: Math.max(300, Math.min(560, Math.round(W * 0.56))), font: 13, line: 1.3, up: c.up, down: c.down, faint: 0.4, ink: c.ink, dim: c.dim, rule: c.rule, surface: c.sheet, labels: 24, family: 'inherit' });
  drill.drawn.layers = layers;
  $('drillChart').innerHTML = drill.drawn.svg;
  if (done) $('drillCredit').textContent = [q.x, shown].filter((x) => x?.s).map((x) => t('creditLine', { s: credit(x) })).join('\n');
}
$('practice').onclick = $('practiceStart').onclick = () => { drill.on = !drill.on; if (drill.on && !drill.q) drillNext(); else render(); };
document.querySelectorAll('[name=level]').forEach((e) => { e.onchange = () => { drill.level = Number(e.value); drill.had = []; drillNext(); }; });
$('drillFrom').onchange = () => { drill.from = $('drillFrom').value; drill.had = []; drillNext(); };
$('drillNext').onclick = drillNext;
$('drillWhole').onclick = () => { drill.zoom = null; drawDrill(); };
draggable('drillPlot', 'drillBand', (a, b) => { drill.zoom = [drill.drawn.toMass(a), drill.drawn.toMass(b)]; if (drill.zoom[1] - drill.zoom[0] < 1) drill.zoom = null; $('drillTip').hidden = true; drawDrill(); }, () => {});
tips('drillPlot', 'drillTip', () => drill.drawn);
