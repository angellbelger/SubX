'use strict';
const { app, BrowserWindow, ipcMain, protocol, dialog, shell, net, clipboard, nativeTheme } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { Store } = require('./db');
const { Scrambler } = require('./scrambler');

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
    title: 'CubeForge',
    icon: path.join(ROOT, 'build', 'icon.png'),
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
  win.loadURL('app://cubeforge/index.html');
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

  // backup / restore
  h('backup:export', async (kind = 'json') => {
    const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
    const isJson = kind === 'json';
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: 'Export CubeForge backup',
      defaultPath: `cubeforge-backup-${stamp}.${isJson ? 'cfbackup.json' : 'sqlite'}`,
      filters: isJson ? [{ name: 'CubeForge backup', extensions: ['json'] }] : [{ name: 'SQLite database', extensions: ['sqlite', 'db'] }],
    });
    if (canceled || !filePath) return { ok: false };
    if (isJson) fs.writeFileSync(filePath, JSON.stringify(store.exportJSON()));
    else fs.writeFileSync(filePath, store.exportBinary());
    return { ok: true, path: filePath };
  });
  h('backup:restore', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: 'Restore CubeForge backup',
      filters: [{ name: 'CubeForge backup', extensions: ['json', 'sqlite', 'db'] }],
      properties: ['openFile'],
    });
    if (canceled || !filePaths[0]) return { ok: false };
    store.autoBackup(userFile('backups'), 30); // safety copy before overwriting
    const buf = fs.readFileSync(filePaths[0]);
    if (buf.slice(0, 15).toString() === 'SQLite format 3') store.restoreBinary(buf);
    else store.restoreJSON(JSON.parse(buf.toString('utf8')));
    return { ok: true, path: filePaths[0] };
  });
  h('backup:openFolder', () => { const d = userFile('backups'); fs.mkdirSync(d, { recursive: true }); shell.openPath(d); return d; });
  h('backup:now', () => { const d = userFile('backups'); const file = path.join(d, `cubeforge-manual-${Date.now()}.sqlite`); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(file, store.exportBinary()); return file; });
  h('backup:list', () => {
    const d = userFile('backups'); if (!fs.existsSync(d)) return [];
    return fs.readdirSync(d).map((f) => ({ name: f, size: fs.statSync(path.join(d, f)).size, mtime: fs.statSync(path.join(d, f)).mtimeMs })).sort((a, b) => b.mtime - a.mtime);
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

  store = await new Store(userFile('cubeforge.sqlite')).open();
  try { store.autoBackup(userFile('backups')); } catch (e) { console.error('auto-backup failed', e); }
  scrambler = new Scrambler();
  scrambler.prefetch(['333']);
  registerIpc();
  createWindow();

  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('before-quit', () => { try { store && store.saveNow(); } catch (e) { console.error(e); } scrambler && scrambler.stop(); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
