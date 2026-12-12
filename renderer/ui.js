'use strict';

/* ============================================================
   Nebula 2.0 — ядро интерфейса
   ============================================================ */

(function (global) {
  const P = global.NebulaProtocol;
  const Store = global.NebulaStore;
  const Net = global.NebulaNet;

  const PALETTE = ['#7c86f5', '#d97f9f', '#5ba88b', '#c9a45c', '#cf7070', '#5b9fd0', '#9a82c9', '#c58f6a'];

  const ICONS = {
    logo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.4c5.3 0 9.6 4.3 9.6 9.6s-4.3 9.6-9.6 9.6S2.4 17.3 2.4 12 6.7 2.4 12 2.4Z" fill="none" stroke="currentColor" stroke-width="1.3" opacity=".45"/><path d="M8.1 15.7V8.3l7.8 7.4V8.3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    plus: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
    search: '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><circle cx="11" cy="11" r="6.2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="m15.8 15.8 4.2 4.2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    gear: '<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><path fill="currentColor" d="M19.4 13a7.6 7.6 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-1.7-1L15 3H11l-.3 2.6a7.6 7.6 0 0 0-1.7 1l-2.4-1-2 3.4L6.6 11a7.6 7.6 0 0 0 0 2l-2 1.6 2 3.4 2.4-1c.5.4 1.1.8 1.7 1L11 21h4l.3-2.6c.6-.2 1.2-.6 1.7-1l2.4 1 2-3.4-2-1.6ZM13 15.5A3.5 3.5 0 1 1 16.5 12 3.5 3.5 0 0 1 13 15.5Z"/></svg>',
    phone: '<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><path d="M7.1 3.5 9.6 3l2.1 4.4-1.7 1.6a12.4 12.4 0 0 0 5 5l1.6-1.7L21 14.4l-.5 2.5a2.4 2.4 0 0 1-2.4 2A15.6 15.6 0 0 1 5.1 5.9a2.4 2.4 0 0 1 2-2.4Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
    phoneOff: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M7.1 3.5 9.6 3l2.1 4.4-1.7 1.6c.5.6 1 1.1 1.6 1.6M14.8 14.6c.6-.5 1.1-1 1.6-1.6L21 14.4l-.5 2.5a2.4 2.4 0 0 1-2.4 2A15.6 15.6 0 0 1 5.1 5.9a2.4 2.4 0 0 1 2-2.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="m3.5 3.5 17 17" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    mic: '<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M9 21h6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    micOff: '<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M5.5 11.5a6.5 6.5 0 0 0 10.4 5.2M12 18v3M9 21h6M3.5 3.5l17 17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    close: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    back: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M14.5 5 7.5 12l7 7" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    copy: '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><rect x="8.5" y="8.5" width="11" height="12" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M15.5 5.5v-.9A2.1 2.1 0 0 0 13.4 2.5H6.6a2.1 2.1 0 0 0-2.1 2.1v9.8a2.1 2.1 0 0 0 2.1 2.1h.9" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
    qr: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>',
    users: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="9" cy="8.5" r="3.4" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M2.8 20a6.2 6.2 0 0 1 12.4 0M16 5.6a3.2 3.2 0 0 1 0 6M18 14.4a5.3 5.3 0 0 1 3.2 5.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    check: '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="m5 12.5 4.4 4.4L19 7.3" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    checkDouble: '<svg viewBox="0 0 24 24" width="16" height="14" aria-hidden="true"><path d="m2.5 12.6 4 4L15.6 7M9.2 15.4l1.4 1.4L19.8 7" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    clock: '<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><circle cx="12" cy="12" r="8.4" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 7.4V12l3.2 2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    attach: '<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><path d="m20 11.2-7.9 7.9a5.2 5.2 0 0 1-7.4-7.4l8.5-8.5a3.5 3.5 0 0 1 5 5l-8.5 8.5a1.8 1.8 0 0 1-2.5-2.5l7.8-7.8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    send: '<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><path d="M4 11.5 20 4l-3.4 16-5-5.6L4 11.5Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="m11.6 14.4 3.6-3.8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    file: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 2.8h7l5 5v13.4H6z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M13 2.8v5h5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
    download: '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M12 3v11M7.5 10 12 14.5 16.5 10M4.5 19.5h15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    play: '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M8 5.2 19 12 8 18.8Z" fill="currentColor"/></svg>',
    pause: '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M8 5h3v14H8zM14 5h3v14h-3z" fill="currentColor"/></svg>',
    trash: '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M4.5 6.5h15M9.5 3.5h5M6.5 6.5l.8 14h9.4l.8-14M10 10v7M14 10v7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    shield: '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M12 2.5 20 6v5.6c0 5-3.4 8.4-8 10-4.6-1.6-8-5-8-10V6Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="m8.5 12 2.5 2.5 4.5-4.7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    bolt: '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M13 2 5 13.5h5L10.5 22 19 10.5h-5.2Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
    info: '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 11v6M12 7.4v.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    alert: '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M12 3 22 20H2Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M12 9.5v5M12 17.2v.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    logout: '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h9" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    eye: '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
    channel: '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M9.5 3.5 7.5 20.5M16.5 3.5l-2 17M4 8.5h16.5M3.5 15.5H20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    compass: '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="m15.5 8.5-2 5-5 2 2-5Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
    crown: '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M4 8.5 8 12l4-6 4 6 4-3.5-1.4 9H5.4Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
    leave: '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M10 4H5v16h5M14 8l4 4-4 4M9 12h9" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };

  const state = {
    ready: false,
    mode: 'loading',
    step: 0,
    draft: { name: '', color: PALETTE[0], avatar: '' },
    tab: 'chats',
    activeType: 'friend',
    activeId: null,
    search: '',
    relay: { state: 'offline', relayName: '', relayIndex: 0, detail: '' },
    modal: null,
    palette: null,
    typing: {},
    drafts: {},
    unreadTotal: 0,
    lastMessageAt: 0,
    catalog: { items: [], loading: false, at: 0 },
    online: typeof navigator === 'undefined' ? true : navigator.onLine !== false
  };

  let shellBuilt = false;
  let avatarUploadTarget = 'onboard';

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.from((root || document).querySelectorAll(sel)); }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function uid(prefix) {
    try {
      if (global.crypto && typeof global.crypto.randomUUID === 'function') {
        return (prefix || '') + global.crypto.randomUUID().replace(/-/g, '').slice(0, 20);
      }
    } catch (e) { /* ignore */ }
    return (prefix || '') + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }

  function initial(name) {
    const value = String(name || '').trim();
    return value ? value[0].toUpperCase() : 'N';
  }

  function colorFor(id) {
    const text = String(id || '');
    let hash = 0;
    for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
    return PALETTE[hash % PALETTE.length];
  }

  function avatarHtml(person, size, online) {
    const p = person || {};
    const name = p.name || p.displayName || 'Nebula';
    const color = p.color || colorFor(p.id || name);
    const sizeValue = Number(size) || 40;
    const img = p.avatar
      ? '<img class="avatar-img" src="' + esc(p.avatar) + '" alt="">'
      : '<span class="avatar-text">' + esc(initial(name)) + '</span>';
    const dot = online == null ? '' :
      '<span class="status-dot ' + (online ? 'st-online' : 'st-offline') + '"></span>';
    return '<span class="avatar" style="--size:' + sizeValue + 'px;--av:' + esc(color) + '">' + img + dot + '</span>';
  }

  function timeShort(at) {
    if (!at) return '';
    const d = new Date(at);
    const now = new Date();
    const sameDay = d.toDateString() === now.toDateString();
    if (sameDay) return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    if (d.toDateString() === yesterday.toDateString()) return 'вчера';
    if (now.getTime() - at < 7 * 864e5) return d.toLocaleDateString('ru-RU', { weekday: 'short' });
    return d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' });
  }

  function fullTime(at) {
    if (!at) return '';
    return new Date(at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  }

  function dayLabel(at) {
    const d = new Date(at);
    const now = new Date();
    if (d.toDateString() === now.toDateString()) return 'Сегодня';
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    if (d.toDateString() === yesterday.toDateString()) return 'Вчера';
    return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
  }

  function formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return n + ' Б';
    if (n < 1024 * 1024) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' КБ';
    return (n / (1024 * 1024)).toFixed(1) + ' МБ';
  }

  function formatDuration(seconds) {
    const total = Math.max(0, Math.round(Number(seconds) || 0));
    return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0');
  }

  function toast(text, type) {
    let host = $('#toasts');
    if (!host) {
      host = document.createElement('div');
      host.id = 'toasts';
      host.className = 'nb-toasts';
      document.body.appendChild(host);
    }
    const icon = type === 'error' ? ICONS.alert : type === 'info' ? ICONS.info : ICONS.check;
    const el = document.createElement('div');
    el.className = 'nb-toast ' + (type || 'success');
    el.innerHTML = '<span class="nb-toast-icon">' + icon + '</span><div>' + String(text) + '</div>';
    host.appendChild(el);
    setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => el.remove(), 220);
    }, type === 'error' ? 5200 : 3400);
  }

  function myCode() {
    return Store.identity ? Store.identity.code : '';
  }

  function myId() {
    return Store.identity ? Store.identity.id : '';
  }

  function friendById(id) {
    return Store.getFriend(id);
  }

  function activeFriend() {
    return state.activeType === 'friend' && state.activeId ? Store.getFriend(state.activeId) : null;
  }

  function activeGroup() {
    return state.activeType === 'group' && state.activeId ? Store.getGroup(state.activeId) : null;
  }

  function convKey() {
    return state.activeType === 'group' ? 'g:' + state.activeId : 'f:' + state.activeId;
  }

  function openChat(id, options) {
    const friend = Store.getFriend(id);
    if (!friend) return;
    state.activeType = 'friend';
    state.activeId = id;
    state.tab = 'chats';
    if (global.innerWidth <= 760) document.body.classList.add('nb-mobile-chat');
    Store.markRead(id);
    state.unreadTotal = Store.unreadTotal();
    updateTitle();
    renderSide();
    renderMain();
    markConversationRead(id);
    if (options && options.focus) {
      setTimeout(() => { const input = $('#composer-input'); if (input) input.focus(); }, 80);
    }
  }

  function openGroup(id) {
    const group = Store.getGroup(id);
    if (!group) return;
    state.activeType = 'group';
    state.activeId = id;
    state.tab = group.type === 'channel' ? 'channels' : 'groups';
    if (global.innerWidth <= 760) document.body.classList.add('nb-mobile-chat');
    if (group.unread) Store.markGroupRead(id);
    state.unreadTotal = Store.unreadTotal();
    updateTitle();
    renderSide();
    renderMain();
    markGroupRead(id);
    renderSide();
  }

  function markGroupRead(groupId) {
    const group = Store.getGroup(groupId);
    if (!group) return;
    const list = Store.groupMessages(groupId);
    if (list.some((m) => m.dir === 'in' && m.status !== 'read')) {
      list.forEach((m) => { if (m.dir === 'in') m.status = 'read'; });
      Store.saveGroupChats();
    }
    if (group.unread) Store.markGroupRead(groupId);
    state.unreadTotal = Store.unreadTotal();
    updateTitle();
    renderSide();
  }

  function closeChat() {
    state.activeId = null;
    document.body.classList.remove('nb-mobile-chat');
    renderSide();
    renderMain();
  }

  function openModal(modal) {
    state.modal = modal;
    if (global.NebulaViews) global.NebulaViews.renderModal();
  }

  function closeModal() {
    state.modal = null;
    if (global.NebulaViews) global.NebulaViews.renderModal();
  }

  function render() {
    if (!state.ready) return;
    if (state.mode === 'onboard') {
      document.body.classList.remove('nb-mobile-chat');
      shellBuilt = false;
      global.NebulaViews.renderOnboarding();
      return;
    }
    if (!shellBuilt) buildShell();
    renderSide();
    renderMain();
    if (state.modal && global.NebulaViews) global.NebulaViews.renderModal();
    if (state.palette && global.NebulaViews) global.NebulaViews.renderPalette();
  }

  function buildShell() {
    const root = $('#root');
    root.innerHTML =
      '<div class="nb-app">' +
        '<aside class="nb-side" id="side"></aside>' +
        '<main class="nb-main" id="main">' +
          '<div class="nb-net-banner" id="net-banner"></div>' +
          '<div class="nb-view" id="view"></div>' +
          '<div class="nb-drop-hint" id="drop-hint">Отпустите, чтобы отправить</div>' +
        '</main>' +
      '</div>';
    shellBuilt = true;
    bindMainEvents();
    renderNetBanner();
  }

  function renderNetBanner() {
    const banner = $('#net-banner');
    if (!banner) return;
    const relay = state.relay;
    if (relay.state === 'online') {
      banner.className = 'nb-net-banner';
      banner.innerHTML = '';
      return;
    }
    banner.className = 'nb-net-banner show';
    if (!state.online) {
      banner.innerHTML = '<span>Нет доступа к интернету — сообщения уйдут, когда связь вернётся.</span>';
    } else if (relay.state === 'connecting') {
      banner.innerHTML = '<span class="nb-spinner"></span><span>Подключаемся к relay ' + esc(relay.relayName || '') + '…</span>';
    } else {
      banner.innerHTML = '<span>Relay недоступен. Переподключаемся…</span><button data-action="reconnect">Повторить</button>';
    }
  }

  function renderSide() {
    const side = $('#side');
    if (!side) return;
    const profile = Store.profile || { name: 'Профиль' };
    const incoming = Store.requests.incoming || [];
    const outgoing = Store.requests.outgoing || [];
    const unread = Store.unreadTotal();
    state.unreadTotal = unread;

    const friends = Store.friends.slice().sort((a, b) => {
      const am = a.lastMessage ? a.lastMessage.at || 0 : 0;
      const bm = b.lastMessage ? b.lastMessage.at || 0 : 0;
      if (am || bm) return bm - am;
      return String(a.name || '').localeCompare(String(b.name || ''), 'ru');
    });
    const groups = Store.groups.slice()
      .filter((g) => (state.tab === 'channels' ? g.type === 'channel' : state.tab === 'groups' ? g.type !== 'channel' : true))
      .sort((a, b) => {
        const am = a.lastMessage ? a.lastMessage.at || 0 : a.updatedAt || 0;
        const bm = b.lastMessage ? b.lastMessage.at || 0 : b.updatedAt || 0;
        return bm - am;
      });

    const filtered = state.search
      ? (state.tab === 'groups' || state.tab === 'channels'
        ? groups.filter((g) => String(g.name || '').toLowerCase().includes(state.search.toLowerCase()))
        : friends.filter((f) => String(f.name || '').toLowerCase().includes(state.search.toLowerCase())))
      : (state.tab === 'groups' || state.tab === 'channels' ? groups : friends);

    const relayClass = state.relay.state === 'online' ? 'online' : state.relay.state === 'connecting' ? 'connecting' : 'offline';
    const relayLabel = !state.online ? 'Нет интернета' : state.relay.state === 'online' ? (state.relay.relayName || 'Relay') : state.relay.state === 'connecting' ? 'Подключение…' : 'Relay недоступен';

    const friendUnread = Store.friendsUnreadTotal();
    const groupUnread = Store.groups.filter((g) => g.type !== 'channel').reduce((n, g) => n + (g.unread || 0) + (g.joinRequests ? g.joinRequests.length : 0), 0);
    const channelUnread = Store.groups.filter((g) => g.type === 'channel').reduce((n, g) => n + (g.unread || 0) + (g.joinRequests ? g.joinRequests.length : 0), 0);

    let listHtml = '';
    if (state.tab === 'requests') {
      listHtml = renderRequests(incoming, outgoing);
    } else if (state.tab === 'groups' || state.tab === 'channels') {
      if (!filtered.length) {
        listHtml = '<div class="nb-empty-list"><b>' + (state.search ? 'Ничего не найдено' : state.tab === 'channels' ? 'Каналов пока нет' : 'Групп пока нет') + '</b>' +
          (state.search ? 'Попробуйте другое название.' : (state.tab === 'channels' ? 'Создайте канал или найдите его в каталоге.' : 'Создайте группу или найдите её в каталоге.')) + '</div>';
      } else {
        listHtml = filtered.map(groupItem).join('');
      }
    } else if (!filtered.length) {
      listHtml =
        '<div class="nb-empty-list"><b>' + (state.search ? 'Ничего не найдено' : 'Пока никого нет') + '</b>' +
        (state.search ? 'Попробуйте другое имя.' : 'Добавьте друга по его коду — и начните личную переписку.') + '</div>';
    } else {
      listHtml = filtered.map((friend) => {
        const active = state.activeType === 'friend' && friend.id === state.activeId;
        const typing = state.typing[friend.id] && state.typing[friend.id] > Date.now();
        const last = friend.lastMessage;
        const text = typing ? 'печатает…' : last
          ? (last.kind === 'image' ? 'Изображение' : last.kind === 'file' ? 'Файл' : last.kind === 'voice' ? 'Голосовое сообщение' : (last.text || ''))
          : 'Нет сообщений';
        const pending = (outgoing || []).some((r) => r.toId === friend.id);
        return '<button class="nb-friend' + (active ? ' active' : '') + (friend.unread ? ' unread' : '') + '" data-action="open-chat" data-id="' + esc(friend.id) + '">' +
          avatarHtml(friend, 42, !!friend.online) +
          '<span class="nb-friend-main">' +
            '<span class="nb-friend-top"><span class="nb-friend-name">' + esc(friend.name) + '</span>' +
              '<span class="nb-friend-time">' + esc(last ? timeShort(last.at) : '') + '</span></span>' +
            '<span class="nb-friend-bottom"><span class="nb-friend-last">' + esc(text) + '</span>' +
              (friend.unread ? '<span class="nb-unread">' + (friend.unread > 99 ? '99+' : friend.unread) + '</span>' : '') +
              (pending ? '<span class="nb-friend-badge">ожидает</span>' : '') +
            '</span>' +
          '</span>' +
        '</button>';
      }).join('');
    }

    const searchPlaceholder = state.tab === 'groups' ? 'Поиск групп' : state.tab === 'channels' ? 'Поиск каналов' : state.tab === 'requests' ? 'Поиск заявок' : 'Поиск друзей';

    side.innerHTML =
      '<div class="nb-side-head">' +
        '<div class="nb-brand"><span class="nb-logo">' + ICONS.logo + '</span>' +
          '<span class="nb-wordmark">Nebula</span><span class="nb-version">P2P</span></div>' +
        '<button class="icon-btn" data-action="open-settings" title="Настройки">' + ICONS.gear + '</button>' +
      '</div>' +
      '<div class="nb-side-profile" data-action="open-settings">' +
        avatarHtml(profile, 40, state.relay.state === 'online') +
        '<div class="nb-profile-meta"><b>' + esc(profile.name || 'Профиль') + '</b>' +
          '<small>' + esc(P.formatCode(myId())) + '</small></div>' +
        '<span class="icon-btn" title="Профиль">' + ICONS.eye + '</span>' +
      '</div>' +
      '<div class="nb-side-search">' + ICONS.search +
        '<input id="friend-search" type="text" placeholder="' + esc(searchPlaceholder) + '" value="' + esc(state.search) + '" autocomplete="off">' +
        '<kbd>Ctrl K</kbd></div>' +
      '<div class="nb-tabs nb-tabs-4">' +
        '<button class="nb-tab' + (state.tab === 'chats' ? ' active' : '') + '" data-action="tab" data-tab="chats">Чаты' +
          (friendUnread ? '<span class="nb-tab-count">' + (friendUnread > 99 ? '99+' : friendUnread) + '</span>' : '') + '</button>' +
        '<button class="nb-tab' + (state.tab === 'groups' ? ' active' : '') + '" data-action="tab" data-tab="groups">Группы' +
          (groupUnread ? '<span class="nb-tab-count">' + (groupUnread > 99 ? '99+' : groupUnread) + '</span>' : '') + '</button>' +
        '<button class="nb-tab' + (state.tab === 'channels' ? ' active' : '') + '" data-action="tab" data-tab="channels">Каналы' +
          (channelUnread ? '<span class="nb-tab-count">' + (channelUnread > 99 ? '99+' : channelUnread) + '</span>' : '') + '</button>' +
        '<button class="nb-tab' + (state.tab === 'requests' ? ' active' : '') + '" data-action="tab" data-tab="requests">Заявки' +
          (incoming.length ? '<span class="nb-tab-count">' + incoming.length + '</span>' : '') + '</button>' +
      '</div>' +
      '<div class="nb-scroll" id="side-scroll">' + listHtml + '</div>' +
      '<div class="nb-side-foot">' +
        '<button class="nb-relay ' + relayClass + '" data-action="open-settings" data-focus="relay" title="' + esc(state.relay.detail || relayLabel) + '">' +
          '<span class="nb-relay-dot"></span><b>' + esc(relayLabel) + '</b></button>' +
        '<button class="icon-btn nb-catalog-btn" data-action="open-catalog" title="Публичный каталог">' + ICONS.compass + '</button>' +
        '<button class="nb-add-btn" data-action="open-new" title="Создать или добавить">' + ICONS.plus + '</button>' +
      '</div>';

    const search = $('#friend-search');
    if (search) {
      search.addEventListener('input', (e) => {
        state.search = e.target.value;
        const scrollTop = $('#side-scroll') ? $('#side-scroll').scrollTop : 0;
        renderSide();
        const next = $('#friend-search');
        if (next) { next.focus(); next.setSelectionRange(next.value.length, next.value.length); }
        const sc = $('#side-scroll'); if (sc) sc.scrollTop = scrollTop;
      });
    }
  }

  function groupItem(group) {
    const active = state.activeType === 'group' && group.id === state.activeId;
    const last = group.lastMessage;
    let text = last
      ? (last.kind === 'image' ? 'Изображение' : last.kind === 'file' ? 'Файл' : last.kind === 'voice' ? 'Голосовое сообщение' : (last.text || ''))
      : (group.type === 'channel' ? 'Канал' : 'Группа');
    if (last && last.from && last.from !== myId()) {
      const author = global.NebulaGroups.memberById(group, last.from);
      if (author) text = author.name + ': ' + text;
    }
    const requests = (group.joinRequests || []).length;
    const isChannel = group.type === 'channel';
    return '<button class="nb-friend nb-group-item' + (active ? ' active' : '') + (group.unread ? ' unread' : '') + '" data-action="open-group" data-id="' + esc(group.id) + '">' +
      '<span class="nb-group-avatar-wrap">' + avatarHtml({ name: group.name, avatar: group.avatar, color: group.color, id: group.id }, 42, null) +
        '<span class="nb-group-kind">' + (isChannel ? ICONS.channel : ICONS.users) + '</span></span>' +
      '<span class="nb-friend-main">' +
        '<span class="nb-friend-top"><span class="nb-friend-name">' + esc(group.name) + '</span>' +
          '<span class="nb-friend-time">' + esc(last ? timeShort(last.at) : '') + '</span></span>' +
        '<span class="nb-friend-bottom"><span class="nb-friend-last">' + esc(text) + '</span>' +
          (requests ? '<span class="nb-friend-badge">' + requests + ' заявк' + (requests === 1 ? 'а' : requests < 5 ? 'и' : '') + '</span>' : '') +
          (group.unread ? '<span class="nb-unread">' + (group.unread > 99 ? '99+' : group.unread) + '</span>' : '') +
        '</span>' +
      '</span>' +
    '</button>';
  }

  function renderRequests(incoming, outgoing) {
    let html = '';
    if (incoming.length) {
      html += '<div class="nb-list-label">Входящие</div>' + incoming.map((req) =>
        '<div class="nb-request">' +
          '<div class="nb-request-head">' + avatarHtml(req, 38, false) +
            '<div class="nb-request-meta"><b>' + esc(req.name || 'Новый друг') + '</b>' +
            '<small>' + esc(P.formatCode(req.from || '')) + ' · ' + esc(timeShort(req.at)) + '</small></div></div>' +
          '<div class="nb-request-actions">' +
            '<button class="btn ghost small" data-action="decline-request" data-id="' + esc(req.id) + '">Отклонить</button>' +
            '<button class="btn primary small" data-action="accept-request" data-id="' + esc(req.id) + '">Принять</button>' +
          '</div></div>').join('');
    }
    if (outgoing.length) {
      html += '<div class="nb-list-label">Отправленные</div>' + outgoing.map((req) =>
        '<div class="nb-request">' +
          '<div class="nb-request-head">' + avatarHtml({ name: req.name || '?', color: colorFor(req.toId) }, 38, false) +
            '<div class="nb-request-meta"><b>' + esc(req.name || 'Ожидает ответа') + '</b>' +
            '<small>' + esc(P.formatCode(req.toId || '')) + '</small></div></div>' +
          '<div class="nb-request-actions"><button class="btn ghost small" data-action="cancel-request" data-id="' + esc(req.id) + '">Отменить</button></div>' +
        '</div>').join('');
    }
    if (!html) {
      html = '<div class="nb-empty-list"><b>Заявок нет</b>Здесь появятся запросы от людей, которые хотят добавить вас по коду.</div>';
    }
    return html;
  }

  function renderMain() {
    const view = $('#view');
    if (!view) return;
    const group = activeGroup();
    if (group) {
      view.innerHTML = groupShell(group);
      global.NebulaChat.renderMessages();
      bindComposer(group);
      return;
    }
    const friend = activeFriend();
    if (!friend) {
      view.innerHTML = emptyHero();
      return;
    }
    view.innerHTML = chatShell(friend);
    global.NebulaChat.renderMessages();
    bindComposer(friend);
  }

  function emptyHero() {
    const code = myCode();
    return '<div class="nb-hero-empty">' +
      '<div class="nb-hero-mark">' + ICONS.logo + '</div>' +
      '<h1>Личные чаты, группы и каналы.</h1>' +
      '<p>Профиль, ключи и переписка живут только на этом устройстве. Сообщения идут напрямую между участниками через публичный relay и шифруются end-to-end.</p>' +
      '<div class="nb-hero-actions">' +
        '<button class="btn primary" data-action="open-add">' + ICONS.plus + ' Добавить друга</button>' +
        '<button class="btn ghost" data-action="open-create" data-kind="group">' + ICONS.users + ' Создать группу</button>' +
        '<button class="btn ghost" data-action="open-create" data-kind="channel">' + ICONS.channel + ' Создать канал</button>' +
        '<button class="btn ghost" data-action="open-catalog">' + ICONS.compass + ' Каталог</button>' +
      '</div>' +
      '<div class="nb-my-card">' +
        '<div class="nb-my-code"><small>Мой код друга</small><b>' + esc(P.formatCode(code)) + '</b></div>' +
        '<div class="nb-mini-actions">' +
          '<button class="icon-btn" data-action="copy-code" title="Скопировать код">' + ICONS.copy + '</button>' +
          '<button class="icon-btn" data-action="show-qr" title="Показать QR">' + ICONS.qr + '</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function chatShell(friend) {
    const status = friend.online ? 'в сети' : friend.lastSeen ? 'был(а) ' + timeShort(friend.lastSeen) : 'не в сети';
    return '<div class="nb-chat-head">' +
        '<button class="nb-back" data-action="close-chat" title="Назад">' + ICONS.back + '</button>' +
        avatarHtml(friend, 40, !!friend.online) +
        '<div class="nb-chat-title"><b>' + esc(friend.name) + '</b>' +
          '<small class="' + (friend.online ? 'online' : '') + '"><span class="nb-dot"></span>' + esc(status) + '</small></div>' +
        '<div class="nb-chat-actions">' +
          '<button class="icon-btn" data-action="start-call" data-id="' + esc(friend.id) + '" title="Позвонить">' + ICONS.phone + '</button>' +
          '<button class="icon-btn" data-action="friend-menu" data-id="' + esc(friend.id) + '" title="Ещё">' + ICONS.gear + '</button>' +
        '</div>' +
      '</div>' +
      '<div class="nb-messages" id="messages"></div>' +
      '<div class="nb-typing" id="typing-line"></div>' +
      '<div class="nb-composer">' +
        '<div class="nb-record-bar" id="record-bar"><span class="nb-record-dot"></span><span>Запись голосового</span><b id="record-time">0:00</b>' +
          '<button class="link-btn" data-action="cancel-record">Отменить</button></div>' +
        '<div class="nb-composer-box">' +
          '<button class="icon-btn" data-action="pick-file" title="Прикрепить файл">' + ICONS.attach + '</button>' +
          '<textarea id="composer-input" rows="1" placeholder="Написать ' + esc(friend.name) + '…" maxlength="6000"></textarea>' +
          '<button class="icon-btn" data-action="record-voice" id="record-btn" title="Голосовое сообщение">' + ICONS.mic + '</button>' +
          '<button class="nb-send" data-action="send-text" id="send-btn" title="Отправить">' + ICONS.send + '</button>' +
        '</div>' +
        '<input type="file" id="file-input" hidden multiple>' +
      '</div>';
  }

  function groupShell(group) {
    const count = (group.members || []).length;
    const role = global.NebulaGroups.roleOf(group);
    const roleLabel = role === 'owner' ? 'владелец' : role === 'admin' ? 'администратор' : 'участник';
    const isChannel = group.type === 'channel';
    const canPost = !isChannel || global.NebulaGroups.isAdmin(group);
    const pending = (group.joinRequests || []).length;
    const head = '<div class="nb-chat-head nb-group-head">' +
        '<button class="nb-back" data-action="close-chat" title="Назад">' + ICONS.back + '</button>' +
        avatarHtml({ name: group.name, avatar: group.avatar, color: group.color, id: group.id }, 40, null) +
        '<div class="nb-chat-title"><b>' + esc(group.name) + '</b>' +
          '<small class="nb-group-sub"><span class="nb-kind-pill">' + (isChannel ? 'канал' : 'группа') + '</span>' +
            esc(count + ' ' + plural(count, 'участник', 'участника', 'участников') + ' · ' + roleLabel) + '</small></div>' +
        '<div class="nb-chat-actions">' +
          '<button class="icon-btn" data-action="group-members" data-id="' + esc(group.id) + '" title="Участники">' + ICONS.users +
            (pending ? '<span class="nb-icon-badge">' + pending + '</span>' : '') + '</button>' +
          '<button class="icon-btn" data-action="group-menu" data-id="' + esc(group.id) + '" title="Настройки">' + ICONS.gear + '</button>' +
        '</div>' +
      '</div>';

    const composer = canPost
      ? '<div class="nb-composer">' +
          '<div class="nb-record-bar" id="record-bar"><span class="nb-record-dot"></span><span>Запись голосового</span><b id="record-time">0:00</b>' +
            '<button class="link-btn" data-action="cancel-record">Отменить</button></div>' +
          '<div class="nb-composer-box">' +
            '<button class="icon-btn" data-action="pick-file" title="Прикрепить файл">' + ICONS.attach + '</button>' +
            '<textarea id="composer-input" rows="1" placeholder="' + (isChannel ? 'Опубликовать в «' : 'Написать в «') + esc(group.name) + '»…" maxlength="6000"></textarea>' +
            '<button class="icon-btn" data-action="record-voice" id="record-btn" title="Голосовое сообщение">' + ICONS.mic + '</button>' +
            '<button class="nb-send" data-action="send-text" id="send-btn" title="Отправить">' + ICONS.send + '</button>' +
          '</div>' +
          '<input type="file" id="file-input" hidden multiple>' +
        '</div>'
      : '<div class="nb-readonly-bar">' + ICONS.channel + '<span>В канале публикуют только владелец и администраторы</span></div>';

    return head +
      '<div class="nb-messages" id="messages"></div>' +
      '<div class="nb-typing" id="typing-line"></div>' +
      composer;
  }

  function plural(n, one, few, many) {
    const value = Math.abs(Number(n) || 0) % 100;
    const last = value % 10;
    if (value > 10 && value < 20) return many;
    if (last === 1) return one;
    if (last >= 2 && last <= 4) return few;
    return many;
  }

  function bindComposer(conv) {
    const input = $('#composer-input');
    if (!input) return;
    const key = convKey();
    const isGroup = state.activeType === 'group';
    input.value = state.drafts[key] || '';
    autoGrow(input);
    input.addEventListener('input', () => {
      state.drafts[key] = input.value;
      autoGrow(input);
      updateSendButton();
      if (!isGroup) throttleTyping(conv.id);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && Store.settings.sendOnEnter) {
        e.preventDefault();
        global.NebulaChat.sendText();
      }
    });
    input.addEventListener('paste', (e) => {
      const items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      for (const item of items) {
        if (item.kind === 'file') {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            global.NebulaChat.sendFiles([file]);
            break;
          }
        }
      }
    });
    const picker = $('#file-input');
    if (picker) {
      picker.addEventListener('change', () => {
        const files = Array.from(picker.files || []);
        picker.value = '';
        if (files.length) global.NebulaChat.sendFiles(files);
      });
    }
    updateSendButton();
    setTimeout(() => {
      const list = $('#messages');
      if (list) list.scrollTop = list.scrollHeight;
      if (global.innerWidth > 760) input.focus();
    }, 30);
  }

  function autoGrow(input) {
    input.style.height = 'auto';
    input.style.height = Math.min(148, Math.max(36, input.scrollHeight)) + 'px';
  }

  function updateSendButton() {
    const input = $('#composer-input');
    const btn = $('#send-btn');
    if (!input || !btn) return;
    btn.disabled = !input.value.trim();
  }

  let typingSentAt = 0;
  function throttleTyping(friendId) {
    const now = Date.now();
    if (now - typingSentAt < 2400) return;
    typingSentAt = now;
    sendEncryptedEvent(friendId, { t: 'typing', on: true }).catch(() => {});
  }

  function bindMainEvents() {
    const main = $('#main');
    if (!main || main.dataset.bound) return;
    main.dataset.bound = '1';

    main.addEventListener('dragover', (e) => {
      if (!activeFriend() && !activeGroup()) return;
      if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return;
      e.preventDefault();
      $('#drop-hint').classList.add('show');
    });
    main.addEventListener('dragleave', (e) => {
      if (e.target === main || (e.relatedTarget && !main.contains(e.relatedTarget))) {
        const hint = $('#drop-hint'); if (hint) hint.classList.remove('show');
      }
    });
    main.addEventListener('drop', (e) => {
      const hint = $('#drop-hint'); if (hint) hint.classList.remove('show');
      if (!activeFriend() && !activeGroup()) return;
      e.preventDefault();
      const files = Array.from((e.dataTransfer && e.dataTransfer.files) || []);
      if (files.length) global.NebulaChat.sendFiles(files);
    });

    main.addEventListener('scroll', () => {
      if (main.scrollTop > 10) return;
    }, true);
  }

  function bindGlobalEvents() {
    document.addEventListener('click', (e) => {
      const target = e.target.closest('[data-action]');
      if (!target) return;
      const action = target.dataset.action;
      handleAction(action, target, e);
    });

    document.addEventListener('keydown', (e) => {
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && String(e.key).toLowerCase() === 'k') {
        e.preventDefault();
        togglePalette();
        return;
      }
      if (e.key === 'Escape') {
        if (state.palette) { closePalette(); return; }
        if (state.modal) { closeModal(); return; }
        if (state.activeId && global.innerWidth <= 760) { closeChat(); return; }
      }
      if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 'n') {
        e.preventDefault();
        openModal({ type: 'add' });
      }
      if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 'f') {
        e.preventDefault();
        const input = $('#friend-search');
        if (input) { input.focus(); input.select(); }
      }
    });

    global.addEventListener('online', () => { state.online = true; renderNetBanner(); renderSide(); });
    global.addEventListener('offline', () => { state.online = false; renderNetBanner(); renderSide(); });
    global.addEventListener('focus', () => {
      if (state.activeId) markActiveRead();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && state.activeId) markActiveRead();
    });

    global.addEventListener('beforeunload', () => {
      try { Net.goOffline(); } catch (e) { /* ignore */ }
    });

    if (global.nebula) {
      try {
        if (typeof global.nebula.onNotificationClick === 'function') {
          global.nebula.onNotificationClick((data) => {
            if (data && data.groupId && Store.getGroup(data.groupId)) {
              openGroup(data.groupId);
              if (data.type === 'join') openModal({ type: 'members', id: data.groupId });
              return;
            }
            if (data && data.friendId && Store.getFriend(data.friendId)) openChat(data.friendId);
            else global.nebula.show();
          });
        }
        if (typeof global.nebula.onDeepLink === 'function') {
          global.nebula.onDeepLink((link) => {
            if (!link) return;
            const code = link.add || link.code || '';
            if (code) openModal({ type: 'add', code: P.formatCode(code) });
          });
        }
        if (typeof global.nebula.getDeepLink === 'function') {
          global.nebula.getDeepLink().then((link) => {
            if (link && (link.add || link.code)) openModal({ type: 'add', code: P.formatCode(link.add || link.code) });
          }).catch(() => {});
        }
      } catch (e) { /* ignore */ }
    }
  }

  function handleAction(action, el) {
    switch (action) {
      case 'open-chat': openChat(el.dataset.id, { focus: true }); break;
      case 'open-group': openGroup(el.dataset.id); break;
      case 'close-chat': closeChat(); break;
      case 'tab': state.tab = el.dataset.tab; state.search = ''; renderSide(); if (state.tab === 'requests' && global.innerWidth <= 760) document.body.classList.remove('nb-mobile-chat'); break;
      case 'open-add': openModal({ type: 'add' }); break;
      case 'open-new': openModal({ type: 'new' }); break;
      case 'open-create': openModal({ type: 'create', kind: el.dataset.kind === 'channel' ? 'channel' : 'group' }); break;
      case 'open-catalog': openCatalog(); break;
      case 'group-members': openModal({ type: 'members', id: el.dataset.id }); break;
      case 'group-menu': openModal({ type: 'group', id: el.dataset.id }); break;
      case 'open-settings': openModal({ type: 'settings', focus: el.dataset.focus || '' }); break;
      case 'copy-code': copyCode(); break;
      case 'show-qr': openModal({ type: 'qr' }); break;
      case 'reconnect': reconnectRelay(); break;
      case 'accept-request': acceptRequest(el.dataset.id); break;
      case 'decline-request': declineRequest(el.dataset.id); break;
      case 'cancel-request': cancelRequest(el.dataset.id); break;
      case 'friend-menu': openModal({ type: 'friend', id: el.dataset.id }); break;
      case 'start-call': if (global.NebulaCalls) global.NebulaCalls.start(el.dataset.id); break;
      case 'pick-file': { const picker = $('#file-input'); if (picker) picker.click(); break; }
      case 'send-text': global.NebulaChat.sendText(); break;
      case 'record-voice': global.NebulaChat.toggleRecord(); break;
      case 'cancel-record': global.NebulaChat.cancelRecord(); break;
      default: break;
    }
  }

  function openCatalog() {
    const localItems = Store.groups.filter((g) => g.catalog).map((g) => global.NebulaGroups.catalogItem(g));
    state.catalog = { items: localItems, loading: !!Net.connected, at: Date.now() };
    openModal({ type: 'catalog' });
    if (!Net.connected) {
      toast('Каталог недоступен без связи с relay. Показаны только ваши публичные группы.', 'info');
      return;
    }
    Net.discoverCatalog(2800);
    setTimeout(() => {
      if (!state.catalog || !state.modal || state.modal.type !== 'catalog') return;
      state.catalog.loading = false;
      if (global.NebulaViews) global.NebulaViews.renderModal();
    }, 3000);
  }

  function upsertCatalogItem(item) {
    if (!item || !item.id) return;
    const list = state.catalog.items;
    const index = list.findIndex((x) => x.id === item.id);
    const normalized = {
      id: String(item.id),
      type: item.type === 'channel' ? 'channel' : 'group',
      name: String(item.name || 'Без названия').slice(0, 80),
      about: String(item.about || '').slice(0, 240),
      avatar: item.avatar || '',
      color: item.color || '',
      owner: item.owner || '',
      ownerName: String(item.ownerName || '').slice(0, 60),
      count: Number(item.count) || 0,
      local: !!item.local
    };
    if (index >= 0) list[index] = { ...list[index], ...normalized };
    else list.push(normalized);
  }

  async function copyCode() {
    const code = myCode();
    if (!code) return;
    try {
      await navigator.clipboard.writeText(P.formatCode(code));
      toast('Код скопирован. Отправьте его другу.');
    } catch (e) {
      const input = document.createElement('textarea');
      input.value = P.formatCode(code);
      document.body.appendChild(input);
      input.select();
      try { document.execCommand('copy'); toast('Код скопирован.'); } catch (err) { toast('Не удалось скопировать код', 'error'); }
      input.remove();
    }
  }

  function reconnectRelay() {
    if (!Store.identity) return;
    Net.start(Store.identity, Store.settings.relay || 0, Net.handlers);
    toast('Переподключаемся к relay…', 'info');
  }

  function togglePalette() {
    if (state.mode !== 'app') return;
    if (state.palette) closePalette();
    else {
      state.palette = { query: '', index: 0 };
      global.NebulaViews.renderPalette();
    }
  }

  function closePalette() {
    state.palette = null;
    global.NebulaViews.renderPalette();
  }

  function updateTitle() {
    const total = Store.unreadTotal();
    document.title = (total ? '(' + total + ') ' : '') + 'Nebula';
  }

  /* ── Сеть ─────────────────────────────────────────────────── */

  function startNet() {
    if (!Store.identity) return;
    Net.start(Store.identity, Store.settings.relay || 0, {
      onStatus(info) {
        state.relay = { state: info.state, relayName: info.relayName, relayIndex: info.relayIndex, detail: info.detail || '' };
        renderNetBanner();
        if (shellBuilt) {
          const relay = $('.nb-relay');
          if (relay) {
            relay.className = 'nb-relay ' + (info.state === 'online' ? 'online' : info.state === 'connecting' ? 'connecting' : 'offline');
            const b = relay.querySelector('b');
            if (b) b.textContent = info.state === 'online' ? info.relayName : info.state === 'connecting' ? 'Подключение…' : 'Relay недоступен';
          }
        }
        if (global.nebula && typeof global.nebula.setStatus === 'function') {
          try { global.nebula.setStatus({ state: info.state, relay: info.relayName, relayIndex: info.relayIndex, code: myCode(), unread: Store.unreadTotal() }); } catch (e) { /* ignore */ }
        }
      },
      onMessage(envelope, topic) {
        receiveMessage(envelope, topic).catch((err) => console.warn('[ui] сообщение', err && err.message));
      },
      onRequest(payload, topic) {
        receiveRequest(payload, topic).catch((err) => console.warn('[ui] заявка', err && err.message));
      },
      onAccept(payload, topic) {
        receiveAccept(payload, topic).catch((err) => console.warn('[ui] ответ', err && err.message));
      },
      onPresence(payload, id) {
        const friend = Store.getFriend(id);
        if (!friend) return;
        const online = !!(payload && payload.online);
        const changed = friend.online !== online;
        friend.online = online;
        friend.lastSeen = payload && payload.at ? payload.at : friend.lastSeen;
        Store.saveFriends();
        if (changed) {
          if (state.activeType === 'friend' && state.activeId === id) renderMain();
          renderSide();
        }
      },
      onEvent(payload, topic) {
        receiveEvent(payload).catch((err) => console.warn('[ui] событие', err && err.message));
      },
      onGroupPackage(payload, topic) {
        if (global.NebulaGroups) global.NebulaGroups.receivePackage(payload, topic).catch((err) => console.warn('[ui] группа', err && err.message));
      },
      onJoinRequest(payload, topic, gid) {
        if (global.NebulaGroups) global.NebulaGroups.receiveJoinRequest(payload, topic).catch((err) => console.warn('[ui] заявка в группу', err && err.message));
      },
      onCatalog(item) {
        upsertCatalogItem(item);
        if (state.modal && state.modal.type === 'catalog' && global.NebulaViews) global.NebulaViews.renderModal();
      },
      onCatalogDone(items) {
        (items || []).forEach(upsertCatalogItem);
        state.catalog.loading = false;
        if (state.modal && state.modal.type === 'catalog' && global.NebulaViews) global.NebulaViews.renderModal();
      },
      onPublished(meta) {
        if (!meta) return;
        if (meta.gid && meta.msgId) {
          const item = Store.updateGroupMessage(meta.gid, meta.msgId, { status: 'sent' });
          if (item && state.activeType === 'group' && state.activeId === meta.gid) global.NebulaChat.renderMessages();
          renderSide();
          return;
        }
        if (!meta.friendId || !meta.msgId) return;
        const item = Store.updateMessage(meta.friendId, meta.msgId, { status: 'sent' });
        if (item && state.activeType === 'friend' && state.activeId === meta.friendId) global.NebulaChat.renderMessages();
        renderSide();
      },
      onQueued(meta) {
        if (!meta) return;
        if (meta.gid && meta.msgId) {
          Store.updateGroupMessage(meta.gid, meta.msgId, { status: 'sending' });
          if (state.activeType === 'group' && state.activeId === meta.gid) global.NebulaChat.renderMessages();
          renderSide();
          return;
        }
        if (!meta.friendId || !meta.msgId) return;
        Store.updateMessage(meta.friendId, meta.msgId, { status: 'sending' });
        if (state.activeType === 'friend' && state.activeId === meta.friendId) global.NebulaChat.renderMessages();
        renderSide();
      }
    });
    Net.syncFriends(Store.friends.map((f) => f.id));
    Net.syncGroups(Store.groups);
    setTimeout(() => Net.syncFriends(Store.friends.map((f) => f.id)), 1800);
  }

  async function receiveMessage(envelope, topic) {
    if (!envelope || !envelope.id || !envelope.from) return;
    if (!Store.identity || envelope.from === Store.identity.id) return;
    if (envelope.gid) { await receiveGroupMessage(envelope, topic); return; }
    const friend = Store.getFriend(envelope.from);
    const clear = () => { if (topic) Net.clearRetained(topic); };
    if (!friend || !friend.pub || Store.isBlocked(envelope.from)) { clear(); return; }

    if (envelope.kind === 'file' && envelope.total && envelope.part) {
      const done = await global.NebulaChat.receiveChunk(envelope);
      if (done) {
        // Все части получены — убираем retained-копии, чтобы не качать их снова.
        for (let i = 0; i < (Number(envelope.total) || 0); i += 1) {
          Net.clearRetained(Net.BASE + '/u/' + Store.identity.id + '/m/' + envelope.mid + '.' + i);
        }
        finalizeIncoming(friend, done);
      }
      return;
    }

    if (envelope.kind !== 'text' || !envelope.sealed) { clear(); return; }
    let data;
    try {
      const key = await P.sharedKey(Store.identity, friend.id, friend.pub);
      data = await P.openText(key, envelope.sealed);
    } catch (err) {
      console.warn('[ui] не удалось расшифровать сообщение от', friend.name);
      clear();
      return;
    }
    const message = {
      id: envelope.id,
      from: envelope.from,
      at: envelope.at || Date.now(),
      kind: 'text',
      text: String(data.text || '').slice(0, 6000),
      status: 'read',
      dir: 'in'
    };
    const isNew = !Store.messages(friend.id).some((m) => m.id === message.id);
    Store.addMessage(friend.id, message);
    clear();
    if (isNew) {
      afterIncoming(friend, message, message.text);
      sendReceipt(friend.id, [message.id], 'delivered');
      if (state.activeId === friend.id) { markConversationRead(friend.id); sendReceipt(friend.id, [message.id], 'read'); }
    }
    if (state.activeId === friend.id) global.NebulaChat.renderMessages();
    renderSide();
  }

  async function receiveGroupMessage(envelope, topic) {
    const clear = () => { if (topic) Net.clearRetained(topic); };
    const group = Store.getGroup(envelope.gid);
    if (!group) { clear(); return; }
    if (Store.isBlocked(envelope.from)) { clear(); return; }
    const sender = global.NebulaGroups.memberById(group, envelope.from);
    if (!sender) { clear(); return; }
    // В канале публикуют только владелец и администраторы.
    if (group.type === 'channel' && sender.role !== 'owner' && sender.role !== 'admin') { clear(); return; }

    if (envelope.kind === 'file' && envelope.total && envelope.part) {
      const done = await global.NebulaChat.receiveChunk(envelope);
      if (done) {
        for (let i = 0; i < (Number(envelope.total) || 0); i += 1) {
          Net.clearRetained(Net.BASE + '/u/' + Store.identity.id + '/m/' + envelope.mid + '.' + i);
        }
        finalizeIncomingGroup(group, sender, done);
      }
      return;
    }

    if (envelope.kind !== 'text' || !envelope.sealed) { clear(); return; }
    let data;
    try {
      const raw = global.NebulaGroups.keyFor(group, envelope.kv);
      data = await P.openGroup(raw, envelope.sealed);
    } catch (err) {
      console.warn('[ui] не удалось расшифровать сообщение группы', group.id);
      clear();
      return;
    }
    const message = {
      id: envelope.id,
      from: envelope.from,
      at: envelope.at || Date.now(),
      kind: 'text',
      text: String(data.text || '').slice(0, 6000),
      status: 'read',
      dir: envelope.from === Store.identity.id ? 'out' : 'in'
    };
    const isNew = !Store.groupMessages(group.id).some((m) => m.id === message.id);
    Store.addGroupMessage(group.id, message);
    clear();
    if (isNew) afterIncomingGroup(group, sender, message.text, message.id);
    if (state.activeType === 'group' && state.activeId === group.id) global.NebulaChat.renderMessages();
    renderSide();
  }

  function finalizeIncomingGroup(group, sender, transfer) {
    const message = {
      id: transfer.mid,
      from: sender.id,
      at: transfer.at || Date.now(),
      kind: transfer.type || 'file',
      text: '',
      meta: transfer.meta || null,
      attachmentId: transfer.mid,
      status: 'read',
      dir: 'in'
    };
    const isNew = !Store.groupMessages(group.id).some((m) => m.id === message.id);
    Store.addGroupMessage(group.id, message);
    if (isNew) {
      const label = message.kind === 'image' ? 'Изображение' : message.kind === 'voice' ? 'Голосовое сообщение' : (message.meta && message.meta.name ? message.meta.name : 'Файл');
      afterIncomingGroup(group, sender, label, message.id);
    }
    if (state.activeType === 'group' && state.activeId === group.id) global.NebulaChat.renderMessages();
    renderSide();
  }

  function afterIncomingGroup(group, sender, preview, messageId) {
    const isActive = state.activeType === 'group' && state.activeId === group.id &&
      document.visibilityState === 'visible' && document.hasFocus();
    if (!isActive) {
      Store.incGroupUnread(group.id);
      state.unreadTotal = Store.unreadTotal();
      updateTitle();
      notifyGroupMessage(group, sender, preview, messageId);
      playSound();
    }
    state.lastMessageAt = Date.now();
  }

  function notifyGroupMessage(group, sender, preview, messageId) {
    if (!Store.settings.notifications) return;
    const isChannel = group.type === 'channel';
    const title = (isChannel ? 'Канал' : 'Группа') + ' · ' + (group.name || 'Nebula');
    const body = sender && sender.id !== Store.identity.id ? (sender.name || 'Участник') + ': ' + String(preview || '').slice(0, 140) : String(preview || '').slice(0, 160);
    try {
      if (global.nebula && typeof global.nebula.notify === 'function') {
        global.nebula.notify({ title, body, friendId: null, groupId: group.id, messageId, type: 'group' }).catch(() => {});
      } else if (global.NebulaAndroid && typeof global.NebulaAndroid.notify === 'function') {
        global.NebulaAndroid.notify(title, body, group.id);
      }
    } catch (e) { /* ignore */ }
  }

  function notifyJoin(group, name) {
    if (!Store.settings.notifications) return;
    const title = 'Заявка в ' + (group.type === 'channel' ? 'канал' : 'группу');
    const body = (name || 'Кто-то') + ' хочет вступить в «' + (group.name || 'Nebula') + '»';
    try {
      if (global.nebula && typeof global.nebula.notify === 'function') {
        global.nebula.notify({ title, body, friendId: null, groupId: group.id, type: 'join' }).catch(() => {});
      } else if (global.NebulaAndroid && typeof global.NebulaAndroid.notify === 'function') {
        global.NebulaAndroid.notify(title, body, group.id);
      }
    } catch (e) { /* ignore */ }
  }

  function finalizeIncoming(friend, transfer) {
    const message = {
      id: transfer.mid,
      from: friend.id,
      at: transfer.at || Date.now(),
      kind: transfer.type || 'file',
      text: '',
      meta: transfer.meta || null,
      attachmentId: transfer.mid,
      status: 'read',
      dir: 'in'
    };
    const isNew = !Store.messages(friend.id).some((m) => m.id === message.id);
    Store.addMessage(friend.id, message);
    if (isNew) {
      const label = message.kind === 'image' ? 'Изображение' : message.kind === 'voice' ? 'Голосовое сообщение' : (message.meta && message.meta.name ? message.meta.name : 'Файл');
      afterIncoming(friend, message, label);
      sendReceipt(friend.id, [message.id], 'delivered');
      if (state.activeId === friend.id) { markConversationRead(friend.id); sendReceipt(friend.id, [message.id], 'read'); }
    }
    if (state.activeId === friend.id) global.NebulaChat.renderMessages();
    renderSide();
  }

  function afterIncoming(friend, message, preview) {
    const isActive = state.activeId === friend.id && document.visibilityState === 'visible' && document.hasFocus();
    if (!isActive) {
      Store.incUnread(friend.id);
      state.unreadTotal = Store.unreadTotal();
      updateTitle();
      notifyMessage(friend, preview, message.id);
      playSound();
    }
    state.lastMessageAt = Date.now();
  }

  function notifyMessage(friend, preview, messageId) {
    if (!Store.settings.notifications) return;
    const body = String(preview || '').slice(0, 160);
    try {
      if (global.nebula && typeof global.nebula.notify === 'function') {
        global.nebula.notify({
          title: friend.name || 'Nebula',
          body,
          friendId: friend.id,
          messageId,
          type: 'message'
        }).catch(() => {});
      } else if (global.NebulaAndroid && typeof global.NebulaAndroid.notify === 'function') {
        global.NebulaAndroid.notify(friend.name || 'Nebula', body, friend.id);
      }
    } catch (e) { /* ignore */ }
  }

  function notifyRequest(name, id) {
    if (!Store.settings.notifications) return;
    try {
      if (global.nebula && typeof global.nebula.notify === 'function') {
        global.nebula.notify({ title: 'Заявка в друзья', body: (name || 'Кто-то') + ' хочет добавить вас в Nebula', friendId: id, type: 'request' }).catch(() => {});
      } else if (global.NebulaAndroid && typeof global.NebulaAndroid.notify === 'function') {
        global.NebulaAndroid.notify('Заявка в друзья', (name || 'Кто-то') + ' хочет добавить вас в Nebula', id);
      }
    } catch (e) { /* ignore */ }
  }

  let audioCtx = null;
  function playSound() {
    if (!Store.settings.sound) return;
    try {
      if (!audioCtx) audioCtx = new (global.AudioContext || global.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const now = audioCtx.currentTime;
      [0, 0.09].forEach((offset, index) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(index ? 740 : 620, now + offset);
        gain.gain.setValueAtTime(0.0001, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.06, now + offset + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.12);
        osc.connect(gain); gain.connect(audioCtx.destination);
        osc.start(now + offset); osc.stop(now + offset + 0.14);
      });
    } catch (e) { /* ignore */ }
  }

  async function sendEncryptedEvent(friendId, data) {
    const friend = Store.getFriend(friendId);
    if (!friend || !friend.pub) throw new Error('Друг не найден');
    const key = await P.sharedKey(Store.identity, friend.id, friend.pub);
    const sealed = await P.sealText(key, data);
    return Net.sendEvent(friend.id, { t: 'sealed', sealed });
  }

  async function sendReceipt(friendId, ids, type) {
    if (!ids || !ids.length) return;
    try { await sendEncryptedEvent(friendId, { t: type, ids }); } catch (e) { /* ignore */ }
  }

  async function receiveEvent(payload) {
    if (!payload || !payload.from) return;
    const friend = Store.getFriend(payload.from);
    if (!friend || !friend.pub || Store.isBlocked(payload.from)) return;
    if (payload.t === 'sealed' && payload.sealed) {
      let data;
      try {
        const key = await P.sharedKey(Store.identity, friend.id, friend.pub);
        data = await P.openText(key, payload.sealed);
      } catch (e) { return; }
      if (data.t === 'typing') {
        if (data.on) {
          state.typing[friend.id] = Date.now() + 4200;
          if (state.activeId === friend.id) global.NebulaChat.renderTyping(friend);
          setTimeout(() => {
            if (state.typing[friend.id] && state.typing[friend.id] <= Date.now()) {
              delete state.typing[friend.id];
              if (state.activeId === friend.id) global.NebulaChat.renderTyping(friend);
              renderSide();
            }
          }, 4400);
        }
        return;
      }
      if (data.t === 'read' || data.t === 'delivered') {
        (data.ids || []).forEach((id) => {
          const msg = Store.messages(friend.id).find((m) => m.id === id);
          if (!msg || msg.dir !== 'out') return;
          if (data.t === 'read' || msg.status !== 'read') {
            msg.status = data.t === 'read' ? 'read' : (msg.status === 'read' ? 'read' : 'delivered');
          }
        });
        Store.saveChats();
        if (state.activeId === friend.id) global.NebulaChat.renderMessages();
        return;
      }
      if (data.t === 'call' && global.NebulaCalls) {
        global.NebulaCalls.handle({ ...data, from: friend.id });
      }
    }
    if (payload.t === 'call' && payload.sealed && global.NebulaCalls) {
      try {
        const key = await P.sharedKey(Store.identity, friend.id, friend.pub);
        const data = await P.openText(key, payload.sealed);
        if (data.t === 'call') global.NebulaCalls.handle({ ...data, from: friend.id });
      } catch (e) { /* ignore */ }
    }
  }

  async function receiveRequest(payload, topic) {
    if (!payload || !payload.from || !payload.id) return;
    if (Store.isBlocked(payload.from) || Store.getFriend(payload.from)) {
      if (topic) Net.clearRetained(topic);
      return;
    }
    let valid = false;
    try {
      const id = await P.idFromPublic(P.unb64url(payload.pub));
      valid = id === payload.from;
    } catch (e) { valid = false; }
    if (!valid) { if (topic) Net.clearRetained(topic); return; }
    const request = {
      id: payload.id,
      from: payload.from,
      name: String(payload.name || 'Новый друг').slice(0, 60),
      avatar: typeof payload.avatar === 'string' ? payload.avatar : '',
      color: payload.color || colorFor(payload.from),
      pub: payload.pub,
      at: payload.at || Date.now()
    };
    const isNew = Store.upsertIncoming(request);
    if (isNew) {
      notifyRequest(request.name, request.from);
      toast('<b>' + esc(request.name) + '</b> хочет добавить вас в друзья', 'info');
      playSound();
    }
    if (topic) Net.clearRetained(topic);
    if (!state.activeId) state.tab = 'requests';
    renderSide();
    if (state.mode === 'app' && !state.activeId) renderMain();
  }

  async function receiveAccept(payload, topic) {
    if (!payload || !payload.from || !payload.id) return;
    if (topic) Net.clearRetained(topic);
    if (payload.decline) {
      Store.removeOutgoing(payload.id);
      toast('Заявка отклонена', 'info');
      renderSide();
      return;
    }
    if (Store.isBlocked(payload.from)) return;
    let valid = false;
    try {
      valid = (await P.idFromPublic(P.unb64url(payload.pub))) === payload.from;
    } catch (e) { valid = false; }
    if (!valid) return;
    Store.removeOutgoing(payload.id);
    const friend = Store.addFriend({
      id: payload.from,
      name: String(payload.name || 'Друг').slice(0, 60),
      avatar: typeof payload.avatar === 'string' ? payload.avatar : '',
      color: payload.color || colorFor(payload.from),
      pub: payload.pub,
      online: true,
      lastSeen: Date.now()
    });
    if (!friend) return;
    Store.removeIncoming(payload.id);
    Net.subscribeFriend(friend.id);
    renderSide();
    toast('<b>' + esc(friend.name) + '</b> теперь ваш друг', 'success');
    playSound();
    openChat(friend.id);
  }

  async function acceptRequest(requestId) {
    const req = Store.requests.incoming.find((r) => r.id === requestId);
    if (!req) return;
    const friend = Store.addFriend({
      id: req.from, name: req.name, avatar: req.avatar, color: req.color, pub: req.pub, online: true, lastSeen: Date.now()
    });
    if (!friend) return;
    const payload = {
      v: 1,
      id: req.id,
      from: Store.identity.id,
      name: Store.profile.name,
      avatar: Store.profile.avatar || '',
      color: Store.profile.color || PALETTE[0],
      pub: Store.identity.pub,
      at: Date.now()
    };
    Store.removeIncoming(req.id);
    Net.subscribeFriend(friend.id);
    try { await Net.sendAccept(friend.id, payload); } catch (e) { /* ignore */ }
    renderSide();
    toast('Вы добавили <b>' + esc(friend.name) + '</b>', 'success');
    openChat(friend.id);
  }

  function declineRequest(requestId) {
    const req = Store.requests.incoming.find((r) => r.id === requestId);
    if (!req) return;
    Store.removeIncoming(requestId);
    const payload = { v: 1, id: req.id, from: Store.identity.id, name: Store.profile.name, decline: true, at: Date.now() };
    Net.sendAccept(req.from, payload).catch(() => {});
    renderSide();
    toast('Заявка отклонена', 'info');
  }

  function cancelRequest(requestId) {
    const req = Store.requests.outgoing.find((r) => r.id === requestId);
    if (!req) return;
    Store.removeOutgoing(requestId);
    renderSide();
    toast('Заявка отменена', 'info');
  }

  async function addFriendByCode(rawCode) {
    if (!Store.identity) return;
    const code = P.normalizeCode(rawCode);
    if (!P.isValidCode(code)) { toast('Код друга должен состоять из 24 символов', 'error'); return false; }
    if (code === Store.identity.id) { toast('Это ваш собственный код', 'error'); return false; }
    if (Store.getFriend(code)) { toast('Этот человек уже у вас в друзьях', 'info'); return false; }
    if ((Store.requests.outgoing || []).some((r) => r.toId === code)) { toast('Заявка уже отправлена', 'info'); return false; }
    const request = {
      v: 1,
      id: uid('fr_'),
      from: Store.identity.id,
      name: Store.profile.name,
      avatar: Store.profile.avatar || '',
      color: Store.profile.color || PALETTE[0],
      pub: Store.identity.pub,
      at: Date.now()
    };
    Store.addOutgoing({ id: request.id, toId: code, at: request.at, name: '' });
    renderSide();
    try {
      await Net.sendRequest(code, request);
      toast('Заявка отправлена. Друг увидит её, когда будет в сети.');
      return true;
    } catch (e) {
      toast('Не удалось отправить заявку', 'error');
      return false;
    }
  }

  function markActiveRead() {
    if (state.activeType === 'group') markGroupRead(state.activeId);
    else markConversationRead(state.activeId);
  }

  async function markConversationRead(friendId) {
    const list = Store.messages(friendId);
    const ids = list.filter((m) => m.dir === 'in' && m.status !== 'read').map((m) => m.id).slice(-50);
    Store.markRead(friendId);
    list.forEach((m) => { if (m.dir === 'in') m.status = 'read'; });
    Store.saveChats();
    state.unreadTotal = Store.unreadTotal();
    updateTitle();
    if (ids.length) sendReceipt(friendId, ids, 'read');
    renderSide();
  }

  function openSettings() { openModal({ type: 'settings' }); }

  function init() {
    Store.load();
    state.ready = false;
    bindGlobalEvents();

    (async () => {
      let usable = false;
      if (Store.identity) {
        try { usable = await P.validateIdentity(Store.identity); } catch (e) { usable = false; }
      }
      if (!usable || !Store.identity) {
        if (Store.identity && !usable) {
          console.warn('[ui] локальный ключ повреждён, потребуется новый профиль');
          Store.identity = null;
        }
        state.mode = 'onboard';
        state.step = 0;
        state.draft = {
          name: (Store.profile && Store.profile.name) || '',
          color: (Store.profile && Store.profile.color) || PALETTE[0],
          avatar: (Store.profile && Store.profile.avatar) || ''
        };
        state.ready = true;
        render();
        return;
      }
      state.mode = 'app';
      state.ready = true;
      if (!Store.profile) Store.saveProfile({ name: 'Я', color: PALETTE[0] });
      state.draft = { name: Store.profile.name, color: Store.profile.color || PALETTE[0], avatar: Store.profile.avatar || '' };
      startNet();
      updateTitle();
      render();
      const pending = global.NebulaStore && Store.requests && Store.requests.incoming.length;
      if (pending) state.tab = 'requests';
    })().catch((err) => {
      console.error('[ui] запуск', err);
      state.mode = 'onboard';
      state.ready = true;
      render();
      toast('Не удалось загрузить профиль: ' + (err && err.message ? err.message : err), 'error');
    });
  }

  function onAndroidBack() {
    if (state.mode === 'onboard') return false;
    if (state.palette) { closePalette(); return true; }
    if (state.modal) { closeModal(); return true; }
    if (state.activeId) { closeChat(); return true; }
    if (state.tab === 'requests') { state.tab = 'chats'; renderSide(); return true; }
    return false;
  }

  global.NebulaUI = {
    ICONS, PALETTE, state, esc, uid, initial, colorFor, avatarHtml, timeShort, fullTime, dayLabel,
    formatBytes, formatDuration, toast, $, $$, myCode, myId, friendById, activeFriend, activeGroup,
    openChat, openGroup, closeChat, openModal, closeModal, render, renderSide, renderMain, renderNetBanner,
    startNet, sendEncryptedEvent, sendReceipt, addFriendByCode, acceptRequest, declineRequest, cancelRequest,
    markConversationRead, markGroupRead, copyCode, openSettings, togglePalette, closePalette, updateTitle, init,
    onAndroidBack, autoGrow, updateSendButton, avatarUploadTarget: () => avatarUploadTarget,
    setAvatarUploadTarget: (v) => { avatarUploadTarget = v; },
    notifyMessage, notifyRequest, notifyJoin, playSound, openCatalog, upsertCatalogItem,
    renderModal: () => { if (global.NebulaViews) global.NebulaViews.renderModal(); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
