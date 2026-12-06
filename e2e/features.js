const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const q = (sel) => document.querySelector(sel);
const qa = (sel) => Array.from(document.querySelectorAll(sel));
const waitFor = async (fn, timeout = 6000) => {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    try { const value = fn(); if (value) return value; } catch (e) { /* ignore */ }
    await sleep(60);
  }
  return null;
};
const out = { checks: {} };
const jsonFetch = async (url, options) => {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
};

try {
  await waitFor(() => q('#auth-form') || q('.app'), 8000);

  if (q('.auth')) {
    q('[data-auth-tab="register"]').click();
    await sleep(150);
    const form = q('#auth-form');
    form.querySelector('input[name="displayName"]').value = 'Проверка функций';
    form.querySelector('input[name="username"]').value = 'f' + Date.now().toString(36).slice(-8);
    form.querySelector('input[name="password"]').value = 'nebula-test';
    form.requestSubmit();
    await waitFor(() => q('.app') && typeof state !== 'undefined' && state.me, 9000);
  }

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

  // 1. Настройки сервера: код, роли, приглашение
  const gear = q('[data-action="guild-settings"]');
  out.checks.gearButton = !!gear;
  if (gear) gear.click();
  await waitFor(() => q('.modal'));

  const modal = q('.modal');
  const title = modal ? modal.querySelector('h2').textContent : '';
  const codeEl = modal && modal.querySelector('[data-guild-code]');
  const codeBefore = codeEl ? codeEl.textContent.trim() : '';
  out.checks.settingsTitle = title.includes('Настройки сервера');
  out.checks.inviteCode = /^[A-Z0-9]{6,12}$/.test(codeBefore);
  out.checks.qrButton = !!modal.querySelector('[data-action="show-qr"]');
  out.checks.copyMessage = !!modal.querySelector('[data-action="copy-invite-message"]');
  out.checks.inviteOnlySwitch = !!modal.querySelector('input[name="inviteOnly"]') && modal.querySelector('input[name="inviteOnly"]').checked;
  out.checks.membersListed = modal.querySelectorAll('.guild-member-row').length >= 1;
  out.checks.ownerRole = !!modal.querySelector('.guild-member-role.role-owner');

  // 2. QR-код приглашения
  if (modal.querySelector('[data-action="show-qr"]')) {
    modal.querySelector('[data-action="show-qr"]').click();
    await waitFor(() => q('.modal .qr-img'), 8000);
  }
  out.checks.qrImage = !!q('.modal .qr-img');

  // 3. Ротация кода приглашения
  window.confirm = () => true;
  if (modal.querySelector('[data-action="rotate-code"]')) {
    modal.querySelector('[data-action="rotate-code"]').click();
    await waitFor(() => {
      const el = q('.modal [data-guild-code]');
      return el && el.textContent.trim() !== codeBefore;
    }, 6000);
  }
  const codeAfter = q('.modal [data-guild-code]') ? q('.modal [data-guild-code]').textContent.trim() : '';
  out.checks.rotateCode = /^[A-Z0-9]{6,12}$/.test(codeAfter) && codeAfter !== codeBefore;

  if (q('.modal [data-close]')) q('.modal [data-close]').click();
  await waitFor(() => !q('.modal'));

  // 4. Быстрый переход по Ctrl+K
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
  await waitFor(() => q('.quick-input'));
  out.checks.quickOpened = !!q('.quick-input');
  const quick = q('.quick-input');
  if (quick) {
    quick.value = 'общ';
    quick.dispatchEvent(new Event('input', { bubbles: true }));
    await waitFor(() => qa('.quick-item').length > 0);
    out.checks.quickFilter = qa('.quick-item').length > 0;
    if (qa('.quick-item').length) qa('.quick-item')[0].click();
    await waitFor(() => !q('.quick-input'));
  }
  out.checks.quickClosed = !q('.quick-input');
  out.checks.quickSelected = typeof state !== 'undefined' && !!state.view.id;

  // 5. Модалка входа по коду
  const joinBtn = q('[data-rail="join"]');
  out.checks.joinButton = !!joinBtn;
  if (joinBtn) joinBtn.click();
  await waitFor(() => q('.modal input[name="code"]'));
  out.checks.joinModal = !!q('.modal input[name="code"]');
  if (q('.modal [data-close]')) q('.modal [data-close]').click();
  await waitFor(() => !q('.modal'));

  // 6. Открытые серверы на хосте (создаёт второй пользователь)
  const peerName = 'o' + Date.now().toString(36).slice(-8);
  const peer = await jsonFetch('/api/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: peerName, displayName: 'Открытый Сосед', password: 'nebula-test' })
  });
  out.checks.peerRegistered = peer.ok && !!peer.data.token;
  let openGuild = null;
  if (peer.ok) {
    openGuild = await jsonFetch('/api/guilds', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Token': peer.data.token },
      body: JSON.stringify({ name: 'Открытая комната', inviteOnly: false })
    });
    out.checks.openGuildCreated = openGuild.ok && openGuild.data.guild.inviteOnly === false;
  }
  selectConversation('dm', null);
  await waitFor(() => q('.discover-item'), 7000);
  out.checks.discoverList = !!q('.discover-item');

  // Приглашение по deep link: nebula://join?server=…&code=…
  if (openGuild && openGuild.ok) {
    const code = openGuild.data.guild.inviteCode;
    const before = state.guilds.length;
    handleDeepLink({ server: location.origin, code });
    await waitFor(() => state.guilds.length > before, 7000);
    out.checks.deepLinkJoin = state.guilds.some((g) => g.id === openGuild.data.guild.id);
  }

  // 7. Голосовое сообщение: загрузка и отрисовка плеера
  const guild = state.guilds[0];
  const channel = guild && guild.channels[0];
  if (channel) selectConversation('channel', channel.id);
  await sleep(300);

  if (channel) {
    const bytes = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d]);
    const fd = new FormData();
    fd.append('file', new Blob([bytes], { type: 'audio/webm' }), 'voice.webm');
    const up = await jsonFetch('/api/upload', {
      method: 'POST',
      headers: { 'X-Token': state.token },
      body: fd
    });
    out.checks.voiceUpload = up.ok && !!up.data.attachment;
    if (up.ok) {
      const attachment = { ...up.data.attachment, kind: 'voice', duration: 7 };
      const msg = await jsonFetch('/api/conversations/' + channel.id + '/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Token': state.token },
        body: JSON.stringify({ content: '', attachment })
      });
      out.checks.voiceSent = msg.ok && msg.data.message.attachment.kind === 'voice';
      await loadMessages(channel.id);
      await waitFor(() => q('.voice-msg'));
    }
  }
  const voice = q('.voice-msg');
  out.checks.voicePlayer = !!voice && !!voice.querySelector('.voice-play') && voice.querySelectorAll('.voice-wave i').length > 0;
  out.checks.voiceDuration = !!voice && !!voice.querySelector('[data-voice-time]') && voice.querySelector('[data-voice-time]').textContent === '0:07';

  // 8. Подсказка при перетаскивании файла
  showDropHint(true);
  out.checks.dropHint = !!q('#drop-hint') && !q('#drop-hint').hidden;
  showDropHint(false);

  // 9. Кнопка микрофона в композере
  out.checks.micButton = !!q('[data-action="voice"]');

  // 10. Аватарка: загрузка и удаление из настроек
  openSettings();
  await waitFor(() => q('.modal #avatar-file'));
  out.checks.avatarControls = !!q('.modal #avatar-file') && !!q('.modal [data-action="upload-avatar"]');
  const avatarInput = q('.modal #avatar-file');
  if (avatarInput) {
    const bin = atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=');
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const file = new File([bytes], 'avatar.png', { type: 'image/png' });
    const dt = new DataTransfer();
    dt.items.add(file);
    avatarInput.files = dt.files;
    avatarInput.dispatchEvent(new Event('change', { bubbles: true }));
  }
  await waitFor(() => typeof state !== 'undefined' && state.me && state.me.avatar, 7000);
  out.checks.avatarUploaded = !!(state.me && state.me.avatar);
  out.checks.avatarImage = !!q('.user-panel .avatar-img') && !!q('.modal #preview-avatar .avatar-img');
  const removeAvatarBtn = q('.modal [data-action="remove-avatar"]');
  if (removeAvatarBtn) removeAvatarBtn.click();
  await waitFor(() => typeof state !== 'undefined' && state.me && !state.me.avatar, 7000);
  out.checks.avatarRemoved = !!(state.me && !state.me.avatar) && !q('.modal #preview-avatar .avatar-img');
  if (q('.modal [data-close]')) q('.modal [data-close]').click();
  await waitFor(() => !q('.modal'));

  // 11. Звонок: кнопка в диалоге и экран входящего вызова
  if (peer.ok) {
    const peerUser = peer.data.user;
    if (!state.users.some((u) => u.id === peerUser.id)) state.users.push(peerUser);
    const dmRes = await jsonFetch('/api/dm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Token': state.token },
      body: JSON.stringify({ userId: peerUser.id })
    });
    if (dmRes.ok) {
      addDm(dmRes.data.dm);
      selectConversation('dm', dmRes.data.dm.id);
      await sleep(180);
    }
    out.checks.callButton = !!q('[data-action="call-start"]');
    handleCallEvent({ type: 'call:invite', callId: 'e2e-call', from: peerUser, video: false });
    await waitFor(() => q('.call-card'));
    out.checks.incomingCallUi = !!q('.call-card [data-call-action="accept"]') && !!q('.call-card [data-call-action="decline"]');
    out.checks.incomingCallName = !!q('.call-name') && q('.call-name').textContent.includes(peerUser.displayName);
    if (q('[data-call-action="decline"]')) q('[data-call-action="decline"]').click();
    await waitFor(() => !q('.call-card'));
    out.checks.callClosed = !state.call && !q('.call-card');
  }

  out.ok = Object.values(out.checks).every(Boolean);
} catch (err) {
  out.error = String(err && err.stack ? err.stack : err);
  out.ok = false;
}

return JSON.stringify(out, null, 2);
