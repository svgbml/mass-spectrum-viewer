'use strict';
// A library is a set of spectra in a compact form, so that a hundred thousand of them fit in memory and in one file.
//   { about: { id, name, note }, n, start, mz, int, meta: { name: [], ... } }     peaks of spectrum i: start[i] to start[i + 1], m/z ascending, highest peak 999
// A single spectrum is { name, other, formula, cas, key, id, by, licence, form, kind, precursor, ion, polarity, energy, instrument, ri, mz, int }.
//   form: what the compound was turned into before the measurement, such as '3 TMS'
//   kind: 'ei' or 'ms2'; key: first 14 characters of the InChIKey, the same for every spectrum of one compound
const Library = (() => {
  const TEXTS = ['name', 'other', 'formula', 'cas', 'key', 'form', 'id', 'by', 'licence', 'kind', 'ion', 'polarity', 'energy', 'instrument'], NUMBERS = ['precursor', 'ri'];
  const REPEATED = new Set(['form', 'by', 'licence', 'kind', 'ion', 'polarity', 'energy', 'instrument']); // stored once, with a number per spectrum

  // Joins doubled masses, sorts, and scales the highest peak to 999.
  function tidy(mz, int, most = Infinity) {
    let at = [...mz.keys()].filter((i) => mz[i] > 0 && int[i] > 0 && Number.isFinite(mz[i]) && Number.isFinite(int[i]));
    if (at.length > most) at = at.sort((a, b) => int[b] - int[a]).slice(0, most);
    at.sort((a, b) => mz[a] - mz[b]);
    const m = [], v = [];
    let top = 0;
    for (const i of at) { if (m.length && mz[i] - m.at(-1) < 1e-4) v[v.length - 1] += int[i]; else { m.push(mz[i]); v.push(int[i]); } }
    for (const x of v) if (x > top) top = x;
    return { mz: Float64Array.from(m), int: Float64Array.from(v, (x) => x / top * 999) };
  }
  function make(about, spectra, most) {
    const good = spectra.map((s) => ({ s, p: tidy(s.mz, s.int, most) })).filter((x) => x.p.mz.length), start = new Uint32Array(good.length + 1);
    good.forEach((x, i) => { start[i + 1] = start[i] + x.p.mz.length; });
    const mz = new Float32Array(start.at(-1)), int = new Float32Array(start.at(-1)), meta = {};
    good.forEach((x, i) => { mz.set(x.p.mz, start[i]); int.set(x.p.int, start[i]); });
    for (const k of TEXTS) meta[k] = good.map((x) => x.s[k] ?? '');
    for (const k of NUMBERS) meta[k] = good.map((x) => x.s[k] ?? null);
    return { about, n: good.length, start, mz, int, meta };
  }
  function get(lib, i) {
    const s = { mz: Float64Array.from(lib.mz.subarray(lib.start[i], lib.start[i + 1])), int: Float64Array.from(lib.int.subarray(lib.start[i], lib.start[i + 1])) };
    for (const k in lib.meta) s[k] = lib.meta[k][i];
    return s;
  }

  // On disk: gzip of [length of the text, text, peaks per spectrum, m/z, intensity]. The text is JSON with the names.
  // m/z in steps of 0.0001 as the difference with the peak before it, with the first byte of every number together, and so on: that packs far better.
  const squeeze = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
  async function pack(lib) {
    const meta = {};
    for (const k in lib.meta) {
      if (!REPEATED.has(k)) { meta[k] = lib.meta[k]; continue; }
      const list = [...new Set(lib.meta[k])], at = new Map(list.map((v, i) => [v, i]));
      meta[k] = { list, at: lib.meta[k].map((v) => at.get(v)) };
    }
    const text = new TextEncoder().encode(JSON.stringify({ format: 1, about: lib.about, n: lib.n, meta })), peaks = lib.mz.length;
    const out = new Uint8Array(4 + text.length + lib.n * 4 + peaks * 6), d = new DataView(out.buffer);
    d.setUint32(0, text.length, true);
    out.set(text, 4);
    let at = 4 + text.length;
    for (let i = 0; i < lib.n; i++, at += 4) d.setUint32(at, lib.start[i + 1] - lib.start[i], true);
    for (let i = 0, k = 0; i < lib.n; i++) {
      for (let last = 0; k < lib.start[i + 1]; k++) {
        const now = Math.round(lib.mz[k] * 1e4), step = now - last, v = Math.max(1, Math.round(lib.int[k] * 10));
        last = now;
        for (let p = 0; p < 4; p++) out[at + p * peaks + k] = step >>> (8 * p);
        out[at + 4 * peaks + k] = v; out[at + 5 * peaks + k] = v >> 8;
      }
    }
    return squeeze(out, new CompressionStream('gzip'));
  }
  async function unpack(bytes) {
    const b = await squeeze(bytes, new DecompressionStream('gzip')), d = new DataView(b.buffer), size = d.getUint32(0, true);
    const { format, about, n, meta } = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + size)));
    if (format !== 1) throw new Error('format');
    for (const k in meta) if (!Array.isArray(meta[k])) { const { list, at } = meta[k]; meta[k] = at.map((i) => list[i]); }
    let at = 4 + size;
    const start = new Uint32Array(n + 1);
    for (let i = 0; i < n; i++, at += 4) start[i + 1] = start[i] + d.getUint32(at, true);
    const peaks = start[n], mz = new Float32Array(peaks), int = new Float32Array(peaks);
    for (let i = 0, k = 0; i < n; i++) {
      for (let last = 0; k < start[i + 1]; k++) {
        last += b[at + k] + b[at + peaks + k] * 256 + b[at + 2 * peaks + k] * 65536 + b[at + 3 * peaks + k] * 16777216;
        mz[k] = last / 1e4;
        int[k] = (b[at + 4 * peaks + k] + b[at + 5 * peaks + k] * 256) / 10;
      }
    }
    return { about, n, start, mz, int, meta };
  }
  return { tidy, make, get, pack, unpack };
})();
if (typeof module !== 'undefined') module.exports = Library;
