'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('nebula', {
  getPrefs: () => ipcRenderer.invoke('nebula:prefs:get'),
  setPrefs: (prefs) => ipcRenderer.invoke('nebula:prefs:set', prefs),
  getAutoLaunch: () => ipcRenderer.invoke('nebula:autolaunch:get'),
  setAutoLaunch: (enabled) => ipcRenderer.invoke('nebula:autolaunch:set', enabled),
  notify: (payload) => ipcRenderer.invoke('nebula:notify', payload),
  setStatus: (status) => ipcRenderer.invoke('nebula:status', status),
  show: () => ipcRenderer.invoke('nebula:show'),
  quit: () => ipcRenderer.invoke('nebula:quit'),
  openSite: () => ipcRenderer.invoke('nebula:open-site'),
  getDeepLink: () => ipcRenderer.invoke('nebula:deep-link:get'),
  onNotificationClick: (callback) => {
    const handler = (_event, data) => {
      try { callback(data); } catch (e) { /* ignore */ }
    };
    ipcRenderer.on('nebula:notification-open', handler);
    return () => ipcRenderer.removeListener('nebula:notification-open', handler);
  },
  onDeepLink: (callback) => {
    const handler = (_event, data) => {
      try { callback(data); } catch (e) { /* ignore */ }
    };
    ipcRenderer.on('nebula:deep-link', handler);
    return () => ipcRenderer.removeListener('nebula:deep-link', handler);
  }
});
