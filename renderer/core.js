'use strict';

/* ============================================================
   Nebula — ядро клиента: состояние, авторизация, каркас
   ============================================================ */

const root = document.getElementById('root');
const modalsEl = document.getElementById('modals');
const toastsEl = document.getElementById('toasts');

// Android-обёртка добавляет NebulaAndroid в User-Agent. В APK интерфейс
// лежит внутри приложения, поэтому сервер нужно указать вручную.
const ANDROID_APP = /NebulaAndroid/i.test(navigator.userAgent);
const APP_VERSION = '1.0.0';

const STATUS_LABEL = {
  online: 'В сети',
  idle: 'Не активен',
  dnd: 'Не беспокоить',
  offline: 'Не в сети'
};

const PALETTE = ['#7c86f5', '#d97f9f', '#5ba88b', '#c9a45c', '#cf7070', '#5b9fd0', '#9a82c9', '#c58f6a'];
const GUILD_PALETTE = ['#7c86f5', '#d97f9f', '#5ba88b', '#c9a45c', '#cf7070', '#5b9fd0', '#9a82c9', '#c58f6a'];

const EMOJI = [
  '😀', '😄', '😁', '😂', '🤣', '😊', '😍', '😘', '😎', '🤔',
  '🙃', '😅', '😭', '😱', '🤯', '😴', '🥳', '🤝', '👍', '👎',
  '👏', '🙌', '🙏', '💪', '🔥', '✨', '🎉', '💯', '❤️', '🧡',
  '💛', '💚', '💙', '💜', '🖤', '💀', '🤡', '👀', '🍿', '🍕',
  '☕', '🍻', '🎮', '🎧', '🎵', '🚀', '🌙', '⚡', '✅', '❌'
];

const QUICK_REACTIONS = ['👍', '❤️', '😂', '🔥', '👀', '🎉'];

const ICONS = {
  logo: '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M12 2.4c5.3 0 9.6 4.3 9.6 9.6s-4.3 9.6-9.6 9.6S2.4 17.3 2.4 12 6.7 2.4 12 2.4Z" fill="none" stroke="currentColor" stroke-width="1.5" opacity=".55"/><path d="M8.1 15.7V8.3l7.8 7.4V8.3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  chat: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 5.5h16v10.2H9.4L4 20V5.5Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
  bolt: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M13.2 3 6 13.2h4.6L10 21l7.4-10.4h-4.7L13.2 3Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
  spark: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 3.5v4.2M12 16.3v4.2M3.5 12h4.2M16.3 12h4.2M6 6l2.9 2.9M15.1 15.1 18 18M18 6l-2.9 2.9M8.9 15.1 6 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
  paperclip: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M16.5 6.5l-7.8 7.8a3 3 0 0 0 4.2 4.2l8-8a5 5 0 0 0-7-7l-8 8a7 7 0 0 0 9.9 9.9l6.4-6.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
  plus: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  members: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M15.5 11a3.4 3.4 0 1 0-3.4-3.4 3.4 3.4 0 0 0 3.4 3.4Zm-7.6 0a3.2 3.2 0 1 0-3.2-3.2 3.2 3.2 0 0 0 3.2 3.2ZM15.5 13c-2.9 0-5.6 1.4-5.6 4.2V19h11.2v-1.8c0-2.8-2.7-4.2-5.6-4.2Zm-7.6.3c-2.6 0-5 1.3-5 3.7V19h5.5v-1.8c0-1.2.4-2.2 1.2-3a8 8 0 0 0-1.7-.1Z" fill="currentColor"/></svg>',
  gear: '<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><path fill="currentColor" d="M19.4 13a7.6 7.6 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-1.7-1L15 3H11l-.3 2.6a7.6 7.6 0 0 0-1.7 1l-2.4-1-2 3.4L6.6 11a7.6 7.6 0 0 0 0 2l-2 1.6 2 3.4 2.4-1c.5.4 1.1.8 1.7 1L11 21h4l.3-2.6c.6-.2 1.2-.6 1.7-1l2.4 1 2-3.4-2-1.6ZM13 15.5A3.5 3.5 0 1 1 16.5 12 3.5 3.5 0 0 1 13 15.5Z"/></svg>',
  send: '<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><path d="M4 11.5 20 4l-4.2 16-4.2-6.4L4 11.5Zm7.6 2.1L20 4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  attach: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M16.5 6.5l-7.8 7.8a3 3 0 0 0 4.2 4.2l8-8a5 5 0 0 0-7-7l-8 8a7 7 0 0 0 9.9 9.9l6.4-6.4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  smile: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="12" cy="12" r="8.6" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8.4 14a4 4 0 0 0 7.2 0" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="9.2" cy="9.8" r="1" fill="currentColor"/><circle cx="14.8" cy="9.8" r="1" fill="currentColor"/></svg>',
  close: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  edit: '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path fill="currentColor" d="M3 17.2V21h3.8L18 9.8 14.2 6 3 17.2ZM20.7 7.1a1 1 0 0 0 0-1.4l-2.4-2.4a1 1 0 0 0-1.4 0L15 5.1 18.9 9l1.8-1.9Z"/></svg>',
  trash: '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path fill="currentColor" d="M6 7h12l-1 14H7L6 7Zm3-3h6l1 2H8l1-2Z"/></svg>',
  file: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M6 2h8l4 4v16H6V2Zm7 1.5V7h3.5L13 3.5Z"/></svg>',
  logout: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M10 17l5-5-5-5M15 12H3M14 3h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  copy: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M15 5.5A1.5 1.5 0 0 0 13.5 4H6a2 2 0 0 0-2 2v7.5A1.5 1.5 0 0 0 5.5 15" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
  globe: '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><circle cx="12" cy="12" r="8.6" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M3.6 12h16.8M12 3.4c2.4 2.3 3.6 5.3 3.6 8.6S14.4 18.3 12 20.6C9.6 18.3 8.4 15.3 8.4 12S9.6 5.7 12 3.4Z" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>',
  mic: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M9 21h6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  phone: '<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><path d="M7.1 3.5 9.6 3l2.1 4.4-1.7 1.6a12.4 12.4 0 0 0 5 5l1.6-1.7L21 14.4l-.5 2.5a2.4 2.4 0 0 1-2.4 2A15.6 15.6 0 0 1 5.1 5.9a2.4 2.4 0 0 1 2-2.4Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
  phoneOff: '<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><path d="M3 3l18 18M7.1 3.5 9.6 3l2.1 4.4-1.7 1.6c.4.5.8 1 1.3 1.4M14.3 14.3a12.4 12.4 0 0 0 3.3 1.9l1.6-1.7L21 14.4l-.5 2.5a2.4 2.4 0 0 1-2.4 2A15.6 15.6 0 0 1 5.1 5.9a2.4 2.4 0 0 1 2-2.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
  micOff: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M3 3l18 18M9 5.5A3 3 0 0 1 15 6v4M9 9v2a3 3 0 0 0 4.6 2.5M5.5 11.5a6.5 6.5 0 0 0 10 5.6M12 18v3M9 21h6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  play: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M8 5.5v13l10-6.5-10-6.5Z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M7 5h3.4v14H7zM13.6 5H17v14h-3.4z" fill="currentColor"/></svg>',
  stop: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/></svg>',
  qr: '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M4 4h6v6H4V4Zm2 2v2h2V6H6Zm8-2h6v6h-6V4Zm2 2v2h2V6h-2ZM4 14h6v6H4v-6Zm2 2v2h2v-2H6Zm8 0h2v-2h-2v2Zm2 2h2v2h-2v-2Zm2-4h2v2h-2v-2Zm0 4h2v2h-2v-2Zm-4 2h2v2h-2v-2Z" fill="currentColor"/></svg>',
  shield: '<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path d="M12 2.8 19 6v6.2c0 4.4-2.9 7.7-7 9-4.1-1.3-7-4.6-7-9V6l7-3.2Zm0 2.1L7 7v5.2c0 3.2 1.9 5.7 5 6.8 3.1-1.1 5-3.6 5-6.8V7l-5-2.1Z" fill="currentColor"/></svg>',
  crown: '<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path d="M3 8.5 7.5 12 12 5l4.5 7L21 8.5 19.4 18H4.6L3 8.5Z" fill="currentColor"/></svg>',
  search: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="11" cy="11" r="6.4" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="m16 16 4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  menu: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>'
};

