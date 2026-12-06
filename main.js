/**
 * Nebula — Electron-оболочка.
 * Поднимает встроенный сервер (Express + WebSocket) на свободном порту
 * и открывает интерфейс. Дополнительные окна используют тот же сервер,
 * поэтому в них можно войти другим пользователем и увидеть чат в реальном времени.
 * Сервер слушает 0.0.0.0: к нему можно подключиться с другого компьютера по адресу.
 */
'use strict';

const {
  app, BrowserWindow, Menu, Tray, Notification, shell, dialog, clipboard, ipcMain,
  nativeImage, session
} = require('electron');
const path = require('path');
const fs = require('fs');

app.setName('Nebula');

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  // Второй экземпляр не должен доходить до создания окна и сервера:
  // иначе он показывает «вечную» заставку и мешает первому.
  app.exit(0);
  return;
}

const APP_NAME = 'Nebula';
const PROTOCOL = 'nebula';
const APP_DIR = path.resolve(__dirname);
const USER_DATA = app.getPath('userData');
process.env.NEBULA_APP_DIR = process.env.NEBULA_APP_DIR || APP_DIR;
process.env.NEBULA_DATA = process.env.NEBULA_DATA || path.join(USER_DATA, 'data');

fs.mkdirSync(process.env.NEBULA_DATA, { recursive: true });

const DEFAULT_PORT = Number(process.env.NEBULA_PORT || 7310);
const START_HIDDEN = process.argv.includes('--hidden');
const PREFS_FILE = path.join(USER_DATA, 'prefs.json');
const LOG_FILE = path.join(USER_DATA, 'startup.log');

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

function withTimeout(promise, ms, message) {
  let timer = null;
  const timeout = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

const DEFAULT_PREFS = {
  closeToTray: true,
  notifications: true
};

function loadPrefs() {
  try {
    const parsed = JSON.parse(fs.readFileSync(PREFS_FILE, 'utf8'));
    return { ...DEFAULT_PREFS, ...(parsed && typeof parsed === 'object' ? parsed : {}) };
  } catch (e) {
    return { ...DEFAULT_PREFS };
  }
}

function savePrefs(next) {
  prefs = { ...DEFAULT_PREFS, ...(next || {}) };
  try {
    fs.mkdirSync(path.dirname(PREFS_FILE), { recursive: true });
    fs.writeFileSync(PREFS_FILE, JSON.stringify(prefs, null, 2));
  } catch (err) {
    console.error('[prefs] не удалось сохранить настройки:', err.message);
  }
  return prefs;
}

let prefs = loadPrefs();

let mainWindow = null;
let httpServer = null;
let serverPort = 0;
let windowSeq = 0;
let tray = null;
let isQuitting = false;
let pendingDeepLink = null;

const ICON = path.join(APP_DIR, 'assets', 'icon.ico');

function parseDeepLink(value) {
  const raw = String(value || '');
  if (!/^nebula:\/\//i.test(raw)) return null;
  try {
    const url = new URL(raw);
    const server = url.searchParams.get('server') || '';
    const code = (url.searchParams.get('code') || '').replace(/[^a-z0-9]/gi, '').toUpperCase();
    if (!server && !code) return null;
    return { server, code };
  } catch (e) {
    return null;
  }
}

function findDeepLink(argv) {
  for (const arg of argv || []) {
    const link = parseDeepLink(arg);
    if (link) return link;
  }
  return null;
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
      // В портативной сборке process.execPath указывает на временную распаковку,
      // поэтому регистрируем сам переносимый .exe.
      const exe = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
      app.setAsDefaultProtocolClient(PROTOCOL, exe, []);
    }
  } catch (err) {
    console.warn('[deep-link] не удалось зарегистрировать протокол:', err.message);
  }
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
  return autoLaunchSettings().openAtLogin;
}

async function copyInvite() {
  const win = focusedWindow();
  if (!win) return;
  try {
    const text = await win.webContents.executeJavaScript(
      'typeof inviteText === "function" ? inviteText() : ""'
    );
    if (!text) {
      dialog.showMessageBox(win, {
        type: 'info',
        title: 'Приглашение',
        message: 'Адрес пока недоступен',
        detail: 'Дождитесь загрузки приложения и попробуйте снова.',
        buttons: ['Ок']
      });
      return;
    }
    clipboard.writeText(text);
    dialog.showMessageBox(win, {
      type: 'info',
      title: 'Адрес скопирован',
      message: text,
      detail:
        'Отправьте этот адрес и код приглашения другу. Ему нужно запустить Nebula, нажать «Подключиться к серверу» на экране входа, ввести адрес, а затем присоединиться к серверу по коду.\n\n' +
        'Компьютеры должны быть в одной сети. Если Windows спросит про доступ к сети — разрешите.',
      buttons: ['Готово']
    });
  } catch (err) {
    dialog.showErrorBox('Не удалось скопировать адрес', String(err && err.message ? err.message : err));
  }
}

