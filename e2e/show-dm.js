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

try {
  await waitFor(() => q('#auth-form') || q('.app'), 6000);

  if (q('.auth')) {
    q('[data-auth-tab="register"]').click();
    await sleep(120);
    const form = q('#auth-form');
    form.querySelector('input[name="displayName"]').value = 'Я';
    form.querySelector('input[name="username"]').value = 'd' + Date.now().toString(36).slice(-8);
    form.querySelector('input[name="password"]').value = 'nebula-test';
    form.requestSubmit();
    await waitFor(() => q('.app') && typeof state !== 'undefined' && state.me, 9000);
  }

  // Второй реальный аккаунт — чтобы диалог был живым.
  const peerUsername = 'p' + Date.now().toString(36).slice(-8);
  const peerName = 'Собеседник';
  const res = await fetch((state.serverBase || '') + '/api/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: peerUsername, displayName: peerName, password: 'nebula-test' })
  });
  const peer = await res.json();
  await waitFor(() => typeof state !== 'undefined' && state.users.length >= 2, 5000);

  q('[data-rail="home"]').click();
  await waitFor(() => qa('.home-user').length > 0);
  const userBtn = qa('.home-user').find((b) => b.textContent.includes(peerName)) || qa('.home-user')[0];
  if (userBtn) userBtn.click();
  await waitFor(() => q('[data-peer-status]') && q('#msg-input'));

  const dmId = typeof state !== 'undefined' ? state.view.id : null;
  if (dmId && peer.token) {
    await fetch((state.serverBase || '') + '/api/conversations/' + dmId + '/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Token': peer.token },
      body: JSON.stringify({ content: 'Привет! Увидел твой сервер — решил написать.' })
    });
  }
  await waitFor(() => qa('.msg .msg-text').length > 0);

  const input = q('#msg-input');
  if (input) {
    input.value = 'Привет! Да, всё работает.';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    q('[data-action="send"]').click();
  }
  await waitFor(() => qa('.msg .msg-text').length >= 2);
  await sleep(300);

  return JSON.stringify({
    head: (q('.head-name') || {}).textContent || null,
    status: (q('[data-peer-status]') || {}).textContent || null,
    messages: qa('.msg').length,
    last: (qa('.msg .msg-text').pop() || {}).textContent || null,
    draft: input ? input.value : null
  });
} catch (err) {
  return JSON.stringify({ error: String(err && err.stack ? err.stack : err) });
}
