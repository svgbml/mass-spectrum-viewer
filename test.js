// node --test    (only invented data, and the library that is part of the program)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const TOOL = require('./tool.js');
globalThis.Library = require('./library.js');
globalThis.Spectra = require('./spectra.js');
for (const f of ['kit-text', 'kit', 'libraries', 'read', 'scans', 'figure', 'example', 'text']) require(`./${f}.js`);
const Match = globalThis.Match = require('./match.js');
require('./practice.js');
const read = (f) => fs.readFileSync(`${__dirname}/${f}`, 'utf8');
const bytes = (s) => new TextEncoder().encode(s);
const close = (a, b, d = 1e-6) => assert.ok(Math.abs(a - b) <= d, `${a} is not ${b}`);
const built = Library.unpack(new Uint8Array(Buffer.from(BUILT_IN, 'base64')));
const code = (c) => (e) => e.code === c;

test('MSP: two styles, names, numbers and peaks', () => {
  const [a, b] = Spectra.parse('Name: One\r\nSynon: Uno\r\nFormula: C2H6O\r\nCAS#: 64-17-5;  NIST#: 12\r\nNum Peaks: 3\r\n31 999; 45 500;\r\n46 200;\r\n\r\nNAME: Two\nPRECURSORMZ: 304.1543\nPRECURSORTYPE: [M+H]+\nIONMODE: Positive\nINCHIKEY: ZPUCINDJVBIVPJ-LJISPDSOSA-N\nNum Peaks: 2\n182.1176\t100 "a 1"\n82.0651\t40\n');
  assert.deepEqual([a.name, a.other, a.cas, a.id, a.kind, a.mz, a.int], ['One', 'Uno', '64-17-5', 'NIST 12', 'ei', [31, 45, 46], [999, 500, 200]]);
  assert.deepEqual([b.name, b.kind, b.precursor, b.ion, b.polarity, b.key, b.mz], ['Two', 'ms2', 304.1543, '[M+H]+', '+', 'ZPUCINDJVBIVPJ', [182.1176, 82.0651]]);
});
test('MGF, MassBank and lists', () => {
  const [m] = Spectra.parse('BEGIN IONS\nTITLE=scan 5\nPEPMASS=195.0877 1000\nCHARGE=1+\n138.066 100\n110.071 20\nEND IONS\n');
  assert.deepEqual([m.precursor, m.polarity, m.kind, m.mz], [195.0877, '+', 'ms2', [138.066, 110.071]]);
  const [r] = Spectra.parse('ACCESSION: X-1\nRECORD_TITLE: Thing; GC-EI-TOF; MS; 2 TMS; BP:73\nAUTHORS: A, B\nLICENSE: CC BY\nCH$NAME: Thing\nCH$FORMULA: C3H8\nAC$INSTRUMENT_TYPE: GC-EI-TOF\nAC$MASS_SPECTROMETRY: MS_TYPE MS\nPK$PEAK: m/z int. rel.int.\n  73 50 999\n  147 5 100\n//\n');
  assert.deepEqual([r.name, r.form, r.by, r.licence, r.kind, r.mz, r.int], ['Thing', '2 TMS', 'A, B', 'CC BY', 'ei', [73, 147], [50, 5]]);
  for (const s of ['43 100\n58 35', '43:100 58:35', '43 100; 58 35', 'm/z;intensiteit\n43,0;100,0\n58,0;35,0', 'nr\tm/z\tint\n1\t43\t100\n2\t58\t35', '43,100\n58,35']) assert.deepEqual([Spectra.parse(s)[0].mz, Spectra.parse(s)[0].int], [[43, 58], [100, 35]], s);
  assert.equal(Spectra.parse('no peaks here').length, 0);
});
test('JCAMP-DX: a library with numbered titles, the name in CAS NAME and no END lines', async () => {
  const one = (n, name, mz) => `##TITLE=Library Entry ${n}\r\n##JCAMPDX=Revision 4.10\r\n##DATA TYPE=MASS SPECTRUM\r\n##NAMES=Some library 1\r\n##CAS NAME=${name}\r\n##NPOINTS= 2\r\n##XYDATA=(XY..XY)\r\n    ${mz}        420\r\n    ${mz + 1}       4934\r\n`;
  const { spectra } = await Read.file('lib.HPJ', new TextEncoder().encode(one(1, 'First', 40) + one(2, 'Sec\r\nond', 50) + one(3, 'Third', 60)));
  assert.deepEqual(spectra.map((s) => [s.name, s.mz[0], s.mz.length]), [['First', 40, 2], ['Second', 50, 2], ['Third', 60, 2]]);
});