function trayTooltip() {
  return serverPort
    ? APP_NAME + ' — сервер работает на порту ' + serverPort
    : APP_NAME + ' — запускается…';
}

function refreshTrayMenu() {
  if (!tray) return;
  const launched = autoLaunchSettings().openAtLogin;
  tray.setToolTip(trayTooltip());
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Открыть Nebula', click: showMainWindow },
    { label: 'Скопировать адрес для приглашения', click: copyInvite },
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
        {
          label: 'Новое окно',
          accelerator: 'Ctrl+N',
          click: () => {
            createWindow({ partition: 'persist:nebula-window-' + (++windowSeq) }).catch((err) => {
              dialog.showErrorBox('Не удалось открыть окно', String(err && err.message ? err.message : err));
            });
          }
        },
        {
          label: 'Скопировать адрес для приглашения',
          accelerator: 'Ctrl+Shift+C',
          click: copyInvite
        },
        { type: 'separator' },
        {
          label: 'Свернуть в трей',
          accelerator: 'Ctrl+W',
          click: () => {
            const win = focusedWindow();
            if (win) win.hide();
          }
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
        {
          label: 'Инструменты разработчика',
          accelerator: 'Ctrl+Shift+I',
          click: () => { const w = focusedWindow(); if (w) w.webContents.toggleDevTools(); }
        }
      ]
    },
    {
      label: 'Справка',
      submenu: [
        {
          label: 'О приложении Nebula',
          click: () => {
            dialog.showMessageBox(focusedWindow(), {
              type: 'info',
              title: 'О приложении',
              message: 'Nebula ' + app.getVersion(),
              detail:
                'Мессенджер для своего круга: серверы, каналы, реакции, вложения, голосовые и личные сообщения.\n\n' +
                'Всё работает на вашем компьютере. Чтобы пригласить друга, отправьте ему адрес сервера ' +
                '(«Файл → Скопировать адрес для приглашения») и код приглашения из настроек сервера.\n\n' +
                'Данные хранятся в:\n' + process.env.NEBULA_DATA,
              buttons: ['Готово']
            });
          }
        }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function splashHtml() {
  return (
    '<html><body style="margin:0;height:100vh;display:grid;place-items:center;background:#0e1015;color:#e8eaf0;font-family:Segoe UI,Arial">' +
    '<div style="text-align:center"><div style="width:74px;height:74px;border-radius:22px;margin:0 auto 20px;background:linear-gradient(145deg,#2a2f4a,#1a1d2b);border:1px solid rgba(124,134,245,.35);display:grid;place-items:center;font-size:32px;font-weight:700;color:#aab2ff;box-shadow:0 18px 50px rgba(88,101,242,.18)">N</div>' +
    '<div style="font-size:18px;font-weight:600;letter-spacing:.2px">Запускаем Nebula…</div>' +
    '<div style="font-size:12px;color:#8b90a0;margin-top:6px">Поднимаем локальный сервер</div></div></body></html>'
  );
}

async function ensureServer() {
  if (httpServer) return serverPort;
  const { start } = require('./server');
  logStartup('запуск сервера на порту ' + (DEFAULT_PORT || 'свободный'));
  try {
    httpServer = await withTimeout(
      start(DEFAULT_PORT || 0),
      30000,
      'Локальный сервер не запустился за 30 секунд (порт ' + DEFAULT_PORT + ')'
    );
  } catch (err) {
    if (err && (err.code === 'EADDRINUSE' || err.code === 'EACCES')) {
      console.warn('[' + APP_NAME + '] порт', DEFAULT_PORT, 'занят, выбираем свободный');
      logStartup('порт ' + DEFAULT_PORT + ' занят, выбираем свободный');
      httpServer = await withTimeout(
        start(0),
        30000,
        'Не удалось поднять локальный сервер на свободном порту'
      );
    } else {
      logStartup('ошибка сервера: ' + errorDetail(err));
      throw err;
    }
  }
  serverPort = httpServer.address().port;
  logStartup('сервер слушает порт ' + serverPort);
  console.log('[' + APP_NAME + '] сервер на порту', serverPort);
  refreshTrayMenu();
  return serverPort;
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
    minWidth: sizeMatch ? 320 : 940,
    minHeight: sizeMatch ? 480 : 600,
    backgroundColor: '#12141a',
    title: APP_NAME,
    icon: fs.existsSync(ICON) ? ICON : undefined,
    show: false,
    autoHideMenuBar: false,
    webPreferences
  });

  if (!mainWindow) mainWindow = win;

  if (process.env.NEBULA_UA) {
    win.webContents.setUserAgent(process.env.NEBULA_UA);
  }

  if (process.env.NEBULA_RESET_STORAGE) {
    try {
      await session.defaultSession.clearStorageData({
        storages: ['localstorage', 'indexdb', 'websql', 'cookies', 'serviceworkers']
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
              title: 'Nebula работает в трее',
              content: 'Сервер остаётся доступен друзьям. Нажмите на значок Nebula, чтобы открыть окно.'
            });
          } catch (e) { /* ignore */ }
        }
      }
    });
  }

  if (process.env.NEBULA_DIAG) {
    win.webContents.on('console-message', (event, level, message, line, sourceId) => {
      console.log('[renderer]', level, message, '(' + sourceId + ':' + line + ')');
    });
  }

  // Внешние ссылки — в системный браузер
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

  win.webContents.on('did-fail-load', (event, code, description, url, isMainFrame) => {
    if (!isMainFrame || String(url).startsWith('data:')) return;
    logStartup('сбой загрузки: ' + code + ' ' + description + ' (' + url + ')');
  });

  win.webContents.on('render-process-gone', (event, details) => {
    logStartup('процесс интерфейса завершился: ' + JSON.stringify(details));
  });

  // Заставка не должна ломать запуск: если кэш занят или отрисовка недоступна,
  // просто идём дальше и открываем интерфейс.
  try {
    logStartup('загрузка заставки');
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(splashHtml()));
  } catch (err) {
    logStartup('заставка не загрузилась: ' + (err && err.message ? err.message : err));
  }

  const port = await ensureServer();
  const url = 'http://127.0.0.1:' + port + '/';
  logStartup('загрузка интерфейса ' + url);
  try {
    await win.loadURL(url);
  } catch (err) {
    logStartup('первая загрузка интерфейса не удалась: ' + (err && err.message ? err.message : err));
    await new Promise((resolve) => setTimeout(resolve, 900));
    await win.loadURL(url + '?retry=' + Date.now());
  }
  logStartup('интерфейс загружен');

  // Автотесты работают с первым окном
  if (win === mainWindow) setupTestHooks(win);

  return win;
}

