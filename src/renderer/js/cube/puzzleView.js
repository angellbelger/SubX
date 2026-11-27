// Visualisation for non-NxN WCA puzzles (Clock, Megaminx, Pyraminx, Skewb, Square-1)
// using cubing.js' TwistyPlayer, which simulates each puzzle's exact state.
let twistyModule = null;
async function loadTwisty() {
  if (!twistyModule) twistyModule = await import('cubing/twisty');
  return twistyModule;
}

export class PuzzleView {
  constructor(container, { puzzle = 'megaminx', visualization = '3D', interactive = true } = {}) {
    this.container = container; this.puzzle = puzzle; this.visualization = visualization; this.interactive = interactive;
    this.ready = this.init();
  }

  async init() {
    const { TwistyPlayer } = await loadTwisty();
    this.player = new TwistyPlayer({
      puzzle: this.puzzle,
      visualization: this.visualization,
      background: 'none',
      controlPanel: 'none',
      hintFacelets: 'none',
      backView: 'none',
      experimentalSetupAnchor: 'start',
    });
    this.player.classList.add('twisty');
    this.container.appendChild(this.player);
  }

  async setPuzzle(puzzle) { await this.ready; if (puzzle !== this.puzzle) { this.puzzle = puzzle; this.player.puzzle = puzzle; } }
  async setVisualization(v) { await this.ready; this.visualization = v; this.player.visualization = v; }

  /** Show the scrambled state */
  async setState(alg) {
    await this.ready;
    this.player.experimentalSetupAlg = '';
    this.player.alg = alg || '';
    this.player.jumpToEnd();
  }

  async replay(alg, speed = 1) {
    await this.ready;
    this.player.alg = alg || '';
    this.player.tempoScale = speed;
    this.player.jumpToStart();
    setTimeout(() => this.player.play(), 300);
  }

  async reset() { await this.ready; this.player.alg = ''; }
  setPaused() {}
  dispose() { this.player && this.player.remove(); }
}

export const TWISTY_PUZZLES = { clock: 'clock', minx: 'megaminx', pyram: 'pyraminx', skewb: 'skewb', sq1: 'square1' };