const state = {
  serverBase: normalizeBase(localStorage.getItem('nebula_server') || ''),
  token: localStorage.getItem('nebula_token') || '',
  info: null,
  me: null,
  users: [],
  guilds: [],
  dms: [],
  online: new Set(),
  view: { type: 'dm', id: null },
  messages: [],
  typing: {},
  unread: {},
  lastChannel: {},
  showMembers: window.innerWidth >= 1120,
  pendingAttachment: null,
  drafts: {},
  ws: null,
  wsRetry: null,
  typingSentAt: 0,
  loadSeq: 0,
  started: false,
  authMode: 'login',
  prefs: { notifications: true, closeToTray: true },
  autoLaunch: false,
  discover: [],
  recording: null,
  bridgeReady: false,
  call: null
};

const els = {};

/* ── Утилиты ─────────────────────────────────────────────────── */

function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeBase(value) {
  let s = String(value || '').trim();
  if (!s || s === '/') return '';
  if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
  try {
    const u = new URL(s);
    if (!u.hostname) return '';
    return u.origin;
  } catch (e) {
    return '';
  }
}

function serverLabel() {
  if (state.serverBase) return state.serverBase.replace(/^https?:\/\//i, '');
  if (ANDROID_APP) return 'не подключено';
  return 'Этот компьютер';
}

function api(path, options = {}) {
  if (ANDROID_APP && !state.serverBase) {
    const err = new Error('Сначала подключитесь к серверу Nebula.');
    err.noServer = true;
    return Promise.reject(err);
  }
  const opts = { method: options.method || 'GET', headers: {} };
  if (state.token) opts.headers['X-Token'] = state.token;
  const body = options.body;
  if (body instanceof FormData) {
    opts.body = body;
  } else if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  return fetch(state.serverBase + '/api' + path, opts).then(async (res) => {
    let data = {};
    try { data = await res.json(); } catch (e) { /* ignore */ }
    if (!res.ok) {
      const err = new Error(data.error || 'Ошибка ' + res.status);
      err.status = res.status;
      throw err;
    }
    return data;
  });
}

function assetUrl(url) {
  const s = String(url || '');
  if (/^https?:\/\//i.test(s) || !s) return s;
  return state.serverBase + s;
}

function userById(id) {
  return state.users.find((u) => u.id === id) || null;
}

function findChannel(id) {
  for (const g of state.guilds) {
    const c = g.channels.find((x) => x.id === id);
    if (c) return c;
  }
  return null;
}

function guildOfChannel(id) {
  for (const g of state.guilds) {
    if (g.channels.some((c) => c.id === id)) return g;
  }
  return null;
}

function guildById(id) {
  return state.guilds.find((g) => g.id === id) || null;
}

function activeGuild() {
  const id = activeGuildId();
  return id ? guildById(id) : null;
}

function isGuildOwner(guild, userId) {
  return !!guild && guild.ownerId === userId;
}

function isGuildAdmin(guild, userId) {
  return !!guild && (guild.ownerId === userId || (Array.isArray(guild.admins) && guild.admins.includes(userId)));
}

function roleOf(guild, userId) {
  if (!guild) return 'member';
  if (guild.ownerId === userId) return 'owner';
  if (Array.isArray(guild.admins) && guild.admins.includes(userId)) return 'admin';
  return 'member';
}

function roleBadgeHtml(guild, userId) {
  const role = roleOf(guild, userId);
  if (role === 'owner') return '<span class="role-tag owner" title="Владелец">' + ICONS.crown + '</span>';
  if (role === 'admin') return '<span class="role-tag admin" title="Администратор">' + ICONS.shield + '</span>';
  return '';
}

function conversationTitle(id) {
  const channel = findChannel(id);
  if (channel) {
    const guild = guildOfChannel(id);
    return (guild ? guild.name + ' · ' : '') + '#' + channel.name;
  }
  const dm = state.dms.find((d) => d.id === id);
  if (dm) return dmPeer(dm).displayName;
  return 'Nebula';
}

function statusOf(user) {
  if (!user) return 'offline';
  if (state.online.has(user.id)) return 'online';
  return user.presence || 'offline';
}

function initialsOf(user) {
  const name = String((user && (user.displayName || user.username)) || '?').trim();
  const parts = name.split(/\s+/);
  const first = (parts[0] || '?').charAt(0);
  const second = parts[1] ? parts[1].charAt(0) : '';
  return (first + second).toUpperCase();
}

function guildInitials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'N';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0].charAt(0) + parts[1].charAt(0)).toUpperCase();
}

function guildColor(guild) {
  if (guild && /^#[0-9a-f]{6}$/i.test(guild.color || '')) return guild.color;
  const name = String((guild && guild.name) || '');
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return GUILD_PALETTE[hash % GUILD_PALETTE.length];
}

function avatarHtml(user, size = 32, withStatus = false) {
  const color = (user && user.avatarColor) || '#7c86f5';
  const status = statusOf(user);
  const photo = user && user.avatar ? assetUrl(user.avatar) : '';
  return '<span class="avatar' + (withStatus ? ' with-status' : '') + '" style="--size:' + size + 'px;--av:' + esc(color) + '">' +
    '<span class="avatar-text">' + esc(initialsOf(user)) + '</span>' +
    (photo ? '<img class="avatar-img" src="' + esc(photo) + '" alt="" loading="lazy" draggable="false">' : '') +
    (withStatus ? '<span class="status-dot st-' + status + '"></span>' : '') +
    '</span>';
}

function guildBadgeHtml(guild, size = 46, extraClass = '') {
  const color = guildColor(guild);
  return '<span class="guild-badge' + (extraClass ? ' ' + extraClass : '') + '" style="--size:' + size + 'px;--gb:' + esc(color) + '">' +
    esc(guildInitials(guild && guild.name)) + '</span>';
}

function dmPeer(dm) {
  const other = dm && dm.userIds ? dm.userIds.find((id) => id !== state.me.id) : null;
  return userById(other) || {
    id: 'unknown', username: 'unknown', displayName: 'Пользователь',
    avatarColor: '#7c86f5', presence: 'offline'
  };
}

function getActive() {
  if (state.view.type === 'channel') {
    const channel = findChannel(state.view.id);
    if (!channel) return null;
    return { type: 'channel', id: channel.id, channel };
  }
  if (state.view.type === 'dm' && state.view.id) {
    const dm = state.dms.find((d) => d.id === state.view.id);
    if (!dm) return null;
    return { type: 'dm', id: dm.id, dm, peer: dmPeer(dm) };
  }
  return null;
}

function activeGuildId() {
  if (state.view.type !== 'channel') return null;
  const g = guildOfChannel(state.view.id);
  return g ? g.id : null;
}

function fmtTime(iso) {
  const d = new Date(iso);
  return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

function sameDay(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function fmtDate(iso) {
  const d = new Date(iso);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diff = Math.round((today - target) / 86400000);
  if (diff === 0) return 'Сегодня';
  if (diff === 1) return 'Вчера';
  return d.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric'
  });
}

function fmtSize(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return n + ' Б';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1).replace('.0', '') + ' КБ';
  return (n / 1024 / 1024).toFixed(1).replace('.0', '') + ' МБ';
}

