'use strict';
const { app, BrowserWindow, ipcMain, protocol, dialog, shell, net, clipboard, nativeTheme } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { Store } = require('./db');
const { Scrambler } = require('./scrambler');
const crypto = require('crypto');
const { buildBackup, serialize, validate, summarize } = require('./backup');

const ROOT = path.join(__dirname, '..', '..');
const RENDERER = path.join(ROOT, 'src', 'renderer');
const NODE_MODULES = path.join(ROOT, 'node_modules');
const ALLOWED_PACKAGES = ['three', 'cubing', 'random-uint-below'];
const isDev = process.argv.includes('--dev');
if (process.env.CF_USERDATA && !app.isPackaged) app.setPath('userData', process.env.CF_USERDATA);

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

let win = null;
let store = null;
let scrambler = null;

function userFile(...p) { return path.join(app.getPath('userData'), ...p); }

/** The app was called SubX (and CubeForge before that). On the first start under the new name,
 *  copy the existing database across so no solves, sessions or settings are lost. The old copy is left in place. */
function migrateOldData() {
  const target = userFile('prisma-quantum.sqlite');
  if (fs.existsSync(target)) return;
  const appData = app.getPath('appData');
  const candidates = [path.join(appData, 'SubX', 'subx.sqlite'), path.join(appData, 'subx', 'subx.sqlite'), path.join(appData, 'CubeForge', 'cubeforge.sqlite'), path.join(appData, 'cubeforge', 'cubeforge.sqlite'), userFile('subx.sqlite')];
  const found = candidates.find((f) => { try { return fs.statSync(f).size > 0; } catch (_) { return false; } });
  if (!found) return;
  try { fs.mkdirSync(path.dirname(target), { recursive: true }); fs.copyFileSync(found, target); console.log(`[migrate] copied ${found} -> ${target}`); } catch (e) { console.error('[migrate] failed', e); }
}

function resolveAppUrl(url) {
  const u = new URL(url);
  let rel = decodeURIComponent(u.pathname).replace(/^\/+/, '');
  if (!rel) rel = 'index.html';
  let base = RENDERER;
  if (rel.startsWith('node_modules/')) {
    const pkg = rel.split('/')[1];
    if (!ALLOWED_PACKAGES.includes(pkg)) return null;
    base = NODE_MODULES;
    rel = rel.slice('node_modules/'.length);
  }
  const full = path.normalize(path.join(base, rel));
  if (!full.startsWith(base)) return null; // path traversal guard
  return full;
}

