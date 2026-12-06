const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const q = (sel) => document.querySelector(sel);
const waitFor = async (fn, timeout = 6000) => {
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
  await waitFor(() => q('.auth') || q('.app'), 8000);

  out.androidUa = /NebulaAndroid/i.test(navigator.userAgent);
  out.connectScreen = !!q('.auth-server') && !!q('[data-server-form].connect-primary');
  out.noAuthForm = !q('#auth-form');
  out.addressInput = !!q('[data-server-form] input[name="address"]');
  out.hintMentionsFirewall = /брандмауэр/i.test((q('.connect-primary .hint') || {}).textContent || '');
  const connectBtn = q('[data-server-form] button[type="submit"]');
  const addressRect = out.addressInput ? q('[data-server-form] input[name="address"]').getBoundingClientRect() : null;
  const buttonRect = connectBtn ? connectBtn.getBoundingClientRect() : null;
  out.addressVisible = !!addressRect && addressRect.width > 100 && addressRect.right <= window.innerWidth + 1;
  out.connectButtonVisible = !!buttonRect && buttonRect.width > 100 && buttonRect.right <= window.innerWidth + 1;
  out.noHorizontalScroll = document.documentElement.scrollWidth <= window.innerWidth + 1;
  step('Android: сначала экран подключения, без формы входа', out.androidUa && out.connectScreen && out.noAuthForm && out.addressInput && out.hintMentionsFirewall);
  step('экран подключения помещается по ширине', out.addressVisible && out.connectButtonVisible && out.noHorizontalScroll);

  // Без адреса сервера API не должен уходить в пустоту (раньше это давало 404 от WebView).
  let guarded = false;
  try {
    await api('/me');
  } catch (err) {
    guarded = !!err && err.noServer === true;
  }
  step('без сервера запрос не отправляется', guarded);

  const alternateHost = location.hostname === '127.0.0.1' ? 'localhost' : '127.0.0.1';
  const targetBase = 'http://' + alternateHost + ':' + (location.port || '80');
  const address = q('[data-server-form] input[name="address"]');
  address.value = targetBase;
  q('[data-server-form]').requestSubmit();

  await waitFor(() => q('#auth-form'), 8000);
  out.afterConnectForm = !!q('#auth-form');
  out.serverLabel = (q('[data-server-label]') || {}).textContent || '';
  out.serverStored = localStorage.getItem('nebula_server') || '';
  step('подключение к серверу открывает вход', out.afterConnectForm && out.serverStored === targetBase);

  q('[data-auth-tab="register"]').click();
  await sleep(150);
  const username = 'a' + Date.now().toString(36).slice(-8);
  const form = q('#auth-form');
  form.querySelector('input[name="displayName"]').value = 'Телефон';
  form.querySelector('input[name="username"]').value = username;
  form.querySelector('input[name="password"]').value = 'nebula-test';
  form.requestSubmit();

  await waitFor(() => q('.app') && typeof state !== 'undefined' && state.me, 9000);
  out.registered = !!q('.app') && !!state.me && state.me.username === username;
  step('регистрация после подключения', out.registered);

  const me = await fetch(state.serverBase + '/api/me', { headers: { 'X-Token': state.token } }).then((r) => r.json());
  out.apiUser = me && me.user && me.user.username;
  step('API отвечает по адресу сервера', me && me.user && me.user.username === username);

  out.ok = out.steps.every((s) => s.value);
} catch (err) {
  out.error = String(err && err.stack ? err.stack : err);
  out.ok = false;
}

return JSON.stringify(out, null, 2);
