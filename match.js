'use strict';
// Compares a spectrum with a library.
// EI (GC-MS): whole masses, dot product with weights for intensity and mass, after Stein and Scott, J Am Soc Mass Spectrom 1994, 5, 859.
// MS/MS: exact masses with a tolerance and spectral entropy, after Li et al., Nat Methods 2021, 18, 1524.
const Match = (() => {
  const whole = (mz) => Math.floor(mz + 0.3); // 42.7 to 43.7 counts as 43, the usual window of quadrupole instruments

  function binned(mz, int, from = 0, to = mz.length, low = 0) {
    const m = [], v = [];
    for (let i = from; i < to; i++) {
      const k = whole(mz[i]);
      if (k < low) continue;
      if (m.length && m.at(-1) === k) v[v.length - 1] += int[i]; else { m.push(k); v.push(int[i]); }
    }
    return { m, v };
  }
  const weigh = ({ m, v }) => { let top = 0; for (const x of v) if (x > top) top = x; return v.map((x, i) => Math.sqrt(x / top) * m[i]); };

  // forward: every peak counts. reverse: peaks that only the measured spectrum has are ignored, for a mixture or a high background.
  function ei(q, qw, l, lw) {
    let both = 0, qq = 0, ll = 0, qShared = 0, common = 0, i = 0, j = 0;
    for (const w of qw) qq += w * w;
    for (const w of lw) ll += w * w;
    while (i < q.m.length && j < l.m.length) {
      if (q.m[i] < l.m[j]) i++;
      else if (q.m[i] > l.m[j]) j++;
      else { both += qw[i] * lw[j]; qShared += qw[i] * qw[i]; common++; i++; j++; }
    }
    return common ? { forward: both * both / (qq * ll), reverse: both * both / (qShared * ll), common } : { forward: 0, reverse: 0, common: 0 };
  }

  const entropy = (v) => { let s = 0; for (const x of v) if (x > 0) s -= x * Math.log(x); return s; };
  function share(v) { // intensities as parts of one; spectra with few peaks count their small peaks more
    let sum = 0;
    for (const x of v) sum += x;
    let p = Array.from(v, (x) => x / sum);
    const s = entropy(p);
    if (s < 3) { const w = 0.25 + s * 0.25; p = p.map((x) => x ** w); sum = p.reduce((a, b) => a + b, 0); p = p.map((x) => x / sum); }
    return p;
  }
  // Pairs of peaks that lie within the tolerance, the closest pair first.
  function pairs(a, b, tol) {
    const all = [], out = [], usedA = new Set(), usedB = new Set();
    for (let i = 0, from = 0; i < a.length; i++) {
      const d = tol(a[i]);
      while (from < b.length && b[from] < a[i] - d) from++;
      for (let j = from; j < b.length && b[j] <= a[i] + d; j++) all.push([Math.abs(a[i] - b[j]), i, j]);
    }
    all.sort((x, y) => x[0] - y[0]);
    for (const [, i, j] of all) if (!usedA.has(i) && !usedB.has(j)) { usedA.add(i); usedB.add(j); out.push([i, j]); }
    return out;
  }
  function ms2(qm, qp, lm, li, tol) {
    const lp = share(li), found = pairs(qm, lm, tol);
    if (!found.length) return { forward: 0, reverse: 0, common: 0 };
    const similar = (p, q, list) => { // list: pairs in p and q; both add up to one
      let s = 0;
      for (const [i, j] of list) { const m = p[i] + q[j]; s += m * Math.log2(m) - p[i] * Math.log2(p[i]) - q[j] * Math.log2(q[j]); }
      return s / 2;
    };
    const kept = found.map(([i]) => qp[i]), sum = kept.reduce((a, b) => a + b, 0);
    return { forward: similar(qp, lp, found), reverse: similar(kept.map((x) => x / sum), lp, found.map(([, j], k) => [k, j])), common: found.length };
  }
  const tolerance = (o) => (o.unit === 'ppm' ? (mz) => mz * o.tol / 1e6 : () => o.tol);

  // o: { kind, low, tol, unit, precursor, precursorTol, polarity, only, at, skip, most }   only: compounds, at: one spectrum, skip(lib, i): leave out
  // Returns the best spectrum of each compound, best first by o.by, with the number of its spectra that were compared.
  function search(q, libs, o) {
    const best = new Map(), tol = o.kind === 'ms2' && tolerance(o), near = o.precursor ? (o.unit === 'ppm' ? o.precursor * o.tol / 1e6 : o.tol) : 0;
    let compared = 0, bin, weights, qm, qp;
    const low = o.low || 0;
    if (o.kind === 'ei') { bin = binned(q.mz, q.int, 0, q.mz.length, low); weights = weigh(bin); } else {
      const top = Math.max(...q.int), at = [...q.mz.keys()].filter((i) => q.int[i] >= top * 0.01 && (!o.precursor || q.mz[i] <= o.precursor - 1.6 || o.keepPrecursor));
      const use = at.length ? at : [...q.mz.keys()];
      qm = use.map((i) => q.mz[i]); qp = share(use.map((i) => q.int[i]));
    }
    for (const lib of libs) {
      for (let i = 0; i < lib.n; i++) {
        if (lib.meta.kind[i] !== o.kind || o.skip?.(lib, i) || (o.at !== undefined && i !== o.at) || (o.only && !o.only.has(lib.meta.key[i] || lib.meta.name[i].toLowerCase()))) continue;
        const from = lib.start[i], to = lib.start[i + 1];
        let s;
        if (o.kind === 'ei') {
          const l = binned(lib.mz, lib.int, from, to, low);
          if (!l.m.length) continue;
          compared++;
          s = ei(bin, weights, l, weigh(l));
        } else {
          const p = lib.meta.precursor[i];
          if (o.precursor && !(Math.abs(p - o.precursor) <= near)) continue;
          if (o.polarity && lib.meta.polarity[i] && lib.meta.polarity[i] !== o.polarity) continue;
          const lm = [], li = [];
          for (let k = from; k < to; k++) if (lib.int[k] >= 9.99 && (!p || lib.mz[k] <= p - 1.6 || o.keepPrecursor)) { lm.push(lib.mz[k]); li.push(lib.int[k]); }
          if (!lm.length) for (let k = from; k < to; k++) { lm.push(lib.mz[k]); li.push(lib.int[k]); }
          compared++;
          s = ms2(qm, qp, lm, li, tol);
        }
        if (!s.common) continue;
        const score = o.by === 'forward' ? s.forward : o.by === 'reverse' ? s.reverse : (s.forward + s.reverse) / 2, key = lib.meta.key[i] || lib.meta.name[i].toLowerCase(), old = best.get(key);
        if (!old) best.set(key, { lib, i, ...s, score, spectra: 1 });
        else { old.spectra++; if (score > old.score) Object.assign(old, { lib, i, ...s, score }); }
      }
    }
    return { compared, hits: [...best.values()].sort((a, b) => b.score - a.score || b.common - a.common).slice(0, o.most ?? 50) };
  }
  // Which peaks of a and b belong together, for the drawing: two lists with true or false.
  function shared(a, b, o) {
    const inA = new Array(a.mz.length).fill(false), inB = new Array(b.mz.length).fill(false);
    if (o.kind === 'ms2') for (const [i, j] of pairs(a.mz, b.mz, tolerance(o))) inA[i] = inB[j] = true;
    else {
      const inOne = (x) => new Set([...x.mz].map(whole)), [wa, wb] = [inOne(a), inOne(b)];
      a.mz.forEach((m, i) => { inA[i] = wb.has(whole(m)); });
      b.mz.forEach((m, i) => { inB[i] = wa.has(whole(m)); });
    }
    return [inA, inB];
  }
  return { search, shared, whole, binned, weigh, ei };
})();
if (typeof module !== 'undefined') module.exports = Match;
