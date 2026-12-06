const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const q = (sel) => document.querySelector(sel);
const qa = (sel) => Array.from(document.querySelectorAll(sel));
const waitFor = async (fn, timeout = 6000) => {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    try { const value = fn(); if (value) return value; } catch (e) { /* ignore */ }
    await sleep(50);
  }
  return null;
};
const rect = (el) => {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), bottom: Math.round(r.bottom) };
};
const bg = (el) => el ? getComputedStyle(el).backgroundColor : null;

try {
  await waitFor(() => q('#auth-form') || q('.app'), 6000);

  // Входим реальным аккаунтом: при пустой базе регистрируемся через интерфейс.
  if (q('.auth')) {
    q('[data-auth-tab="register"]').click();
    await sleep(120);
    const form = q('#auth-form');
    form.querySelector('input[name="displayName"]').value = 'Проверка вёрстки';
    form.querySelector('input[name="username"]').value = 'l' + Date.now().toString(36).slice(-8);
    form.querySelector('input[name="password"]').value = 'nebula-test';
    form.requestSubmit();
    await waitFor(() => q('.app') && typeof state !== 'undefined' && state.me, 9000);
  }

  // Создаём сервер и канал, если база пустая.
  if (typeof state !== 'undefined' && !state.guilds.length) {
    q('[data-rail="add"]').click();
    await waitFor(() => q('.modal input[name="name"]'));
    const form = q('.modal form');
    form.querySelector('input[name="name"]').value = 'Друзья';
    form.requestSubmit();
    await waitFor(() => qa('[data-guild]').length > 0 && qa('[data-channel]').length > 0);
  }

  const guildBtn = qa('[data-guild]')[0];
  if (guildBtn) guildBtn.click();
  await sleep(350);

  if (!qa('[data-channel]').length && q('[data-action="add-channel"]')) {
    q('[data-action="add-channel"]').click();
    await waitFor(() => q('.modal input[name="name"]'));
    const form = q('.modal form');
    form.querySelector('input[name="name"]').value = 'общий';
    form.requestSubmit();
    await waitFor(() => qa('[data-channel]').length > 0);
  }

  const general = qa('[data-channel]').find((b) => b.textContent.includes('общий')) || qa('[data-channel]')[0];
  if (general) general.click();
  await waitFor(() => q('#msg-input'));

  // Одно сообщение, чтобы измерить ленту и композер с содержимым.
  if (q('#msg-input')) {
    const input = q('#msg-input');
    input.value = 'Сообщение для проверки вёрстки';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    q('[data-action="send"]').click();
    await waitFor(() => qa('.msg').length > 0);
  }
  await sleep(500);

  const messages = q('#messages');
  const composer = q('.composer');
  const channelName = (q('[data-channel].active .channel-name') || q('.head-name') || {}).textContent || null;

  const out = {
    viewport: { w: innerWidth, h: innerHeight },
    app: rect(q('.app')),
    rail: rect(q('.rail')),
    sidebar: rect(q('.sidebar')),
    main: rect(q('.main')),
    chat: rect(q('.chat')),
    members: rect(q('.members')),
    head: rect(q('.chat-head')),
    messages: rect(messages),
    messagesScroll: messages ? { scrollHeight: messages.scrollHeight, clientHeight: messages.clientHeight, scrollTop: messages.scrollTop } : null,
    composer: rect(composer),
    colors: {
      rail: bg(q('.rail')),
      sidebar: bg(q('.sidebar')),
      chat: bg(q('.chat')),
      members: bg(q('.members')),
      userPanel: bg(q('.user-panel')),
      composer: bg(composer)
    },
    counts: {
      guilds: qa('[data-guild]').length,
      channels: qa('[data-channel]').length,
      messages: qa('.msg').length,
      members: qa('#members .member').length,
      reactions: qa('.reaction').length
    },
    heading: (q('.head-name') || {}).textContent || null,
    firstAuthor: (q('.msg-author') || {}).textContent || null,
    lastMessage: (qa('.msg .msg-text').pop() || {}).textContent || null,
    invite: typeof inviteText === 'function' ? inviteText() : '',
    horizontalOverflow: document.documentElement.scrollWidth > innerWidth,
    composerVisible: !!composer && composer.getBoundingClientRect().bottom <= innerHeight,
    emojiHidden: !q('#emoji-pop') || q('#emoji-pop').hidden,
    badText: document.body.innerText.includes('undefined') || document.body.innerText.includes('NaN'),
    wsOpen: typeof state !== 'undefined' && !!state.ws && state.ws.readyState === 1,
    checks: {}
  };

  out.checks.railWidth = out.rail && out.rail.w === 76;
  out.checks.sidebarWidth = out.sidebar && out.sidebar.w === 244;
  out.checks.membersWidth = out.members && out.members.w === 236;
  out.checks.chatFills = out.chat && out.main && out.members && Math.abs(out.chat.w + out.members.w - out.main.w) <= 1;
  out.checks.messagesAboveComposer = out.messages && out.composer && out.messages.bottom <= out.composer.y + 30;
  out.checks.composerVisible = out.composerVisible;
  out.checks.noHOverflow = !out.horizontalOverflow;
  out.checks.noBadText = !out.badText;
  out.checks.wsOpen = out.wsOpen;
  out.checks.heading = out.heading === 'общий';
  out.checks.messagesLoaded = out.counts.messages >= 1;
  out.checks.membersRendered = out.counts.members >= 1;
  out.checks.invite = /^http:\/\/[^\s]+:\d+$/.test(String(out.invite || ''));
  out.ok = Object.values(out.checks).every(Boolean);
  out.channelName = channelName;
  return JSON.stringify(out, null, 2);
} catch (err) {
  return JSON.stringify({ ok: false, error: String(err && err.stack ? err.stack : err) });
}
