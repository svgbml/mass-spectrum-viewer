'use strict';
// Draws the spectrum, alone or above the mirrored library spectrum, and the total ion chromatogram. Makes SVG text; works without a screen.
const Figure = (() => {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const wide = (s, f) => String(s).length * f * 0.56;
  const cut = (s, room, f) => (wide(s, f) <= room ? s : `${s.slice(0, Math.max(1, Math.floor(room / (f * 0.56)) - 1))}…`);
  function ticks(lo, hi, n) {
    const raw = (hi - lo) / Math.max(1, n), ten = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].find((k) => k * ten >= raw * 0.999) * ten, at = [];
    for (let k = Math.ceil(lo / step - 1e-9); k * step <= hi + step * 1e-9; k++) at.push(Number((k * step).toPrecision(12)));
    return { at, digits: Math.max(0, -Math.floor(Math.log10(step) + 1e-9)) };
  }
  const colour = (part, o) => (part === 'up' ? o.up : o.down);

  // up, down: { mz, int, shared, name }; down may be null. shared: true for peaks that both have, or null.
  // o: { W, H, font, line, up, down, faint, ink, dim, rule, surface, from, to, labels, number(value, digits), massDigits: [up, down], title, note, xTitle, yTitle, family, alt, size }
  function mirror(up, down, o) {
    const f = o.font, out = [], text = (x, y, s, more = '') => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" ${more}>${esc(s)}</text>`;
    let top = f * 0.6, end = o.H - f * 0.6;
    if (o.note) { out.push(text(o.W / 2, end, cut(o.note, o.W - 2 * f, f * 0.8), `text-anchor="middle" font-size="${(f * 0.8).toFixed(1)}" fill="${o.dim}"`)); end -= f * 1.4; }
    if (o.title) { top += f * 1.2; out.push(text(o.W / 2, top, cut(o.title, o.W - 2 * f, f * 1.15), `text-anchor="middle" font-size="${(f * 1.15).toFixed(1)}" font-weight="bold" fill="${o.ink}"`)); top += f * 0.5; }
    const left = f * 4.4, right = o.W - f, bottom = end - f * 3, room = f * (up.name || down?.name ? 2.8 : 1.6); // room: for the name, with the label of the highest peak below it
    const zero = down ? (top + bottom) / 2 : bottom, high = zero - top - room, low = bottom - zero - room;
    const X = (m) => left + (m - o.from) / (o.to - o.from) * (right - left), max = (s) => { let t = 0; s.mz.forEach((m, i) => { if (m >= o.from && m <= o.to && s.int[i] > t) t = s.int[i]; }); return t || 1; };
    const clip = `clip${o.id ?? ''}`;
    out.unshift(`<rect width="${o.W}" height="${o.H}" fill="${o.surface}"/><clipPath id="${clip}"><rect x="${left}" y="${top}" width="${right - left}" height="${bottom - top}"/></clipPath>`);
    // the scale: 100% is the highest peak in the whole spectrum, unless zoomed in on a part
    const spots = [], labels = [];
    const draw = (s, part) => {
      const sign = part === 'up' ? -1 : 1, tall = part === 'up' ? high : low, full = max(s), Y = (v) => zero + sign * v / full * tall, d = { yes: '', no: '' };
      out.push(`<path d="${[25, 50, 75, 100].map((p) => `M${left.toFixed(1)} ${(zero + sign * tall * p / 100).toFixed(1)}H${right.toFixed(1)}`).join('')}" stroke="${o.rule}" fill="none"/>`);
      for (const p of tall > f * 7 ? [50, 100] : [100]) out.push(text(left - f * 0.6, zero + sign * tall * p / 100 + f * 0.35, p, `text-anchor="end" fill="${o.dim}"`));
      s.mz.forEach((m, i) => {
        if (m < o.from || m > o.to) return;
        const x = X(m), y = Y(s.int[i]);
        d[!s.shared || s.shared[i] ? 'yes' : 'no'] += `M${x.toFixed(2)} ${zero.toFixed(1)}V${y.toFixed(2)}`;
        spots.push({ part, i, x, y });
        if (s.int[i] >= full * 0.02) labels.push({ part, x, y, v: s.int[i] / full, s: o.number(m, o.massDigits[part === 'up' ? 0 : 1]), sign });
      });
      const stroke = Math.max(o.line, Math.min(o.line * 2.2, (right - left) / (o.to - o.from) * 0.5));
      if (d.no) out.push(`<path d="${d.no}" stroke="${colour(part, o)}" stroke-opacity="${o.faint}" stroke-width="${stroke.toFixed(2)}" fill="none" clip-path="url(#${clip})"/>`);
      if (d.yes) out.push(`<path d="${d.yes}" stroke="${colour(part, o)}" stroke-width="${stroke.toFixed(2)}" fill="none" clip-path="url(#${clip})"/>`);
    };
    draw(up, 'up');
    if (down) draw(down, 'down');
    out.push(`<path d="M${left.toFixed(1)} ${zero.toFixed(1)}H${right.toFixed(1)}" stroke="${o.ink}" fill="none"/>`);
    const xt = ticks(o.from, o.to, (right - left) / (f * 6));
    out.push(`<path d="M${left.toFixed(1)} ${bottom.toFixed(1)}H${right.toFixed(1)}${xt.at.map((v) => `M${X(v).toFixed(1)} ${bottom.toFixed(1)}v${(f * 0.4).toFixed(1)}`).join('')}" stroke="${o.dim}" fill="none"/>`);
    for (const v of xt.at) out.push(text(X(v), bottom + f * 1.5, o.number(v, xt.digits), `text-anchor="middle" fill="${o.dim}"`));
    out.push(text((left + right) / 2, bottom + f * 2.7, o.xTitle, `text-anchor="middle" font-style="italic" fill="${o.ink}"`));
    out.push(text(0, 0, o.yTitle, `text-anchor="middle" fill="${o.ink}" transform="translate(${(f * 1.1).toFixed(1)} ${((top + bottom) / 2).toFixed(1)}) rotate(-90)"`));
    // names in the corner, then labels on the highest peaks that have room
    const boxes = [], halo = `stroke="${o.surface}" stroke-width="${(f * 0.25).toFixed(1)}" stroke-linejoin="round" paint-order="stroke"`;
    for (const [s, part] of [[up, 'up'], [down, 'down']]) {
      if (!s?.name) continue;
      const y = part === 'up' ? top + f * 0.8 : bottom - f * 0.45, name = cut(s.name, right - left, f), long = wide(name, f);
      out.push(text(right, y, name, `text-anchor="end" font-weight="bold" fill="${colour(part, o)}" ${halo}`));
      boxes.push([right - long, right, y - f, y + f * 0.2]);
    }
    const lf = f * 0.92;
    let count = { up: 0, down: 0 };
    for (const l of labels.sort((a, b) => b.v - a.v)) {
      if (count[l.part] >= o.labels) continue;
      const w = wide(l.s, lf) / 2 + lf * 0.12, y = l.sign < 0 ? l.y - f * 0.35 : l.y + f * 1.05, b = [l.x - w, l.x + w, y - lf * 0.9, y + lf * 0.1];
      if (b[0] < left - w || b[1] > o.W || boxes.some((q) => b[0] < q[1] && b[1] > q[0] && b[2] < q[3] && b[3] > q[2])) continue;
      if (spots.some((q) => q.part === l.part && Math.abs(q.x - l.x) > 0.5 && q.x > b[0] && q.x < b[1] && (l.sign < 0 ? q.y < b[3] : q.y > b[2]))) continue; // a line would run through it
      boxes.push(b); count[l.part]++;
      out.push(text(l.x, y, l.s, `text-anchor="middle" font-size="${lf.toFixed(1)}" fill="${o.ink}" ${halo}`));
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${o.W} ${o.H}" width="${o.size?.[0] ?? o.W}" height="${o.size?.[1] ?? o.H}" font-family="${esc(o.family)}" font-size="${f}" role="img" aria-label="${esc(o.alt ?? '')}">${out.join('')}</svg>`;
    return { svg, spots, left, right, top, bottom, zero, toMass: (x) => o.from + (x - left) / (right - left) * (o.to - o.from) };
  }

  // o: { W, H, font, ink, dim, wash, back, from, to, range, background, ticks: [{ t, on }], number, alt, xTitle }
  function total(run, o) {
    const f = o.font, left = f * 0.5, right = o.W - f * 0.5, bottom = o.H - f * 1.9, top = f * 0.6, X = (t) => left + (t - o.from) / (o.to - o.from) * (right - left);
    let hi = 0;
    for (let i = 0; i < run.t.length; i++) if (run.t[i] >= o.from && run.t[i] <= o.to && run.tic[i] > hi) hi = run.tic[i];
    const Y = (v) => bottom - v / (hi || 1) * (bottom - top), step = (o.to - o.from) / (right - left), out = [];
    const band = ([a, b], fill) => { const x = X(a), w = Math.max(2, X(b) - x); return `<rect x="${x.toFixed(1)}" y="0" width="${w.toFixed(1)}" height="${bottom.toFixed(1)}" fill="${fill}"/>`; };
    if (o.background) out.push(band(o.background, o.back));
    if (o.range) out.push(band(o.range, o.wash));
    let d = '', cell = -1, a = 0, b = 0; // the lowest and highest point of every pixel, so that no peak disappears
    const flush = () => { if (cell >= 0) d += `${d ? 'L' : 'M'}${(left + cell).toFixed(1)} ${Y(a).toFixed(1)}L${(left + cell).toFixed(1)} ${Y(b).toFixed(1)}`; };
    for (let i = 0; i < run.t.length; i++) {
      if (run.t[i] < o.from || run.t[i] > o.to) continue;
      const c = Math.round((run.t[i] - o.from) / step * 2) / 2;
      if (c !== cell) { flush(); cell = c; a = b = run.tic[i]; } else { a = Math.min(a, run.tic[i]); b = Math.max(b, run.tic[i]); }
    }
    flush();
    out.push(`<path d="${d}" stroke="${o.ink}" stroke-width="1.2" stroke-linejoin="round" fill="none"/>`);
    for (const k of o.ticks) if (k.t >= o.from && k.t <= o.to) out.push(`<path d="M${X(k.t).toFixed(1)} ${bottom.toFixed(1)}v${k.on ? -bottom : -f * 0.7}" stroke="${k.on ? o.mark : o.dim}" stroke-width="${k.on ? 2 : 1}"/>`);
    const xt = ticks(o.from, o.to, (right - left) / (f * 7));
    out.push(`<path d="M${left} ${bottom.toFixed(1)}H${right}${xt.at.map((v) => `M${X(v).toFixed(1)} ${bottom.toFixed(1)}v4`).join('')}" stroke="${o.dim}" fill="none"/>`);
    for (const v of xt.at) { const x = X(v); if (x > f * 2 && x < o.W - f * 5) out.push(`<text x="${x.toFixed(1)}" y="${(bottom + f * 1.4).toFixed(1)}" text-anchor="middle" fill="${o.dim}">${esc(o.number(v, xt.digits))}</text>`); }
    out.push(`<text x="${right}" y="${(bottom + f * 1.4).toFixed(1)}" text-anchor="end" fill="${o.dim}">${esc(o.xTitle)}</text>`);
    return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${o.W} ${o.H}" width="${o.W}" height="${o.H}" font-size="${f}" role="img" aria-label="${esc(o.alt)}">${out.join('')}</svg>`,
      toTime: (x) => Math.max(o.from, Math.min(o.to, o.from + (x - left) / (right - left) * (o.to - o.from))) };
  }

  // Tells Word and other programs how many centimetres wide the picture is.
  function pngSize(bytes, dpi) {
    const chunk = new Uint8Array(21), d = new DataView(chunk.buffer), perMeter = Math.round(dpi / 0.0254);
    d.setUint32(0, 9); chunk.set([112, 72, 89, 115], 4); d.setUint32(8, perMeter); d.setUint32(12, perMeter); chunk[16] = 1;
    let crc = ~0;
    for (let i = 4; i < 17; i++) { crc ^= chunk[i]; for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1; }
    d.setUint32(17, ~crc >>> 0);
    const out = new Uint8Array(bytes.length + 21); // after the signature and the IHDR chunk, together 33 bytes
    out.set(bytes.subarray(0, 33)); out.set(chunk, 33); out.set(bytes.subarray(33), 54);
    return out;
  }
  return { mirror, total, pngSize, ticks };
})();
globalThis.Figure = Figure;
