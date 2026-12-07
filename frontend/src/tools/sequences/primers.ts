import { reverseComplement, type Progress } from "./dna.ts";

/**
 * Primer maths. Tm uses the SantaLucia (1998) nearest-neighbour values with the SantaLucia salt
 * correction and Mg2+ turned into a sodium equivalent the way Primer3 does, so the default numbers
 * match Primer3's calc_tm. Hairpin and dimer values are simpler estimates: the strongest run of
 * paired bases without gaps, scored with the same nearest-neighbour free energies.
 */

export type Conditions = {
  /** Monovalent cations (Na+, K+), mM. */
  mv: number;
  /** Mg2+, mM. */
  dv: number;
  /** dNTPs, mM. */
  dntp: number;
  /** Primer concentration, nM. */
  dna: number;
};

export const DEFAULT_CONDITIONS: Conditions = { mv: 50, dv: 1.5, dntp: 0.6, dna: 50 };

// dH (kcal/mol), dS (cal/K/mol) for each top-strand dinucleotide.
const NN: Record<string, [number, number]> = {
  AA: [-7.9, -22.2], AT: [-7.2, -20.4], TA: [-7.2, -21.3], CA: [-8.5, -22.7], GT: [-8.4, -22.4],
  CT: [-7.8, -21.0], GA: [-8.2, -22.2], CG: [-10.6, -27.2], GC: [-9.8, -24.4], GG: [-8.0, -19.9],
  TT: [-7.9, -22.2], AC: [-8.4, -22.4], AG: [-7.8, -21.0], TG: [-8.5, -22.7], TC: [-8.2, -22.2],
  CC: [-8.0, -19.9],
};
const R = 1.987;
const T37 = 310.15;

function nnDg(pair: string): number {
  const v = NN[pair];
  return v ? v[0] - (T37 * v[1]) / 1000 : 0;
}

/** Sodium equivalent for Mg2+ (von Ahsen 2001), as in Primer3. */
export function sodiumEquivalent(c: Conditions): number {
  let dv = c.dv;
  let dntp = c.dntp;
  if (dv === 0) dntp = 0;
  if (dv < dntp) dv = dntp;
  return c.mv + 120 * Math.sqrt(dv - dntp);
}

function isPlain(seq: string): boolean {
  return /^[ACGT]+$/.test(seq);
}

/** Melting temperature in °C, or NaN for an empty sequence or letters other than A, C, G and T. */
export function meltingTemp(seq: string, cond: Conditions = DEFAULT_CONDITIONS): number {
  const s = seq.toUpperCase();
  if (s.length < 2 || !isPlain(s)) return NaN;
  let dh = 0;
  let ds = 0;
  for (let i = 0; i + 1 < s.length; i++) {
    const v = NN[s.slice(i, i + 2)];
    dh += v[0];
    ds += v[1];
  }
  for (const end of [s[0], s[s.length - 1]]) {
    if (end === "A" || end === "T") {
      dh += 2.3;
      ds += 4.1;
    } else {
      dh += 0.1;
      ds += -2.8;
    }
  }
  const selfComp = reverseComplement(s) === s;
  if (selfComp) ds += -1.4;
  ds += 0.368 * (s.length - 1) * Math.log(sodiumEquivalent(cond) / 1000);
  const ct = cond.dna * 1e-9;
  return (dh * 1000) / (ds + R * Math.log(selfComp ? ct : ct / 4)) - 273.15;
}

export function gcPercent(seq: string): number {
  if (!seq.length) return 0;
  let gc = 0;
  for (const c of seq) if (c === "G" || c === "C") gc++;
  return (gc * 100) / seq.length;
}

const PAIRS: Record<string, string> = { A: "T", T: "A", G: "C", C: "G" };
const INIT_DG = 1.96;

function loopDg(n: number): number {
  const table: Record<number, number> = { 3: 3.5, 4: 3.5, 5: 3.3, 6: 4.0, 7: 4.2, 8: 4.3, 9: 4.5 };
  return table[n] ?? 4.5 + 1.078 * Math.log(n / 9);
}

