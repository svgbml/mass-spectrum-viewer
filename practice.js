'use strict';
// Practice with unknown substances: which substance, which questions and which answers. Works without a screen.
// The unknowns are measured spectra from a library. The answers come from the formula and are only asked when the measured spectrum shows them.
const Practice = (() => {
  // whole mass and exact mass of the lightest isotope that is common
  const MASS = { H: [1, 1.007825], C: [12, 12], N: [14, 14.003074], O: [16, 15.994915], F: [19, 18.998403], P: [31, 30.973762], S: [32, 31.972071], Cl: [35, 34.968853], Br: [79, 78.918338], I: [127, 126.904473] };
  const HEAVY = { Cl: 0.2424, Br: 0.4931 }; // share of 37Cl and 81Br

  function parse(formula) { // { C: 6, H: 5, Cl: 1 }, or null for an element that is not in the table
    const f = {};
    if (!/^([A-Z][a-z]?\d*)+$/.test(formula)) return null;
    for (const [, e, n] of formula.matchAll(/([A-Z][a-z]?)(\d*)/g)) { if (!MASS[e]) return null; f[e] = (f[e] ?? 0) + (n ? Number(n) : 1); }
    return f;
  }
  const mass = (f, exact = 0) => Object.entries(f).reduce((a, [e, n]) => a + MASS[e][exact] * n, 0);
  // Height of M, M+2, M+4 and so on because of chlorine and bromine, with M as 1.
  function pattern(f) {
    let p = [1];
    for (const e of ['Cl', 'Br']) for (let k = 0; k < (f[e] ?? 0); k++) { const r = HEAVY[e] / (1 - HEAVY[e]), q = new Array(p.length + 1).fill(0); p.forEach((v, i) => { q[i] += v; q[i + 1] += v * r; }); p = q; }
    return p;
  }
  const halogens = (f) => { const c = f.Cl ?? 0, b = f.Br ?? 0; return c && b ? 'mix' : c ? `cl${Math.min(3, c)}` : b ? `br${Math.min(2, b)}` : 'none'; };
  const HALOGENS = ['none', 'cl1', 'cl2', 'cl3', 'br1', 'br2', 'mix'];

  // What the spectrum shows of the molecular ion: 'yes', 'no', or 'unclear' (then it is not asked).
  function look(s, formula) {
    const f = parse(formula);
    if (!f) return null;
    const m = mass(f), { m: at, v } = Match.binned(s.mz, s.int), top = v.reduce((a, b) => Math.max(a, b), 0), high = (k) => { const i = at.indexOf(k); return i < 0 ? 0 : v[i] / top; };
    const h = high(m), expected = pattern(f), round = Match.whole(mass(f, 1)) === m;
    const isotopes = expected.map((_, i) => (h ? high(m + 2 * i) / h : 0));
    const far = m + 2 * (expected.length - 1) + 3, above = at.some((k, i) => k > far && v[i] / top > 0.02);
    const fits = expected.concat(0).slice(0, 4).every((e, i) => Math.abs((h ? high(m + 2 * i) / h : 0) - e) <= 0.1 + 0.2 * e);
    const seen = !round || above ? 'unclear' : h >= 0.02 ? 'yes' : h <= 0.005 ? 'no' : 'unclear';
    return { f, m, h, seen, fits: seen === 'yes' && fits, expected, isotopes, halogens: halogens(f), above };
  }

  // The practice set: record in the built-in library, name in Dutch and English, and fragments. Tests check that every fragment fits in the
  // formula, has the right mass and is in the measured spectrum. Fragments follow from mass and formula; the records do not name them.
  const SET = [
    ['MSBNK-Empa_Air_Pollution-EAP__BENZENE', 'Benzeen', 'Benzene', 'C6H5 C4H3 C3H3'],
    ['MSBNK-Empa_Air_Pollution-EAP__TOLUENE', 'Tolueen', 'Toluene', 'C7H7 C5H5 C3H3'],
    ['MSBNK-Empa_Air_Pollution-EAP__CHLOROBENZENE', 'Chloorbenzeen', 'Chlorobenzene', 'C6H5 C4H3'],
    ['MSBNK-Empa_Air_Pollution-EAP__FLUOROBENZENE', 'Fluorbenzeen', 'Fluorobenzene', 'C4H3F C4H2'],
    ['MSBNK-Empa_Air_Pollution-EAP__HEXAFLUOROBENZENE', 'Hexafluorbenzeen', 'Hexafluorobenzene', 'C6F5 C5F5 C5F3 C3F3'],
    ['MSBNK-Empa_Air_Pollution-EAP__CH3CL', 'Chloormethaan', 'Chloromethane', 'CCl'],
    ['MSBNK-Empa_Air_Pollution-EAP__CH3BR', 'Broommethaan', 'Bromomethane', 'Br CBr'],
    ['MSBNK-Empa_Air_Pollution-EAP__BROMOETHANE', 'Broomethaan', 'Bromoethane', 'Br C2H5 C2H3'],
    ['MSBNK-Empa_Air_Pollution-EAP__CHLOROETHANE', 'Chloorethaan', 'Chloroethane', 'CH2Cl C2H5 C2H3'],
    ['MSBNK-Empa_Air_Pollution-EAP__CHLOROETHENE', 'Chlooretheen (vinylchloride)', 'Chloroethene (vinyl chloride)', 'C2H3 C2H2'],
    ['MSBNK-Empa_Air_Pollution-EAP__3_CHLORO_1_PROPENE', '3-Chloorpropeen (allylchloride)', '3-Chloropropene (allyl chloride)', 'C3H5 C3H3'],
    ['MSBNK-Empa_Air_Pollution-EAP__CH2CL2', 'Dichloormethaan', 'Dichloromethane', 'CH2Cl CCl'],
    ['MSBNK-Empa_Air_Pollution-EAP__1_1_DICHLOROETHENE', '1,1-Dichlooretheen', '1,1-Dichloroethene', 'C2H2Cl C2HCl C2H2'],
    ['MSBNK-NILU-NL000528', '1,2-Dichloorethaan', '1,2-Dichloroethane', 'C2H3Cl CH2Cl C2H3'],
    ['MSBNK-Empa_Air_Pollution-EAP__TCE', 'Trichlooretheen', 'Trichloroethene', 'C2HCl2 C2HCl CCl'],
    ['MSBNK-NILU-NL000526', 'Tetrachlooretheen', 'Tetrachloroethene', 'C2Cl3 C2Cl2 CCl'],
    ['MSBNK-NILU-NL000523', 'Chloroform', 'Chloroform', 'CHCl2 CCl'],
    ['MSBNK-Empa_Air_Pollution-EAP__CCL4', 'Tetrachloormethaan', 'Carbon tetrachloride', 'CCl3 CCl2 CCl'],
    ['MSBNK-Empa_Air_Pollution-EAP__CFC_12', 'Dichloordifluormethaan (CFK-12)', 'Dichlorodifluoromethane (CFC-12)', 'CCl2F CClF2 CF2'],
    ['MSBNK-Empa_Air_Pollution-EAP__CFC_11', 'Trichloorfluormethaan (CFK-11)', 'Trichlorofluoromethane (CFC-11)', 'CCl2F CClF CCl'],
    ['MSBNK-Empa_Air_Pollution-EAP__H_1301', 'Broomtrifluormethaan (halon 1301)', 'Bromotrifluoromethane (halon 1301)', 'CBrF2 Br CF3'],
    ['MSBNK-NILU-NL000517', 'Dibroommethaan', 'Dibromomethane', 'CH2Br Br'],
    ['MSBNK-Empa_Air_Pollution-EAP__SF6', 'Zwavelhexafluoride', 'Sulfur hexafluoride', 'SF5 SF4 SF3'],
    ['MSBNK-Empa_Air_Pollution-EAP__COS', 'Carbonylsulfide', 'Carbonyl sulfide', 'S'],
    ['MSBNK-Empa_Air_Pollution-EAP__PROPANE', 'Propaan', 'Propane', 'C3H7 C3H3 C2H5'],
    ['MSBNK-Empa_Air_Pollution-EAP__N_HEXANE', 'Hexaan', 'Hexane', 'C4H9 C4H8 C3H7 C2H5'],
    ['MSBNK-Empa_Air_Pollution-EAP__N_HEPTANE', 'Heptaan', 'Heptane', 'C5H11 C4H9 C3H7 C2H5'],
    ['MSBNK-Empa_Air_Pollution-EAP__DECANE', 'Decaan', 'Decane', 'C6H13 C5H11 C4H9 C3H7'],
    ['MSBNK-Empa_Air_Pollution-EAP__ACETALDEHYDE', 'Aceetaldehyde', 'Acetaldehyde', 'C2H3O CHO'],
    ['MSBNK-NILU-NL000529', 'Methyl-tert-butylether (MTBE)', 'Methyl tert-butyl ether (MTBE)', 'C4H9O C4H9 C3H5'],
    ['MSBNK-RIKEN-PR010011', 'Cafeïne', 'Caffeine', 'C5H7N3 C4H6N2'],
    ['MSBNK-NILU-NL000559', 'Chloorzoxazon', 'Chlorzoxazone', 'C5H4ClN C5H4N'],
    ['MSBNK-RIKEN-PR010228', 'Psoraleen', 'Psoralen', 'C10H6O2 C9H6O C8H6'],
    ['MSBNK-Kyoto_Univ-CA000171', 'Alfa-tocoferol (vitamine E)', 'Alpha-tocopherol (vitamin E)', 'C13H17O2 C10H13O2'],
    ['MSBNK-MSSJ-MSJ01072', 'Atrazine', 'Atrazine', 'C7H11ClN5 C5H8ClN5 C3H8N'],
    ['MSBNK-MSSJ-MSJ01077', 'Ametryn', 'Ametryn', 'C8H14N5S C3H8N'],
    ['MSBNK-MSSJ-MSJ01094', 'Isoproturon', 'Isoproturon', 'C10H11NO C9H8NO C3H6NO'],
    ['MSBNK-NILU-NL000547', 'Dichlobenil', 'Dichlobenil', 'C7H3ClN C7H2N'],
    ['MSBNK-MSSJ-MSJ01051', 'p,p’-DDT', 'p,p’-DDT', 'C13H9Cl2 C13H9'],
    ['MSBNK-MSSJ-MSJ01050', 'p,p’-DDE', 'p,p’-DDE', 'C14H8Cl2 C14H8'],
    ['MSBNK-NILU-NL0087', 'Tetrachloorbifenyl (PCB-52)', 'Tetrachlorobiphenyl (PCB-52)', 'C12H6Cl3 C12H6Cl2 C12H6'],
    ['MSBNK-NILU-NL0086', 'Pentachloorbifenyl (PCB-101)', 'Pentachlorobiphenyl (PCB-101)', 'C12H5Cl3 C12H5Cl'],
    ['MSBNK-NILU-NL0088', 'Hexachloorbenzeen', 'Hexachlorobenzene', 'C6Cl4 C5Cl3'],
    ['MSBNK-NILU-NL0163', 'Broomdifenylether (BDE-3)', 'Bromodiphenyl ether (BDE-3)', 'C12H9O C11H9'],
    ['MSBNK-NILU-NL0158', '2,4,6-Tribroomanisol', '2,4,6-Tribromoanisole', 'C6H2Br3O C5H2Br3'],
    ['MSBNK-NILU-NL0115', 'Dimethylftalaat', 'Dimethyl phthalate', 'C9H7O3 C8H5O2 C6H5'],
    ['MSBNK-NILU-NL0047', 'Bis(2-ethylhexyl)ftalaat (DEHP)', 'Bis(2-ethylhexyl) phthalate (DEHP)', 'C16H23O4 C8H7O4 C8H5O3'],
    ['MSBNK-NILU-NL0055', 'Triëthylfosfaat', 'Triethyl phosphate', 'C4H12O4P C2H8O4P H4O4P'],
    ['MSBNK-NILU-NL0052', 'Trifenylfosfaat', 'Triphenyl phosphate', 'C18H14O4P C6H5'],
    ['MSBNK-NILU-NL0146', 'Carbazool', 'Carbazole', 'C12H8N C11H7'],
    ['MSBNK-RIKEN-PR010090', '1,10-Fenantroline', '1,10-Phenanthroline', 'C12H7N2 C11H7N C10H6N2'],
    ['MSBNK-NILU-NL0144', '4-Nitroanisol', '4-Nitroanisole', 'C7H7O2 C6H4O C6H5'],
    ['MSBNK-NILU-NL0152', 'Benzylbenzoaat', 'Benzyl benzoate', 'C14H10O C7H5O C7H7'],
    ['MSBNK-NILU-NL000565', 'Ftaaldialdehyde', 'Phthalaldehyde', 'C7H5O C6H5'],
    ['MSBNK-NILU-NL0632', '3-tert-Butylfenol', '3-tert-Butylphenol', 'C9H11O C7H7O'],
  ];

  const small = (lib, i, more = {}) => { const s = Library.get(lib, i); return { lib, i, s, bin: Match.binned(s.mz, s.int), name: s.name, label: /^[A-Za-z\d:.-]{1,6}$/.test(s.name) && s.other ? `${s.other.split('; ')[0]} (${s.name})` : s.name, formula: s.formula, cas: s.cas, key: s.key, ...more }; };
  const pool = { // the substances that can be asked for
    set(lib) { return SET.map(([id, nl, en, parts]) => { const i = lib.meta.id.indexOf(id); return i < 0 ? null : small(lib, i, { names: { nl, en }, parts: parts.split(' ') }); }).filter(Boolean).map((x) => ({ ...x, see: look(x.s, x.formula) })); },
    // From any library: only spectra whose molecular ion and isotopes agree with the formula, because nobody has looked at them one by one.
    library(lib) {
      const all = [], had = new Set();
      for (let i = 0; i < lib.n; i++) {
        const m = lib.meta;
        if (m.kind[i] !== 'ei' || m.form[i] || !m.name[i] || m.name[i].length > 60 || lib.start[i + 1] - lib.start[i] < 6 || /TMS|TBDMS|silyl/i.test(m.name[i])) continue;
        const k = m.key[i] || m.cas[i] || m.name[i].toLowerCase();
        if (had.has(k)) continue;
        const x = small(lib, i);
        x.see = look(x.s, x.formula);
        if (x.see?.fits) { had.add(k); all.push(x); }
      }
      return all;
    },
  };
  const same = (a, b) => (a.key && a.key === b.key) || (a.cas && a.cas === b.cas) || a.name.toLowerCase() === b.name.toLowerCase();
  const alike = (a, b) => { const s = Match.ei(a.bin, Match.weigh(a.bin), b.bin, Match.weigh(b.bin)); return (s.forward + s.reverse) / 2; };
  const pick = (list, rnd) => list[Math.floor(rnd() * list.length)];
  const shuffle = (list, rnd) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const TOO_CLOSE = 0.8; // spectra that look alike this much are not put side by side: the answer would be a guess

  // level 1: options that differ a lot; level 2: options of nearly the same mass or with the same halogens
  function choices(x, list, level, rnd, n = 4) {
    const others = [], sum = new Set([x.formula]);
    const far = (y) => Math.abs(y.see.m - x.see.m) / x.see.m + (y.see.halogens === x.see.halogens ? 0 : 0.35);
    let from = shuffle(list.filter((y) => !same(x, y)), rnd);
    if (level === 1) from = [...from.filter((y) => far(y) > 0.35), ...from]; else from.sort((a, b) => far(a) - far(b));
    for (const y of from) {
      if (others.length === n - 1) break;
      if (sum.has(y.formula) || others.includes(y) || alike(x, y) > (level === 1 ? 0.5 : TOO_CLOSE)) continue;
      others.push(y); sum.add(y.formula);
    }
    return shuffle([x, ...others], rnd);
  }
  // One exercise of level 1 or 2: { x, steps, options }. steps: 'ion', 'halogen', 'name'
  function read(list, level, rnd = Math.random, avoid = []) {
    const free = list.filter((x) => !avoid.includes(x)), x = pick(free.length ? free : list, rnd);
    return { level, x, steps: [...(x.see.seen === 'unclear' ? [] : ['ion']), ...(x.see.fits ? ['halogen'] : []), 'name'], options: choices(x, list, level, rnd) };
  }

  // Level 3: the hit list of a real search, without the record of the unknown itself. In about half of the exercises the substance is not in the list.
  // It is only asked when the molecular ion decides: no other hit with that mass may score nearly as well.
  function judge(list, libs, rnd = Math.random, avoid = [], ms = 1200) {
    const absent = rnd() < 0.5;
    return attempt(list, libs, rnd, avoid, ms, absent) ?? attempt(list, libs, rnd, [], ms, absent) ?? attempt(list, libs, rnd, [], ms, !absent);
  }
  const signs = (key, cas, name) => [key && `k${key}`, cas && `c${cas}`, `n${name.toLowerCase()}`].filter(Boolean);
  function attempt(list, libs, rnd, avoid, ms, absent) {
    let free = list.filter((x) => x.see.seen === 'yes' && !avoid.includes(x));
    if (!absent) { // only substances with another spectrum can be in the list
      const n = new Map();
      for (const { n: size, meta: m } of libs) for (let i = 0; i < size; i++) if (m.kind[i] === 'ei' && !m.form[i]) for (const k of signs(m.key[i], m.cas[i], m.name[i])) n.set(k, (n.get(k) ?? 0) + 1);
      free = free.filter((x) => signs(x.key, x.cas, x.name).some((k) => n.get(k) > 1));
    }
    const start = Date.now();
    for (let k = 0; k < 300 && free.length; k++) {
      const late = Date.now() - start;
      if (late > ms * 3) break;
      const x = pick(free, rnd), wanted = [];
      const hits = Match.search(x.s, libs, { kind: 'ei', by: 'both', most: 14, skip: (lib, i) => {
        if (lib === x.lib && i === x.i) return true;
        const m = lib.meta, y = { key: m.key[i], cas: m.cas[i], name: m.name[i] };
        return Boolean(m.form[i]) || (absent && same(x, y));
      } }).hits.map((h) => ({ ...small(h.lib, h.i), score: h.score }));
      for (const h of hits) { const f = parse(h.formula); if (!f || wanted.some((w) => same(w, h))) continue; wanted.push({ ...h, m: mass(f), right: same(x, h) }); if (wanted.length === 5) break; }
      if (wanted.length < 5) continue;
      const good = wanted.find((w) => w.right), rivals = wanted.filter((w) => !w.right && w.m === x.see.m);
      if (absent ? rivals.length : !good || good.score < 0.6 || good.m !== x.see.m || rivals.some((w) => w.score > good.score - 0.1)) continue;
      if (absent && wanted[0].score > 0.95) continue; // the same measurement under two names, or a fault in the library
      if (late < ms && (absent ? wanted[0].score < 0.55 : good.score > 0.95 || (wanted[0] === good && wanted[1].score < 0.45))) continue; // first look for one that the score alone does not give away
      return { level: 3, x, steps: ['judge'], options: wanted, present: !absent };
    }
    return null;
  }
  return { parse, mass, pattern, halogens, HALOGENS, look, SET, pool, same, alike, choices, read, judge };
})();
globalThis.Practice = Practice;
