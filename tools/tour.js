const seed = require('./seed.js');
const K = (type, keyCode, wait) => ({ type, keyCode, wait });
const steps = [
  { js: seed, wait: 2500 },
  { shot: '02-timer-data', wait: 2500 },
  // a real solve: tap space -> inspection, hold -> ready, release -> run, any key -> stop
  { key: [K('keyDown', 'Space', 80), K('keyUp', 'Space', 600)], shot: '03-inspection', wait: 300 },
  { key: [K('keyDown', 'Space', 500)], shot: '04-ready', wait: 50 },
  { key: [K('keyUp', 'Space', 1700)], shot: '05-running', wait: 50 },
  { key: [K('keyDown', 'A', 50), K('keyUp', 'A', 50)], wait: 1500 },
  { shot: '06-after-solve', wait: 500 },
  { js: "window.__navigate('dashboard')", shot: '07-dashboard', wait: 3000 },
  { js: "window.__navigate('sessions')", shot: '08-sessions', wait: 2500 },
  { js: "window.__navigate('history')", shot: '09-history', wait: 2500 },
  { js: "document.querySelector('.hrow').click()", shot: '10-solve-detail', wait: 3000 },
  { js: "document.querySelector('.modal-backdrop').remove(); window.__navigate('stats')", shot: '11-stats', wait: 3500 },
  { js: "document.querySelector('.view').scrollTop = 900", shot: '12-stats-2', wait: 1200 },
  { js: "document.querySelector('.view').scrollTop = 2200", shot: '13-stats-3', wait: 1200 },
  { js: "window.__navigate('cube')", shot: '14-cubelab', wait: 3000 },
  { js: "document.querySelectorAll('.pp')[8].click()", shot: '15-megaminx', wait: 4000 },
  { js: "window.__navigate('settings')", shot: '16-settings', wait: 2000 },
  { js: "document.querySelectorAll('.set-nav-item')[2].click()", shot: '17-settings-cube', wait: 3000 },
  { js: "window.__navigate('sessions'); setTimeout(()=>document.querySelectorAll('.sc-actions .btn')[1].click(), 600)", shot: '18-review', wait: 3000 },
];
process.stdout.write(JSON.stringify(steps));