export type Duplex = { dg: number; length: number; at3: boolean };

/**
 * Strongest ungapped duplex between a and b (both written 5' to 3'). `at3` is true when the run
 * reaches the 3' end of either primer, which is the case that makes primer dimers.
 */
export function bestDuplex(a: string, b: string): { any: Duplex; end3: Duplex } {
  const none: Duplex = { dg: 0, length: 0, at3: false };
  let any = none;
  let end3 = none;
  const br = [...b].reverse().join(""); // b 3'->5' so a[i] faces br[j]
  for (let shift = -(br.length - 1); shift < a.length; shift++) {
    let runStart = -1;
    let dg = 0;
    const lo = Math.max(0, shift);
    const hi = Math.min(a.length, br.length + shift);
    for (let i = lo; i <= hi; i++) {
      const paired = i < hi && PAIRS[a[i]] === br[i - shift];
      if (paired) {
        if (runStart < 0) {
          runStart = i;
          dg = INIT_DG;
        } else dg += nnDg(a[i - 1] + a[i]);
        continue;
      }
      if (runStart >= 0) {
        const len = i - runStart;
        if (len >= 2) {
          const jEnd = runStart - shift; // index in br of the first paired base
          const at3 = i === a.length || jEnd === 0;
          const d = { dg, length: len, at3 };
          if (dg < any.dg) any = d;
          if (at3 && dg < end3.dg) end3 = d;
        }
        runStart = -1;
      }
    }
  }
  return { any, end3 };
}

/** Strongest hairpin: a stem of at least 3 pairs closing a loop of at least 3 bases. */
export function bestHairpin(seq: string): Duplex {
  let best: Duplex = { dg: 0, length: 0, at3: false };
  const n = seq.length;
  for (let i = 0; i < n; i++) {
    for (let j = n - 1; j - i >= 3 + 5; j--) {
      // Grow a stem with pairs (i+k, j-k).
      let k = 0;
      let dg = 0;
      while (i + k < j - k - 3 && PAIRS[seq[i + k]] === seq[j - k]) {
        if (k > 0) dg += nnDg(seq[i + k - 1] + seq[i + k]);
        k++;
        if (k >= 3) {
          const loop = j - k - (i + k) + 1;
          const total = dg + loopDg(loop);
          if (total < best.dg) best = { dg: total, length: k, at3: j === n - 1 };
        }
      }
    }
  }
  return best;
}

export type PrimerCheck = {
  seq: string;
  length: number;
  tm: number;
  gc: number;
  hairpin: Duplex;
  selfDimer: Duplex;
  selfDimer3: Duplex;
  /** Last base is G or C. */
  clamp: boolean;
  /** G or C count in the last 5 bases. */
  gcLast5: number;
  /** Longest run of one base. */
  run: number;
  warnings: string[];
};

function longestRun(s: string): number {
  let best = 0;
  let cur = 0;
  for (let i = 0; i < s.length; i++) {
    cur = i && s[i] === s[i - 1] ? cur + 1 : 1;
    if (cur > best) best = cur;
  }
  return best;
}

export const LIMITS = { hairpin: -2, selfDimer: -8, dimer3: -5, run: 4 };

