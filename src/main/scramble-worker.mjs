// Scramble generation runs off the main thread. Uses cubing.js, which implements
// the official WCA scramble programs (random-state where the WCA requires it).
import { parentPort, workerData } from 'node:worker_threads';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const base = workerData.cubingDir;
const scrambleMod = await import(pathToFileURL(path.join(base, 'scramble', 'index.js')).href);
try {
  const searchMod = await import(pathToFileURL(path.join(base, 'search', 'index.js')).href);
  searchMod.setSearchDebug?.({ logPerf: false, showWorkerInstantiationWarnings: false });
} catch (_) { /* optional */ }

// cubing.js logs timing info through console; keep the worker quiet.
const quiet = (...a) => { if (String(a[0] ?? '').includes('Scramble')) return; };
console.log = quiet; console.info = quiet; console.debug = quiet;

parentPort.on('message', async ({ id, event }) => {
  try {
    const alg = await scrambleMod.randomScrambleForEvent(event);
    parentPort.postMessage({ id, scramble: alg.toString() });
  } catch (err) {
    parentPort.postMessage({ id, error: String(err && err.message || err) });
  }
});
parentPort.postMessage({ ready: true });
