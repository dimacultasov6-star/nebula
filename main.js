/**
 * Nebula 2.0 — Electron-оболочка P2P-мессенджера.
 * Сервер не поднимается: интерфейс открывается напрямую из renderer/index.html,
 * а связь идёт через публичный MQTT-relay по WSS.
 */
'use strict';

const {
  app, BrowserWindow, Menu, Tray, Notification, shell, dialog, clipboard, ipcMain,
  nativeImage, session
} = require('electron');
const path = require('path');
const fs = require('fs');

app.setName('Nebula');

if (process.env.NEBULA_USER_DATA) {
  try { app.setPath('userData', path.resolve(process.env.NEBULA_USER_DATA)); } catch (e) { /* ignore */ }
}

const ALLOW_MULTI = process.env.NEBULA_ALLOW_MULTI === '1';
if (!ALLOW_MULTI) {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.exit(0);
    return;
  }
}

const APP_NAME = 'Nebula';
const PROTOCOL = 'nebula';
const APP_DIR = path.resolve(__dirname);
const USER_DATA = app.getPath('userData');
const START_HIDDEN = process.argv.includes('--hidden');
const PREFS_FILE = path.join(USER_DATA, 'prefs.json');
const LOG_FILE = path.join(USER_DATA, 'startup.log');
const ICON = path.join(APP_DIR, 'assets', 'icon.ico');
const INDEX = path.join(APP_DIR, 'renderer', 'index.html');

const DEFAULT_PREFS = {
  closeToTray: true,
  notifications: true
};

let prefs = loadPrefs();
let mainWindow = null;
let tray = null;
let isQuitting = false;
let pendingDeepLink = null;
let status = { state: 'offline', relay: '', relayIndex: 0, code: '', unread: 0 };

function logStartup(message) {
  try {
    fs.mkdirSync(USER_DATA, { recursive: true });
    try {
      if (fs.statSync(LOG_FILE).size > 256 * 1024) fs.writeFileSync(LOG_FILE, '');
    } catch (e) { /* файла ещё нет */ }
    fs.appendFileSync(LOG_FILE, '[' + new Date().toISOString() + '] ' + message + '\n');
  } catch (e) { /* журнал не критичен */ }
}

function errorDetail(err) {
  const text = String(err && err.stack ? err.stack : err);
  return text + '\n\nЖурнал запуска:\n' + LOG_FILE;
}

function loadPrefs() {
  try {
    const parsed = JSON.parse(fs.readFileSync(PREFS_FILE, 'utf8'));
    return { ...DEFAULT_PREFS, ...(parsed && typeof parsed === 'object' ? parsed : {}) };
  } catch (e) {
    return { ...DEFAULT_PREFS };
  }
}

function savePrefs(next) {
  prefs = { ...DEFAULT_PREFS, ...(prefs || {}), ...(next || {}) };
  try {
    fs.mkdirSync(path.dirname(PREFS_FILE), { recursive: true });
    fs.writeFileSync(PREFS_FILE, JSON.stringify(prefs, null, 2));
  } catch (err) {
    console.error('[prefs] не удалось сохранить настройки:', err.message);
  }
  return prefs;
}

