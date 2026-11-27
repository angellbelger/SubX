// Official WCA events and their per-event behaviour.
// result: 'time' | 'moves' (FMC) | 'multi' (MBLD)
// format: how WCA ranks the event's averages: 'ao5' | 'mo3' | 'bo3'
export const EVENTS = [
  { id: '333', name: '3x3x3 Cube', short: '3x3', group: 'Cubes', cube: 3, puzzle: '3x3x3', format: 'ao5', inspection: true, result: 'time' },
  { id: '222', name: '2x2x2 Cube', short: '2x2', group: 'Cubes', cube: 2, puzzle: '2x2x2', format: 'ao5', inspection: true, result: 'time' },
  { id: '444', name: '4x4x4 Cube', short: '4x4', group: 'Cubes', cube: 4, puzzle: '4x4x4', format: 'ao5', inspection: true, result: 'time' },
  { id: '555', name: '5x5x5 Cube', short: '5x5', group: 'Cubes', cube: 5, puzzle: '5x5x5', format: 'ao5', inspection: true, result: 'time' },
  { id: '666', name: '6x6x6 Cube', short: '6x6', group: 'Cubes', cube: 6, puzzle: '6x6x6', format: 'mo3', inspection: true, result: 'time' },
  { id: '777', name: '7x7x7 Cube', short: '7x7', group: 'Cubes', cube: 7, puzzle: '7x7x7', format: 'mo3', inspection: true, result: 'time' },
  { id: '333oh', name: '3x3x3 One-Handed', short: 'OH', group: 'Variations', cube: 3, puzzle: '3x3x3', format: 'ao5', inspection: true, result: 'time' },
  { id: '333bf', name: '3x3x3 Blindfolded', short: '3BLD', group: 'Blindfolded', cube: 3, puzzle: '3x3x3', format: 'mo3', inspection: false, result: 'time', bld: true },
  { id: '444bf', name: '4x4x4 Blindfolded', short: '4BLD', group: 'Blindfolded', cube: 4, puzzle: '4x4x4', format: 'bo3', inspection: false, result: 'time', bld: true },
  { id: '555bf', name: '5x5x5 Blindfolded', short: '5BLD', group: 'Blindfolded', cube: 5, puzzle: '5x5x5', format: 'bo3', inspection: false, result: 'time', bld: true },
  { id: '333mbf', name: '3x3x3 Multi-Blind', short: 'MBLD', group: 'Blindfolded', cube: 3, puzzle: '3x3x3', format: 'bo3', inspection: false, result: 'multi', bld: true },
  { id: '333fm', name: '3x3x3 Fewest Moves', short: 'FMC', group: 'Variations', cube: 3, puzzle: '3x3x3', format: 'mo3', inspection: false, result: 'moves' },
  { id: 'clock', name: 'Clock', short: 'Clock', group: 'Other puzzles', puzzle: 'clock', format: 'ao5', inspection: true, result: 'time' },
  { id: 'minx', name: 'Megaminx', short: 'Mega', group: 'Other puzzles', puzzle: 'megaminx', format: 'ao5', inspection: true, result: 'time' },
  { id: 'pyram', name: 'Pyraminx', short: 'Pyra', group: 'Other puzzles', puzzle: 'pyraminx', format: 'ao5', inspection: true, result: 'time' },
  { id: 'skewb', name: 'Skewb', short: 'Skewb', group: 'Other puzzles', puzzle: 'skewb', format: 'ao5', inspection: true, result: 'time' },
  { id: 'sq1', name: 'Square-1', short: 'Sq-1', group: 'Other puzzles', puzzle: 'square1', format: 'ao5', inspection: true, result: 'time' },
];

export const EVENT_MAP = Object.fromEntries(EVENTS.map((e) => [e.id, e]));
export const getEvent = (id) => EVENT_MAP[id] || EVENT_MAP['333'];

// Primary averages shown for each format
export function primaryAverages(eventId) {
  const ev = getEvent(eventId);
  if (ev.result === 'multi') return [];
  if (ev.format === 'mo3' || ev.format === 'bo3') return [3, 5, 12];
  return [5, 12, 50, 100];
}

// MBLD helpers (WCA regulation 9f12c / H1b)
export function mbldPoints(solved, attempted) {
  return solved - (attempted - solved);
}
export function mbldTimeLimitMs(attempted) {
  return Math.min(60, 10 * attempted) * 60 * 1000;
}
