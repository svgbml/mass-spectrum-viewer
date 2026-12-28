'use strict';
// Reads single spectra and libraries as text: MSP, MGF, JCAMP-DX, MassBank records and plain lists of peaks. Works without a screen.
// Every reader returns a list of spectra as described in library.js.
const Spectra = (() => {
  const blank = () => ({ name: '', other: '', formula: '', cas: '', key: '', id: '', by: '', licence: '', kind: 'ei', precursor: null, form: '', ion: '', polarity: '', energy: '', instrument: '', ri: null, mz: [], int: [] });
  const number = (s) => { const v = parseFloat(String(s ?? '').replace(',', '.')); return Number.isFinite(v) ? v : null; };
  const polarity = (s) => (/^\s*(p$|pos|\d*\s*\+)/i.test(s) ? '+' : /^\s*(n$|neg|\d*\s*-)/i.test(s) ? '-' : '');
  const cas = (s) => { const d = String(s).replace(/\D/g, ''); return d.length >= 5 && Number(d) ? `${Number(d.slice(0, -3))}-${d.slice(-3, -1)}-${d.slice(-1)}` : ''; };
  const inchikey = (s) => s.match(/\b([A-Z]{14})-[A-Z]{10}-[A-Z]\b/)?.[1] ?? '';
  const done = (list) => list.filter((s) => s.mz.length);

  function massbank(text) {
    const out = [];
    for (const record of text.split(/^\/\/\s*$/m)) {
      if (!/^ACCESSION:/m.test(record)) continue;
      const s = blank(), names = [];
      let peaks = false, level = '';
      for (const line of record.split(/\r?\n/)) {
        if (peaks) { const c = line.trim().split(/\s+/); if (/^\s/.test(line) && c.length > 1) { s.mz.push(Number(c[0])); s.int.push(Number(c[1])); continue; } peaks = false; }
        const [, k, v] = line.match(/^([A-Z$]+(?:_[A-Z]+)*):\s*(.*)$/) ?? [], [sub, ...rest] = (v ?? '').split(' '), after = rest.join(' ').trim();
        if (k === 'ACCESSION') s.id = v;
        else if (k === 'AUTHORS') s.by = v;
        else if (k === 'LICENSE') s.licence = v;
        else if (k === 'CH$NAME') names.push(v);
        else if (k === 'CH$FORMULA') s.formula = v;
        else if (k === 'CH$LINK' && sub === 'CAS') s.cas = after;
        else if (k === 'CH$LINK' && sub === 'INCHIKEY') s.key = inchikey(after);
        else if (k === 'AC$INSTRUMENT_TYPE') s.instrument = v;
        else if (k === 'AC$MASS_SPECTROMETRY' && sub === 'MS_TYPE') level = after;
        else if (k === 'AC$MASS_SPECTROMETRY' && sub === 'ION_MODE') s.polarity = polarity(after);
        else if (k === 'AC$MASS_SPECTROMETRY' && sub === 'COLLISION_ENERGY') s.energy = after;
        else if (k === 'AC$CHROMATOGRAPHY' && (sub === 'RETENTION_INDEX' || sub === 'KOVATS_RTI')) s.ri = number(after);
        else if (k === 'MS$FOCUSED_ION' && sub === 'PRECURSOR_M/Z') s.precursor = number(after.split('/').pop());
        else if (k === 'MS$FOCUSED_ION' && sub === 'PRECURSOR_TYPE') s.ion = after;
        else if (k === 'MS$FOCUSED_ION' && sub === 'DERIVATIVE_TYPE') s.form = after;
        else if (k === 'RECORD_TITLE') s.form = v.match(/;\s*((?:n|\d+)\s*(?:TMS|TBDMS|TBDMSI?|MEOX)\b[^;]*)/i)?.[1] ?? '';
        else if (k === 'PK$PEAK') peaks = true;
      }
      s.name = names[0] ?? ''; s.other = names.slice(1, 6).join('; ');
      s.kind = level === 'MS2' ? 'ms2' : level === 'MS' && /EI/.test(s.instrument) ? 'ei' : level ? 'ms' : 'ei';
      out.push(s);
    }
    return done(out);
  }

  // "41 25; 43 100;" or one peak per line, with an optional note in quotes behind it
  function peaksOf(line, s) {
    for (const part of line.replace(/"[^"]*"/g, ';').split(/[;\n]/)) {
      const c = part.trim().split(/[\s,:]+/).map(Number);
      if (c.length === 2 || (c.length > 2 && c.length % 2)) { if (c[0] > 0 && c[1] >= 0) { s.mz.push(c[0]); s.int.push(c[1]); } } // a third number is a note
      else for (let i = 0; i + 1 < c.length; i += 2) if (c[i] > 0 && c[i + 1] >= 0) { s.mz.push(c[i]); s.int.push(c[i + 1]); }
    }
  }
  function msp(text) {
    const out = [];
    let s = null, want = 0, others = [];
    const close = () => { if (s) { s.other = others.slice(0, 5).join('; '); if (s.precursor && s.kind !== 'ms') s.kind = 'ms2'; out.push(s); } s = null; };
    for (const line of text.split(/\r?\n/)) {
      if (!line.trim()) { if (s && s.mz.length) want = 0; continue; }
      const m = line.match(/^\s*([A-Za-z][\w $#/().-]*?)\s*:\s*(.*)$/);
      if (m && !(want > 0 && s?.mz.length < want && /^\s*[\d.]/.test(line))) {
        const k = m[1].toLowerCase().replace(/[^a-z#/]/g, ''), v = m[2].trim();
        if (k === 'name') { close(); s = blank(); others = []; want = 0; s.name = v; continue; }
        if (!s) continue;
        if (/^numpeaks$/.test(k)) want = Number(v) || 1e9;
        else if (/^syn(on|onym|onyms)?$/.test(k)) { if (!v.startsWith('$:')) others.push(v); } else if (k === 'formula') s.formula = v;
        else if (/^cas(#|no|rn|number)?$/.test(k)) { s.cas = cas(v.split(';')[0]); const nist = v.match(/NIST#:\s*(\w+)/i); if (nist) s.id = `NIST ${nist[1]}`; } else if (k === 'inchikey') s.key = inchikey(v);
        else if (/^precursor(mz|m\/z)$/.test(k)) s.precursor = number(v) || null;
        else if (/^precursortype$|^adduct$/.test(k)) s.ion = v;
        else if (/^ion(mode|ization mode)$|^ionpolarity$|^charge$/.test(k)) s.polarity ||= polarity(v);
        else if (/^collisionenergy$/.test(k)) s.energy = v;
        else if (/^instrument(type)?$/.test(k)) s.instrument ||= v;
        else if (/^(db#|id|spectrumid|accession|nist#)$/.test(k)) s.id ||= v;
        else if (/^(ri|retentionindex)$/.test(k)) s.ri = number(v);
        else if (/^licen[cs]e$/.test(k)) s.licence = v;
        else if (/^(authors?|contributor)$/.test(k)) s.by = v;
        else if (/^comments?$/.test(k)) {
          const say = (name) => v.match(new RegExp(`"${name}=([^"]*)"`, 'i'))?.[1];
          s.key ||= inchikey(v); s.cas ||= cas(say('cas(?: number)?') ?? ''); s.licence ||= say('licen[cs]e') ?? ''; s.by ||= say('author') ?? ''; s.polarity ||= polarity(say('ionization mode') ?? ''); s.instrument ||= say('instrument type') ?? '';
        }
        continue;
      }
      if (s && want) peaksOf(line, s);
    }
    close();
    return done(out);
  }
  function mgf(text) {
    const out = [];
    let s = null;
    for (const line of text.split(/\r?\n/)) {
      if (/^BEGIN IONS/i.test(line)) { s = blank(); s.kind = 'ms2'; continue; }
      if (!s) continue;
      if (/^END IONS/i.test(line)) { if (!s.name) s.name = s.id || (s.precursor ? `m/z ${s.precursor}` : ''); out.push(s); s = null; continue; }
      const [, k, v] = line.match(/^([A-Za-z_]\w*)=(.*)$/) ?? [];
      if (!k) { peaksOf(line, s); continue; }
      const key = k.toUpperCase();
      if (key === 'PEPMASS') s.precursor = number(v);
      else if (/^(NAME|COMPOUND_NAME)$/.test(key)) s.name = v;
      else if (key === 'TITLE') s.id = v;
      else if (key === 'CHARGE' || key === 'IONMODE') s.polarity ||= /-/.test(v) && key === 'CHARGE' ? '-' : polarity(v);
      else if (key === 'ADDUCT') s.ion = v;
      else if (key === 'FORMULA') s.formula = v;
      else if (key === 'INCHIKEY') s.key = inchikey(v);
      else if (key === 'SPECTRUMID') s.id = v;
    }
    return done(out);
  }
  function jcamp(text) {
    const out = [], open = [];
    let s = null, label = '', body = [];
    const flush = () => {
      if (!label || !s) { body = []; return; }
      const v = body.join('\n').trim(), one = v.split('\n')[0].trim(), k = label;
      if (k === 'TITLE') s.name = one;
      else if (k === 'DATATYPE') s.type = one;
      else if (k === 'CASNAME') s.casName = v.replace(/\n/g, '').replace(/\s+/g, ' '); // a long name goes on in the next line, also in the middle of a word
      else if (k === 'NAMES') s.other = v.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 5).join('; ');
      else if (k === 'CASREGISTRYNO') s.cas = cas(one);
      else if (k === 'MOLFORM') s.formula = one.replace(/\s+/g, '');
      else if (k === 'OWNER') s.by = one;
      else if (k === 'XUNITS') s.x = one;
      else if (k === '$INCHIKEY') s.key = inchikey(one);
      else if (k === 'PEAKTABLE' || k === 'XYDATA' || k === 'XYPOINTS' || k === 'PEAKASSIGNMENTS') {
        const lines = v.split('\n');
        s.form = lines[0].trim();
        if (/XYA/.test(s.form)) for (const m of v.matchAll(/\(\s*([\d.]+)\s*,\s*([\d.eE+-]+)/g)) { s.mz.push(Number(m[1])); s.int.push(Number(m[2])); }
        else if (/XY\s*\.\.\s*XY/i.test(s.form)) { const n = (lines.slice(1).join(' ').match(/[-+]?[\d.]+(?:e[-+]?\d+)?/gi) ?? []).map(Number); for (let i = 0; i + 1 < n.length; i += 2) if (n[i] > 0 && n[i + 1] >= 0) { s.mz.push(n[i]); s.int.push(n[i + 1]); } }
      }
      body = [];
    };
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.replace(/\$\$.*$/, ''), m = line.match(/^\s*##([^=]*)=(.*)$/);
      if (!m) { body.push(line); continue; }
      flush();
      label = m[1].toUpperCase().replace(/[\s\-/_]/g, '');
      if (label === 'TITLE') { if (s?.mz.length) out.push(s); else if (s) open.push(s); // some libraries leave out ##END
        s = blank(); s.type = ''; }
      if (label === 'END') { if (s?.mz.length) out.push(s); s = open.pop() ?? null; label = ''; continue; }
      body = [m[2]];
    }
    flush();
    for (const x of [s, ...open]) if (x?.mz.length) out.push(x);
    const good = out.filter((x) => /MASS SPECTRUM/i.test(x.type) || (!x.type && /M\/Z/i.test(x.x ?? '')));
    for (const x of good) { if (!x.name || /^library entry\s*\d*$/i.test(x.name)) x.name = x.casName || x.other.split('; ')[0] || x.name; delete x.type; delete x.x; delete x.form; delete x.casName; }
    if (!good.length && out.length) throw new ReadError('notMass');
    return good;
  }
  // A table or list with m/z in the first column and intensity in the second, such as a copied peak list.
  function list(text, name = '') {
    const s = blank(), rows = text.replace(/^\uFEFF/, '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    s.name = name;
    if (rows.length <= 2 && /[;,:]|\s\d+\s/.test(rows.join(' '))) { // everything on one line: "43:100 58:999" or "43 100; 58 999"
      const flat = rows.join(' '), couples = [...flat.matchAll(/(\d+(?:\.\d+)?)\s*[:\s,]\s*(\d+(?:\.\d+)?(?:e[-+]?\d+)?)/gi)];
      if (couples.length > 1) { for (const m of couples) { s.mz.push(Number(m[1])); s.int.push(Number(m[2])); } return done([s]); }
    }
    const dutch = rows.some((r) => /^\d+,\d+[\t; ]/.test(r)) || rows.some((r) => /[\t;]\s*\d+,\d+/.test(r));
    let at = [0, 1];
    for (const r of rows) {
      const c = (/[\t;]/.test(r) ? r.split(/[\t;]/) : /,/.test(r) && !dutch ? r.split(',') : r.split(/\s+/)).map((x) => x.trim().replace(/^"(.*)"$/, '$1'));
      const n = c.map((x) => (x === '' ? NaN : Number(dutch ? x.replace(',', '.') : x)));
      if (!s.mz.length && c.length > 1) {
        const m = c.findIndex((x) => /^(m\/z|mz|mass|massa)\b/i.test(x)), v = c.findIndex((x) => /int|abund|height|hoogte|counts/i.test(x));
        if (m >= 0) { at = [m, v >= 0 ? v : m + 1]; continue; }
      }
      if (n[at[0]] > 0 && n[at[1]] >= 0) { s.mz.push(n[at[0]]); s.int.push(n[at[1]]); }
    }
    return done([s]);
  }
  function parse(text, name) {
    text = text.replace(/^\uFEFF/, '');
    if (/^ACCESSION:/m.test(text) && /^PK\$PEAK:/m.test(text)) return massbank(text);
    if (/^BEGIN IONS/im.test(text)) return mgf(text);
    if (/^\s*##[^=\n]*=/m.test(text.slice(0, 5000))) return jcamp(text);
    if (/^\s*num ?peaks\s*:/im.test(text)) return msp(text);
    return list(text, name);
  }
  return { parse, massbank, msp, mgf, jcamp, list, cas };
})();
if (typeof module !== 'undefined') module.exports = Spectra;