test('JCAMP-DX: several blocks, and other kinds of spectra are refused', async () => {
  const one = (name) => `##TITLE=${name}\n##JCAMP-DX=4.24\n##DATA TYPE=MASS SPECTRUM\n##CAS REGISTRY NO=67-64-1\n##MOLFORM=C3 H6 O\n##NPOINTS=3\n##PEAK TABLE=(XY..XY)\n15,120 43,9999\n58,2480\n##END=\n`;
  const list = Spectra.parse(one('A') + one('B'));
  assert.deepEqual(list.map((s) => [s.name, s.formula, s.cas, s.mz.length]), [['A', 'C3H6O', '67-64-1', 3], ['B', 'C3H6O', '67-64-1', 3]]);
  await assert.rejects(Read.file('x.jdx', bytes('##TITLE=x\n##DATA TYPE=INFRARED SPECTRUM\n##PEAK TABLE=(XY..XY)\n1700,1 1600,2\n##END=\n')), code('notMass'));
});

test('a library survives being packed', async () => {
  const lib = Library.make({ id: 'x', name: 'X' }, [{ name: 'a', kind: 'ms2', precursor: 300.1234, by: 'me', mz: [100.1234, 50.0001, 50.00011], int: [10, 4, 1] }, { name: 'b', kind: 'ei', mz: [], int: [] }, { name: 'c', kind: 'ei', by: 'me', mz: [40, 41], int: [3, 0] }]);
  const back = await Library.unpack(await Library.pack(lib));
  assert.equal(back.n, 2);
  assert.deepEqual([back.meta.name, back.meta.by, back.meta.precursor], [['a', 'c'], ['me', 'me'], [300.1234, null]]);
  const a = Library.get(back, 0);
  close(a.mz[1], 100.1234, 1e-4); close(a.int[1], 999, 0.1); close(a.int[0], 499.5, 0.1);
});
test('the libraries are what the program says they are', async () => {
  const lib = await built;
  assert.equal(lib.n, LIBRARIES[0].spectra);
  assert.ok(lib.meta.licence.every((l) => ['CC0', 'CC BY', 'CC BY-SA', 'dl-de/by-2-0'].includes(l)), 'only open licences inside the program');
  assert.ok(lib.meta.by.every(Boolean) && lib.meta.id.every(Boolean));
  for (const about of LIBRARIES.slice(1)) {
    const b = fs.readFileSync(`${__dirname}/libraries/${about.id}.mslib`), l = await Library.unpack(b);
    assert.equal(require('node:crypto').createHash('sha256').update(b).digest('hex'), about.sha256);
    assert.equal(l.n, about.spectra);
    assert.ok(l.meta.licence.every((x) => x && !x.includes('ND')) && l.meta.by.every(Boolean));
  }
});

test('EI search: identical, without a shared peak, and a mixture', async () => {
  const lib = Library.make({ id: 'x', name: 'X' }, [{ name: 'a', kind: 'ei', mz: [43, 58], int: [100, 25] }, { name: 'b', kind: 'ei', mz: [77, 105], int: [50, 100] }]);
  const { hits, compared } = Match.search({ mz: [43.1, 58.05], int: [100, 25] }, [lib], { kind: 'ei' });
  assert.equal(compared, 2); assert.equal(hits.length, 1);
  close(hits[0].forward, 1); close(hits[0].reverse, 1);
  const mix = Match.search({ mz: [43, 58, 77, 105], int: [100, 25, 50, 100] }, [lib], { kind: 'ei' }).hits.find((h) => h.i === 0);
  // weights: root of the intensity times the mass. a: 43 and 29; b adds 77 * root(0.5) and 105
  const a2 = 43 ** 2 + 29 ** 2;
  close(mix.reverse, 1); close(mix.forward, a2 / (a2 + 77 ** 2 / 2 + 105 ** 2));
  assert.equal(Match.search({ mz: [43, 58], int: [100, 25] }, [lib], { kind: 'ei', low: 50 }).hits[0].common, 1);
});
test('EI search finds caffeine from another laboratory', async () => {
  const lib = await built, i = lib.meta.id.indexOf('MSBNK-Osaka_Univ-OUF00133'), q = Library.get(lib, i);
  const others = Library.make({ id: 'rest', name: 'rest' }, Array.from({ length: lib.n }, (_, k) => k).filter((k) => !lib.meta.id[k].startsWith('MSBNK-Osaka')).map((k) => Library.get(lib, k)));
  assert.equal(others.meta.name[Match.search(q, [others], { kind: 'ei' }).hits[0].i], 'Caffeine');
});
test('MS/MS search: entropy, tolerance, precursor and polarity', () => {
  const lib = Library.make({ id: 'x', name: 'X' }, [{ name: 'a', kind: 'ms2', precursor: 200, polarity: '+', mz: [100, 120], int: [100, 100] }, { name: 'b', kind: 'ms2', precursor: 250, polarity: '-', mz: [100, 140], int: [100, 100] }]);
  const q = { mz: [100.005, 120.005], int: [50, 50] }, go = (o) => Match.search(q, [lib], { kind: 'ms2', tol: 0.02, unit: 'Da', ...o }).hits.map((h) => [h.lib.meta.name[h.i], Math.round(h.forward * 100)]);
  assert.deepEqual(go({}), [['a', 100], ['b', 50]]); // half of the ions shared gives half of the similarity
  assert.deepEqual(go({ precursor: 200.01 }), [['a', 100]]);
  assert.deepEqual(go({ polarity: '-' }), [['b', 50]]);
  assert.deepEqual(go({ tol: 10, unit: 'ppm' }), []);
});