export function checkPrimer(raw: string, cond: Conditions = DEFAULT_CONDITIONS): PrimerCheck {
  const seq = raw.toUpperCase().replace(/[^A-Z]/g, "");
  const tm = meltingTemp(seq, cond);
  const gc = gcPercent(seq);
  const hairpin = bestHairpin(seq);
  const d = bestDuplex(seq, seq);
  const last5 = seq.slice(-5);
  const gcLast5 = [...last5].filter((c) => c === "G" || c === "C").length;
  const run = longestRun(seq);
  const warnings: string[] = [];
  if (!isPlain(seq)) warnings.push("Has letters other than A, C, G and T.");
  if (seq.length < 15) warnings.push("Shorter than 15 bases.");
  if (seq.length > 35) warnings.push("Longer than 35 bases.");
  if (gc < 40 || gc > 60) warnings.push("GC is outside 40 to 60%.");
  if (gcLast5 > 3) warnings.push("More than 3 G or C in the last 5 bases.");
  if (run >= LIMITS.run) warnings.push(`Run of ${run} identical bases.`);
  if (hairpin.dg < LIMITS.hairpin) warnings.push("Possible hairpin.");
  if (d.end3.dg < LIMITS.dimer3) warnings.push("Possible self dimer at the 3' end.");
  else if (d.any.dg < LIMITS.selfDimer) warnings.push("Possible self dimer.");
  return {
    seq,
    length: seq.length,
    tm,
    gc,
    hairpin,
    selfDimer: d.any,
    selfDimer3: d.end3,
    clamp: /[GC]$/.test(seq),
    gcLast5,
    run,
    warnings,
  };
}

export type DesignOptions = {
  /** 1-based, inclusive. The product must contain this whole region. */
  targetStart: number;
  targetEnd: number;
  lenMin: number;
  lenMax: number;
  tmMin: number;
  tmOpt: number;
  tmMax: number;
  gcMin: number;
  gcMax: number;
  sizeMin: number;
  sizeMax: number;
  maxTmDiff: number;
  conditions: Conditions;
};

export const DEFAULT_DESIGN: Omit<DesignOptions, "targetStart" | "targetEnd"> = {
  lenMin: 18,
  lenMax: 25,
  tmMin: 57,
  tmOpt: 60,
  tmMax: 63,
  gcMin: 40,
  gcMax: 60,
  sizeMin: 100,
  sizeMax: 1000,
  maxTmDiff: 3,
  conditions: DEFAULT_CONDITIONS,
};

export type Primer = PrimerCheck & {
  /** 1-based position of the 5' end on the top strand. */
  pos5: number;
  strand: 1 | -1;
  penalty: number;
};

export type PrimerPair = {
  forward: Primer;
  reverse: Primer;
  product: number;
  tmDiff: number;
  crossDimer: Duplex;
  crossDimer3: Duplex;
  penalty: number;
};

export type DesignResult = {
  pairs: PrimerPair[];
  forwardTried: number;
  reverseTried: number;
  forwardOk: number;
  reverseOk: number;
  note: string;
};

function penaltyOf(p: PrimerCheck, o: DesignOptions): number {
  let pen = Math.abs(p.tm - o.tmOpt);
  if (p.gc < o.gcMin) pen += (o.gcMin - p.gc) / 5;
  if (p.gc > o.gcMax) pen += (p.gc - o.gcMax) / 5;
  if (!p.clamp) pen += 1;
  if (p.gcLast5 > 3) pen += 1;
  if (p.run >= LIMITS.run) pen += 2 * (p.run - LIMITS.run + 1);
  if (p.hairpin.dg < LIMITS.hairpin) pen += LIMITS.hairpin - p.hairpin.dg;
  if (p.selfDimer3.dg < LIMITS.dimer3) pen += 2 * (LIMITS.dimer3 - p.selfDimer3.dg);
  if (p.selfDimer.dg < LIMITS.selfDimer) pen += LIMITS.selfDimer - p.selfDimer.dg;
  return pen;
}

