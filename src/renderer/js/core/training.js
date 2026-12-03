// Training helpers: what the next solve needs to be to hit a target average.
import { average, trimCount, DNF } from './stats.js';

/**
 * Given the last n-1 results, the slowest next result that still makes the
 * average of n strictly better than `target`. Returns null if impossible, Infinity if any result works.
 */
export function requiredNext(lastValues, n, target) {
  if (lastValues.length < n - 1 || !Number.isFinite(target)) return null;
  const prev = lastValues.slice(-(n - 1));
  const trim = n === 3 ? 0 : trimCount(n);
  const avgWith = (t) => average([...prev, t], trim);
  if (avgWith(DNF) < target) return Infinity;
  if (!(avgWith(0) < target)) return null;
  let lo = 0; let hi = 3600000;
  for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (avgWith(mid) < target) lo = mid; else hi = mid; }
  return Math.floor(lo / 10) * 10; // truncate to centiseconds, conservative
}

export const MODES = {
  standard: { label: 'Standard practice', desc: 'Free practice. Every solve counts toward your stats.' },
  average: { label: 'Average-focused', desc: 'Live target for your next solve to beat your best (or goal) Ao5 / Ao12.' },
  pb: { label: 'PB attempts', desc: 'Every solve is a shot at your best single. Tracks attempts and near-misses.' },
  warmup: { label: 'Warm-up', desc: 'A short block before serious solving. Excluded from global records.' },
  custom: { label: 'Custom training', desc: 'Your own goal (single, mean, Ao5, Ao12) and a fixed number of solves.' },
  drill: { label: 'Drill / alg training', desc: 'PLL, OLL, BLD-letter or other drills. Kept in history, excluded from records.' },
};

export const GOAL_TYPES = { single: 'Single', ao5: 'Ao5', ao12: 'Ao12', mean: 'Session mean', count: 'Solve count' };