// A small netCDF file in the layout of ASTM E2077, made here so that no measured file is needed.
function cdf(scans) {
  const n = scans.length, points = scans.flatMap((s) => s.peaks), out = [], u32 = (v) => out.push(v >>> 24 & 255, v >>> 16 & 255, v >>> 8 & 255, v & 255), word = (s) => { u32(s.length); for (let i = 0; i < Math.ceil(s.length / 4) * 4; i++) out.push(s.charCodeAt(i) || 0); };
  const vars = [['scan_acquisition_time', 0, scans.map((s) => s.t)], ['scan_index', 0, scans.map((_, i) => scans.slice(0, i).reduce((p, s) => p + s.peaks.length, 0))], ['point_count', 0, scans.map((s) => s.peaks.length)], ['mass_values', 1, points.map((p) => p[0])], ['intensity_values', 1, points.map((p) => p[1])]];
  const build = (from) => {
    out.length = 0; out.push(67, 68, 70, 1); u32(0); u32(10); u32(2); word('scan_number'); u32(n); word('point_number'); u32(points.length); u32(0); u32(0); u32(11); u32(vars.length);
    for (const [name, dim, v] of vars) { word(name); u32(1); u32(dim); u32(0); u32(0); u32(6); u32(v.length * 8); u32(from); from += v.length * 8; }
  };
  build(0); build(out.length);
  const data = new DataView(new ArrayBuffer(vars.reduce((s, v) => s + v[2].length * 8, 0)));
  vars.flatMap((v) => v[2]).forEach((v, i) => data.setFloat64(i * 8, v));
  return Uint8Array.from([...out, ...new Uint8Array(data.buffer)]);
}
test('AIA: scans, mean and background', async () => {
  const back = [[207.1, 50]], peak = (h) => [[43.1, h], [58.0, h / 2], [207.1, 50]];
  const { runs: [run] } = await Read.file('run.cdf', cdf([{ t: 60, peaks: back }, { t: 120, peaks: back }, { t: 180, peaks: peak(100) }, { t: 240, peaks: peak(300) }, { t: 300, peaks: back }]));
  assert.deepEqual([...run.t], [1, 2, 3, 4, 5]); assert.deepEqual([...run.tic], [50, 50, 200, 500, 50]);
  assert.deepEqual(Scans.top(run), [3, 5]);
  const s = Scans.spectrum(run, [3, 4], null);
  assert.equal(s.scans, 2); assert.deepEqual([...s.int], [200, 100, 50]);
  assert.deepEqual([...Scans.spectrum(run, [3, 4], [1, 2]).mz].map(Math.round), [43, 58]);
});
test('mzML: full scans in order of time and MS/MS scans', async () => {
  const pack = (v) => Buffer.from(Float64Array.from(v).buffer).toString('base64'), cv = (id, more = '') => `<cvParam cvRef="MS" accession="${id}" name="x"${more}/>`;
  const scan = (level, t, mz, int, extra = '') => `<spectrum index="0" id="a" defaultArrayLength="${mz.length}">${cv('MS:1000511', ` value="${level}"`)}${cv('MS:1000130')}${cv('MS:1000016', ` value="${t}" unitAccession="UO:0000010"`)}${extra}<binaryDataArrayList count="2"><binaryDataArray encodedLength="1">${cv('MS:1000523')}${cv('MS:1000576')}${cv('MS:1000514')}<binary>${pack(mz)}</binary></binaryDataArray><binaryDataArray encodedLength="1">${cv('MS:1000523')}${cv('MS:1000576')}${cv('MS:1000515')}<binary>${pack(int)}</binary></binaryDataArray></binaryDataArrayList></spectrum>`;
  const { runs: [run] } = await Read.file('run.mzML', bytes(`<?xml version="1.0"?><mzML><run id="r"><spectrumList count="3">${scan(1, 120, [100, 200.5], [5, 6])}${scan(1, 60, [101], [7])}${scan(2, 90, [82.0651, 182.1176], [1, 9], cv('MS:1000744', ' value="304.1543"'))}</spectrumList></run></mzML>`));
  assert.deepEqual([[...run.t], [...run.tic], [...run.mz]], [[1, 2], [7, 11], [101, 100, 200.5]]);
  assert.deepEqual([run.fragments.length, run.fragments[0].precursor, run.fragments[0].polarity, [...run.fragments[0].mz]], [1, 304.1543, '+', [82.0651, 182.1176]]);
});
test('a curve becomes peaks', () => {
  const mz = [], int = [];
  for (const [at, h] of [[100, 10], [100.1, 50], [150.05, 100]]) for (let k = -10; k <= 10; k++) { mz.push(at + k * 0.003); int.push(h * Math.exp(-((k / 4) ** 2))); }
  const [m, v] = Scans.centroid(mz, int);
  assert.equal(m.length, 3); close(m[0], 100, 1e-4); close(m[2], 150.05, 1e-6); close(v[1], 50);
});
test('files that cannot be read say why', async () => {
  await assert.rejects(Read.file('a.raw', bytes('\u0001')), (e) => e instanceof ReadError);
  await assert.rejects(Read.file('NAME.DBU', bytes('abc')), code('nist'));
  await assert.rejects(Read.file('x.txt', bytes('')), code('empty'));
  await assert.rejects(Read.file('x.txt', bytes('just words')), code('noSpectra'));
  await assert.rejects(Read.file('x.cdf', cdf([{ t: 1, peaks: [[43, 1]] }, { t: 2, peaks: [[43, 1]] }]).slice(0, -12)), code('cutOff'));
});
test('the example run gives its own compounds back', async () => {
  const lib = await built, run = Example.run(lib, 'x');
  const names = Example.peaks.map(([id, t]) => { const s = Scans.spectrum(run, [t - 0.02, t + 0.02], [5.5, 6.5]), h = Match.search(s, [lib], { kind: 'ei' }).hits[0]; return [h.lib.meta.key[h.i], lib.meta.key[lib.meta.id.indexOf(id)]]; });
  for (const [found, real] of names) assert.equal(found, real);
});
test('practice: isotopes, molecular ion and formulas', () => {
  assert.deepEqual(Practice.parse('C2HCl3'), { C: 2, H: 1, Cl: 3 });
  assert.equal(Practice.parse('C4H12Si'), null);
  Practice.pattern({ Cl: 2 }).forEach((v, i) => close(v, [1, 0.64, 0.102][i], 0.005));
  Practice.pattern({ Br: 1, Cl: 1 }).forEach((v, i) => close(v, [1, 1.293, 0.311][i], 0.005));
  const s = (...p) => ({ mz: p.map((x) => x[0]), int: p.map((x) => x[1]) });
  const a = Practice.look(s([77, 60], [112, 100], [114, 32]), 'C6H5Cl');
  assert.deepEqual([a.m, a.seen, a.fits, a.halogens], [112, 'yes', true, 'cl1']);
  assert.equal(Practice.look(s([77, 60], [112, 100], [114, 98]), 'C6H5Cl').fits, false);
  assert.equal(Practice.look(s([117, 100], [119, 98]), 'CCl4').seen, 'no');
  assert.equal(Practice.look(s([77, 60], [112, 100], [180, 30]), 'C6H5Cl').seen, 'unclear'); // peaks above the molecule: another compound
});
test('practice set: every fragment fits the formula, has the right mass and is in the measured spectrum', async () => {
  const set = Practice.pool.set(await built);
  assert.equal(set.length, Practice.SET.length);
  for (const x of set) for (const p of x.parts) {
    const f = Practice.parse(p), m = Practice.mass(f), i = x.bin.m.indexOf(m);
    assert.ok(Object.entries(f).every(([e, n]) => n <= x.see.f[e]), `${x.name} ${p}`);
    assert.ok(i >= 0 && x.bin.v[i] >= 0.03 * Math.max(...x.bin.v), `${x.name} ${p}`);
  }
});
test('practice: one right answer, and a hit list that the molecular ion decides', async () => {
  const lib = await built, set = Practice.pool.set(lib);
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let k = 0; k < 200; k++) {
    const q = Practice.read(set, 1 + k % 2, rnd);
    assert.equal(q.options.length, 4);
    assert.equal(q.options.filter((o) => o === q.x).length, 1);
    assert.equal(new Set(q.options.map((o) => o.formula)).size, 4);
    if (q.x.see.seen === 'unclear') assert.ok(!q.steps.includes('ion'));
  }
  const all = Practice.pool.library(lib), had = { true: 0, false: 0 };
  for (let k = 0; k < 24; k++) {
    const q = Practice.judge(all, [lib], rnd, all.slice(0, 40), 200);
    assert.ok(q);
    had[q.present]++;
    assert.equal(q.options.filter((o) => o.right).length, q.present ? 1 : 0);
    assert.ok(!q.options.some((o) => o.lib === q.x.lib && o.i === q.x.i)); // never the unknown itself
    if (!q.present) assert.ok(q.options.every((o) => o.m !== q.x.see.m));
  }
  assert.ok(had.true > 3 && had.false > 3);
});
test('the drawing labels the highest peak on both sides and escapes names', () => {
  const s = (name) => ({ name, mz: [153, 154, 155], int: [40, 999, 13], shared: [true, true, false] });
  const { svg } = Figure.mirror(s('<b>'), s('A name that is much longer than the peak and hangs over it'), { W: 600, H: 400, font: 12, line: 1, labels: 10, from: 30, to: 160, number: (v, d) => v.toFixed(d), massDigits: [0, 0], xTitle: 'm/z', yTitle: '%', family: 'Arial' });
  assert.equal(svg.match(/>154</g).length, 2);
  assert.ok(svg.includes('&lt;b&gt;') && !svg.includes('<b>') && !svg.includes('NaN'));
});