function setupTestHooks(win) {
  const evalCode = process.env.NEBULA_EVAL;
  if (evalCode) {
    const delay = Number(process.env.NEBULA_EVAL_DELAY || 2500);
    setTimeout(async () => {
      try {
        const result = await win.webContents.executeJavaScript(
          '(async () => { ' + evalCode + ' })()'
        );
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
          win.show();
          win.focus();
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
ipcMain.handle('nebula:notify', (event, payload) => {
  if (!prefs.notifications) return false;
  const data = payload && typeof payload === 'object' ? payload : {};
  const title = String(data.title || APP_NAME).slice(0, 120);
  const body = String(data.body || '').slice(0, 400);
  if (!Notification.isSupported()) return false;
  const note = new Notification({
    title,
    body,
    icon: fs.existsSync(ICON) ? ICON : undefined,
    silent: false
  });
  note.on('click', () => {
    showMainWindow();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('nebula:notification-open', {
        channelId: data.channelId || null,
        type: data.type || null
      });
    }
  });
  note.show();
  return true;
});
ipcMain.handle('nebula:qr', async (event, text) => {
  try {
    const QRCode = require('qrcode');
    return await QRCode.toDataURL(String(text || ''), {
      margin: 1,
      width: 220,
      color: { dark: '#0d0f15', light: '#e9ebf3' }
    });
  } catch (err) {
    console.error('[qr]', err.message);
    return '';
  }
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

// Сохраняем журнал прошлого запуска отдельно, чтобы диагностировать
// зависания и падения, но не смешивать сессии.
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
      permission === 'media' || permission === 'notifications' || permission === 'clipboard-sanitized-write');
  } catch (err) {
    console.warn('[permissions]', err.message);
  }
  createMenu();
  createTray();

  // Сначала поднимаем сервер, чтобы не показывать бесконечную заставку,
  // если порт занят или базу не удалось открыть.
  try {
    await ensureServer();
  } catch (err) {
    console.error(err);
    logStartup('сервер не запустился: ' + errorDetail(err));
    dialog.showErrorBox('Не удалось запустить сервер Nebula', errorDetail(err));
    app.quit();
    return;
  }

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

function closeServer() {
  if (httpServer) {
    try { httpServer.close(); } catch (e) { /* ignore */ }
    httpServer = null;
    serverPort = 0;
  }
}

app.on('before-quit', () => {
  isQuitting = true;
  if (tray) {
    try { tray.destroy(); } catch (e) { /* ignore */ }
    tray = null;
  }
  closeServer();
});

app.on('window-all-closed', () => {
  if (!prefs.closeToTray || isQuitting) {
    closeServer();
    if (process.platform !== 'darwin') app.quit();
  }
});