/** Find primer pairs around a target region, best first (lowest penalty). */
export function designPrimers(template: string, opts: DesignOptions, progress?: Progress, keep = 5): DesignResult {
  const seq = template.toUpperCase();
  const L = seq.length;
  const t0 = Math.max(0, Math.min(L, opts.targetStart - 1));
  const t1 = Math.max(t0, Math.min(L, opts.targetEnd));
  const result: DesignResult = { pairs: [], forwardTried: 0, reverseTried: 0, forwardOk: 0, reverseOk: 0, note: "" };
  if (t1 - t0 > opts.sizeMax) {
    result.note = "The region is longer than the largest product size.";
    return result;
  }
  const fwd: Primer[] = [];
  const rev: Primer[] = [];
  const lo = Math.max(0, t1 - opts.sizeMax);
  const hi = Math.min(L, t0 + opts.sizeMax);
  const tryPrimer = (s: string, pos5: number, strand: 1 | -1, list: Primer[]) => {
    if (!isPlain(s)) return;
    const tm = meltingTemp(s, opts.conditions);
    if (!(tm >= opts.tmMin && tm <= opts.tmMax)) return;
    const gc = gcPercent(s);
    if (gc < opts.gcMin - 10 || gc > opts.gcMax + 10) return;
    const c = checkPrimer(s, opts.conditions);
    list.push({ ...c, pos5, strand, penalty: penaltyOf(c, opts) });
  };
  const steps = Math.max(1, (t0 - lo) + (hi - t1));
  let done = 0;
  // Forward primers: 3' end at or before the target start.
  for (let a = lo; a < t0; a++) {
    for (let len = opts.lenMin; len <= opts.lenMax && a + len <= t0; len++) {
      result.forwardTried++;
      tryPrimer(seq.slice(a, a + len), a + 1, 1, fwd);
    }
    if (progress && ++done % 50 === 0) progress((0.8 * done) / steps);
  }
  // Reverse primers: on the bottom strand, 3' end at or after the target end.
  for (let b = hi; b > t1; b--) {
    for (let len = opts.lenMin; len <= opts.lenMax && b - len >= t1; len++) {
      result.reverseTried++;
      tryPrimer(reverseComplement(seq.slice(b - len, b)), b, -1, rev);
    }
    if (progress && ++done % 50 === 0) progress((0.8 * done) / steps);
  }
  result.forwardOk = fwd.length;
  result.reverseOk = rev.length;
  fwd.sort((x, y) => x.penalty - y.penalty);
  rev.sort((x, y) => x.penalty - y.penalty);
  const F = fwd.slice(0, 60);
  const Rv = rev.slice(0, 60);
  const pairs: PrimerPair[] = [];
  for (const f of F) {
    for (const r of Rv) {
      const product = r.pos5 - f.pos5 + 1;
      if (product < opts.sizeMin || product > opts.sizeMax) continue;
      const tmDiff = Math.abs(f.tm - r.tm);
      if (tmDiff > opts.maxTmDiff) continue;
      const d = bestDuplex(f.seq, r.seq);
      // A gentle preference for shorter products: 0.2 per 100 bp beyond the shortest possible.
      let penalty = f.penalty + r.penalty + tmDiff + (0.2 * Math.max(0, product - (t1 - t0) - 2 * opts.lenMin)) / 100;
      if (d.end3.dg < LIMITS.dimer3) penalty += 2 * (LIMITS.dimer3 - d.end3.dg);
      if (d.any.dg < LIMITS.selfDimer) penalty += LIMITS.selfDimer - d.any.dg;
      pairs.push({ forward: f, reverse: r, product, tmDiff, crossDimer: d.any, crossDimer3: d.end3, penalty });
    }
  }
  pairs.sort((x, y) => x.penalty - y.penalty);
  // Keep pairs that differ: skip a pair when both primers sit within 3 bases of a pair already kept.
  for (const p of pairs) {
    if (result.pairs.length >= keep) break;
    const close = result.pairs.some(
      (q) => Math.abs(q.forward.pos5 - p.forward.pos5) <= 3 && Math.abs(q.reverse.pos5 - p.reverse.pos5) <= 3,
    );
    if (!close) result.pairs.push(p);
  }
  if (!result.pairs.length) {
    if (!fwd.length || !rev.length)
      result.note = `No ${!fwd.length ? "forward" : "reverse"} primer fits the Tm and GC limits. Try a wider Tm range or move the region.`;
    else result.note = "Primers were found, but no pair fits the product size and Tm difference. Try a wider size range.";
  }
  progress?.(1);
  return result;
}
