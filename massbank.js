// node massbank.js <unpacked MassBank-data folder>
// Makes libraries.js and the files in libraries/ from the records of MassBank (https://github.com/MassBank/MassBank-data).
// Every spectrum keeps its record number, authors and licence. Records that forbid changed copies (ND) are left out.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Library = require('./library.js');
const { massbank } = require('./spectra.js');
const [dir, version] = process.argv.slice(2);
if (!dir || !version) { console.error('Usage: node massbank.js <MassBank-data folder> <version or date>'); process.exit(1); }
const OPEN = new Set(['CC0', 'CC BY', 'CC BY-SA', 'dl-de/by-2-0']), CLOSED = new Set(['CC BY-NC', 'CC BY-NC-SA']);
// Wrong in the source: the record of p,p'-DDD has the peaks of ametryn (MSJ01077), seen on 2026-12-28.
const WRONG = new Set(['MSBNK-MSSJ-MSJ01049']);
const ei = [], eiNc = [], ms2 = [];
let left = 0;
for (const who of fs.readdirSync(dir).sort()) {
  if (!fs.statSync(path.join(dir, who)).isDirectory()) continue;
  for (const f of fs.readdirSync(path.join(dir, who)).sort()) {
    if (!f.startsWith('MSBNK') || !f.endsWith('.txt')) continue;
    const [s] = massbank(fs.readFileSync(path.join(dir, who, f), 'utf8'));
    const list = !s || WRONG.has(s.id) ? null : s.kind === 'ei' ? (OPEN.has(s.licence) ? ei : CLOSED.has(s.licence) ? eiNc : null) : s.kind === 'ms2' && OPEN.has(s.licence) && s.precursor ? ms2 : null;
    if (list) list.push(s); else left++;
  }
}
const COMPOUNDS = (lib) => new Set(lib.meta.key.map((k, i) => k || lib.meta.name[i].toLowerCase())).size;
(async () => {
  fs.mkdirSync(`${__dirname}/libraries`, { recursive: true });
  const make = async (id, name, list, most) => {
    const lib = Library.make({ id, name, version, most: most ?? null }, list, most), bytes = Buffer.from(await Library.pack(lib));
    const about = { id, name, version, spectra: lib.n, compounds: COMPOUNDS(lib), bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
    console.log(about);
    return [about, bytes];
  };
  const [own, inside] = await make('ei-open', 'MassBank EI', ei), more = [];
  for (const [id, name, list, most] of [['ei-nc', 'MassBank EI, NC', eiNc], ['msms-open', 'MassBank MS/MS', ms2, 100]]) {
    const [about, bytes] = await make(id, name, list, most);
    fs.writeFileSync(`${__dirname}/libraries/${id}.mslib`, bytes);
    more.push(about);
  }
  fs.writeFileSync(`${__dirname}/libraries.js`, `'use strict';\n// Made by massbank.js. Do not edit by hand.\n// The first library is inside the program; the others are in libraries/ and can be downloaded from the program.\n`
    + `const LIBRARIES = ${JSON.stringify([own, ...more], null, 2)};\nconst BUILT_IN = '${inside.toString('base64')}';\nObject.assign(globalThis, { LIBRARIES, BUILT_IN });\n`);
  console.log('left out:', left);
})();
