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
const jsonFetch = async (url, options) => {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
};

try {
  await waitFor(() => q('#auth-form') || q('.app'), 6000);

  if (q('.auth')) {
    q('[data-auth-tab="register"]').click();
    await sleep(120);
    const form = q('#auth-form');
    form.querySelector('input[name="displayName"]').value = 'Алиса';
    form.querySelector('input[name="username"]').value = 'a' + Date.now().toString(36).slice(-8);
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
    await waitFor(() => qa('[data-channel]').length > 0);
  }

  const guildBtn = qa('[data-guild]')[0];
  if (guildBtn) guildBtn.click();
  await sleep(300);

  // Второй реальный участник, чтобы показать роли.
  const guild = state.guilds[0];
  if (guild && guild.inviteCode) {
    const peer = await jsonFetch('/api/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'b' + Date.now().toString(36).slice(-8),
        displayName: 'Борис',
        password: 'nebula-test'
      })
    });
    if (peer.ok) {
      const joined = await jsonFetch('/api/invites/' + guild.inviteCode + '/join', {
        method: 'POST',
        headers: { 'X-Token': peer.data.token }
      });
      if (joined.ok) {
        await jsonFetch('/api/guilds/' + guild.id + '/members/' + peer.data.user.id, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', 'X-Token': state.token },
          body: JSON.stringify({ admin: true })
        });
        await loadBootstrap();
        await sleep(300);
        const freshGuildBtn = qa('[data-guild]')[0];
        if (freshGuildBtn) freshGuildBtn.click();
        await sleep(300);
      }
    }
  }

  const gear = q('[data-action="guild-settings"]');
  if (gear) gear.click();
  await waitFor(() => q('.modal'));
  await sleep(400);

  return JSON.stringify({
    settings: !!q('.modal'),
    title: (q('.modal h2') || {}).textContent || null,
    members: qa('.modal .guild-member-row').length,
    code: (q('.modal [data-guild-code]') || {}).textContent || null
  });
} catch (err) {
  return JSON.stringify({ error: String(err && err.stack ? err.stack : err) });
}
