'use strict';
// Reads files. Everything here works on bytes and names, without a screen, so test.js can run it.
// The readers for .ms, .cdf and mzML come from https://github.com/svgbml/chromatogram-viewer.
// file() returns { runs, spectra, libraries }.
//   run: { name, format, sample, date, t, tic, start, mz, int, fragments }   t in minutes; the peaks of scan i are start[i] to start[i + 1]
//   fragments: MS/MS scans, [{ t, precursor, polarity, energy, mz, int }]
// ReadError.code is the name of a text in text.js.
class ReadError extends Error { constructor(code) { super(code); this.code = code; } }
globalThis.ReadError = ReadError;
const Read = (() => {
  const fail = (code) => { throw new ReadError(code); };
  const latin = (b, from, to) => { let s = ''; for (let i = from; i < to; i++) s += String.fromCharCode(b[i]); return s; };
  const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
  const clean = (s) => String(s ?? '').replace(/\0/g, '').trim();

  // ---------- Agilent ChemStation and MassHunter GC/MS: .ms ----------
  // A length byte, then the text: one byte per character in the old versions, two in the new ones.
  function pascal(b, at, wide) {
    if (at >= b.length) return '';
    const n = b[at], from = at + 1;
    if (from + n * (wide ? 2 : 1) > b.length) return '';
    return clean(wide ? new TextDecoder('utf-16le').decode(b.subarray(from, from + n * 2)) : latin(b, from, from + n));
  }
  function agilentMs(b) {
    const d = view(b);
    if (b.length < 512) fail('cutOff');
    const lc = pascal(b, 4, false) === 'MSD Spectral File';
    const claimed = lc ? d.getUint32(278) : d.getUint16(322, true);
    const t = [], tic = [], start = [0], mz = [], int = [];
    let at = d.getUint16(266) * 2 - 2;
    while (t.length < claimed && at + 28 <= b.length) {
      const words = d.getUint16(at), n = d.getUint16(at + 12);
      if (words !== 14 + 2 * n || at + words * 2 > b.length) break;
      t.push(d.getInt32(at + 2) / 60000);
      for (let i = 0, p = at + 18; i < n; i++, p += 4) {
        const c = d.getUint16(p + 2);
        mz.push(d.getUint16(p) / 20); int.push((c & 0x3fff) * 8 ** (c >> 14)); // two bits hold a power of eight
      }
      start.push(mz.length);
      tic.push(d.getUint32(at + words * 2 - 4));
      at += words * 2;
    }
    if (!t.length) fail('empty');
    const time = Float64Array.from(t);
    return { format: 'Agilent .ms', sample: pascal(b, 24, false), date: pascal(b, 178, false),
      tic: Float64Array.from(tic), fragments: [], t: time, start: Uint32Array.from(start), mz: Float64Array.from(mz), int: Float64Array.from(int) };
  }

  // ---------- zip ----------
  async function inflate(bytes, how) {
    const out = new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream(how)));
    try { return new Uint8Array(await out.arrayBuffer()); } catch { return fail('cutOff'); }
  }
  function zipList(b) {
    const d = view(b);
    let end = b.length - 22;
    while (end >= 0 && d.getUint32(end, true) !== 0x06054b50) end--;
    if (end < 0) fail('cutOff');
    const files = new Map();
    let at = d.getUint32(end + 16, true);
    for (let i = d.getUint16(end + 10, true); i > 0 && at + 46 <= b.length; i--) {
      const n = d.getUint16(at + 28, true), how = d.getUint16(at + 10, true), size = d.getUint32(at + 20, true), from = d.getUint32(at + 42, true);
      files.set(new TextDecoder().decode(b.subarray(at + 46, at + 46 + n)), async () => {
        const body = from + 30 + d.getUint16(from + 26, true) + d.getUint16(from + 28, true), raw = b.subarray(body, body + size);
        return how === 0 ? raw : how === 8 ? inflate(raw, 'deflate-raw') : fail('unknown');
      });
      at += 46 + n + d.getUint16(at + 30, true) + d.getUint16(at + 32, true);
    }
    return files;
  }
  const unxml = (s) => s.replace(/&(lt|gt|quot|apos|amp|#\d+|#x[\da-f]+);/gi, (_, e) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[e.toLowerCase()]
    ?? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1))));

  // ---------- AIA / ANDI: a netCDF-3 file, for a detector (ASTM E1947) or a mass spectrometer (ASTM E2077) ----------
  function netcdf(b) {
    const d = view(b), sizes = [0, 1, 1, 2, 4, 4, 8];
    let at = 4;
    const u32 = () => { at += 4; return d.getUint32(at - 4); };
    const skip = (n) => { at += Math.ceil(n / 4) * 4; };
    const word = () => { const n = u32(), s = latin(b, at, at + n); skip(n); return s; };
    const text = (from, n) => { const s = b.subarray(from, from + n), z = s.indexOf(0), c = z < 0 ? s : s.subarray(0, z); try { return new TextDecoder('utf-8', { fatal: true }).decode(c).trim(); } catch { return latin(c, 0, c.length).trim(); } };
    const one = (type, p) => (type === 1 ? d.getInt8(p) : type === 3 ? d.getInt16(p) : type === 4 ? d.getInt32(p) : type === 5 ? d.getFloat32(p) : d.getFloat64(p));
    const list = (tag, each) => { const found = u32(), n = u32(); if (found !== tag && (found || n)) fail('cutOff'); return Array.from({ length: n }, each); };
    const attributes = () => Object.fromEntries(list(12, () => { const k = word(), type = u32(), n = u32(), v = type === 2 ? text(at, n) : n ? one(type, at) : null; skip(n * sizes[type]); return [k, v]; }));
    let records = u32();
    const dims = list(10, () => { word(); return u32(); });
    const about = attributes();
    const vars = list(11, () => {
      const v = { name: word() }, n = u32();
      v.dims = Array.from({ length: n }, () => dims[u32()]);
      Object.assign(v, { about: attributes(), type: u32(), size: u32() });
      if (b[3] === 2) at += 4; // 64-bit offsets; a file over 4 GB cannot be opened here anyway
      v.from = u32();
      return v;
    });
    const recordVars = vars.filter((v) => v.dims[0] === 0), stride = recordVars.length === 1
      ? recordVars[0].dims.slice(1).reduce((p, q) => p * q, sizes[recordVars[0].type]) : recordVars.reduce((s, v) => s + v.size, 0);
    if (records === 0xffffffff) records = stride ? Math.floor((b.length - Math.min(...recordVars.map((v) => v.from))) / stride) : 0;
    const find = (name) => vars.find((v) => v.name === name);
    return { about, attr: (name, key) => find(name)?.about[key],
      numbers(name) {
        const v = find(name);
        if (!v || v.type === 2) return null;
        const inRecord = v.dims[0] === 0, per = (inRecord ? v.dims.slice(1) : v.dims).reduce((p, q) => p * q, 1), n = inRecord ? records * per : per;
        const place = (i) => v.from + (inRecord ? Math.floor(i / per) * stride + (i % per) * sizes[v.type] : i * sizes[v.type]);
        if (n && place(n - 1) + sizes[v.type] > b.length) fail('cutOff');
        return Float64Array.from({ length: n }, (_, i) => one(v.type, place(i)));
      },
      texts(name) {
        const v = find(name);
        if (!v || v.type !== 2) return null;
        const width = v.dims.at(-1), inRecord = v.dims[0] === 0, n = inRecord ? records : v.dims.slice(0, -1).reduce((p, q) => p * q, 1);
        return Array.from({ length: n }, (_, i) => text(v.from + i * (inRecord ? stride : width), width));
      } };
  }
  function stamp(s) { // 20260514093000+0200
    const m = clean(s).match(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)/);
    return m ? `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}` : clean(s);
  }
  const plain = (a) => !!a?.length && a.every((v, i) => Number.isFinite(v) && Math.abs(v) < 9e36 && (i === 0 || v >= a[i - 1]));
  function aia(b) {
    const f = netcdf(b), scans = f.numbers('scan_acquisition_time');
    if (!scans) fail('noSpectra');
    const t = scans.map((s) => s / 60), mz = f.numbers('mass_values'), index = f.numbers('scan_index'), count = f.numbers('point_count');
    const int = f.numbers('intensity_values'), factor = (name) => f.attr(name, 'scale_factor') || 1;
    if (!plain(t) || !t.length || !mz || !int || !count || mz.length !== int.length) fail('empty');
    const mzFactor = factor('mass_values'), intFactor = factor('intensity_values'), start = new Uint32Array(t.length + 1), kept = [], keptInt = [];
    for (let s = 0, next = 0; s < t.length; s++) {
      const from = index?.[s] >= 0 ? index[s] : next;
      for (let i = from; i < Math.min(from + count[s], mz.length); i++) { kept.push(mz[i] * mzFactor); keptInt.push(int[i] * intFactor); }
      next = from + count[s];
      start[s + 1] = kept.length;
    }
    const spectra = { t, start, mz: Float64Array.from(kept), int: Float64Array.from(keptInt) };
    let tic = f.numbers('total_intensity');
    if (!tic || tic.length !== t.length || !tic.some((v) => v > 0 && v < 9e36)) tic = total(spectra);
    return { format: 'AIA .cdf', sample: clean(f.about.sample_name || f.about.experiment_title), date: stamp(f.about.injection_date_time_stamp || f.about.experiment_date_time_stamp),
      tic: tic.map((v) => (Math.abs(v) < 9e36 ? v : 0)), fragments: [], ...spectra };
  }
  function total(s) {
    return Float64Array.from({ length: s.t.length }, (_, i) => { let sum = 0; for (let k = s.start[i]; k < s.start[i + 1]; k++) sum += s.int[k]; return sum; });
  }

  // ---------- mzML ----------
  const fromBase64 = (s) => (Uint8Array.fromBase64 ? Uint8Array.fromBase64(s) : Uint8Array.from(atob(s.replace(/\s/g, '')), (c) => c.charCodeAt(0)));
  const TIME = { 'UO:0000010': 1 / 60, 'UO:0000028': 1 / 60000, 'UO:0000031': 1, 'MS:1000038': 1 };
  async function mzml(text) {
    const groups = new Map([...text.slice(0, text.search(/<(spectrumList|chromatogramList)\b/)).matchAll(/<referenceableParamGroup [^>]*id="([^"]*)"[^>]*>([\s\S]*?)<\/referenceableParamGroup>/g)].map((m) => [m[1], m[2]]));
    const whole = (s) => s.replace(/<referenceableParamGroupRef [^>]*ref="([^"]*)"[^>]*>/g, (_, id) => groups.get(id) ?? '');
    const has = (s, id) => s.includes(`accession="${id}"`) && new RegExp(`<cvParam[^>]*\\saccession="${id}"`).test(s);
    const param = (s, id) => { const tag = s.match(new RegExp(`<cvParam[^>]*\\saccession="${id}"[^>]*>`))?.[0]; return tag && { value: Number(tag.match(/\svalue="([^"]*)"/)?.[1]), unit: tag.match(/unitAccession="([^"]*)"/)?.[1] }; };
    async function array(s) {
      if (/MS:10023(12|13|14)|MS:1002746|MS:1002747|MS:1002748/.test(s)) fail('numpress');
      let bytes = fromBase64(s.match(/<binary>([^<]*)</)?.[1] ?? '');
      if (has(s, 'MS:1000574') && bytes.length) bytes = await inflate(bytes, 'deflate');
      const d = view(bytes);
      return has(s, 'MS:1000521') ? Float64Array.from({ length: bytes.length >> 2 }, (_, i) => d.getFloat32(i * 4, true)) : Float64Array.from({ length: bytes.length >> 3 }, (_, i) => d.getFloat64(i * 8, true));
    }
    const arrays = (s) => [...s.matchAll(/<binaryDataArray [\s\S]*?<\/binaryDataArray>/g)].map((m) => m[0]);
    function* parts(tag) { for (let at = text.indexOf(`<${tag} `); at >= 0;) { const end = text.indexOf(`</${tag}>`, at); if (end < 0) return; yield whole(text.slice(at, end)); at = text.indexOf(`<${tag} `, end); } }
    const t = [], tic = [], start = [0], mz = [], int = [], fragments = [];
    let n = 0;
    for (const s of parts('spectrum')) {
      const list = arrays(s), m = list.find((a) => has(a, 'MS:1000514')), i = list.find((a) => has(a, 'MS:1000515'));
      if (!m || !i) continue;
      const time = param(s, 'MS:1000016'), at = time ? time.value * (TIME[time.unit] ?? 1) : n, level = param(s, 'MS:1000511')?.value || 1;
      n++;
      const mv = await array(m), iv = await array(i), keep = [...mv.keys()].filter((k) => iv[k] > 0);
      if (level > 1) {
        if (level > 2 || !keep.length) continue;
        fragments.push({ t: at, precursor: param(s, 'MS:1000744')?.value || param(s, 'MS:1000827')?.value || null, polarity: has(s, 'MS:1000129') ? '-' : has(s, 'MS:1000130') ? '+' : '',
          energy: param(s, 'MS:1000045')?.value || '', mz: Float64Array.from(keep, (k) => mv[k]), int: Float64Array.from(keep, (k) => iv[k]) });
        continue;
      }
      let sum = 0;
      for (const k of keep) { mz.push(mv[k]); int.push(iv[k]); sum += iv[k]; }
      t.push(at); tic.push(param(s, 'MS:1000285')?.value || sum); start.push(mz.length);
    }
    if (!t.length && !fragments.length) fail('noSpectra');
    if (t.length && !plain(t)) { // scans that are not in order of time, as in a file with a few chosen spectra
      const old = [t.slice(), tic.slice(), start.slice(), mz.slice(), int.slice()], order = [...t.keys()].sort((a, b) => t[a] - t[b]);
      for (const a of [t, tic, start, mz, int]) a.length = 0;
      start.push(0);
      for (const k of order) { t.push(old[0][k]); tic.push(old[1][k]); for (let i = old[2][k]; i < old[2][k + 1]; i++) { mz.push(old[3][i]); int.push(old[4][i]); } start.push(mz.length); }
    }
    return { format: 'mzML', sample: unxml(text.match(/<sample [^>]*\sname="([^"]*)"/)?.[1] ?? ''), date: clean(text.match(/<run [^>]*startTimeStamp="([^"]*)"/)?.[1]).replace('T', ' ').replace('Z', ' UTC'),
      tic: Float64Array.from(tic), fragments, t: Float64Array.from(t), start: Uint32Array.from(start), mz: Float64Array.from(mz), int: Float64Array.from(int) };
  }

  // ---------- text ----------
  function decode(b) {
    if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
    if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
    if (b.subarray(0, 4096).includes(0)) fail('unknown');
    try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); }
  }

  // ---------- which kind of file ----------
  async function file(name, b, inside = false) {
    const none = { runs: [], spectra: [], libraries: [] }, base = name.split('/').pop(), short = base.replace(/\.[^.]+$/, '');
    if (!b.length) fail('empty');
    const head = latin(b, 0, Math.min(b.length, 64)), run = (r) => ({ ...none, runs: [{ name: r.sample || short, file: base, ...r }] });
    try {
      if (head.startsWith('CDF') && (b[3] === 1 || b[3] === 2)) return run(aia(b));
      if (head.startsWith('\x012\0\0')) return run(agilentMs(b));
      if (head.startsWith('\x1f\x8b')) {
        if (/\.mslib$/i.test(name)) { try { return { ...none, libraries: [await Library.unpack(b)] }; } catch { fail('cutOff'); } }
        return file(name.replace(/\.gz$/i, ''), await inflate(b, 'gzip'), true);
      }
      if (head.startsWith('PK\x03\x04')) { // a library is often offered as a zip file
        if (inside) return none;
        const all = { runs: [], spectra: [], libraries: [] };
        for (const [n, get] of zipList(b)) {
          if (!/\.(msp|mgf|jdx|jca|jcamp|hpj|dx|txt|cdf|mzml|ms|mslib)$/i.test(n)) continue;
          try { const r = await file(n, await get(), true); for (const k in all) for (const x of r[k]) all[k].push(x); } catch (e) { if (!(e instanceof ReadError)) throw e; } // a read-me next to the data
        }
        return all.runs.length + all.spectra.length + all.libraries.length ? all : fail(['PEAK.DB', 'PEAK.INU', 'USER.DBU', 'NAME.INU'].some((x) => [...zipList(b).keys()].some((n) => n.toUpperCase().endsWith(x))) ? 'nist' : [...zipList(b).keys()].some((n) => /\.l\//i.test(n)) ? 'agilentLibrary' : 'zipEmpty');
      }
    } catch (e) { if (e instanceof RangeError) fail('cutOff'); throw e; } // a read past the end
    if (/\.(dbu|inu|db|msd)$/i.test(name)) fail('nist');
    if (/\.l$/i.test(name)) fail('agilentLibrary');
    if (head.startsWith('\xd0\xcf\x11\xe0')) fail('shimadzuRaw');
    if (head.startsWith('\x01\xa1F\0i\0n\0')) fail('thermoRaw');
    if (b.length > 5e8) fail('tooBig'); // browsers cannot hold a longer text
    const text = decode(b).replace(/^\uFEFF/, '');
    if (/<(indexed)?mzML\b/.test(text.slice(0, 2000))) return run(await mzml(text));
    if (/^\s*[<{]/.test(text)) fail('unknown');
    const spectra = Spectra.parse(text, short);
    if (!spectra.length || (spectra.length === 1 && spectra[0].mz.length < 2 && !/peaks|PEAK/i.test(text))) fail('noSpectra');
    return { ...none, spectra };
  }
  return { file };
})();
globalThis.Read = Read;
