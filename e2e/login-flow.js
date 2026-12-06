const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const q = (sel) => document.querySelector(sel);
const qa = (sel) => Array.from(document.querySelectorAll(sel));
const waitFor = async (fn, timeout = 5000) => {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    try { const value = fn(); if (value) return value; } catch (e) { /* ignore */ }
    await sleep(50);
  }
  return null;
};
const out = { steps: [] };
const step = (name, value) => { out.steps.push({ name, value: !!value }); };

try {
  await waitFor(() => q('#auth-form') || q('.app'), 6000);

  // 1. Экран входа и регистрация реального аккаунта
  out.authVisible = !!q('.auth');
  if (out.authVisible) {
    const toggle = q('[data-server-toggle]');
    if (toggle) {
      toggle.click();
      await sleep(150);
      out.serverFormOpened = !!q('[data-server-form]') && !q('[data-server-form]').hidden;
      toggle.click();
      await sleep(100);
    }

    q('[data-auth-tab="register"]').click();
    await sleep(150);

    const username = 'u' + Date.now().toString(36).slice(-8);
    const form = q('#auth-form');
    form.querySelector('input[name="displayName"]').value = 'Тестовый Пользователь';
    form.querySelector('input[name="username"]').value = username;
    form.querySelector('input[name="password"]').value = 'nebula-test';
    form.requestSubmit();
  }

  await waitFor(() => q('.app') && typeof state !== 'undefined' && state.me, 9000);
  out.registered = !!q('.app') && !!q('.user-name');
  out.user = (q('.user-name') || {}).textContent || null;
  step('регистрация из интерфейса', out.registered && out.user === 'Тестовый Пользователь');

  // 2. Первый запуск: пустая база и приглашение
  const freshEmpty = typeof state !== 'undefined' && state.guilds.length === 0 && state.dms.length === 0;
  out.emptyHome = !!q('.empty-home');
  out.invite = typeof inviteText === 'function' ? inviteText() : '';
  out.inviteShown = !!q('[data-invite-url]') && q('[data-invite-url]').textContent.includes(':');
  step('пустой экран и адрес приглашения', freshEmpty && out.emptyHome && !!out.invite && out.inviteShown);

  // 3. Создаём сервер через интерфейс
  if (typeof state !== 'undefined' && state.guilds.length === 0) {
    q('[data-rail="add"]').click();
    await waitFor(() => q('.modal input[name="name"]'));
    const form = q('.modal form');
    form.querySelector('input[name="name"]').value = 'Друзья';
    const swatch = qa('.modal .color-swatch')[2];
    if (swatch) swatch.click();
    form.requestSubmit();
    await waitFor(() => qa('[data-guild]').length > 0 && qa('[data-channel]').length > 0, 6000);
  } else if (typeof state !== 'undefined' && state.guilds.length) {
    q('[data-guild]').click();
    await sleep(300);
    if (!qa('[data-channel]').length && q('[data-action="add-channel"]')) {
      q('[data-action="add-channel"]').click();
      await waitFor(() => q('.modal input[name="name"]'));
      const form = q('.modal form');
      form.querySelector('input[name="name"]').value = 'общий';
      form.requestSubmit();
      await waitFor(() => qa('[data-channel]').length > 0, 6000);
    }
  }

  const channelBtn = qa('[data-channel]').find((b) => b.textContent.includes('общий')) || qa('[data-channel]')[0];
  out.guilds = qa('[data-guild]').length;
  out.channels = qa('[data-channel]').length;
  out.createdGuild = out.guilds > 0 && out.channels > 0;
  step('создание сервера и канала', out.createdGuild);

  if (channelBtn) channelBtn.click();
  await waitFor(() => q('#msg-input'));
  out.activeChannel = (q('.head-name') || {}).textContent || null;
  out.wsOpen = typeof state !== 'undefined' && !!state.ws && state.ws.readyState === 1;
  step('канал открыт, WebSocket подключён', !!out.activeChannel && out.wsOpen);

  // 4. Отправка сообщения
  const input = q('#msg-input');
  const text = 'Проверка из автотеста';
  if (input) {
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    q('[data-action="send"]').click();
  }
  await waitFor(() => {
    const last = qa('.msg .msg-text').pop();
    return last && last.textContent.includes(text);
  });
  out.lastMessage = (qa('.msg .msg-text').pop() || {}).textContent || null;
  step('отправка сообщения', !!out.lastMessage && out.lastMessage.includes(text));

  // 5. Реакция на последнее сообщение
  const lastMsg = qa('.msg').pop();
  if (lastMsg) {
    lastMsg.querySelector('[data-action="react-open"]').click();
    await sleep(150);
    lastMsg.querySelector('.quick-react [data-emoji="🔥"]').click();
  }
  await waitFor(() => {
    const reaction = qa('.msg').pop() && qa('.msg').pop().querySelector('.reaction');
    return reaction && reaction.textContent.includes('1');
  });
  out.reaction = qa('.msg').pop() && qa('.msg').pop().querySelector('.reaction')
    ? qa('.msg').pop().querySelector('.reaction').textContent.trim()
    : null;
  step('реакция', !!out.reaction && out.reaction.includes('1'));

  // 6. Второй реальный пользователь и личный диалог
  const peerName = 'b' + Date.now().toString(36).slice(-8);
  const reg = await fetch('/api/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: peerName, displayName: 'Второй Пользователь', password: 'nebula-test' })
  });
  out.peerRegistered = reg.ok;
  await waitFor(() => typeof state !== 'undefined' && state.users.length >= 2, 5000);

  q('[data-rail="home"]').click();
  await waitFor(() => qa('.home-user').length > 0);
  out.homeUsers = qa('.home-user').length;
  const dmUser = qa('.home-user').find((b) => b.textContent.includes('Второй Пользователь')) || qa('.home-user')[0];
  if (dmUser) dmUser.click();
  await waitFor(() => q('[data-peer-status]') && q('#msg-input'));
  out.dmHead = (q('.head-name') || {}).textContent || null;

  const dmInput = q('#msg-input');
  const dmText = 'Привет из Nebula';
  if (dmInput) {
    dmInput.value = dmText;
    dmInput.dispatchEvent(new Event('input', { bubbles: true }));
    q('[data-action="send"]').click();
  }
  await waitFor(() => {
    const last = qa('.msg .msg-text').pop();
    return last && last.textContent.includes(dmText);
  });
  out.dmMessages = qa('.msg').length;
  out.dmLast = (qa('.msg .msg-text').pop() || {}).textContent || null;
  step('личный диалог со вторым пользователем', out.dmHead === 'Второй Пользователь' && !!out.dmLast && out.dmLast.includes(dmText));

  // 7. Настройки: профиль, приглашение, смена аккаунта
  q('.user-panel [data-action="settings"]').click();
  await waitFor(() => q('.modal'));
  out.settingsOpen = !!q('.modal') && q('.modal h2').textContent.includes('Настройки');
  out.settingsInvite = (q('.modal [data-invite-url]') || {}).textContent || null;
  out.settingsCopy = !!q('.modal [data-action="copy-invite"]');
  out.settingsSwitch = !!q('.modal [data-account-switch]');
  if (q('[data-close]')) q('[data-close]').click();
  await waitFor(() => !q('.modal'));
  out.settingsClosed = !q('.modal');
  step('настройки и приглашение', out.settingsOpen && !!out.settingsInvite && out.settingsInvite.includes(':') && out.settingsCopy && out.settingsSwitch && out.settingsClosed);

  // 8. Модалка создания сервера
  q('[data-rail="add"]').click();
  await waitFor(() => q('.modal'));
  out.createServerOpen = !!q('.modal') && q('.modal h2').textContent.includes('Создать сервер');
  if (q('[data-close]')) q('[data-close]').click();
  await waitFor(() => !q('.modal'));
  out.createServerClosed = !q('.modal');
  step('модалка создания сервера', out.createServerOpen && out.createServerClosed);

  // 9. Нет мусорного текста в интерфейсе
  out.badText = document.body.innerText.includes('undefined') || document.body.innerText.includes('NaN');
  step('интерфейс без undefined/NaN', !out.badText);

  out.ok = out.steps.every((s) => s.value);
} catch (err) {
  out.error = String(err && err.stack ? err.stack : err);
  out.ok = false;
}

return JSON.stringify(out, null, 2);
