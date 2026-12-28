'use strict';
// Makes one spectrum out of the scans of a run. Works without a screen.
const Scans = (() => {
  const order = (mz, int) => { const at = [...mz.keys()].sort((a, b) => mz[a] - mz[b]); return [at.map((i) => mz[i]), at.map((i) => int[i])]; };
  const middle = (v) => { const s = [...v].sort((a, b) => a - b); return s[s.length >> 1] ?? 0; };
  function scan(run, i) { return order(run.mz.subarray(run.start[i], run.start[i + 1]), run.int.subarray(run.start[i], run.start[i + 1])); }

  // What kind of data is this? whole: a quadrupole or ion trap with one peak per mass unit. profile: a curve instead of separate peaks.
  function kind(run) {
    if (run.kind) return run.kind;
    let close = 0, all = 0;
    const gaps = [];
    for (let k = 0; k < 25; k++) {
      const [m] = scan(run, Math.floor((k + 0.5) / 25 * run.t.length));
      for (let i = 1; i < m.length; i++) { const g = m[i] - m[i - 1]; gaps.push(g); all++; if (g < 0.5) close++; }
    }
    const profile = all > 500 && middle(gaps) < 0.15;
    run.kind = { profile, whole: !profile && close <= all * 0.02 };
    return run.kind;
  }
  // From a curve to peaks: around every top, the centre of the points down to the valley on both sides.
  function centroid(m, v) {
    const gap = middle(m.slice(1).map((x, i) => x - m[i])) * 3, mz = [], int = [];
    let from = 0;
    for (let i = 1; i <= m.length; i++) {
      const cut = i === m.length || m[i] - m[i - 1] > gap || (i + 1 < m.length && v[i] <= v[i - 1] && v[i] < v[i + 1]);
      if (!cut) continue;
      let sum = 0, at = 0, top = 0;
      for (let k = from; k < i; k++) { sum += v[k]; at += v[k] * m[k]; top = Math.max(top, v[k]); }
      if (sum > 0 && i - from > 1) { mz.push(at / sum); int.push(top); }
      from = i;
    }
    return [mz, int];
  }
  // The mean of the scans from a to b (included), with peaks of the same mass joined.
  function mean(run, a, b) {
    const { profile, whole } = kind(run);
    let m = [], v = [];
    for (let i = a; i <= b; i++) {
      let [sm, sv] = scan(run, i);
      if (profile) [sm, sv] = centroid(sm, sv);
      for (let k = 0; k < sm.length; k++) { m.push(sm[k]); v.push(sv[k]); }
    }
    [m, v] = order(m, v);
    const mz = [], int = [];
    for (let i = 0; i < m.length;) {
      let k = i, sum = 0, at = 0;
      do { sum += v[k]; at += v[k] * m[k]; k++; } while (k < m.length && (whole ? Math.floor(m[k] + 0.3) === Math.floor(m[i] + 0.3) : m[k] - m[k - 1] < 0.002 + m[k] * 4e-6));
      if (sum > 0) { mz.push(at / sum); int.push(sum / (b - a + 1)); }
      i = k;
    }
    return { mz, int };
  }
  const near = (run, t) => { let best = 0; for (let i = 1; i < run.t.length; i++) if (Math.abs(run.t[i] - t) < Math.abs(run.t[best] - t)) best = i; return best; };
  function between(run, from, to) { // scan numbers of a stretch of time; at least the nearest scan
    let a = 0, b = run.t.length - 1;
    while (a < b && run.t[a] < from) a++;
    while (b > a && run.t[b] > to) b--;
    if (run.t[a] < from || run.t[b] > to || a >= b) return [near(run, (from + to) / 2), near(run, (from + to) / 2)];
    return [a, b];
  }
  function spectrum(run, range, background) {
    const [a, b] = between(run, ...range), s = mean(run, a, b), { whole } = kind(run);
    if (background) {
      const back = mean(run, ...between(run, ...background));
      let j = 0;
      s.mz.forEach((m, i) => {
        while (j < back.mz.length && back.mz[j] < m - (whole ? 1 : 0.02)) j++;
        for (let k = j; k < back.mz.length && back.mz[k] <= m + 1; k++) {
          if (whole ? Math.floor(back.mz[k] + 0.3) === Math.floor(m + 0.3) : Math.abs(back.mz[k] - m) < 0.002 + m * 4e-6) { s.int[i] = Math.max(0, s.int[i] - back.int[k]); break; }
        }
      });
    }
    const keep = s.int.map((x, i) => i).filter((i) => s.int[i] > 0);
    return { mz: Float64Array.from(keep, (i) => s.mz[i]), int: Float64Array.from(keep, (i) => s.int[i]), scans: b - a + 1, whole };
  }
  // The highest point of the total between two times, with a scan on both sides.
  function top(run, from = -Infinity, to = Infinity) {
    let best = -1;
    for (let i = 0; i < run.t.length; i++) if (run.t[i] >= from && run.t[i] <= to && (best < 0 || run.tic[i] > run.tic[best])) best = i;
    return [run.t[Math.max(0, best - 1)], run.t[Math.min(run.t.length - 1, best + 1)]];
  }
  return { spectrum, top, near, kind, centroid };
})();
globalThis.Scans = Scans;
