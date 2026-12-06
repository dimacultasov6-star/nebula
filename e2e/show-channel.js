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
    form.querySelector('input[name="displayName"]').value = 'Канал';
    form.querySelector('input[name="username"]').value = 's' + Date.now().toString(36).slice(-8);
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

  const guild = qa('[data-guild]')[0];
  if (guild) guild.click();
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

  const input = q('#msg-input');
  const sample = ['Привет!', 'Как дела?', 'Что нового?'];
  if (input) {
    for (const text of sample) {
      input.value = text;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      q('[data-action="send"]').click();
      await sleep(450);
    }
  }

  return JSON.stringify({
    channel: (q('.head-name') || {}).textContent || null,
    guilds: qa('[data-guild]').length,
    messages: qa('.msg').length,
    last: (qa('.msg .msg-text').pop() || {}).textContent || null
  });
} catch (err) {
  return JSON.stringify({ error: String(err && err.stack ? err.stack : err) });
}
