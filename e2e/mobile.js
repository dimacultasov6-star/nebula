const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const q = (sel) => document.querySelector(sel);
const qa = (sel) => Array.from(document.querySelectorAll(sel));
const waitFor = async (fn, timeout = 7000) => {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    try { const value = fn(); if (value) return value; } catch (e) { /* ignore */ }
    await sleep(60);
  }
  return null;
};

const out = { checks: {}, viewport: null, ok: false };

try {
  await waitFor(() => q('#auth-form') || q('.app'), 8000);
  out.viewport = { width: window.innerWidth, height: window.innerHeight };

  if (q('#auth-form')) {
    q('[data-auth-tab="register"]').click();
    await sleep(150);
    const username = 'm' + Date.now().toString(36).slice(-7);
    const form = q('#auth-form');
    form.querySelector('input[name="displayName"]').value = 'Мобильный Тест';
    form.querySelector('input[name="username"]').value = username;
    form.querySelector('input[name="password"]').value = 'nebula-test';
    form.requestSubmit();
  }

  await waitFor(() => q('.app') && typeof state !== 'undefined' && state.me, 10000);

  if (typeof state !== 'undefined' && state.guilds.length === 0) {
    q('[data-rail="add"]').click();
    await waitFor(() => q('.modal input[name="name"]'));
    const form = q('.modal form');
    form.querySelector('input[name="name"]').value = 'Мобильные';
    form.requestSubmit();
    await waitFor(() => qa('[data-guild]').length > 0, 7000);
  }

  const channel = await waitFor(() => qa('[data-channel]')[0], 7000);
  out.checks.channelsAvailable = !!channel;
  if (channel) {
    channel.click();
    await waitFor(() => q('#msg-input'));
    await sleep(250);
  }

  const mobileBtn = await waitFor(() => q('.mobile-nav-btn'), 7000);
  out.checks.mobileButton = !!mobileBtn;
  out.checks.railNarrow = !!q('.rail') && q('.rail').getBoundingClientRect().width <= 70;

  const sidebar = q('#sidebar');
  const closedRect = sidebar.getBoundingClientRect();
  out.checks.drawerClosedAtStart = closedRect.left < 10;
  out.checks.noHorizontalScroll = document.documentElement.scrollWidth <= window.innerWidth + 1;

  if (mobileBtn) {
    mobileBtn.click();
    await waitFor(() => document.body.classList.contains('nav-open'));
    await sleep(300);
    const openRect = sidebar.getBoundingClientRect();
    out.checks.drawerOpens = document.body.classList.contains('nav-open') && openRect.left >= -1 && openRect.width > 200;
    out.checks.scrimVisible = getComputedStyle(q('.nav-scrim')).display === 'block';

    const scrim = q('.nav-scrim');
    if (scrim) {
      scrim.click();
      await sleep(250);
      out.checks.scrimCloses = !document.body.classList.contains('nav-open');
    }
  }

  if (channel) {
    mobileBtn && mobileBtn.click();
    await waitFor(() => document.body.classList.contains('nav-open'));
    await sleep(250);
    const fresh = qa('[data-channel]');
    const second = fresh[1] || fresh[0];
    if (second) second.click();
    await waitFor(() => !document.body.classList.contains('nav-open'));
    await sleep(250);
    out.checks.drawerClosesOnSelect = !document.body.classList.contains('nav-open');
    out.checks.chatOpened = !!q('#msg-input') && !!q('.head-name');
  }

  const homeRail = q('[data-rail="home"]');
  if (homeRail) {
    homeRail.click();
    await waitFor(() => q('.empty-home'));
    await sleep(250);
    const homeBtn = q('.home-nav-btn');
    out.checks.dmHomeNav = !!homeBtn && getComputedStyle(homeBtn).display !== 'none';
    if (homeBtn) {
      homeBtn.click();
      await waitFor(() => document.body.classList.contains('nav-open'));
      out.checks.homeNavOpensDrawer = document.body.classList.contains('nav-open');
      const scrim2 = q('.nav-scrim');
      if (scrim2) scrim2.click();
      await sleep(200);
    }
    const backGuild = q('[data-guild]');
    if (backGuild) {
      backGuild.click();
      await waitFor(() => q('#msg-input'));
      await sleep(250);
    }
  }

  out.checks.membersHidden = !q('.members') || getComputedStyle(q('.members')).display === 'none';
  const composer = q('.composer');
  out.checks.composerFits = !!composer && composer.getBoundingClientRect().right <= window.innerWidth + 1;
  out.checks.noHorizontalScrollAfter = document.documentElement.scrollWidth <= window.innerWidth + 1;

  out.ok = Object.values(out.checks).every(Boolean);
} catch (err) {
  out.error = String(err && err.message ? err.message : err);
}

return out;
