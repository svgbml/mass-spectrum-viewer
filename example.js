'use strict';
// An invented GC-MS run: real spectra from the built-in library with invented times and heights, plus noise and column bleed. No measured run.
const Example = {
  peaks: [['MSBNK-NILU-NL000521', 3.12, 0.6], ['MSBNK-NILU-NL000526', 4.4, 0.35], ['MSBNK-Osaka_Univ-OUF00114', 9.05, 0.5], ['MSBNK-RIKEN-PR010011', 9.62, 1], ['MSBNK-NILU-NL0038', 10.3, 0.75], ['MSBNK-RIKEN-PR010166', 7.2, 0.55]],
  run(lib, name) {
    let seed = 20;
    const random = () => { seed = seed * 16807 % 2147483647; return seed / 2147483647; };
    const parts = this.peaks.map(([id, t, h]) => ({ i: lib.meta.id.indexOf(id), t, h })).filter((p) => p.i >= 0);
    const t = [], tic = [], start = [0], mz = [], int = [];
    for (let k = 0; k < 1500; k++) {
      const now = 2.5 + k * 0.0065, sum = new Map(), add = (m, v) => sum.set(m, (sum.get(m) ?? 0) + v), bleed = 900 * (1 + ((now - 2.5) / 5) ** 3);
      for (const [m, v] of [[207, 1], [73, 0.5], [281, 0.35], [208, 0.2], [209, 0.15], [44, 0.6], [40, 0.4], [32, 0.8]]) add(m, v * bleed * (0.85 + 0.3 * random()));
      for (const p of parts) {
        const d = (now - p.t) / (now < p.t ? 0.022 : 0.028), h = p.h * 2e5 * Math.exp(-d * d / 2);
        if (h < 50) continue;
        for (let j = lib.start[p.i]; j < lib.start[p.i + 1]; j++) add(Math.floor(lib.mz[j] + 0.3), lib.int[j] / 999 * h * (0.9 + 0.2 * random()));
      }
      let total = 0;
      for (const [m, v] of [...sum].sort((a, b) => a[0] - b[0])) if (v > 60) { mz.push(m + Math.round((random() - 0.4) * 3) / 10); int.push(Math.round(v)); total += v; }
      t.push(now); tic.push(total); start.push(mz.length);
    }
    return { name, file: '', format: '', sample: '', date: '', t: Float64Array.from(t), tic: Float64Array.from(tic), start: Uint32Array.from(start), mz: Float64Array.from(mz), int: Float64Array.from(int), fragments: [], select: [9.59, 9.65] };
  },
};
globalThis.Example = Example;