function isEmojiOnly(text) {
  if (!text) return false;
  if (/https?:/i.test(text)) return false;
  return /^(?:\p{Extended_Pictographic}|\p{Emoji_Component}|\uFE0F|\u200D|\s){1,16}$/u.test(text) &&
    /\p{Extended_Pictographic}/u.test(text);
}

function formatMessage(text) {
  let s = esc(text);
  const blocks = [];
  s = s.replace(/```([\s\S]+?)```/g, (m, code) => {
    blocks.push(code.replace(/^\n+|\n+$/g, ''));
    return '\u0000B' + (blocks.length - 1) + '\u0000';
  });
  s = s.replace(/`([^`\n]+)`/g, '<code>$1</code>');
  s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  s = s.replace(/~~([^~\n]+)~~/g, '<s>$1</s>');

  const names = state.users.map((u) => u.displayName).filter(Boolean);
  if (names.length) {
    const re = new RegExp('@(' + names.sort((a, b) => b.length - a.length).map(escapeRegExp).join('|') + ')', 'g');
    s = s.replace(re, '<span class="mention">@$1</span>');
  }

  s = s.replace(/(https?:\/\/[^\s<]+)/g, (url) =>
    '<a href="' + url + '" target="_blank" rel="noreferrer">' + url + '</a>');

  s = s.replace(/\n/g, '<br>');
  s = s.replace(/\u0000B(\d+)\u0000/g, (m, i) => '<pre><code>' + blocks[Number(i)] + '</code></pre>');
  return s;
}

/* ── Тосты и буфер обмена ────────────────────────────────────── */

function toast(message, kind = 'info') {
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = message;
  toastsEl.appendChild(el);
  setTimeout(() => {
    el.classList.add('hide');
    setTimeout(() => el.remove(), 250);
  }, 2800);
}

async function copyText(text) {
  if (!text) {
    toast('Адрес пока недоступен', 'error');
    return false;
  }
  try {
    await navigator.clipboard.writeText(text);
    toast('Скопировано в буфер обмена', 'success');
    return true;
  } catch (e) {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
    area.remove();
    toast(ok ? 'Скопировано в буфер обмена' : 'Не удалось скопировать', ok ? 'success' : 'error');
    return ok;
  }
}

/* ── Адрес сервера и приглашения ─────────────────────────────── */

function inviteCandidates() {
  const info = state.info;
  if (!info || !info.port) return [];
  const rows = info.interfaces && info.interfaces.length
    ? info.interfaces
    : (info.addresses || []).map((address) => ({ name: '', address }));
  const seen = new Set();
  const list = [];
  for (const row of rows) {
    if (!row || !row.address || seen.has(row.address)) continue;
    seen.add(row.address);
    list.push({
      name: row.name || '',
      address: row.address,
      url: 'http://' + row.address + ':' + info.port
    });
  }
  return list;
}

function inviteText() {
  if (state.serverBase) return state.serverBase;
  const list = inviteCandidates();
  return list.length ? list[0].url : '';
}

function inviteLink(code) {
  const base = inviteText();
  if (!base) return '';
  const params = 'server=' + encodeURIComponent(base) + (code ? '&code=' + encodeURIComponent(code) : '');
  return 'nebula://join?' + params;
}

function inviteMessage(guild) {
  const address = inviteText();
  const code = guild && guild.inviteCode ? guild.inviteCode : '';
  if (!address) return '';
  return 'Nebula · «' + ((guild && guild.name) || 'сервер') + '»\nАдрес: ' + address +
    (code ? '\nКод приглашения: ' + code : '');
}

function inviteBoxHtml(compact) {
  return '<div class="invite-box' + (compact ? ' compact' : '') + '" data-invite-box>' +
    '<div class="invite-box-head"><span>Пригласите друга</span>' +
      '<button class="icon-btn" data-action="copy-invite" title="Скопировать адрес">' + ICONS.copy + '</button></div>' +
    '<code data-invite-url>Получаем адрес…</code>' +
    '<div class="invite-alts" data-invite-alts hidden></div>' +
    '<p class="invite-hint">Друг открывает Nebula, нажимает «Подключиться к серверу» и вводит этот адрес.</p>' +
    '</div>';
}

function updateInviteUi() {
  const text = inviteText();
  document.querySelectorAll('[data-invite-url]').forEach((el) => { el.textContent = text || '—'; });
  document.querySelectorAll('[data-invite-box]').forEach((el) => { el.hidden = !text; });

  const alternatives = state.serverBase ? [] : inviteCandidates().filter((item) => item.url !== text);
  document.querySelectorAll('[data-invite-alts]').forEach((el) => {
    if (!alternatives.length) {
      el.hidden = true;
      el.innerHTML = '';
      el.onclick = null;
      return;
    }
    el.hidden = false;
    el.innerHTML = alternatives.map((item) =>
      '<button type="button" class="invite-alt" data-copy-address="' + esc(item.url) + '" title="Скопировать ' + esc(item.url) + '">' +
        '<span>' + esc(item.name || 'Другой адрес') + '</span>' +
        '<b>' + esc(item.address) + '</b>' +
      '</button>').join('');
    el.onclick = (event) => {
      const btn = event.target.closest('[data-copy-address]');
      if (btn) copyText(btn.dataset.copyAddress);
    };
  });
}

function loadInfo() {
  return fetch(state.serverBase + '/api/info', { cache: 'no-store' })
    .then((res) => (res.ok ? res.json() : null))
    .then((info) => {
      state.info = info;
      updateInviteUi();
      return info;
    })
    .catch(() => {
      state.info = null;
      return null;
    });
}

function setServer(base) {
  let normalized = normalizeBase(base);
  if (normalized === normalizeBase(location.origin)) normalized = '';
  if (normalized === state.serverBase) {
    location.reload();
    return;
  }
  localStorage.setItem('nebula_server', normalized);
  localStorage.removeItem('nebula_token');
  state.token = '';
  location.reload();
}

async function connectToServer(address) {
  const base = normalizeBase(address);
  if (!base) {
    toast('Введите адрес вида 192.168.1.5:7310', 'error');
    return false;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(base + '/api/info', { cache: 'no-store', signal: controller.signal });
    if (!res.ok) throw new Error('bad status');
    const info = await res.json();
    if (!info || info.name !== 'Nebula') throw new Error('not nebula');
    localStorage.setItem('nebula_server', base);
    localStorage.removeItem('nebula_token');
    state.serverBase = base;
    state.token = '';
    state.info = info;
    toast('Подключено к ' + base.replace(/^https?:\/\//i, ''), 'success');
    if (state.started) {
      setTimeout(() => location.reload(), 300);
    } else {
      renderAuth(state.authMode || 'login');
    }
    return true;
  } catch (e) {
    toast('Сервер не отвечает. Проверьте адрес и сеть.', 'error');
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/* ── Мост Electron: трей, уведомления, QR и deep link ─────────── */

function isLocalServerBase(target) {
  if (!target) return false;
  const candidates = [location.origin, state.serverBase];
  if (state.info) {
    const port = state.info.port || location.port;
    for (const address of state.info.addresses || []) {
      candidates.push('http://' + address + ':' + port);
    }
  }
  return candidates.some((candidate) => normalizeBase(candidate) === target);
}

function handleDeepLink(link) {
  if (!link || typeof link !== 'object') return;
  if (link.code) localStorage.setItem('nebula_invite_code', String(link.code).toUpperCase());
  const target = normalizeBase(link.server);
  if (target && target !== state.serverBase && !isLocalServerBase(target)) {
    localStorage.setItem('nebula_server', target);
    localStorage.removeItem('nebula_token');
    location.reload();
    return;
  }
  if (state.started) {
    consumePendingInvite();
  } else if (link.code) {
    toast('Приглашение получено. Войдите, чтобы присоединиться.', 'info');
  }
}

async function initBridge() {
  const bridge = window.nebula;
  if (!bridge) return;
  state.bridgeReady = true;
  try {
    const saved = await bridge.getPrefs();
    if (saved) state.prefs = { ...state.prefs, ...saved };
  } catch (e) { /* ignore */ }
  try {
    state.autoLaunch = !!(await bridge.getAutoLaunch());
  } catch (e) { /* ignore */ }
  try {
    if (typeof bridge.onNotificationClick === 'function') {
      bridge.onNotificationClick((data) => {
        if (data && data.channelId) openConversation(data.channelId);
      });
    }
    if (typeof bridge.onDeepLink === 'function') bridge.onDeepLink(handleDeepLink);
    if (typeof bridge.getDeepLink === 'function') {
      const link = await bridge.getDeepLink();
      if (link) handleDeepLink(link);
    }
  } catch (e) { /* ignore */ }
}

function openConversation(id) {
  if (!id) return;
  if (findChannel(id)) selectConversation('channel', id);
  else if (state.dms.some((d) => d.id === id)) selectConversation('dm', id);
}

async function consumePendingInvite() {
  const code = localStorage.getItem('nebula_invite_code');
  if (!code || !state.token) return;
  localStorage.removeItem('nebula_invite_code');
  try {
    const res = await api('/invites/' + encodeURIComponent(code) + '/join', { method: 'POST' });
    const known = guildById(res.guild.id);
    if (known) Object.assign(known, res.guild);
    else addGuild(res.guild);
    renderRail();
    renderSidebar();
    if (!state.view.id && res.guild.channels && res.guild.channels[0]) {
      selectConversation('channel', res.guild.channels[0].id);
    }
    toast('Вы присоединились к «' + res.guild.name + '»', 'success');
  } catch (err) {
    toast('Приглашение: ' + err.message, 'error');
  }
}

function notifyIncoming(message, active) {
  if (!window.nebula || typeof window.nebula.notify !== 'function') return;
  if (!state.prefs.notifications) return;
  if (!message || message.userId === state.me.id) return;
  const author = message.author || userById(message.userId);
  const name = author ? author.displayName : 'Новое сообщение';
  const title = conversationTitle(message.channelId);
  const text = message.content
    ? message.content.replace(/\s+/g, ' ').slice(0, 180)
    : (message.attachment && message.attachment.kind === 'voice'
      ? 'Голосовое сообщение'
      : 'Вложение');
  const mentioned = !!message.content &&
    message.content.toLowerCase().includes('@' + String(state.me.displayName).toLowerCase());
  window.nebula.notify({
    title: (mentioned ? 'Упоминание · ' : '') + title,
    body: name + ': ' + text,
    channelId: message.channelId,
    type: active ? 'active' : 'new'
  }).catch(() => { /* ignore */ });
}

/* ── Авторизация ─────────────────────────────────────────────── */

async function boot() {
  document.addEventListener('error', (e) => {
    if (e.target && e.target.classList && e.target.classList.contains('avatar-img')) e.target.hidden = true;
  }, true);
  await initBridge();
  if (state.token) {
    try {
      await loadBootstrap();
      await loadInfo();
      enterApp();
      consumePendingInvite();
      return;
    } catch (err) {
      state.token = '';
      localStorage.removeItem('nebula_token');
      renderAuth('login', err.status === 401
        ? 'Сессия истекла. Войдите снова.'
        : 'Не удалось связаться с сервером. Проверьте адрес подключения.');
      loadInfo();
      return;
    }
  }
  renderAuth('login');
  loadInfo();
}

async function loadBootstrap() {
  const data = await api('/bootstrap');
  state.me = data.me;
  state.users = data.users || [];
  state.guilds = data.guilds || [];
  state.dms = data.dms || [];
  state.online = new Set(data.online || []);
}

function renderAuth(mode, notice) {
  const isLogin = mode === 'login';
  const remote = !!state.serverBase;
  const needsServer = ANDROID_APP && !remote;
  state.authMode = mode;

  const connectForm =
    '<form class="server-connect' + (needsServer ? ' connect-primary' : '') + '" data-server-form' + (needsServer ? '' : ' hidden') + '>' +
      '<label class="field-label">Адрес сервера</label>' +
      '<div class="connect-row">' +
        '<input class="input" name="address" placeholder="192.168.1.5:7310" autocomplete="off" inputmode="url" value="' + esc(remote ? serverLabel() : '') + '">' +
        '<button class="btn primary" type="submit">' + (needsServer ? 'Подключиться' : 'Войти') + '</button>' +
      '</div>' +
      '<p class="hint">' + (ANDROID_APP
        ? 'Введите адрес сервера Nebula, который сообщил владелец, например 192.168.1.5:7310. Телефон и компьютер должны быть в одной сети или VPN. Если не подключается, разрешите Nebula доступ в брандмауэре Windows.'
        : 'Попросите друга открыть «Файл → Скопировать адрес для приглашения».') + '</p>' +
      (remote ? '<button class="link-btn" type="button" data-server-local>Вернуться на этот компьютер</button>' : '') +
    '</form>';

  const credentials =
    '<div class="auth-tabs">' +
      '<button class="auth-tab ' + (isLogin ? 'active' : '') + '" data-auth-tab="login">Вход</button>' +
      '<button class="auth-tab ' + (!isLogin ? 'active' : '') + '" data-auth-tab="register">Регистрация</button>' +
    '</div>' +
    '<form id="auth-form" autocomplete="off">' +
      (isLogin ? '' :
        '<label class="field-label">Отображаемое имя</label>' +
        '<input class="input" name="displayName" maxlength="32" placeholder="Как вас называть?">') +
      '<label class="field-label">Имя пользователя</label>' +
      '<input class="input" name="username" maxlength="20" placeholder="например, alex" autocomplete="username" required>' +
      '<label class="field-label">Пароль</label>' +
      '<input class="input" type="password" name="password" maxlength="64" placeholder="Минимум 4 символа" autocomplete="' + (isLogin ? 'current-password' : 'new-password') + '" required>' +
      (notice ? '<div class="auth-error">' + esc(notice) + '</div>' : '<div class="auth-error" hidden></div>') +
      '<button class="btn primary auth-submit" type="submit">' + (isLogin ? 'Войти' : 'Создать аккаунт') + '</button>' +
    '</form>';

  const cardBody = needsServer
    ? '<h2>Подключение к серверу</h2>' +
      '<p class="auth-sub">Сначала укажите адрес компьютера, на котором запущен Nebula. После подключения вы сможете войти или создать аккаунт.</p>' +
      connectForm
    : '<h2>' + (isLogin ? 'С возвращением' : 'Создать аккаунт') + '</h2>' +
      '<p class="auth-sub">' + (isLogin ? 'Войдите, чтобы продолжить общение.' : 'Имя и пароль — больше ничего не нужно.') + '</p>' +
      credentials +
      '<div class="server-line">' +
        '<span class="server-dot"></span>' +
        '<span class="server-caption">Сервер</span>' +
        '<b data-server-label>' + esc(serverLabel()) + '</b>' +
        '<button class="link-btn" type="button" data-server-toggle>' + (remote ? 'Сменить' : 'Подключиться') + '</button>' +
      '</div>' +
      connectForm +
      inviteBoxHtml(true);

  root.innerHTML =
    '<div class="auth' + (needsServer ? ' auth-server' : '') + '">' +
      '<section class="auth-visual">' +
        '<div class="visual-orb orb-a"></div>' +
        '<div class="visual-orb orb-b"></div>' +
        '<header class="brand">' +
          '<span class="brand-mark">' + ICONS.logo + '</span>' +
          '<span class="brand-name">Nebula</span>' +
        '</header>' +
        '<div class="visual-body">' +
          '<p class="eyebrow">ПРОСТРАНСТВО ДЛЯ ОБЩЕНИЯ</p>' +
          '<h1>Свой круг.<br>Свои правила.</h1>' +
          '<p class="visual-lead">Серверы, каналы и личные сообщения для людей, с которыми вы действительно хотите говорить.</p>' +
          '<ul class="feature-list">' +
            '<li><span class="feature-ico">' + ICONS.chat + '</span><div><strong>Живые диалоги</strong><span>Сообщения приходят мгновенно</span></div></li>' +
            '<li><span class="feature-ico">' + ICONS.bolt + '</span><div><strong>Без облака</strong><span>Всё хранится на вашем компьютере</span></div></li>' +
            '<li><span class="feature-ico">' + ICONS.spark + '</span><div><strong>Реакции и вложения</strong><span>Эмодзи, файлы и изображения</span></div></li>' +
          '</ul>' +
        '</div>' +
        '<footer class="visual-foot">Nebula 1.0 · локальная сеть · без регистрации в интернете</footer>' +
      '</section>' +
      '<section class="auth-side">' +
        '<div class="auth-card">' +
          '<div class="auth-card-brand"><span class="brand-mark small">' + ICONS.logo + '</span><span>Nebula</span></div>' +
          cardBody +
        '</div>' +
        '<p class="auth-legal">Локальная сеть · Данные на вашем компьютере</p>' +
      '</section>' +
    '</div>';

  root.querySelectorAll('[data-auth-tab]').forEach((btn) => {
    btn.addEventListener('click', () => renderAuth(btn.dataset.authTab));
  });

  const toggle = root.querySelector('[data-server-toggle]');
  const serverForm = root.querySelector('[data-server-form]');
  if (toggle && serverForm) {
    toggle.addEventListener('click', () => {
      serverForm.hidden = !serverForm.hidden;
      if (!serverForm.hidden) serverForm.querySelector('input[name="address"]')?.focus();
    });
  }

  if (serverForm) {
    serverForm.addEventListener('submit', (e) => {
      e.preventDefault();
      connectToServer(serverForm.querySelector('input[name="address"]').value);
    });
  }

  root.querySelector('[data-server-local]')?.addEventListener('click', () => setServer(''));

  root.querySelector('[data-action="copy-invite"]')?.addEventListener('click', () => copyText(inviteText()));

  const form = root.querySelector('#auth-form');
  if (form) form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errorEl = root.querySelector('.auth-error');
    const submit = form.querySelector('button[type="submit"]');
    const payload = Object.fromEntries(new FormData(form));
    submit.disabled = true;
    const label = submit.textContent;
    submit.textContent = isLogin ? 'Входим…' : 'Создаём…';
    if (errorEl) errorEl.hidden = true;
    if (ANDROID_APP && !state.serverBase) {
      if (errorEl) {
        errorEl.textContent = 'Сначала подключитесь к серверу Nebula.';
        errorEl.hidden = false;
      }
      submit.disabled = false;
      submit.textContent = label;
      return;
    }
    try {
      const res = await api(isLogin ? '/login' : '/register', { method: 'POST', body: payload });
      state.token = res.token;
      localStorage.setItem('nebula_token', res.token);
      await loadBootstrap();
      await loadInfo();
      enterApp();
      consumePendingInvite();
    } catch (err) {
      if (errorEl) {
        errorEl.textContent = err.status
          ? err.message
          : (err.noServer ? err.message : 'Сервер не отвечает. Проверьте подключение.');
        errorEl.hidden = false;
      }
      submit.disabled = false;
      submit.textContent = label;
    }
  });

  updateInviteUi();
}

/* ── Каркас приложения ───────────────────────────────────────── */

function enterApp() {
  if (state.started) return;
  state.started = true;

  root.innerHTML =
    '<div class="app">' +
      '<nav class="rail" id="rail"></nav>' +
      '<aside class="sidebar" id="sidebar"></aside>' +
      '<main class="main" id="main"></main>' +
      '<div class="nav-scrim" id="nav-scrim"></div>' +
    '</div>';

  els.rail = document.getElementById('rail');
  els.sidebar = document.getElementById('sidebar');
  els.main = document.getElementById('main');

  document.getElementById('nav-scrim')?.addEventListener('click', () => {
    document.body.classList.remove('nav-open');
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') document.body.classList.remove('nav-open');
  });

  bindRail();
  bindSidebar();
  bindMain();
  bindGlobalHotkeys();
  connectWs();
  startTypingLoop();

  let view = null;
  try {
    const saved = JSON.parse(localStorage.getItem('nebula_view') || 'null');
    if (saved && saved.type === 'channel' && findChannel(saved.id)) view = saved;
    if (saved && saved.type === 'dm' && state.dms.some((d) => d.id === saved.id)) view = saved;
  } catch (e) { /* ignore */ }

  if (!view) {
    const first = state.guilds[0] && state.guilds[0].channels[0];
    view = first ? { type: 'channel', id: first.id } : { type: 'dm', id: null };
  }

  state.view = view;
  renderRail();
  renderSidebar();
  renderMain();
  updateInviteUi();
  if (state.view.id) loadMessages(state.view.id);
}

function bindGlobalHotkeys() {
  document.addEventListener('keydown', (e) => {
    if (state.recording) return;
    if ((e.ctrlKey || e.metaKey) && !e.altKey && String(e.key || '').toLowerCase() === 'k') {
      e.preventDefault();
      openQuickSwitcher();
    }
  });
}

function selectConversation(type, id) {
  if (state.recording) finishVoiceRecording(false);
  document.body.classList.remove('nav-open');
  state.view = { type, id: id || null };
  localStorage.setItem('nebula_view', JSON.stringify(state.view));
  state.messages = [];
  state.loadSeq++;
  state.pendingAttachment = null;
  state.typingSentAt = 0;
  if (id) {
    delete state.unread[id];
    if (type === 'channel') {
      const ch = findChannel(id);
      if (ch) state.lastChannel[ch.guildId] = id;
    }
  }
  renderRail();
  renderSidebar();
  renderMain();
  if (id) loadMessages(id);
}

/* ── WebSocket ───────────────────────────────────────────────── */

function wsOrigin() {
  const base = state.serverBase || (location.protocol + '//' + location.host);
  return base.replace(/^http/i, 'ws').replace(/\/+$/, '');
}

function connectWs() {
  if (!state.token) return;
  if (state.wsRetry) {
    clearTimeout(state.wsRetry);
    state.wsRetry = null;
  }
  let ws;
  try {
    ws = new WebSocket(wsOrigin() + '/ws?token=' + encodeURIComponent(state.token));
  } catch (e) {
    state.wsRetry = setTimeout(connectWs, 2500);
    return;
  }
  state.ws = ws;

  ws.addEventListener('message', (event) => {
    let data;
    try { data = JSON.parse(event.data); } catch (e) { return; }
    handleEvent(data);
  });

  ws.addEventListener('close', () => {
    if (state.ws === ws) {
      state.ws = null;
      if (typeof handleCallSocketLost === 'function') handleCallSocketLost();
      state.wsRetry = setTimeout(connectWs, 2500);
    }
  });

  ws.addEventListener('error', () => { /* переподключимся по close */ });
}

function handleEvent(ev) {
  if (!ev || !ev.type) return;

  if (String(ev.type).startsWith('call:')) {
    if (typeof handleCallEvent === 'function') handleCallEvent(ev);
    return;
  }

  switch (ev.type) {
    case 'presence:init':
      state.online = new Set(ev.online || []);
      refreshPresenceUi();
      break;
    case 'presence':
      if (ev.status === 'online') state.online.add(ev.userId);
      else state.online.delete(ev.userId);
      refreshPresenceUi();
      break;
    case 'message:new':
      onIncomingMessage(ev.message);
      break;
    case 'message:update': {
      const idx = state.messages.findIndex((m) => m.id === ev.message.id);
      if (idx !== -1) {
        state.messages[idx] = ev.message;
        renderMessages();
      }
      break;
    }
    case 'message:delete':
      removeMessage(ev.id);
      break;
    case 'reaction:update': {
      const m = state.messages.find((x) => x.id === ev.messageId);
      if (m) {
        m.reactions = ev.reactions;
        renderMessages();
      }
      break;
    }
    case 'typing':
      onTypingEvent(ev);
      break;
    case 'user:new':
      if (!userById(ev.user.id)) state.users.push(ev.user);
      renderMembers();
      renderSidebar();
      if (!state.view.id) renderMain();
      break;
    case 'user:update': {
      const idx = state.users.findIndex((u) => u.id === ev.user.id);
      if (idx !== -1) state.users[idx] = ev.user;
      if (state.me && state.me.id === ev.user.id) state.me = ev.user;
      renderSidebar();
      renderMembers();
      renderMessages();
      if (!state.view.id) renderMain();
      break;
    }
    case 'guild:new':
      addGuild(ev.guild);
      renderRail();
      renderSidebar();
      break;
    case 'guild:update': {
      const guild = guildById(ev.guild.id);
      if (guild) Object.assign(guild, ev.guild);
      else addGuild(ev.guild);
      renderRail();
      renderSidebar();
      if (activeGuildId() === ev.guild.id) renderMain();
      break;
    }
    case 'guild:delete': {
      const guild = guildById(ev.guildId);
      const wasActive = guild && guild.channels.some((c) => c.id === state.view.id);
      state.guilds = state.guilds.filter((g) => g.id !== ev.guildId);
      if (wasActive) {
        state.view = { type: 'dm', id: null };
        state.messages = [];
        toast('Вы больше не участник сервера', 'info');
      }
      renderRail();
      renderSidebar();
      renderMain();
      break;
    }
    case 'channel:new':
      addChannel(ev.channel);
      renderRail();
      renderSidebar();
      break;
    case 'channel:delete': {
      const guild = guildById(ev.guildId);
      if (guild) guild.channels = guild.channels.filter((c) => c.id !== ev.channelId);
      if (state.view.id === ev.channelId) {
        const next = guild && guild.channels[0];
        if (next) selectConversation('channel', next.id);
        else {
          state.view = { type: 'dm', id: null };
          renderRail();
          renderSidebar();
          renderMain();
        }
      } else {
        renderRail();
        renderSidebar();
      }
      break;
    }
    case 'dm:new':
      if (ev.dm && ev.dm.userIds.includes(state.me.id)) addDm(ev.dm);
      renderSidebar();
      if (!state.view.id) renderMain();
      break;
    default:
      break;
  }
}

function refreshPresenceUi() {
  renderSidebar();
  renderMembers();
  updatePeerStatus();
}

function updatePeerStatus() {
  const el = document.querySelector('[data-peer-status]');
  const convo = getActive();
  if (el && convo && convo.type === 'dm') {
    el.textContent = STATUS_LABEL[statusOf(convo.peer)];
    el.className = 'head-status st-' + statusOf(convo.peer);
  }
}

function onIncomingMessage(message) {
  if (!message) return;
  const dm = state.dms.find((d) => d.id === message.channelId);
  if (dm) {
    dm.lastMessageAt = message.createdAt;
    dm.lastMessage = {
      content: message.content || 'Вложение',
      createdAt: message.createdAt,
      userId: message.userId
    };
  }

  const active = state.view.id === message.channelId;
  const fromOther = message.userId !== state.me.id;

  if (active) {
    upsertMessage(message, true);
  } else if (fromOther) {
    state.unread[message.channelId] = (state.unread[message.channelId] || 0) + 1;
  }

  if (fromOther && (!active || !document.hasFocus())) notifyIncoming(message, active);

  renderRail();
  renderSidebar();
}

/* ── Рендер: рейка серверов ──────────────────────────────────── */

function bindRail() {
  els.rail.addEventListener('click', (e) => {
    const add = e.target.closest('[data-rail="add"]');
    if (add) {
      openCreateServer();
      return;
    }
    const join = e.target.closest('[data-rail="join"]');
    if (join) {
      openJoinServer();
      return;
    }
    const home = e.target.closest('[data-rail="home"]');
    if (home) {
      selectConversation('dm', null);
      return;
    }
    const guildBtn = e.target.closest('[data-guild]');
    if (guildBtn) {
      const guild = state.guilds.find((g) => g.id === guildBtn.dataset.guild);
      if (!guild) return;
      const target = state.lastChannel[guild.id] ||
        (guild.channels[0] ? guild.channels[0].id : null);
      if (target) selectConversation('channel', target);
      else {
        state.view = { type: 'channel', id: null };
        renderRail();
        renderSidebar();
        renderMain();
      }
    }
  });
  els.rail.addEventListener('contextmenu', (e) => {
    const guildBtn = e.target.closest('[data-guild]');
    if (!guildBtn) return;
    e.preventDefault();
    openGuildSettings(guildBtn.dataset.guild);
  });
}

function renderRail() {
  if (!els.rail) return;
  const currentGuild = activeGuildId();
  let html = '<button class="rail-btn home ' + (state.view.type === 'dm' ? 'active' : '') + '" data-rail="home" title="Личные сообщения">' +
    '<span class="rail-logo">' + ICONS.logo + '</span>' +
    (state.dms.some((d) => state.unread[d.id]) ? '<span class="rail-dot"></span>' : '') +
    '</button><div class="rail-sep"></div>';

  for (const g of state.guilds) {
    const active = g.id === currentGuild;
    const unread = g.channels.some((c) => state.unread[c.id]);
    html += '<button class="rail-btn ' + (active ? 'active' : '') + '" data-guild="' + g.id + '" title="' + esc(g.name) + '">' +
      guildBadgeHtml(g, 46) +
      (unread ? '<span class="rail-dot"></span>' : '') +
      '</button>';
  }

  html += '<button class="rail-btn add" data-rail="join" title="Присоединиться по коду">' + ICONS.globe + '</button>' +
    '<button class="rail-btn add" data-rail="add" title="Создать сервер">' + ICONS.plus + '</button>';
  els.rail.innerHTML = html;
}

/* ── Рендер: боковая панель ──────────────────────────────────── */

function bindSidebar() {
  els.sidebar.addEventListener('click', (e) => {
    const dmBtn = e.target.closest('[data-dm]');
    if (dmBtn) {
      selectConversation('dm', dmBtn.dataset.dm);
      return;
    }
    const chBtn = e.target.closest('[data-channel]');
    if (chBtn) {
      selectConversation('channel', chBtn.dataset.channel);
      return;
    }
    const action = e.target.closest('[data-action]');
    if (!action) return;
    if (action.dataset.action === 'add-channel') {
      const gid = activeGuildId();
      if (gid) openCreateChannel(gid);
    } else if (action.dataset.action === 'settings') {
      openSettings();
    } else if (action.dataset.action === 'guild-settings') {
      const gid = activeGuildId();
      if (gid) openGuildSettings(gid);
    } else if (action.dataset.action === 'join-code') {
      openJoinServer();
    } else if (action.dataset.action === 'logout') {
      logout();
    }
  });
}

function userPanelHtml() {
  return '<div class="user-panel">' +
    '<button class="user-main" data-action="settings" title="Настройки профиля">' +
      avatarHtml(state.me, 32, true) +
      '<span class="user-meta"><span class="user-name">' + esc(state.me.displayName) + '</span>' +
      '<span class="user-tag">@' + esc(state.me.username) + '</span></span>' +
    '</button>' +
    '<div class="user-actions">' +
      '<button class="icon-btn" data-action="settings" title="Настройки">' + ICONS.gear + '</button>' +
      '<button class="icon-btn" data-action="logout" title="Выйти">' + ICONS.logout + '</button>' +
    '</div>' +
    '</div>';
}

function renderSidebar() {
  if (!els.sidebar) return;

  if (state.view.type === 'dm') {
    const dms = state.dms.slice().sort((a, b) =>
      String(b.lastMessageAt || '').localeCompare(String(a.lastMessageAt || '')));

    let html = '<header class="side-head"><span class="side-title">Личные сообщения</span>' +
      '<button class="label-btn side-gear" data-action="join-code" title="Присоединиться по коду">' + ICONS.globe + '</button></header>' +
      '<div class="side-scroll"><div class="side-label">ДИАЛОГИ</div>';

    if (!dms.length) {
      html += '<div class="side-empty">Здесь появятся ваши переписки.</div>';
    }

    for (const dm of dms) {
      const peer = dmPeer(dm);
      const active = state.view.id === dm.id;
      const unread = state.unread[dm.id] || 0;
      let preview = 'Нет сообщений';
      if (dm.lastMessage) {
        const who = dm.lastMessage.userId === state.me.id ? 'Вы' : (userById(dm.lastMessage.userId) || {}).displayName || 'Кто-то';
        preview = who + ': ' + (dm.lastMessage.content || 'Вложение');
      }
      html += '<button class="dm-item ' + (active ? 'active' : '') + '" data-dm="' + dm.id + '">' +
        avatarHtml(peer, 32, true) +
        '<span class="dm-meta"><span class="dm-name">' + esc(peer.displayName) + '</span>' +
        '<span class="dm-preview">' + esc(preview) + '</span></span>' +
        (unread ? '<span class="badge">' + (unread > 99 ? '99+' : unread) + '</span>' : '') +
        '</button>';
    }

    html += '</div>' + userPanelHtml();
    els.sidebar.innerHTML = html;
    return;
  }

  const guild = activeGuildId() ? state.guilds.find((g) => g.id === activeGuildId()) : null;
  if (!guild) {
    els.sidebar.innerHTML = '<header class="side-head"><span class="side-title">Nebula</span>' +
      '<button class="label-btn side-gear" data-action="join-code" title="Присоединиться по коду">' + ICONS.globe + '</button></header>' +
      '<div class="side-scroll"><div class="side-empty">Выберите сервер слева<br>или создайте новый.</div></div>' +
      userPanelHtml();
    return;
  }

  const manage = isGuildAdmin(guild, state.me.id);
  let html = '<header class="side-head">' + guildBadgeHtml(guild, 26, 'tiny') +
    '<span class="side-title">' + esc(guild.name) + '</span>' +
    '<button class="label-btn side-gear" data-action="guild-settings" title="Настройки сервера">' + ICONS.gear + '</button></header>' +
    '<div class="side-scroll">' +
    '<div class="side-label"><span>ТЕКСТОВЫЕ КАНАЛЫ</span>' +
    (manage ? '<button class="label-btn" data-action="add-channel" title="Создать канал">' + ICONS.plus + '</button>' : '') + '</div>';

  if (!guild.channels.length) {
    html += '<div class="side-empty">Каналов пока нет. Создайте первый.</div>';
  }

  for (const channel of guild.channels) {
    const active = state.view.id === channel.id;
    const unread = state.unread[channel.id] || 0;
    html += '<button class="channel-item ' + (active ? 'active' : '') + '" data-channel="' + channel.id + '">' +
      '<span class="hash">#</span><span class="channel-name">' + esc(channel.name) + '</span>' +
      (unread ? '<span class="badge">' + (unread > 99 ? '99+' : unread) + '</span>' : '') +
      '</button>';
  }

  html += '</div>' + userPanelHtml();
  els.sidebar.innerHTML = html;
}

/* ── Рендер: основная область ────────────────────────────────── */

function renderMain() {
  if (!els.main) return;
  const convo = getActive();

  if (!convo) {
    els.main.innerHTML = dmHomeHtml();
    updateInviteUi();
    refreshDiscover();
    return;
  }

  if (convo.type === 'channel') {
    const channel = convo.channel;
    els.main.innerHTML =
      '<div class="chat-wrap ' + (state.showMembers ? '' : 'hide-members') + '">' +
        '<section class="chat">' +
          '<header class="chat-head">' +
            '<button class="icon-btn mobile-nav-btn" data-action="toggle-nav" title="Меню">' + ICONS.menu + '</button>' +
            '<div class="head-title"><span class="hash big">#</span>' +
              '<span class="head-name">' + esc(channel.name) + '</span>' +
              (channel.topic ? '<span class="head-divider"></span><span class="head-topic">' + esc(channel.topic) + '</span>' : '') +
            '</div>' +
            '<div class="head-actions">' +
              '<button class="icon-btn ' + (state.showMembers ? 'active' : '') + '" data-action="members" title="Участники">' + ICONS.members + '</button>' +
            '</div>' +
          '</header>' +
          '<div class="messages" id="messages"></div>' +
          '<div class="typing" id="typing"></div>' +
          composerHtml('Сообщение в #' + channel.name) +
        '</section>' +
        '<aside class="members" id="members"></aside>' +
      '</div>';
  } else {
    const peer = convo.peer;
    els.main.innerHTML =
      '<div class="chat-wrap">' +
        '<section class="chat">' +
          '<header class="chat-head">' +
            '<button class="icon-btn mobile-nav-btn" data-action="toggle-nav" title="Меню">' + ICONS.menu + '</button>' +
            avatarHtml(peer, 26, false) +
            '<div class="head-title"><span class="head-name">' + esc(peer.displayName) + '</span>' +
              '<span class="head-status st-' + statusOf(peer) + '" data-peer-status>' + STATUS_LABEL[statusOf(peer)] + '</span>' +
            '</div>' +
            '<div class="head-actions">' +
              '<button class="icon-btn call-btn" data-action="call-start" data-user="' + peer.id + '" title="Позвонить">' + ICONS.phone + '</button>' +
              '<button class="icon-btn" data-action="start-dm" data-user="' + peer.id + '" title="Профиль">' + ICONS.members + '</button>' +
            '</div>' +
          '</header>' +
          '<div class="messages" id="messages"></div>' +
          '<div class="typing" id="typing"></div>' +
          composerHtml('Сообщение для ' + peer.displayName) +
        '</section>' +
      '</div>';
  }

  renderMessages(true);
  renderMembers();
  renderAttachPreview();
  updateTypingLine();

  const input = document.getElementById('msg-input');
  if (input) {
    input.value = state.drafts[convo.id] || '';
    autoGrow(input);
    input.focus();
  }
}

function composerHtml(placeholder) {
  return '<div class="composer-wrap">' +
    '<div class="attach-preview" id="attach-preview" hidden></div>' +
    '<div class="emoji-pop" id="emoji-pop" hidden>' +
      '<div class="emoji-pop-head">Эмодзи</div>' +
      '<div class="emoji-grid">' +
        EMOJI.map((e) => '<button type="button" data-action="insert-emoji" data-emoji="' + e + '">' + e + '</button>').join('') +
      '</div>' +
    '</div>' +
    '<div class="recorder" id="recorder" hidden>' +
      '<span class="rec-dot"></span><span class="rec-label">Идёт запись</span>' +
      '<span class="rec-time" id="rec-time">0:00</span>' +
      '<span class="rec-hint">до 10 минут</span>' +
      '<button class="rec-btn" data-action="voice-cancel" title="Отменить запись">' + ICONS.close + '</button>' +
      '<button class="rec-send" data-action="voice-send" title="Отправить голосовое">' + ICONS.send + '</button>' +
    '</div>' +
    '<div class="composer">' +
      '<button class="composer-btn" data-action="attach" title="Прикрепить файл">' + ICONS.attach + '</button>' +
      '<textarea id="msg-input" rows="1" maxlength="4000" placeholder="' + esc(placeholder) + '"></textarea>' +
      '<button class="composer-btn" data-action="emoji" title="Эмодзи">' + ICONS.smile + '</button>' +
      '<button class="composer-btn" data-action="voice" title="Голосовое сообщение">' + ICONS.mic + '</button>' +
      '<button class="composer-send" data-action="send" title="Отправить">' + ICONS.send + '</button>' +
    '</div>' +
    '<div class="composer-hint">Enter — отправить · Shift+Enter — новая строка · Ctrl+K — быстрый переход</div>' +
    '</div>';
}

function dmHomeHtml() {
  const others = state.users.filter((u) => u.id !== state.me.id);

  let body = '';
  if (others.length) {
    body = '<div class="home-users">' +
      others.map((u) =>
        '<button class="home-user" data-user="' + u.id + '">' +
          avatarHtml(u, 44, true) +
          '<span class="home-user-name">' + esc(u.displayName) + '</span>' +
          '<span class="home-user-status st-' + statusOf(u) + '">' + STATUS_LABEL[statusOf(u)] + '</span>' +
        '</button>').join('') +
      '</div>';
  } else {
    body = '<div class="home-empty">' +
      '<p class="home-empty-title">Пока здесь только вы</p>' +
      '<p class="home-empty-text">Пригласите друга: отправьте ему адрес этого сервера. Он откроет Nebula, нажмёт «Подключиться к серверу» и введёт адрес.</p>' +
      inviteBoxHtml(false) +
      '</div>';
  }

  return '<div class="empty-home">' +
    '<button class="icon-btn mobile-nav-btn home-nav-btn" data-action="toggle-nav" title="Меню">' + ICONS.menu + '</button>' +
    '<div class="empty-mark">' + ICONS.logo + '</div>' +
    '<p class="eyebrow">NEBULA</p>' +
    '<h1>Начните разговор</h1>' +
    '<p class="empty-lead">Выберите диалог слева, напишите человеку из списка или создайте собственный сервер.</p>' +
    body +
    '<div class="discover" id="discover-servers"></div>' +
    '<div class="home-actions">' +
      '<button class="btn ghost" data-action="join-code">' + ICONS.globe + ' Присоединиться по коду</button>' +
      '<button class="btn ghost" data-action="create-server">' + ICONS.plus + ' Создать сервер</button>' +
    '</div>' +
    '</div>';
}

function renderDiscover() {
  const el = document.getElementById('discover-servers');
  if (!el) return;
  const list = state.discover || [];
  if (!list.length) {
    el.innerHTML = '';
    return;
  }
  el.innerHTML = '<div class="discover-title">Открытые серверы на этом хосте</div>' +
    '<div class="discover-list">' +
    list.map((g) =>
      '<button class="discover-item" data-action="join-guild" data-guild="' + g.id + '">' +
        guildBadgeHtml(g, 32, 'tiny') +
        '<span class="discover-name">' + esc(g.name) + '</span>' +
        '<span class="discover-count">' + g.memberCount + ' уч.</span>' +
      '</button>').join('') +
    '</div>';
}

async function refreshDiscover() {
  if (!state.token || !document.getElementById('discover-servers')) return;
  try {
    const res = await api('/guilds/discover');
    state.discover = res.guilds || [];
    renderDiscover();
  } catch (e) { /* ignore */ }
}

async function joinOpenGuild(guildId) {
  try {
    const res = await api('/guilds/' + guildId + '/join', { method: 'POST' });
    addGuild(res.guild);
    renderRail();
    renderSidebar();
    if (res.guild.channels && res.guild.channels[0]) {
      selectConversation('channel', res.guild.channels[0].id);
    }
    toast('Вы присоединились к «' + res.guild.name + '»', 'success');
  } catch (err) {
    toast(err.message, 'error');
  }
}

function renderMembers() {
  const el = document.getElementById('members');
  if (!el) return;
  const guild = activeGuild();
  let users = guild
    ? state.users.filter((u) => (guild.members || []).includes(u.id))
    : state.users.slice();
  const rank = (u) => (roleOf(guild, u.id) === 'owner' ? 0 : roleOf(guild, u.id) === 'admin' ? 1 : 2);
  users.sort((a, b) => rank(a) - rank(b) || String(a.displayName).localeCompare(String(b.displayName)));

  const online = users.filter((u) => statusOf(u) !== 'offline');
  const offline = users.filter((u) => statusOf(u) === 'offline');

  const row = (u) =>
    '<div class="member-row">' +
      '<button class="member" data-user="' + u.id + '" title="Написать ' + esc(u.displayName) + '">' +
        avatarHtml(u, 32, true) +
        '<span class="member-name">' + esc(u.displayName) + (u.id === state.me.id ? ' <span class="you">(вы)</span>' : '') + '</span>' +
        roleBadgeHtml(guild, u.id) +
        '<span class="member-status st-' + statusOf(u) + '">' + STATUS_LABEL[statusOf(u)] + '</span>' +
      '</button>' +
      (u.id !== state.me.id
        ? '<button class="member-call icon-btn" data-action="call-start" data-user="' + u.id + '" title="Позвонить ' + esc(u.displayName) + '">' + ICONS.phone + '</button>'
        : '') +
    '</div>';

  let html = '<div class="members-head">Участники — ' + users.length + '</div>';
  if (online.length) {
    html += '<div class="members-label">В СЕТИ — ' + online.length + '</div>' + online.map(row).join('');
  }
  if (offline.length) {
    html += '<div class="members-label">НЕ В СЕТИ — ' + offline.length + '</div>' + offline.map(row).join('');
  }
  el.innerHTML = html;
}

/* ── Индикатор «печатает…» ───────────────────────────────────── */

function startTypingLoop() {
  setInterval(() => {
    const map = state.typing[state.view.id];
    if (map) {
      const now = Date.now();
      for (const id of Object.keys(map)) {
        if (map[id].until < now) delete map[id];
      }
    }
    updateTypingLine();
  }, 900);
}

function onTypingEvent(ev) {
  const map = state.typing[ev.channelId] || (state.typing[ev.channelId] = {});
  map[ev.userId] = { name: ev.displayName, until: Date.now() + 4500 };
  if (ev.channelId === state.view.id) updateTypingLine();
}

function updateTypingLine() {
  const el = document.getElementById('typing');
  if (!el) return;
  const map = state.typing[state.view.id] || {};
  const names = Object.entries(map)
    .filter(([id, v]) => id !== state.me.id && v.until > Date.now())
    .map(([, v]) => v.name);
  el.textContent = names.length
    ? names.join(', ') + (names.length > 1 ? ' печатают…' : ' печатает…')
    : '';
}

function sendTyping() {
  if (!state.ws || state.ws.readyState !== 1 || !state.view.id) return;
  const now = Date.now();
  if (now - state.typingSentAt < 2200) return;
  state.typingSentAt = now;
  try {
    state.ws.send(JSON.stringify({ type: 'typing', channelId: state.view.id }));
  } catch (e) { /* ignore */ }
}

/* ── Данные: добавление сущностей ────────────────────────────── */

function addGuild(guild) {
  if (!guild || state.guilds.some((g) => g.id === guild.id)) {
    const existing = state.guilds.find((g) => g.id === guild.id);
    if (existing && guild.channels) existing.channels = guild.channels;
    return;
  }
  state.guilds.push(guild);
}

function addChannel(channel) {
  const guild = state.guilds.find((g) => g.id === channel.guildId);
  if (!guild) return;
  if (!guild.channels.some((c) => c.id === channel.id)) guild.channels.push(channel);
}

function addDm(dm) {
  if (!dm || !dm.userIds.includes(state.me.id)) return;
  const existing = state.dms.find((d) => d.id === dm.id);
  if (existing) Object.assign(existing, dm);
  else state.dms.push(dm);
}

async function logout() {
  try { await api('/logout', { method: 'POST' }); } catch (e) { /* ignore */ }
  state.token = '';
  localStorage.removeItem('nebula_token');
  location.reload();
}