function createWindow() {
  const settings = store.getSettings();
  const bounds = settings.windowBounds || { width: 1440, height: 900 };
  win = new BrowserWindow({
    ...bounds,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#05060b',
    show: false,
    title: 'Prisma Quantum',
    icon: path.join(ROOT, 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    titleBarOverlay: process.platform === 'darwin' ? undefined : { color: '#00000000', symbolColor: '#9fb3d9', height: 38 },
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false, // keep the timer precise when window loses focus
    },
  });
  if (settings.windowMaximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.loadURL('app://prisma-quantum/index.html');
  if (isDev) win.webContents.openDevTools({ mode: 'detach' });
  if (process.env.CF_SMOKE && !app.isPackaged) {
    win.webContents.on('console-message', (e) => console.log(`[renderer:${e.level}] ${e.message} (${e.sourceId}:${e.lineNumber})`));
    require(process.env.CF_SMOKE)(win, app);
  }

  const saveBounds = () => {
    if (!win || win.isDestroyed()) return;
    store.setSetting('windowMaximized', win.isMaximized());
    if (!win.isMaximized() && !win.isMinimized()) store.setSetting('windowBounds', win.getBounds());
  };
  win.on('close', saveBounds);
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://')) e.preventDefault(); });
}

function registerIpc() {
  const h = (ch, fn) => ipcMain.handle(ch, async (_e, ...args) => fn(...args));

  // sessions
  h('sessions:list', () => store.listSessions());
  h('sessions:create', (d) => store.createSession(d));
  h('sessions:update', (id, p) => store.updateSession(id, p));
  h('sessions:delete', (id) => store.deleteSession(id));
  h('sessions:merge', (from, into) => store.mergeSessions(from, into));
  // solves
  h('solves:list', (f) => store.listSolves(f || {}));
  h('solves:add', (d) => store.addSolve(d));
  h('solves:addBulk', (list) => store.addSolvesBulk(list));
  h('solves:update', (id, p) => store.updateSolve(id, p));
  h('solves:delete', (ids) => store.deleteSolves(Array.isArray(ids) ? ids : [ids]));
  // scrambles
  h('scramble:next', async (event, count) => {
    const list = await scrambler.next(event, count || 1);
    for (const s of list) store.recordScramble(event, s);
    return list;
  });
  h('scramble:prefetch', (events) => scrambler.prefetch(events));
  h('scramble:status', (s) => store.scrambleStatus(s));
  h('scramble:engine', () => scrambler.engine());
  // settings
  h('settings:all', () => store.getSettings());
  h('settings:set', (k, v) => store.setSetting(k, v));
  // clipboard
  h('clipboard:write', (t) => { clipboard.writeText(String(t)); return true; });

  // backup / restore — one portable .pqbackup file, validated before anything is changed
  const pending = new Map(); // token -> validated backup waiting for the user's confirmation
  h('backup:export', async () => {
    const stamp = new Date().toISOString().slice(0, 10);
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: 'Export Prisma Quantum backup', defaultPath: path.join(app.getPath('documents'), `Prisma-Quantum-backup-${stamp}.pqbackup`),
      filters: [{ name: 'Prisma Quantum backup', extensions: ['pqbackup'] }],
    });
    if (canceled || !filePath) return { ok: false };
    store.saveNow();
    const backup = buildBackup(store, app.getVersion());
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, serialize(backup)); fs.renameSync(tmp, filePath);
    return { ok: true, path: filePath, summary: backup.summary, bytes: fs.statSync(filePath).size };
  });
  h('backup:inspect', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: 'Import Prisma Quantum backup', properties: ['openFile'],
      filters: [{ name: 'Prisma Quantum backup', extensions: ['pqbackup', 'subx', 'json'] }, { name: 'All files', extensions: ['*'] }],
    });
    if (canceled || !filePaths[0]) return { ok: false, canceled: true };
    let parsed;
    try { parsed = JSON.parse(fs.readFileSync(filePaths[0], 'utf8')); } catch (e) { return { ok: false, file: path.basename(filePaths[0]), errors: ['The file could not be read as a Prisma Quantum backup (it is not valid backup data).'] }; }
    const v = validate(parsed);
    if (!v.ok) return { ok: false, file: path.basename(filePaths[0]), errors: v.errors, warnings: v.warnings };
    const token = crypto.randomUUID();
    pending.clear(); pending.set(token, v.data);
    const current = { sessions: store.listSessions().length, solves: store.get('SELECT count(*) AS n FROM solves').n };
    return { ok: true, token, file: path.basename(filePaths[0]), summary: summarize(v.data), meta: v.meta, warnings: v.warnings, current };
  });
  h('backup:apply', async (token, { mode = 'replace', includeSettings = true } = {}) => {
    const data = pending.get(token);
    if (!data) throw new Error('The selected backup is no longer available. Please choose the file again.');
    // temporary safety copy of the current database, kept until the next restore
    const safety = userFile('safety-copy-before-restore.sqlite');
    store.saveNow(); fs.writeFileSync(safety, store.exportBinary());
    const result = mode === 'merge' ? store.mergeData(data, { includeSettings }) : store.restoreData(data);
    pending.delete(token);
    return { ok: true, mode, ...result, safetyCopy: safety };
  });

  // generic text file in/out (CSV export, imports)
  h('file:openText', async (title, extensions) => {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, { title, properties: ['openFile'], filters: [{ name: 'Data', extensions: extensions || ['txt', 'csv', 'json'] }, { name: 'All files', extensions: ['*'] }] });
    if (canceled || !filePaths[0]) return null;
    return { name: path.basename(filePaths[0]), content: fs.readFileSync(filePaths[0], 'utf8') };
  });
  h('file:saveText', async (defaultName, content) => {
    const { canceled, filePath } = await dialog.showSaveDialog(win, { defaultPath: defaultName });
    if (canceled || !filePath) return { ok: false };
    fs.writeFileSync(filePath, content, 'utf8');
    return { ok: true, path: filePath };
  });

  h('app:info', () => ({
    version: app.getVersion(), electron: process.versions.electron, chrome: process.versions.chrome,
    dataPath: app.getPath('userData'), dbFile: store.file, platform: process.platform, scrambleEngine: scrambler.engine(),
  }));
  h('app:openDataFolder', () => shell.openPath(app.getPath('userData')));
  h('window:setTitleBarColors', (bg, fg) => { try { win.setTitleBarOverlay({ color: bg, symbolColor: fg }); } catch (_) { /* mac */ } return true; });
}

app.whenReady().then(async () => {
  nativeTheme.themeSource = 'dark';
  protocol.handle('app', (req) => {
    const file = resolveAppUrl(req.url);
    if (!file || !fs.existsSync(file)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });

  migrateOldData();
  store = await new Store(userFile('prisma-quantum.sqlite')).open();
  scrambler = new Scrambler();
  scrambler.prefetch(['333']);
  registerIpc();
  createWindow();

  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('before-quit', () => { try { store && store.saveNow(); } catch (e) { console.error(e); } scrambler && scrambler.stop(); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