function parseDeepLink(value) {
  const raw = String(value || '').trim();
  if (!/^nebula:/i.test(raw)) return null;
  let code = '';
  const addPath = /^nebula:\/\/add\/([^/?#]+)/i.exec(raw);
  const addQuery = /^nebula:\/\/add\/?\?([^#]+)/i.exec(raw);
  if (addPath) code = decodeURIComponent(addPath[1]);
  else if (addQuery) {
    try { code = new URLSearchParams(addQuery[1]).get('code') || ''; } catch (e) { code = ''; }
  } else {
    try {
      const url = new URL(raw);
      code = url.searchParams.get('code') || url.searchParams.get('add') || '';
      if (!code && url.hostname && url.hostname !== 'add') code = url.hostname;
    } catch (e) { code = ''; }
  }
  code = String(code || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (code.length > 24) {
    if (code.slice(0, 6) === 'NEBULA') code = code.slice(6);
    else if (code.slice(0, 3) === 'NBL') code = code.slice(3);
  }
  if (code.length !== 24) return null;
  return { add: code };
}

function findDeepLink(argv) {
  for (const arg of argv || []) {
    const link = parseDeepLink(arg);
    if (link) return link;
  }
  return null;
}

function focusedWindow() {
  return BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0] || null;
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow().catch((err) => {
      dialog.showErrorBox('Не удалось открыть окно', String(err && err.message ? err.message : err));
    });
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function handleDeepLink(link) {
  if (!link) return;
  pendingDeepLink = link;
  showMainWindow();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('nebula:deep-link', link);
  }
}

function registerProtocol() {
  try {
    if (process.defaultApp) {
      if (process.argv.length >= 2) {
        app.setAsDefaultProtocolClient(PROTOCOL, process.execPath, [path.resolve(process.argv[1])]);
      }
    } else {
      const exe = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
      app.setAsDefaultProtocolClient(PROTOCOL, exe, []);
    }
  } catch (err) {
    console.warn('[deep-link] не удалось зарегистрировать протокол:', err.message);
  }
}

function autoLaunchPath() {
  return process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
}

function autoLaunchSettings() {
  const options = { path: autoLaunchPath(), args: ['--hidden'] };
  try {
    return app.getLoginItemSettings(options);
  } catch (e) {
    return { openAtLogin: false };
  }
}

function setAutoLaunch(enabled) {
  const options = { openAtLogin: !!enabled, path: autoLaunchPath(), args: ['--hidden'] };
  app.setLoginItemSettings(options);
  return !!autoLaunchSettings().openAtLogin;
}

function executeInRenderer(code) {
  const win = focusedWindow();
  if (!win) return Promise.resolve(null);
  return win.webContents.executeJavaScript(code, true).catch(() => null);
}

async function copyMyCode() {
  const win = focusedWindow();
  const code = await executeInRenderer('window.NebulaUI ? NebulaUI.myCode() : ""');
  if (!code) {
    if (win) dialog.showMessageBox(win, {
      type: 'info', title: 'Мой код', message: 'Код ещё не создан',
      detail: 'Завершите создание профиля и попробуйте снова.', buttons: ['Ок']
    });
    return;
  }
  const pretty = String(code).replace(/(.{4})/g, '$1-').replace(/-$/, '');
  clipboard.writeText('NBL-' + pretty);
  if (win) {
    dialog.showMessageBox(win, {
      type: 'info', title: 'Код скопирован', message: 'NBL-' + pretty,
      detail: 'Отправьте этот код другу. Он введёт его в Nebula в «Добавить друга» — и вы сможете переписываться лично, без серверов.',
      buttons: ['Готово']
    });
  }
}

function addFriendDialog() {
  showMainWindow();
  executeInRenderer('window.NebulaUI && NebulaUI.state.mode === "app" ? NebulaUI.openModal({type:"add"}) : null');
}

function openSettingsDialog() {
  showMainWindow();
  executeInRenderer('window.NebulaUI && NebulaUI.state.mode === "app" ? NebulaUI.openModal({type:"settings"}) : null');
}

function relayLabel() {
  if (status.state === 'online') return 'в сети · ' + (status.relay || 'relay');
  if (status.state === 'connecting') return 'подключение…';
  return 'нет связи';
}

function trayTooltip() {
  return APP_NAME + ' — ' + relayLabel();
}

function refreshTrayMenu() {
  if (!tray) return;
  const launched = autoLaunchSettings().openAtLogin;
  tray.setToolTip(trayTooltip());
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Открыть Nebula', click: showMainWindow },
    { label: 'Добавить друга', click: addFriendDialog },
    { label: 'Скопировать мой код', click: copyMyCode },
    { label: 'Настройки', click: openSettingsDialog },
    { type: 'separator' },
    { label: 'Состояние: ' + relayLabel(), enabled: false },
    { label: 'Непрочитанных: ' + (status.unread || 0), enabled: false },
    { type: 'separator' },
    {
      label: 'Сворачивать в трей при закрытии',
      type: 'checkbox',
      checked: !!prefs.closeToTray,
      click: (item) => {
        savePrefs({ ...prefs, closeToTray: !!item.checked });
        refreshTrayMenu();
      }
    },
    {
      label: 'Запускать вместе с Windows',
      type: 'checkbox',
      checked: !!launched,
      click: (item) => {
        setAutoLaunch(!!item.checked);
        refreshTrayMenu();
      }
    },
    { type: 'separator' },
    { label: 'Выход', click: () => { isQuitting = true; app.quit(); } }
  ]));
}

function createTray() {
  if (tray) return;
  const image = fs.existsSync(ICON) ? nativeImage.createFromPath(ICON) : nativeImage.createEmpty();
  tray = new Tray(image);
  tray.on('click', showMainWindow);
  tray.on('double-click', showMainWindow);
  refreshTrayMenu();
}

function createMenu() {
  const template = [
    {
      label: 'Файл',
      submenu: [
        { label: 'Добавить друга', accelerator: 'Ctrl+N', click: addFriendDialog },
        { label: 'Скопировать мой код', accelerator: 'Ctrl+Shift+C', click: copyMyCode },
        { label: 'Настройки', accelerator: 'Ctrl+,', click: openSettingsDialog },
        { type: 'separator' },
        {
          label: 'Свернуть в трей',
          accelerator: 'Ctrl+W',
          click: () => { const win = focusedWindow(); if (win) win.hide(); }
        },
        { label: 'Обновить', accelerator: 'F5', click: () => { const w = focusedWindow(); if (w) w.reload(); } },
        { type: 'separator' },
        { label: 'Выход', accelerator: 'Alt+F4', click: () => { isQuitting = true; app.quit(); } }
      ]
    },
    {
      label: 'Правка',
      submenu: [
        { role: 'undo', label: 'Отменить' },
        { role: 'redo', label: 'Повторить' },
        { type: 'separator' },
        { role: 'cut', label: 'Вырезать' },
        { role: 'copy', label: 'Копировать' },
        { role: 'paste', label: 'Вставить' },
        { role: 'selectAll', label: 'Выделить всё' }
      ]
    },
    {
      label: 'Вид',
      submenu: [
        { role: 'resetZoom', label: 'Обычный масштаб' },
        { role: 'zoomIn', label: 'Увеличить' },
        { role: 'zoomOut', label: 'Уменьшить' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'На весь экран' },
        { label: 'Инструменты разработчика', accelerator: 'Ctrl+Shift+I', click: () => { const w = focusedWindow(); if (w) w.webContents.toggleDevTools(); } }
      ]
    },
    {
      label: 'Справка',
      submenu: [
        {
          label: 'О приложении Nebula',
          click: () => {
            dialog.showMessageBox(focusedWindow(), {
              type: 'info', title: 'О приложении', message: 'Nebula ' + app.getVersion(),
              detail:
                'P2P-мессенджер для своих: профиль, ключи и переписка хранятся только на устройстве.\n\n' +
                'Друзья добавляются по коду. Сообщения шифруются end-to-end (ECDH P-256 + AES-256-GCM) и передаются через публичный MQTT-relay.\n\n' +
                'Данные профиля: ' + USER_DATA + '\nЖурнал: ' + LOG_FILE,
              buttons: ['Готово']
            });
          }
        },
        { label: 'Сайт проекта', click: () => shell.openExternal('https://dimacultasov6-star.github.io/nebula/') }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function createWindow(options = {}) {
  const webPreferences = {
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    spellcheck: false,
    preload: path.join(APP_DIR, 'preload.js')
  };
  if (options.partition) webPreferences.partition = options.partition;

  const sizeMatch = /^(\d+)x(\d+)$/.exec(String(process.env.NEBULA_WINDOW || ''));
  const startWidth = sizeMatch ? Math.max(320, Math.min(3840, Number(sizeMatch[1]))) : 1280;
  const startHeight = sizeMatch ? Math.max(480, Math.min(2160, Number(sizeMatch[2]))) : 840;

  const win = new BrowserWindow({
    width: startWidth,
    height: startHeight,
    minWidth: sizeMatch ? 320 : 900,
    minHeight: sizeMatch ? 480 : 580,
    backgroundColor: '#090b10',
    title: APP_NAME,
    icon: fs.existsSync(ICON) ? ICON : undefined,
    show: false,
    autoHideMenuBar: false,
    webPreferences
  });

  if (!mainWindow) mainWindow = win;

  if (process.env.NEBULA_UA) win.webContents.setUserAgent(process.env.NEBULA_UA);

  if (process.env.NEBULA_RESET_STORAGE) {
    try {
      await session.defaultSession.clearStorageData({
        storages: ['localstorage', 'indexdb', 'websql', 'cookies', 'serviceworkers', 'cachestorage']
      });
    } catch (e) {
      logStartup('не удалось очистить хранилище: ' + (e && e.message ? e.message : e));
    }
  }

  win.once('ready-to-show', () => {
    if (!START_HIDDEN || win !== mainWindow) win.show();
  });

  if (win === mainWindow) {
    win.on('close', (event) => {
      if (!isQuitting && prefs.closeToTray) {
        event.preventDefault();
        win.hide();
        if (tray) {
          try {
            tray.displayBalloon({
              title: 'Nebula остаётся на связи',
              content: 'Приложение работает в трее и продолжает получать сообщения.'
            });
          } catch (e) { /* ignore */ }
        }
      }
    });
    win.on('focus', () => {
      executeInRenderer('window.NebulaUI && NebulaUI.state.activeId ? NebulaUI.markConversationRead(NebulaUI.state.activeId) : null');
    });
  }

  if (process.env.NEBULA_DIAG) {
    win.webContents.on('console-message', (event, level, message, line, sourceId) => {
      console.log('[renderer]', level, message, '(' + sourceId + ':' + line + ')');
    });
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    const current = win.webContents.getURL();
    if (url !== current) {
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    }
  });

  win.webContents.on('render-process-gone', (event, details) => {
    logStartup('процесс интерфейса завершился: ' + JSON.stringify(details));
  });

  logStartup('загрузка интерфейса ' + INDEX);
  await win.loadFile(INDEX);
  logStartup('интерфейс загружен');

  if (win === mainWindow) setupTestHooks(win);
  return win;
}

function setupTestHooks(win) {
  const evalCode = process.env.NEBULA_EVAL;
  if (evalCode) {
    const delay = Number(process.env.NEBULA_EVAL_DELAY || 2500);
    setTimeout(async () => {
      try {
        const result = await win.webContents.executeJavaScript('(async () => { ' + evalCode + ' })()', true);
        const text = typeof result === 'string' ? result : JSON.stringify(result, null, 2);
        console.log('[' + APP_NAME + '][eval]', text);
        if (process.env.NEBULA_EVAL_OUT) fs.writeFileSync(process.env.NEBULA_EVAL_OUT, text);
      } catch (err) {
        console.error('[' + APP_NAME + '][eval] ошибка:', err.message);
        if (process.env.NEBULA_EVAL_OUT) fs.writeFileSync(process.env.NEBULA_EVAL_OUT, 'ERROR: ' + err.message);
      } finally {
        if (process.env.NEBULA_EVAL_EXIT !== '0') app.exit(0);
      }
    }, delay);
  }

  const shotPath = process.env.NEBULA_SHOT;
  if (shotPath) {
    const delay = Number(process.env.NEBULA_SHOT_DELAY || 3500);
    setTimeout(async () => {
      try {
        if (!win.isDestroyed()) {
          win.show(); win.focus();
          await new Promise((r) => setTimeout(r, 400));
          const image = await win.webContents.capturePage();
          fs.writeFileSync(shotPath, image.toPNG());
          console.log('[' + APP_NAME + '] скриншот сохранён:', shotPath);
        }
      } catch (err) {
        console.error('[' + APP_NAME + '] не удалось сделать скриншот:', err.message);
      } finally {
        app.exit(0);
      }
    }, delay);
    setTimeout(() => app.exit(0), delay + 15000);
  }
}

ipcMain.handle('nebula:deep-link:get', () => {
  const link = pendingDeepLink;
  pendingDeepLink = null;
  return link;
});
ipcMain.handle('nebula:prefs:get', () => ({ ...prefs }));
ipcMain.handle('nebula:prefs:set', (event, next) => {
  savePrefs({ ...prefs, ...(next || {}) });
  refreshTrayMenu();
  return { ...prefs };
});
ipcMain.handle('nebula:autolaunch:get', () => !!autoLaunchSettings().openAtLogin);
ipcMain.handle('nebula:autolaunch:set', (event, enabled) => setAutoLaunch(!!enabled));
ipcMain.handle('nebula:show', () => { showMainWindow(); return true; });
ipcMain.handle('nebula:quit', () => { isQuitting = true; app.quit(); return true; });
ipcMain.handle('nebula:status', (event, next) => {
  const data = next && typeof next === 'object' ? next : {};
  status = {
    state: String(data.state || 'offline'),
    relay: String(data.relay || ''),
    relayIndex: Number(data.relayIndex) || 0,
    code: String(data.code || ''),
    unread: Number(data.unread) || 0
  };
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setTitle((status.unread ? '(' + status.unread + ') ' : '') + APP_NAME);
  }
  if (tray) {
    tray.setToolTip(trayTooltip());
    refreshTrayMenu();
  }
  return true;
});
ipcMain.handle('nebula:notify', (event, payload) => {
  if (!prefs.notifications) return false;
  const data = payload && typeof payload === 'object' ? payload : {};
  const title = String(data.title || APP_NAME).slice(0, 120);
  const body = String(data.body || '').slice(0, 400);
  if (!Notification.isSupported()) return false;
  const note = new Notification({
    title, body,
    icon: fs.existsSync(ICON) ? ICON : undefined,
    silent: false
  });
  note.on('click', () => {
    showMainWindow();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('nebula:notification-open', {
        friendId: data.friendId || null,
        groupId: data.groupId || null,
        messageId: data.messageId || null,
        type: data.type || null
      });
    }
  });
  note.show();
  return true;
});
ipcMain.handle('nebula:open-site', () => {
  shell.openExternal('https://dimacultasov6-star.github.io/nebula/');
  return true;
});

app.on('second-instance', (event, argv) => {
  const link = findDeepLink(argv);
  if (link) handleDeepLink(link);
  else showMainWindow();
});

app.on('open-url', (event, url) => {
  event.preventDefault();
  const link = parseDeepLink(url);
  if (link) handleDeepLink(link);
});

app.setAppUserModelId('com.dimacode.nebula');
registerProtocol();

const initialLink = findDeepLink(process.argv);
if (initialLink) pendingDeepLink = initialLink;

process.on('uncaughtException', (err) => {
  logStartup('необработанная ошибка: ' + errorDetail(err));
  console.error(err);
});
process.on('unhandledRejection', (reason) => {
  logStartup('необработанный Promise: ' + errorDetail(reason));
});

try {
  if (fs.existsSync(LOG_FILE)) fs.renameSync(LOG_FILE, LOG_FILE + '.prev');
} catch (e) { /* ignore */ }

logStartup('старт Nebula ' + app.getVersion() + ' / Electron ' + process.versions.electron);

app.whenReady().then(async () => {
  logStartup('Electron готов');
  try {
    session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
      const allowed = permission === 'media' || permission === 'notifications' ||
        permission === 'clipboard-sanitized-write' || permission === 'clipboard-read';
      callback(allowed);
    });
    session.defaultSession.setPermissionCheckHandler((webContents, permission) =>
      permission === 'media' || permission === 'notifications' ||
      permission === 'clipboard-sanitized-write' || permission === 'clipboard-read');
  } catch (err) {
    console.warn('[permissions]', err.message);
  }

  createMenu();
  createTray();

  try {
    await createWindow();
  } catch (err) {
    console.error(err);
    logStartup('ошибка запуска: ' + errorDetail(err));
    dialog.showErrorBox('Ошибка запуска Nebula', errorDetail(err));
    app.quit();
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else showMainWindow();
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  if (tray) {
    try { tray.destroy(); } catch (e) { /* ignore */ }
    tray = null;
  }
});

app.on('window-all-closed', () => {
  if (!prefs.closeToTray || isQuitting) {
    if (process.platform !== 'darwin') app.quit();
  }
});