// ---------- the same in every tool: keep these ----------

test('tables: separators, quotes and numbers', () => {
  assert.deepEqual(Kit.parseCsv('\uFEFFa;b\r\n"x;1";"say ""hi"""\r\n\r\n'), [['a', 'b'], ['x;1', 'say "hi"']]);
  assert.deepEqual(Kit.parseCsv('a,b\n1,\n'), [['a', 'b'], ['1', '']]);
  assert.deepEqual(['12,4', '1.234,5', '1,234.5', '1.234.567', '-0.5', '1e-3', 'A1', '', '1,2,3'].map(Kit.number), [12.4, 1234.5, 1234.5, 1234567, -0.5, 0.001, null, null, null]);
  assert.equal(Kit.toCsv([['a;b', 1.5, '=1+1', '-3', null]], 'nl'), `\uFEFF"a;b";1,5;'=1+1;-3;\r\n`);
  assert.ok(Kit.isNewer('1.10.0', '1.9.3') && !Kit.isNewer('1.0.0', '1.0.0') && !Kit.isNewer('0.9.9', '1.0.0'));
});

test('Dutch and English have the same texts, and every text that is used exists', () => {
  const gaps = (s) => [...JSON.stringify(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const T of [TEXT, KIT_TEXT]) {
    assert.deepEqual(Object.keys(T.nl).sort(), Object.keys(T.en).sort());
    for (const k of Object.keys(T.nl)) {
      assert.deepEqual(gaps(T.nl[k]), gaps(T.en[k]), k);
      assert.equal(Array.isArray(T.nl[k]) && T.nl[k].length, Array.isArray(T.en[k]) && T.en[k].length, k);
    }
  }
  const source = read('index.html') + read('app.js') + read('drill.js') + read('run.js') + read('kit.js');
  for (const [, k] of source.matchAll(/(?:data-t="|\bt\(')(\w+)["']/g)) if (!k.endsWith('_')) assert.ok(k in TEXT.nl || k in KIT_TEXT.nl, k);
});

test('every element that the code asks for is on the page', () => {
  const html = read('index.html');
  for (const [, id] of (read('app.js') + read('drill.js') + read('run.js') + read('kit.js')).matchAll(/\$\('([\w-]+)'\)/g)) assert.ok(html.includes(`id="${id}"`), id);
});

test('the build is one file that loads nothing from elsewhere', () => {
  execFileSync(process.execPath, [`${__dirname}/build.js`]);
  const html = read(`dist/${TOOL.file}`);
  assert.match(html, /Content-Security-Policy" content="default-src 'none'/);
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+href="(?!data:)|@import/);
});
