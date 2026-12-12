'use strict';

/* ============================================================
   Nebula 2.0 — онбординг, модальные окна, палитра команд
   ============================================================ */

(function (global) {
  const UI = global.NebulaUI;
  const P = global.NebulaProtocol;
  const Store = global.NebulaStore;
  const Net = global.NebulaNet;
  const esc = UI.esc;
  const I = UI.ICONS;
  const PALETTE = UI.PALETTE;

  let avatarTarget = 'onboard';
  let avatarInput = null;

  function qrSvg(text, size) {
    try {
      const qr = global.qrcode(0, 'M');
      qr.addData(String(text || ''), 'Byte');
      qr.make();
      return qr.createSvgTag({ cellSize: Math.max(3, Math.round((size || 156) / qr.getModuleCount())), margin: 2, scalable: true });
    } catch (e) {
      return '<span style="color:#333;font-size:11px">QR недоступен</span>';
    }
  }

  function qrCodeText() {
    return 'nebula://add/' + UI.myCode();
  }

  function ensureAvatarInput() {
    if (avatarInput) return avatarInput;
    avatarInput = document.createElement('input');
    avatarInput.type = 'file';
    avatarInput.accept = 'image/*';
    avatarInput.id = 'avatar-input';
    avatarInput.hidden = true;
    avatarInput.addEventListener('change', () => {
      const file = (avatarInput.files || [])[0];
      avatarInput.value = '';
      if (!file) return;
      if (file.size > 12 * 1024 * 1024) { UI.toast('Файл слишком большой', 'error'); return; }
      resizeImage(file, 256).then((dataUrl) => {
        if (!dataUrl) { UI.toast('Не удалось прочитать изображение', 'error'); return; }
        if (avatarTarget === 'settings' && UI.state.modal) {
          if (!UI.state.modal.draft) captureSettings();
          UI.state.modal.draft.avatar = dataUrl;
          renderModal();
        } else {
          UI.state.draft.avatar = dataUrl;
          renderOnboarding();
        }
      });
    });
    document.body.appendChild(avatarInput);
    return avatarInput;
  }

  function resizeImage(file, size) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onerror = () => resolve('');
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => resolve('');
        img.onload = () => {
          try {
            const scale = Math.min(1, size / Math.max(img.width, img.height));
            const w = Math.max(1, Math.round(img.width * scale));
            const h = Math.max(1, Math.round(img.height * scale));
            const canvas = document.createElement('canvas');
            canvas.width = w; canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, w, h);
            const square = document.createElement('canvas');
            square.width = size; square.height = size;
            const sctx = square.getContext('2d');
            const side = Math.min(w, h);
            sctx.drawImage(canvas, Math.round((w - side) / 2), Math.round((h - side) / 2), side, side, 0, 0, size, size);
            resolve(square.toDataURL('image/jpeg', 0.86));
          } catch (e) { resolve(''); }
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }

  /* ── Онбординг ─────────────────────────────────────────────── */

  function renderOnboarding() {
    const state = UI.state;
    const step = state.step;
    const draft = state.draft;
    const root = UI.$('#root');
    if (!root) return;

    let body = '';
    if (step === 0) {
      body =
        '<div class="nb-onboard-step">' +
          '<p class="nb-eyebrow">Добро пожаловать</p>' +
          '<h2>Мессенджер, который принадлежит вам</h2>' +
          '<p class="nb-sub">Без регистрации, паролей и серверов. Только вы и ваши друзья.</p>' +
          '<div style="margin-top:22px;display:flex;flex-direction:column;gap:11px">' +
            feature(I.shield, 'Ключи только у вас', 'Профиль и переписка хранятся на этом устройстве.') +
            feature(I.bolt, 'Без серверов', 'Публичный relay передаёт шифрованные пакеты и не хранит аккаунты или переписку.') +
            feature(I.users, 'Друзья по коду', 'Один код — и вы на связи. Группы и каналы можно найти в каталоге.') +
          '</div>' +
          '<div class="nb-onboard-actions"><button class="btn primary" data-action="ob-begin">Создать профиль</button></div>' +
          '<p class="nb-onboard-note">Nebula не собирает аналитику и не просит номер телефона. Всё, что нужно — имя и ваш ключ.</p>' +
        '</div>';
    } else if (step === 1) {
      body =
        '<div class="nb-onboard-step">' +
          '<p class="nb-eyebrow">Шаг 1 из 2</p>' +
          '<h2>Как вас зовут?</h2>' +
          '<p class="nb-sub">Имя и аватар видят только друзья. Их можно изменить в любой момент.</p>' +
          '<div class="nb-avatar-pick">' +
            '<span data-action="choose-avatar" title="Выбрать аватар">' + UI.avatarHtml({ name: draft.name || 'N', avatar: draft.avatar, color: draft.color }, 72) + '</span>' +
            '<div class="nb-avatar-pick-meta"><b>Ваш аватар</b><small>Нажмите, чтобы загрузить фото</small>' +
              '<div class="nb-color-row">' + PALETTE.map((color) =>
                '<button class="nb-color' + (color === draft.color ? ' active' : '') + '" style="background:' + color + '" data-action="ob-color" data-color="' + color + '" title="' + color + '"></button>').join('') +
              '</div></div>' +
          '</div>' +
          '<label class="field-label" for="ob-name">Имя</label>' +
          '<input class="input" id="ob-name" type="text" maxlength="40" placeholder="Например, Алекс" value="' + esc(draft.name) + '" autocomplete="off">' +
          '<div class="nb-onboard-actions">' +
            '<button class="btn ghost" data-action="ob-back">Назад</button>' +
            '<button class="btn primary" data-action="ob-create" id="ob-create">Создать профиль</button>' +
          '</div>' +
          '<p class="nb-onboard-note">Имя хранится локально и передаётся друзьям только вместе с заявкой.</p>' +
        '</div>';
    } else {
      body =
        '<div class="nb-onboard-step">' +
          '<p class="nb-eyebrow">Шаг 2 из 2</p>' +
          '<h2>Ваш код друга</h2>' +
          '<p class="nb-sub">Отправьте его другу. По этому коду вас добавят — без сервера и регистрации.</p>' +
          '<div class="nb-code-box"><span class="nb-code-value" id="my-code-value">' + esc(P.formatCode(UI.myCode())) + '</span>' +
            '<div class="nb-code-hint">Нажмите «Скопировать» и отправьте другу</div>' +
            '<div class="nb-code-actions">' +
              '<button class="btn ghost" data-action="copy-code">' + I.copy + ' Скопировать</button>' +
              '<button class="btn ghost" data-action="show-qr">' + I.qr + ' QR</button>' +
            '</div>' +
          '</div>' +
          '<div class="nb-onboard-actions"><button class="btn primary" data-action="ob-start">Начать общение</button></div>' +
          '<p class="nb-onboard-note">Ключ создан на этом устройстве. Если удалить приложение или очистить данные, восстановить переписку будет нельзя.</p>' +
        '</div>';
    }

    root.innerHTML =
      '<div class="nb-onboard"><div class="nb-onboard-card">' +
        '<div class="nb-onboard-side">' +
          '<div class="nb-onboard-mark">' + I.logo + '</div>' +
          '<h1>Nebula<br><span>Только для своих.</span></h1>' +
          '<p>Личный мессенджер без корпораций и серверов. Ваши ключи, ваша переписка, ваши правила.</p>' +
          '<div class="nb-feature-list">' +
            feature(I.shield, 'End-to-end шифрование', 'ECDH P-256, HKDF-SHA256 и AES-256-GCM.') +
            feature(I.bolt, 'Работает через интернет', 'Публичный MQTT-relay с автоматическим выбором.') +
            feature(I.users, 'Друзья, группы, каналы', 'Личные чаты по коду, группы для всех и каналы для публикаций.') +
          '</div>' +
        '</div>' +
        '<div class="nb-onboard-body">' + body + '</div>' +
      '</div></div>';

    const nameInput = UI.$('#ob-name');
    if (nameInput) {
      nameInput.addEventListener('input', () => {
        UI.state.draft.name = nameInput.value;
        const av = nameInput.closest('.nb-onboard-step').querySelector('.avatar');
        if (av && !UI.state.draft.avatar) {
          const text = av.querySelector('.avatar-text');
          if (text) text.textContent = (nameInput.value.trim()[0] || 'N').toUpperCase();
        }
      });
      nameInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); createProfile(); }
      });
      if (!nameInput.value) setTimeout(() => nameInput.focus(), 80);
    }
  }

  function feature(icon, title, text) {
    return '<div class="nb-feature"><span class="nb-feature-icon">' + icon + '</span>' +
      '<span><b>' + esc(title) + '</b><small>' + esc(text) + '</small></span></div>';
  }

  async function createProfile() {
    const state = UI.state;
    const name = String(state.draft.name || '').trim();
    if (name.length < 2) { UI.toast('Введите имя — хотя бы 2 символа', 'error'); return; }
    if (name.length > 40) { UI.toast('Имя слишком длинное', 'error'); return; }
    const btn = UI.$('#ob-create');
    if (btn) { btn.disabled = true; btn.textContent = 'Создаём ключи…'; }
    try {
      if (!Store.identity) {
        const identity = await P.createIdentity();
        Store.saveIdentity(identity);
      }
      Store.saveProfile({
        name,
        color: state.draft.color || PALETTE[0],
        avatar: state.draft.avatar || '',
        createdAt: Date.now()
      });
      state.step = 2;
      state.ready = true;
      renderOnboarding();
    } catch (err) {
      console.error('[onboard]', err);
      UI.toast('Не удалось создать ключи: ' + (err && err.message ? err.message : err), 'error');
      if (btn) { btn.disabled = false; btn.textContent = 'Создать профиль'; }
    }
  }

  /* ── Модальные окна ────────────────────────────────────────── */

  function modalHost() {
    let host = UI.$('#modals');
    if (!host) {
      host = document.createElement('div');
      host.id = 'modals';
      document.body.appendChild(host);
    }
    return host;
  }

  function closeLayer() {
    const host = modalHost();
    host.innerHTML = '';
  }

  function wrapModal(inner, wide) {
    return '<div class="nb-modal-layer" data-modal-layer="1"><div class="nb-modal' + (wide ? ' wide' : '') + '">' + inner + '</div></div>';
  }

  function renderModal() {
    const host = modalHost();
    const modal = UI.state.modal;
    if (!modal) { host.innerHTML = ''; return; }
    if (modal.type === 'add') { modal.code = modal.code || ''; host.innerHTML = addModal(modal); bindAdd(); return; }
    if (modal.type === 'new') { host.innerHTML = newModal(modal); return; }
    if (modal.type === 'create') { host.innerHTML = createModal(modal); bindCreate(); return; }
    if (modal.type === 'catalog') { host.innerHTML = catalogModal(modal); bindCatalog(); return; }
    if (modal.type === 'members') { host.innerHTML = membersModal(modal); return; }
    if (modal.type === 'group') { host.innerHTML = groupModal(modal); return; }
    if (modal.type === 'qr') { host.innerHTML = qrModal(); return; }
    if (modal.type === 'settings') { host.innerHTML = settingsModal(modal); bindSettings(); return; }
    if (modal.type === 'friend') { host.innerHTML = friendModal(modal); return; }
    if (modal.type === 'image') { host.innerHTML = imageModal(modal); setTimeout(afterImageModal, 0); return; }
    host.innerHTML = '';
  }

  function modalHead(title, subtitle, icon) {
    return '<div class="nb-modal-head">' +
      (icon ? '<span style="color:#aeb6ff;margin-top:2px">' + icon + '</span>' : '') +
      '<div style="flex:1;min-width:0"><h2>' + esc(title) + '</h2>' + (subtitle ? '<p>' + esc(subtitle) + '</p>' : '') + '</div>' +
      '<button class="icon-btn" data-action="modal-close" title="Закрыть">' + I.close + '</button>' +
    '</div>';
  }

  function addModal(modal) {
    const code = modal.code || '';
    return wrapModal(
      modalHead('Добавить друга', 'Введите код друга. Он выглядит как NBL-XXXX-XXXX-…', I.users) +
      '<div class="nb-modal-body">' +
        '<div class="nb-field"><label class="nb-field-label" for="add-code">Код друга</label>' +
          '<input class="input nb-code-input" id="add-code" type="text" placeholder="NBL-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" value="' + esc(code) + '" autocomplete="off" spellcheck="false">' +
          '<p class="nb-field-help">Заявка придёт другу, даже если он сейчас не в сети. Как только он откроет Nebula — увидит её.</p>' +
        '</div>' +
        '<div class="nb-my-card" style="margin-top:18px">' +
          '<div class="nb-my-code"><small>Ваш код — отправьте в ответ</small><b>' + esc(P.formatCode(UI.myCode())) + '</b></div>' +
          '<div class="nb-mini-actions"><button class="icon-btn" data-action="copy-code" title="Скопировать">' + I.copy + '</button>' +
            '<button class="icon-btn" data-action="show-qr" title="QR">' + I.qr + '</button></div>' +
        '</div>' +
        '<p class="nb-field-help" style="margin-top:14px">Nebula не ищет людей по имени или телефону. Добавить вас может только тот, кому вы дали код. Группы и каналы можно найти в публичном каталоге.</p>' +
      '</div>' +
      '<div class="nb-modal-foot">' +
        '<button class="btn ghost" data-action="modal-close">Отмена</button>' +
        '<button class="btn ghost" data-action="add-paste">Вставить</button>' +
        '<button class="btn primary" data-action="add-submit">Отправить заявку</button>' +
      '</div>', false);
  }

  function bindAdd() {
    const input = UI.$('#add-code');
    if (!input) return;
    input.addEventListener('input', () => {
      const pos = input.selectionStart;
      input.value = input.value.toUpperCase();
      try { input.setSelectionRange(pos, pos); } catch (e) { /* ignore */ }
      UI.state.modal.code = input.value;
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); submitAdd(); }
    });
    setTimeout(() => input.focus(), 80);
  }

  async function submitAdd() {
    const modal = UI.state.modal;
    const input = UI.$('#add-code');
    const value = (input && input.value) || (modal && modal.code) || '';
    const ok = await UI.addFriendByCode(value);
    if (ok) {
      closeLayer();
      UI.state.modal = null;
      UI.state.tab = 'requests';
      UI.renderSide();
      UI.renderMain();
    }
  }

  function qrModal() {
    const code = P.formatCode(UI.myCode());
    return wrapModal(
      modalHead('Мой QR-код', 'Друг может отсканировать его камерой телефона', I.qr) +
      '<div class="nb-modal-body" style="text-align:center">' +
        '<div class="nb-qr">' + qrSvg(qrCodeText(), 156) + '</div>' +
        '<div class="nb-code-box" style="margin-top:18px"><span class="nb-code-value">' + esc(code) + '</span>' +
          '<div class="nb-code-hint">Код друга для ручного ввода</div></div>' +
        '<div class="nb-code-actions"><button class="btn primary" data-action="copy-code">' + I.copy + ' Скопировать код</button></div>' +
      '</div>', false);
  }

  function settingsDraft(modal) {
    if (!modal.draft) {
      modal.draft = {
        name: (Store.profile && Store.profile.name) || '',
        color: (Store.profile && Store.profile.color) || PALETTE[0],
        avatar: (Store.profile && Store.profile.avatar) || ''
      };
    }
    return modal.draft;
  }

  function settingsModal(modal) {
    const draft = settingsDraft(modal);
    const relayIndex = Number(Store.settings.relay) || 0;
    const status = UI.state.relay;
    const blocked = Store.blocked || [];
    const relays = Net.RELAYS || [];
    const isDesktop = !!global.nebula;

    return wrapModal(
      modalHead('Настройки', 'Профиль, подключение и данные', I.gear) +
      '<div class="nb-modal-body">' +
        '<div class="nb-settings-profile">' +
          '<span data-action="settings-avatar">' + UI.avatarHtml(draft, 66) + '</span>' +
          '<div class="nb-settings-meta"><b>' + esc(draft.name || 'Профиль') + '</b>' +
            '<small>' + esc(P.formatCode(UI.myCode())) + '</small>' +
            '<div class="nb-color-row">' + PALETTE.map((color) =>
              '<button class="nb-color' + (color === draft.color ? ' active' : '') + '" style="background:' + color + '" data-action="settings-color" data-color="' + color + '"></button>').join('') + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="nb-field"><label class="nb-field-label" for="set-name">Имя профиля</label>' +
          '<input class="input" id="set-name" type="text" maxlength="40" value="' + esc(draft.name) + '"></div>' +
        '<div class="nb-field"><span class="nb-field-label">Мой код друга</span>' +
          '<div class="nb-my-card" style="margin-top:0">' +
            '<div class="nb-my-code"><b style="font-size:12.5px;letter-spacing:.06em">' + esc(P.formatCode(UI.myCode())) + '</b></div>' +
            '<div class="nb-mini-actions"><button class="icon-btn" data-action="copy-code" title="Скопировать">' + I.copy + '</button>' +
              '<button class="icon-btn" data-action="show-qr" title="QR">' + I.qr + '</button></div>' +
          '</div></div>' +
        '<div class="nb-field"><span class="nb-field-label">Relay для связи <span class="nb-field-help" style="margin:0">' +
          esc(status.state === 'online' ? 'подключено: ' + status.relayName : status.state === 'connecting' ? 'подключение…' : 'нет связи') + '</span></span>' +
          relays.map((relay, index) =>
            '<div class="nb-relay-row' + (index === relayIndex ? ' active' : '') + '" data-action="relay-pick" data-index="' + index + '">' +
              '<span class="nb-relay-row-meta"><b>' + esc(relay.name) + '</b><small>' + esc(relay.url.replace('wss://', '')) + '</small></span>' +
              '<span class="nb-radio"></span></div>').join('') +
          '<p class="nb-field-help">Публичный брокер передаёт только зашифрованные пакеты. Если один недоступен, Nebula переключится сама.</p>' +
        '</div>' +
        '<div class="nb-field"><span class="nb-field-label">Поведение</span>' +
          toggleRow('notifications', 'Уведомления', 'Показывать новые сообщения и заявки', Store.settings.notifications) +
          toggleRow('sound', 'Звук', 'Короткий сигнал при новом сообщении', Store.settings.sound) +
          toggleRow('sendOnEnter', 'Enter отправляет', 'Shift+Enter — перенос строки', Store.settings.sendOnEnter) +
          (isDesktop ? toggleRow('closeToTray', 'Сворачивать в трей', 'При закрытии окна оставаться на связи', Store.settings.closeToTray) : '') +
          (isDesktop ? toggleRow('autoLaunch', 'Запускать с Windows', 'Nebula будет ждать сообщения в трее', modal.autoLaunch) : '') +
        '</div>' +
        (blocked.length ? '<div class="nb-field"><span class="nb-field-label">Заблокированы</span>' +
          blocked.map((id) => '<div class="nb-blocked-row"><span>' + esc(P.formatCode(id)) + '</span>' +
            '<button class="btn ghost small" data-action="settings-unblock" data-id="' + esc(id) + '">Разблокировать</button></div>').join('') + '</div>' : '') +
        '<div class="nb-danger-zone"><b>Опасная зона</b><p>Историю можно очистить, не удаляя друзей. Сброс профиля создаст новый ключ — старые друзья и переписка станут недоступны.</p>' +
          '<div style="display:flex;gap:7px;flex-wrap:wrap">' +
            '<button class="btn danger" data-action="settings-clear-history">Очистить переписку</button>' +
            '<button class="btn danger" data-action="settings-reset">Сбросить профиль</button>' +
          '</div></div>' +
        '<p class="nb-field-help" style="margin-top:16px;text-align:center">Nebula ' + esc(modal.version || '2.1.0') + ' · P2P · <button class="link-btn" data-action="open-site">сайт проекта</button></p>' +
      '</div>' +
      '<div class="nb-modal-foot">' +
        '<button class="btn ghost" data-action="modal-close">Закрыть</button>' +
        '<button class="btn primary" data-action="settings-save">Сохранить профиль</button>' +
      '</div>', true);
  }

  function toggleRow(key, title, subtitle, on) {
    return '<div class="nb-toggle-row"><div class="nb-toggle-text"><b>' + esc(title) + '</b><small>' + esc(subtitle) + '</small></div>' +
      '<button class="nb-switch' + (on ? ' on' : '') + '" data-action="settings-toggle" data-key="' + key + '" role="switch" aria-checked="' + (!!on) + '"></button></div>';
  }

  function bindSettings() {
    const modal = UI.state.modal;
    const nameInput = UI.$('#set-name');
    if (nameInput) {
      nameInput.addEventListener('input', () => {
        settingsDraft(modal).name = nameInput.value;
        const b = UI.$('.nb-settings-profile .nb-settings-meta b');
        if (b) b.textContent = nameInput.value || 'Профиль';
      });
    }
    if (global.nebula && typeof global.nebula.getAutoLaunch === 'function') {
      global.nebula.getAutoLaunch().then((enabled) => {
        if (!UI.state.modal || UI.state.modal.type !== 'settings') return;
        UI.state.modal.autoLaunch = !!enabled;
        const el = UI.$('[data-action="settings-toggle"][data-key="autoLaunch"]');
        if (el) {
          el.classList.toggle('on', !!enabled);
          el.setAttribute('aria-checked', String(!!enabled));
        }
      }).catch(() => {});
    }
  }

  function captureSettings() {
    const modal = UI.state.modal;
    if (!modal || modal.type !== 'settings') return null;
    const draft = settingsDraft(modal);
    const input = UI.$('#set-name');
    if (input) draft.name = input.value;
    return draft;
  }

  function friendModal(modal) {
    const friend = Store.getFriend(modal.id);
    if (!friend) return '';
    return wrapModal(
      modalHead(friend.name, 'Личный чат · ' + P.formatCode(friend.id), I.users) +
      '<div class="nb-modal-body">' +
        '<div style="display:flex;align-items:center;gap:14px">' + UI.avatarHtml(friend, 62, !!friend.online) +
          '<div><b style="display:block;color:var(--nb-bright);font-size:16px">' + esc(friend.name) + '</b>' +
          '<small style="color:var(--nb-muted)">' + (friend.online ? 'В сети' : 'Не в сети') + '</small></div></div>' +
        '<div style="display:flex;gap:7px;margin-top:18px;flex-wrap:wrap">' +
          '<button class="btn primary" data-action="start-call" data-id="' + esc(friend.id) + '">' + I.phone + ' Позвонить</button>' +
          '<button class="btn ghost" data-action="friend-clear" data-id="' + esc(friend.id) + '">' + I.trash + ' Очистить чат</button>' +
        '</div>' +
        '<div class="nb-danger-zone"><b>Дружба</b><p>Удаление убирает друга из списка и очищает переписку на этом устройстве. Заблокировать — значит больше не принимать сообщения.</p>' +
          '<div style="display:flex;gap:7px;flex-wrap:wrap">' +
            '<button class="btn danger" data-action="friend-block" data-id="' + esc(friend.id) + '">Заблокировать</button>' +
            '<button class="btn danger" data-action="friend-remove" data-id="' + esc(friend.id) + '">Удалить друга</button>' +
          '</div></div>' +
      '</div>' +
      '<div class="nb-modal-foot"><button class="btn ghost" data-action="modal-close">Закрыть</button></div>', false);
  }

  function imageModal(modal) {
    return '<div class="nb-modal-layer" data-modal-layer="1" style="background:rgba(3,5,9,.86)">' +
      '<button class="icon-btn" data-action="modal-close" style="position:absolute;top:18px;right:18px;width:38px;height:38px;background:rgba(255,255,255,.08)">' + I.close + '</button>' +
      '<img id="image-full" alt="" style="max-width:min(92vw,1200px);max-height:86vh;border-radius:12px;box-shadow:0 30px 90px rgba(0,0,0,.6)">' +
    '</div>';
  }

  function afterImageModal() {
    const modal = UI.state.modal;
    if (!modal || modal.type !== 'image') return;
    const img = UI.$('#image-full');
    if (!img) return;
    global.NebulaChat.urlFor(modal.id).then((url) => { if (url) img.src = url; }).catch(() => {});
  }

  /* ── Группы и каналы: модальные окна ─────────────────────── */

  function countLabel(n, one, few, many) {
    const value = Math.abs(Number(n) || 0) % 100;
    const last = value % 10;
    if (value > 10 && value < 20) return many;
    if (last === 1) return one;
    if (last >= 2 && last <= 4) return few;
    return many;
  }

  function newModal() {
    return wrapModal(
      modalHead('Создать или найти', 'Группы, каналы, друзья и публичный каталог', I.plus) +
      '<div class="nb-modal-body">' +
        '<div class="nb-pick-list">' +
          '<button class="nb-pick-row" data-action="open-create" data-kind="group">' +
            '<span class="nb-pick-icon">' + I.users + '</span>' +
            '<span class="nb-pick-text"><b>Создать группу</b><small>Несколько участников, пишут все. Сообщения шифруются групповым ключом.</small></span>' +
            '<span class="nb-pick-arrow">›</span></button>' +
          '<button class="nb-pick-row" data-action="open-create" data-kind="channel">' +
            '<span class="nb-pick-icon">' + I.channel + '</span>' +
            '<span class="nb-pick-text"><b>Создать канал</b><small>Публикуют владелец и администраторы, остальные читают.</small></span>' +
            '<span class="nb-pick-arrow">›</span></button>' +
          '<button class="nb-pick-row" data-action="open-add">' +
            '<span class="nb-pick-icon">' + I.plus + '</span>' +
            '<span class="nb-pick-text"><b>Добавить друга по коду</b><small>Личный чат с человеком, которому вы дали свой код.</small></span>' +
            '<span class="nb-pick-arrow">›</span></button>' +
          '<button class="nb-pick-row" data-action="open-catalog">' +
            '<span class="nb-pick-icon">' + I.compass + '</span>' +
            '<span class="nb-pick-text"><b>Публичный каталог</b><small>Найти группу или канал по названию и отправить заявку.</small></span>' +
            '<span class="nb-pick-arrow">›</span></button>' +
        '</div>' +
      '</div>' +
      '<div class="nb-modal-foot"><button class="btn ghost" data-action="modal-close">Закрыть</button></div>', false);
  }

  function createDraft(modal) {
    if (!modal.draft) modal.draft = { name: '', about: '', catalog: false };
    if (typeof modal.draft.catalog !== 'boolean') modal.draft.catalog = false;
    return modal.draft;
  }

  function createModal(modal) {
    const draft = createDraft(modal);
    const isChannel = modal.kind === 'channel';
    return wrapModal(
      modalHead(isChannel ? 'Новый канал' : 'Новая группа',
        isChannel ? 'Публикации пишут владелец и администраторы' : 'Пишут все участники, история — только у участников',
        isChannel ? I.channel : I.users) +
      '<div class="nb-modal-body">' +
        '<div class="nb-field"><label class="nb-field-label" for="group-name">Название</label>' +
          '<input class="input" id="group-name" type="text" maxlength="80" placeholder="' + (isChannel ? 'Например, Новости проекта' : 'Например, Команда') + '" value="' + esc(draft.name) + '"></div>' +
        '<div class="nb-field"><label class="nb-field-label" for="group-about">Описание <span class="nb-field-help" style="margin:0">(необязательно)</span></label>' +
          '<textarea class="input nb-textarea" id="group-about" maxlength="240" rows="3" placeholder="О чём ' + (isChannel ? 'канал' : 'группа') + '">' + esc(draft.about) + '</textarea></div>' +
        '<div class="nb-toggle-row"><div class="nb-toggle-text"><b>Показывать в каталоге</b>' +
          '<small>Название, описание и число участников будут видны всем. Вход — по заявке и подтверждению.</small></div>' +
          '<button class="nb-switch' + (draft.catalog ? ' on' : '') + '" data-action="group-catalog-form" role="switch" aria-checked="' + (!!draft.catalog) + '"></button></div>' +
        '<p class="nb-field-help" style="margin-top:14px">' + (isChannel
          ? 'В канале сообщения могут публиковать только владелец и назначенные администраторы. Подписчики читают и получают уведомления.'
          : 'Групповой ключ раздаётся каждому участнику отдельно. Новые участники не получают старую переписку.') + '</p>' +
      '</div>' +
      '<div class="nb-modal-foot">' +
        '<button class="btn ghost" data-action="modal-close">Отмена</button>' +
        '<button class="btn primary" data-action="group-create">' + (isChannel ? 'Создать канал' : 'Создать группу') + '</button>' +
      '</div>', false);
  }

  function bindCreate() {
    const modal = UI.state.modal;
    const name = UI.$('#group-name');
    const about = UI.$('#group-about');
    if (name) {
      name.addEventListener('input', () => { createDraft(modal).name = name.value; });
      name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); createGroup(); } });
      setTimeout(() => name.focus(), 80);
    }
    if (about) about.addEventListener('input', () => { createDraft(modal).about = about.value; });
  }

  function catalogItemRow(item) {
    const local = !!Store.getGroup(item.id);
    const pending = Store.isJoinPending(item.id);
    const isChannel = item.type === 'channel';
    const owner = item.ownerName ? ' · ' + item.ownerName : '';
    let action;
    if (local) action = '<button class="btn ghost small" data-action="open-group" data-id="' + esc(item.id) + '">Открыть</button>';
    else if (pending) action = '<span class="nb-role-pill">Заявка отправлена</span>';
    else action = '<button class="btn primary small" data-action="catalog-join" data-id="' + esc(item.id) + '">Вступить</button>';
    return '<div class="nb-catalog-row">' +
      UI.avatarHtml({ name: item.name, avatar: item.avatar, color: item.color, id: item.id }, 44) +
      '<div class="nb-catalog-meta"><div class="nb-catalog-title"><b>' + esc(item.name || 'Без названия') + '</b>' +
        '<span class="nb-kind-pill">' + (isChannel ? 'канал' : 'группа') + '</span></div>' +
        '<small>' + esc((item.count || 0) + ' ' + countLabel(item.count, 'участник', 'участника', 'участников') + owner) + '</small>' +
        (item.about ? '<p>' + esc(item.about) + '</p>' : '') +
      '</div>' +
      '<div class="nb-catalog-action">' + action + '</div>' +
    '</div>';
  }

  function catalogModal(modal) {
    const q = String(modal.query || '').trim().toLowerCase();
    const items = (UI.state.catalog.items || []).filter((item) =>
      !q || String(item.name || '').toLowerCase().includes(q) || String(item.about || '').toLowerCase().includes(q));
    items.sort((a, b) => (b.count || 0) - (a.count || 0));
    const loading = UI.state.catalog.loading;
    return wrapModal(
      modalHead('Публичный каталог', 'Найдите группу или канал по названию', I.compass) +
      '<div class="nb-modal-body">' +
        '<div class="nb-side-search" style="margin:0 0 14px">' + I.search +
          '<input id="catalog-search" type="text" placeholder="Поиск по названию" value="' + esc(modal.query || '') + '" autocomplete="off"></div>' +
        '<div class="nb-catalog-list">' +
          (items.length ? items.map(catalogItemRow).join('') :
            '<div class="nb-empty-list"><b>' + (loading ? 'Загружаем каталог…' : q ? 'Ничего не найдено' : 'Каталог пока пуст') + '</b>' +
            (loading ? 'Получаем публичные записи с relay.' : 'Попробуйте другое название или создайте свою группу.') + '</div>') +
        '</div>' +
      '</div>' +
      '<div class="nb-modal-foot">' +
        '<button class="btn ghost" data-action="catalog-refresh">Обновить</button>' +
        '<button class="btn ghost" data-action="open-create" data-kind="group">Создать группу</button>' +
        '<button class="btn primary" data-action="open-create" data-kind="channel">Создать канал</button>' +
      '</div>', true);
  }

  function bindCatalog() {
    const modal = UI.state.modal;
    const input = UI.$('#catalog-search');
    if (!input) return;
    input.addEventListener('input', () => {
      modal.query = input.value;
      renderModal();
      const next = UI.$('#catalog-search');
      if (next) { next.focus(); next.setSelectionRange(next.value.length, next.value.length); }
    });
    setTimeout(() => input.focus(), 80);
  }

  function membersModal(modal) {
    const group = Store.getGroup(modal.id);
    if (!group) return wrapModal(modalHead('Участники', 'Группа не найдена', I.users) +
      '<div class="nb-modal-body"><p class="nb-field-help">Возможно, группа была удалена.</p></div>' +
      '<div class="nb-modal-foot"><button class="btn ghost" data-action="modal-close">Закрыть</button></div>', false);
    const G = global.NebulaGroups;
    const admin = G.isAdmin(group);
    const me = UI.myId();
    const isChannel = group.type === 'channel';
    const members = (group.members || []).slice().sort((a, b) => {
      const rank = (r) => (r.role === 'owner' ? 0 : r.role === 'admin' ? 1 : 2);
      return rank(a) - rank(b) || String(a.name || '').localeCompare(String(b.name || ''), 'ru');
    });
    const requests = admin ? (group.joinRequests || []) : [];
    const friendIds = new Set(members.map((m) => m.id));
    const candidates = admin ? Store.friends.filter((f) => !friendIds.has(f.id)).slice(0, 40) : [];

    const list = members.map((m) => {
      const isOwner = m.role === 'owner';
      const roleLabel = isOwner ? 'Владелец' : m.role === 'admin' ? 'Администратор' : 'Участник';
      let controls = '';
      if (G.isOwner(group) && !isOwner) {
        controls += '<button class="btn ghost small" data-action="member-role" data-id="' + esc(group.id) + '" data-member="' + esc(m.id) + '" data-role="' + (m.role === 'admin' ? 'member' : 'admin') + '">' +
          (m.role === 'admin' ? 'Снять админа' : 'Сделать админом') + '</button>';
      }
      if (admin && !isOwner && m.id !== me && (G.isOwner(group) || m.role !== 'admin')) {
        controls += '<button class="btn danger small" data-action="member-remove" data-id="' + esc(group.id) + '" data-member="' + esc(m.id) + '">Исключить</button>';
      }
      return '<div class="nb-member-row">' + UI.avatarHtml(m, 38, null) +
        '<div class="nb-member-meta"><b>' + esc(m.name || 'Участник') + (m.id === me ? ' <span class="nb-me-pill">вы</span>' : '') + '</b>' +
          '<small class="nb-role-' + esc(m.role) + '">' + (isOwner ? I.crown + ' ' : '') + esc(roleLabel) + '</small></div>' +
        (controls ? '<div class="nb-member-actions">' + controls + '</div>' : '') +
      '</div>';
    }).join('');

    const requestBlock = requests.length
      ? '<div class="nb-field"><span class="nb-field-label">Заявки на вступление</span>' +
        requests.map((r) => '<div class="nb-member-row">' + UI.avatarHtml(r, 38, null) +
          '<div class="nb-member-meta"><b>' + esc(r.name || 'Участник') + '</b><small class="nb-field-help">' + esc(P.formatCode(r.from)) + '</small></div>' +
          '<div class="nb-member-actions">' +
            '<button class="btn primary small" data-action="join-approve" data-id="' + esc(group.id) + '" data-request="' + esc(r.id) + '">Принять</button>' +
            '<button class="btn ghost small" data-action="join-decline" data-id="' + esc(group.id) + '" data-request="' + esc(r.id) + '">Отклонить</button>' +
          '</div></div>').join('') + '</div>'
      : '';

    const addBlock = candidates.length
      ? '<div class="nb-field"><span class="nb-field-label">Добавить друзей</span>' +
        candidates.map((f) => '<div class="nb-member-row">' + UI.avatarHtml(f, 36, !!f.online) +
          '<div class="nb-member-meta"><b>' + esc(f.name) + '</b><small class="nb-field-help">' + (f.online ? 'в сети' : 'не в сети') + '</small></div>' +
          '<div class="nb-member-actions"><button class="btn ghost small" data-action="members-add" data-id="' + esc(group.id) + '" data-member="' + esc(f.id) + '">Добавить</button></div>' +
        '</div>').join('') + '</div>'
      : '';

    return wrapModal(
      modalHead('Участники', (group.name || '') + ' · ' + members.length + ' ' + countLabel(members.length, 'участник', 'участника', 'участников'), isChannel ? I.channel : I.users) +
      '<div class="nb-modal-body">' +
        requestBlock +
        '<div class="nb-field"><span class="nb-field-label">Состав</span><div class="nb-member-list">' + list + '</div></div>' +
        addBlock +
        (isChannel ? '<p class="nb-field-help">Публиковать сообщения могут владелец и администраторы.</p>' : '') +
      '</div>' +
      '<div class="nb-modal-foot">' +
        '<button class="btn ghost" data-action="modal-close">Закрыть</button>' +
        '<button class="btn ghost" data-action="open-group" data-id="' + esc(group.id) + '">К переписке</button>' +
      '</div>', true);
  }

  function groupModal(modal) {
    const group = Store.getGroup(modal.id);
    if (!group) return '';
    const G = global.NebulaGroups;
    const admin = G.isAdmin(group);
    const owner = G.isOwner(group);
    const isChannel = group.type === 'channel';
    const role = G.roleOf(group);
    const roleLabel = role === 'owner' ? 'Владелец' : role === 'admin' ? 'Администратор' : 'Участник';
    const count = (group.members || []).length;
    return wrapModal(
      modalHead(group.name, (isChannel ? 'Канал' : 'Группа') + ' · ' + count + ' ' + countLabel(count, 'участник', 'участника', 'участников'), isChannel ? I.channel : I.users) +
      '<div class="nb-modal-body">' +
        '<div class="nb-group-info">' +
          UI.avatarHtml({ name: group.name, avatar: group.avatar, color: group.color, id: group.id }, 64) +
          '<div><b>' + esc(group.name) + '</b><small class="nb-role-' + esc(role) + '">' + (role === 'owner' ? I.crown + ' ' : '') + esc(roleLabel) + '</small>' +
            (group.about ? '<p>' + esc(group.about) + '</p>' : '') + '</div>' +
        '</div>' +
        '<div class="nb-field"><span class="nb-field-label">Участники</span>' +
          '<button class="btn ghost" data-action="group-members" data-id="' + esc(group.id) + '">' + I.users + ' Открыть список участников</button></div>' +
        (admin ? '<div class="nb-toggle-row"><div class="nb-toggle-text"><b>Публичный каталог</b>' +
          '<small>Показывать название и описание в каталоге. Вход — по заявке и подтверждению.</small></div>' +
          '<button class="nb-switch' + (group.catalog ? ' on' : '') + '" data-action="group-catalog-toggle" data-id="' + esc(group.id) + '" role="switch" aria-checked="' + (!!group.catalog) + '"></button></div>' : '') +
        '<div class="nb-danger-zone"><b>' + (owner ? 'Управление' : 'Выход') + '</b><p>' +
          (owner
            ? 'Удаление канала или группы очистит переписку на этом устройстве у всех, кто получит сигнал. Действие необратимо.'
            : 'Выйти можно в любой момент. Владелец получит сигнал и обновит ключ группы.') + '</p>' +
          '<div style="display:flex;gap:7px;flex-wrap:wrap">' +
            (owner
              ? '<button class="btn danger" data-action="group-delete" data-id="' + esc(group.id) + '">Удалить ' + (isChannel ? 'канал' : 'группу') + '</button>'
              : '<button class="btn danger" data-action="group-leave" data-id="' + esc(group.id) + '">' + I.leave + ' Выйти</button>') +
          '</div></div>' +
      '</div>' +
      '<div class="nb-modal-foot"><button class="btn ghost" data-action="modal-close">Закрыть</button></div>', false);
  }

  function createGroup() {
    const modal = UI.state.modal;
    if (!modal || modal.type !== 'create') return;
    const draft = createDraft(modal);
    const nameInput = UI.$('#group-name');
    const aboutInput = UI.$('#group-about');
    const name = String((nameInput && nameInput.value) || draft.name || '').trim();
    const about = String((aboutInput && aboutInput.value) || draft.about || '').trim();
    if (name.length < 2) { UI.toast('Название должно быть не короче 2 символов', 'error'); return; }
    if (!global.NebulaGroups) return;
    try {
      const group = global.NebulaGroups.create(modal.kind, { name, about, catalog: !!draft.catalog });
      if (!group) return;
      UI.closeModal();
      UI.openGroup(group.id);
      UI.renderSide();
      UI.openModal({ type: 'members', id: group.id });
      UI.toast((group.type === 'channel' ? 'Канал' : 'Группа') + ' «' + name + '» создан' + (group.type === 'channel' ? '' : 'а'), 'success');
    } catch (err) {
      UI.toast(err && err.message ? err.message : 'Не удалось создать', 'error');
    }
  }

  async function addCatalogItem(id) {
    const item = (UI.state.catalog.items || []).find((x) => x.id === id);
    if (!item || !global.NebulaGroups) return;
    await global.NebulaGroups.joinFromCatalog(item);
    renderModal();
  }

  async function joinGroupByItem(id) {
    const group = Store.getGroup(id);
    if (group) { UI.closeModal(); UI.openGroup(id); return; }
    await addCatalogItem(id);
  }

  async function membersAdd(groupId, memberId) {
    if (!global.NebulaGroups) return;
    const added = await global.NebulaGroups.addMembers(groupId, [memberId]);
    if (added) {
      UI.toast('Участник добавлен', 'success');
      renderModal();
      UI.renderSide();
    } else {
      UI.toast('Не удалось добавить участника', 'error');
    }
  }

  async function memberRole(groupId, memberId, role) {
    if (!global.NebulaGroups) return;
    const ok = await global.NebulaGroups.setRole(groupId, memberId, role);
    if (ok) { UI.toast(role === 'admin' ? 'Права администратора выданы' : 'Права администратора сняты', 'info'); renderModal(); }
  }

  async function memberRemove(groupId, memberId) {
    if (!global.NebulaGroups) return;
    if (!global.confirm('Исключить участника? Его ключ будет заменён новым.')) return;
    const ok = await global.NebulaGroups.removeMember(groupId, memberId);
    if (ok) { renderModal(); UI.renderSide(); }
  }

  async function joinApprove(groupId, requestId) {
    if (!global.NebulaGroups) return;
    await global.NebulaGroups.approveJoin(groupId, requestId);
    renderModal();
    UI.renderSide();
  }

  async function joinDecline(groupId, requestId) {
    if (!global.NebulaGroups) return;
    await global.NebulaGroups.declineJoin(groupId, requestId);
    renderModal();
    UI.renderSide();
  }

  async function leaveGroup(groupId) {
    if (!global.NebulaGroups) return;
    if (!global.confirm('Выйти из группы? Переписка на этом устройстве будет удалена.')) return;
    await global.NebulaGroups.leaveGroup(groupId);
    UI.closeModal();
  }

  async function deleteGroup(groupId) {
    if (!global.NebulaGroups) return;
    if (!global.confirm('Удалить группу для всех? Это действие необратимо.')) return;
    await global.NebulaGroups.deleteGroup(groupId);
    UI.closeModal();
  }

  async function toggleGroupCatalog(groupId) {
    if (!global.NebulaGroups) return;
    const group = Store.getGroup(groupId);
    if (!group) return;
    const on = !group.catalog;
    await global.NebulaGroups.setCatalog(groupId, on);
    UI.toast(on ? 'Группа добавлена в публичный каталог' : 'Группа убрана из каталога', 'info');
    renderModal();
  }

  /* ── Обработчики модальных действий ────────────────────────── */

  function onAction(action, el) {
    const modal = UI.state.modal;
    switch (action) {
      case 'ob-begin': UI.state.step = 1; renderOnboarding(); break;
      case 'ob-back': UI.state.step = 0; renderOnboarding(); break;
      case 'ob-color': UI.state.draft.color = el.dataset.color; renderOnboarding(); break;
      case 'ob-create': createProfile(); break;
      case 'ob-start': {
        UI.state.mode = 'app';
        UI.state.step = 2;
        UI.startNet();
        UI.updateTitle();
        UI.render();
        break;
      }
      case 'choose-avatar': avatarTarget = 'onboard'; ensureAvatarInput().click(); break;
      case 'settings-avatar': avatarTarget = 'settings'; ensureAvatarInput().click(); break;
      case 'modal-close': UI.closeModal(); break;
      case 'modal-layer':
        if (el.dataset.modalLayer) UI.closeModal();
        break;
      case 'add-submit': submitAdd(); break;
      case 'add-paste': pasteIntoAdd(); break;
      case 'settings-color': {
        const draft = settingsDraft(modal);
        draft.color = el.dataset.color;
        const avatar = UI.$('.nb-settings-profile .avatar');
        if (avatar) avatar.style.setProperty('--av', draft.color);
        UI.$$('.nb-settings-profile .nb-color').forEach((c) => c.classList.toggle('active', c.dataset.color === draft.color));
        break;
      }
      case 'settings-toggle': {
        const key = el.dataset.key;
        if (key === 'autoLaunch') {
          if (global.nebula) global.nebula.setAutoLaunch(!el.classList.contains('on')).then((enabled) => {
            el.classList.toggle('on', !!enabled);
            el.setAttribute('aria-checked', String(!!enabled));
            UI.toast(enabled ? 'Nebula будет запускаться с Windows' : 'Автозапуск выключен', 'info');
          }).catch(() => {});
          return;
        }
        const on = !el.classList.contains('on');
        el.classList.toggle('on', on);
        el.setAttribute('aria-checked', String(on));
        Store.saveSettings({ [key]: on });
        if (key === 'closeToTray' && global.nebula) global.nebula.setPrefs({ closeToTray: on }).catch(() => {});
        if (key === 'notifications' && global.nebula) global.nebula.setPrefs({ notifications: on }).catch(() => {});
        break;
      }
      case 'relay-pick': {
        const index = Number(el.dataset.index) || 0;
        Store.saveSettings({ relay: index });
        UI.state.relay.state = 'connecting';
        Net.setRelay(index);
        renderModal();
        UI.toast('Переключаемся на ' + (Net.RELAYS[index] ? Net.RELAYS[index].name : 'relay') + '…', 'info');
        break;
      }
      case 'settings-save': {
        const draft = captureSettings();
        if (!draft) return;
        const name = String(draft.name || '').trim();
        if (name.length < 2) { UI.toast('Имя должно быть не короче 2 символов', 'error'); return; }
        Store.saveProfile({ name, color: draft.color, avatar: draft.avatar });
        UI.state.draft = { name, color: draft.color, avatar: draft.avatar };
        UI.closeModal();
        UI.renderSide();
        UI.renderMain();
        UI.toast('Профиль сохранён');
        break;
      }
      case 'settings-clear-history': {
        if (!global.confirm('Очистить всю переписку на этом устройстве? Друзья останутся.')) return;
        Store.chats = {};
        Store.friends.forEach((f) => { f.lastMessage = null; f.unread = 0; });
        Store.saveChats(); Store.saveFriends();
        UI.state.activeId = null;
        UI.renderSide(); UI.renderMain(); UI.updateTitle();
        UI.toast('Переписка очищена', 'info');
        break;
      }
      case 'settings-reset': {
        if (!global.confirm('Сбросить профиль? Будет создан новый ключ, а старые друзья не смогут вам писать.')) return;
        if (!global.confirm('Точно удалить профиль, ключи, друзей и переписку? Это необратимо.')) return;
        Net.stop();
        Store.reset();
        setTimeout(() => global.location.reload(), 120);
        break;
      }
      case 'settings-unblock': {
        Store.unblock(el.dataset.id);
        if (UI.state.modal) UI.state.modal.draft = UI.state.modal.draft || null;
        renderModal();
        break;
      }
      case 'friend-clear': {
        if (!global.confirm('Очистить переписку с этим другом на этом устройстве?')) return;
        Store.clearChat(el.dataset.id);
        UI.closeModal();
        UI.renderSide(); UI.renderMain();
        break;
      }
      case 'friend-remove': {
        if (!global.confirm('Удалить друга? Переписка на этом устройстве будет очищена.')) return;
        Store.removeFriend(el.dataset.id);
        Net.syncFriends(Store.friends.map((f) => f.id));
        if (UI.state.activeId === el.dataset.id) UI.state.activeId = null;
        UI.closeModal();
        UI.renderSide(); UI.renderMain();
        UI.toast('Друг удалён', 'info');
        break;
      }
      case 'friend-block': {
        if (!global.confirm('Заблокировать этого человека? Он больше не сможет вам писать.')) return;
        Store.block(el.dataset.id);
        Net.syncFriends(Store.friends.map((f) => f.id));
        if (UI.state.activeId === el.dataset.id) UI.state.activeId = null;
        UI.closeModal();
        UI.renderSide(); UI.renderMain();
        UI.toast('Пользователь заблокирован', 'info');
        break;
      }
      case 'group-catalog-form': {
        const draft = createDraft(modal);
        draft.catalog = !draft.catalog;
        el.classList.toggle('on', draft.catalog);
        el.setAttribute('aria-checked', String(draft.catalog));
        break;
      }
      case 'group-create': createGroup(); break;
      case 'catalog-refresh': UI.openCatalog(); break;
      case 'catalog-join': addCatalogItem(el.dataset.id); break;
      case 'open-group': UI.closeModal(); UI.openGroup(el.dataset.id); break;
      case 'members-add': membersAdd(el.dataset.id, el.dataset.member); break;
      case 'member-role': memberRole(el.dataset.id, el.dataset.member, el.dataset.role); break;
      case 'member-remove': memberRemove(el.dataset.id, el.dataset.member); break;
      case 'join-approve': joinApprove(el.dataset.id, el.dataset.request); break;
      case 'join-decline': joinDecline(el.dataset.id, el.dataset.request); break;
      case 'group-catalog-toggle': toggleGroupCatalog(el.dataset.id); break;
      case 'group-leave': leaveGroup(el.dataset.id); break;
      case 'group-delete': deleteGroup(el.dataset.id); break;
      case 'open-site': {
        if (global.nebula && global.nebula.openSite) global.nebula.openSite();
        else global.open('https://dimacultasov6-star.github.io/nebula/', '_blank');
        break;
      }
      default: break;
    }
  }

  async function pasteIntoAdd() {
    const input = UI.$('#add-code');
    if (!input) return;
    try {
      const text = await navigator.clipboard.readText();
      if (text) { input.value = text.trim().toUpperCase(); input.dispatchEvent(new Event('input')); }
    } catch (e) {
      input.focus();
      UI.toast('Вставьте код вручную: Ctrl+V', 'info');
    }
  }

  /* ── Палитра команд ────────────────────────────────────────── */

  function paletteItems(query) {
    const q = String(query || '').toLowerCase();
    const items = Store.friends.map((f) => ({
      kind: 'friend', id: f.id, name: f.name,
      sub: f.online ? 'в сети' : 'не в сети', avatar: f
    }));
    Store.groups.forEach((g) => {
      const count = (g.members || []).length;
      items.push({
        kind: 'group', id: g.id, name: g.name,
        sub: (g.type === 'channel' ? 'канал' : 'группа') + ' · ' + count + ' уч.',
        avatar: { name: g.name, avatar: g.avatar, color: g.color, id: g.id }
      });
    });
    items.push(
      { kind: 'action', action: 'open-create-group', name: 'Создать группу', sub: '', icon: I.users },
      { kind: 'action', action: 'open-create-channel', name: 'Создать канал', sub: '', icon: I.channel },
      { kind: 'action', action: 'open-catalog', name: 'Публичный каталог', sub: 'группы и каналы', icon: I.compass },
      { kind: 'action', action: 'open-add', name: 'Добавить друга', sub: 'Ctrl N', icon: I.plus },
      { kind: 'action', action: 'open-settings', name: 'Настройки', sub: '', icon: I.gear },
      { kind: 'action', action: 'copy-code', name: 'Скопировать мой код', sub: P.formatCode(UI.myCode()), icon: I.copy },
      { kind: 'action', action: 'show-qr', name: 'Показать мой QR', sub: '', icon: I.qr }
    );
    return items.filter((item) => !q || String(item.name || '').toLowerCase().includes(q));
  }

  function renderPalette() {
    let host = UI.$('#palette');
    const state = UI.state;
    if (!state.palette) { if (host) host.remove(); return; }
    if (!host) {
      host = document.createElement('div');
      host.id = 'palette';
      document.body.appendChild(host);
    }
    const items = paletteItems(state.palette.query);
    state.palette.index = Math.max(0, Math.min(items.length - 1, state.palette.index || 0));
    host.innerHTML =
      '<div class="nb-palette-layer" data-palette-layer="1"><div class="nb-palette">' +
        '<div class="nb-palette-input">' + I.search +
          '<input id="palette-input" type="text" placeholder="Куда перейти или что сделать…" value="' + esc(state.palette.query) + '" autocomplete="off">' +
          '<kbd>ESC</kbd></div>' +
        '<div class="nb-palette-list">' +
          (items.length ? items.map((item, index) =>
            '<button class="nb-palette-item' + (index === state.palette.index ? ' active' : '') + '" data-action="palette-run" data-index="' + index + '">' +
              (item.kind === 'friend' || item.kind === 'group' ? UI.avatarHtml(item.avatar, 26, item.kind === 'friend' ? !!item.avatar.online : null) : '<span style="color:var(--nb-muted)">' + item.icon + '</span>') +
              '<span>' + esc(item.name) + '</span><small>' + esc(item.sub || '') + '</small>' +
            '</button>').join('') :
            '<div class="nb-palette-empty">Ничего не найдено</div>') +
        '</div>' +
      '</div></div>';
    const input = UI.$('#palette-input');
    if (input) {
      input.addEventListener('input', () => {
        state.palette.query = input.value;
        state.palette.index = 0;
        renderPalette();
        const next = UI.$('#palette-input');
        if (next) { next.focus(); next.setSelectionRange(next.value.length, next.value.length); }
      });
      input.addEventListener('keydown', (e) => {
        const list = paletteItems(state.palette.query);
        if (e.key === 'ArrowDown') { e.preventDefault(); state.palette.index = (state.palette.index + 1) % Math.max(1, list.length); renderPalette(); const n = UI.$('#palette-input'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }
        else if (e.key === 'ArrowUp') { e.preventDefault(); state.palette.index = (state.palette.index - 1 + list.length) % Math.max(1, list.length); renderPalette(); const n = UI.$('#palette-input'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }
        else if (e.key === 'Enter') { e.preventDefault(); runPaletteItem(list[state.palette.index]); }
      });
      setTimeout(() => input.focus(), 40);
    }
    host.querySelectorAll('[data-palette-layer]').forEach((layer) => {
      layer.addEventListener('mousedown', (e) => { if (e.target === layer) UI.closePalette(); });
    });
  }

  function runPaletteItem(item) {
    if (!item) return;
    UI.closePalette();
    if (item.kind === 'friend') { UI.openChat(item.id, { focus: true }); return; }
    if (item.kind === 'group') { UI.openGroup(item.id); return; }
    if (item.action === 'copy-code') { UI.copyCode(); return; }
    if (item.action === 'show-qr') { UI.openModal({ type: 'qr' }); return; }
    if (item.action === 'open-add') { UI.openModal({ type: 'add' }); return; }
    if (item.action === 'open-catalog') { UI.openCatalog(); return; }
    if (item.action === 'open-create-group') { UI.openModal({ type: 'create', kind: 'group' }); return; }
    if (item.action === 'open-create-channel') { UI.openModal({ type: 'create', kind: 'channel' }); return; }
    if (item.action === 'open-settings') { UI.openModal({ type: 'settings' }); }
  }

  /* ── События ───────────────────────────────────────────────── */

  document.addEventListener('click', (e) => {
    const layer = e.target.closest('[data-modal-layer]');
    if (layer && e.target === layer) { UI.closeModal(); return; }
    const paletteLayer = e.target.closest('[data-palette-layer]');
    if (paletteLayer && e.target === paletteLayer) { UI.closePalette(); return; }
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;
    if (action === 'palette-run') {
      const items = paletteItems(UI.state.palette ? UI.state.palette.query : '');
      runPaletteItem(items[Number(el.dataset.index)]);
      return;
    }
    onAction(action, el);
    if (action === 'open-image' || action === 'download-file') return;
    if (action === 'show-qr' && UI.state.modal && UI.state.modal.type === 'qr') setTimeout(afterImageModal, 0);
    if (UI.state.modal && UI.state.modal.type === 'image') setTimeout(afterImageModal, 0);
  });

  global.NebulaViews = {
    renderOnboarding, renderModal, renderPalette, resizeImage, qrSvg, qrCodeText
  };
})(typeof window !== 'undefined' ? window : globalThis);
