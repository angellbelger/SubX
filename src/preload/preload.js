'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const call = (ch) => (...args) => ipcRenderer.invoke(ch, ...args);

contextBridge.exposeInMainWorld('cf', {
  sessions: { list: call('sessions:list'), create: call('sessions:create'), update: call('sessions:update'), delete: call('sessions:delete'), merge: call('sessions:merge') },
  solves: { list: call('solves:list'), add: call('solves:add'), addBulk: call('solves:addBulk'), update: call('solves:update'), delete: call('solves:delete') },
  scramble: { next: call('scramble:next'), prefetch: call('scramble:prefetch'), status: call('scramble:status'), engine: call('scramble:engine') },
  settings: { all: call('settings:all'), set: call('settings:set') },
  backup: { export: call('backup:export'), restore: call('backup:restore'), openFolder: call('backup:openFolder'), now: call('backup:now'), list: call('backup:list') },
  file: { openText: call('file:openText'), saveText: call('file:saveText') },
  clipboard: { write: call('clipboard:write') },
  app: { info: call('app:info'), openDataFolder: call('app:openDataFolder'), setTitleBarColors: call('window:setTitleBarColors') },
  platform: process.platform,
});
