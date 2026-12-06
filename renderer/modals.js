'use strict';

/* ============================================================
   Nebula — модальные окна: сервер, канал, настройки
   ============================================================ */

function openModal(innerHtml, wide) {
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.innerHTML = '<div class="modal' + (wide ? ' wide' : '') + '">' + innerHtml + '</div>';
  modalsEl.appendChild(overlay);

  const close = () => {
    overlay.remove();
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (e) => {
    if (e.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKey);

  overlay.addEventListener('mousedown', (e) => {
    if (e.target === overlay) close();
  });
  overlay.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) close();
  });

  return { overlay, modal: overlay.querySelector('.modal'), close };
}

function openCreateServer() {
  const initialColor = GUILD_PALETTE[state.guilds.length % GUILD_PALETTE.length];

  const { modal, close } = openModal(
    '<h2>Создать сервер</h2>' +
    '<p class="modal-sub">Сервер — это пространство для вашего круга. Каналы можно добавить потом.</p>' +
    '<form>' +
      '<div class="server-preview">' +
        '<span data-preview-badge>' + guildBadgeHtml({ name: 'Новый сервер', color: initialColor }, 48) + '</span>' +
        '<div><div class="preview-name" data-preview-name>Новый сервер</div>' +
        '<div class="preview-tag">Сервер</div></div>' +
      '</div>' +
      '<label class="field-label">Название сервера</label>' +
      '<input class="input" name="name" maxlength="40" placeholder="Например, «Друзья»" required>' +
      '<label class="field-label">Цвет</label>' +
      '<div class="color-grid">' +
        GUILD_PALETTE.map((c) => '<button type="button" class="color-swatch' + (c === initialColor ? ' selected' : '') + '" data-color="' + c + '" style="background:' + c + '" title="' + c + '"></button>').join('') +
      '</div>' +
      '<div class="modal-actions">' +
        '<button type="button" class="btn ghost" data-close>Отмена</button>' +
        '<button type="submit" class="btn primary">Создать сервер</button>' +
      '</div>' +
    '</form>',
    true
  );

  const nameInput = modal.querySelector('input[name="name"]');
  let color = initialColor;

  const refreshPreview = () => {
    const name = nameInput.value.trim() || 'Новый сервер';
    const badge = modal.querySelector('[data-preview-badge]');
    if (badge) badge.innerHTML = guildBadgeHtml({ name, color }, 48);
    const label = modal.querySelector('[data-preview-name]');
    if (label) label.textContent = name;
  };

  nameInput.addEventListener('input', refreshPreview);

  modal.querySelectorAll('.color-swatch').forEach((sw) => {
    sw.addEventListener('click', () => {
      modal.querySelectorAll('.color-swatch').forEach((s) => s.classList.remove('selected'));
      sw.classList.add('selected');
      color = sw.dataset.color;
      refreshPreview();
    });
  });

  const form = modal.querySelector('form');
  nameInput.focus();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = nameInput.value.trim();
    if (!name) return;
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      const res = await api('/guilds', { method: 'POST', body: { name, color } });
      addGuild(res.guild);
      close();
      renderRail();
      if (res.guild.channels[0]) selectConversation('channel', res.guild.channels[0].id);
      toast('Сервер «' + res.guild.name + '» создан', 'success');
    } catch (err) {
      toast(err.message, 'error');
      submit.disabled = false;
    }
  });
}

function openCreateChannel(guildId) {
  const guild = state.guilds.find((g) => g.id === guildId);
  if (!guild) return;

  const { modal, close } = openModal(
    '<h2>Создать канал</h2>' +
    '<p class="modal-sub">Новый текстовый канал на сервере «' + esc(guild.name) + '».</p>' +
    '<form>' +
      '<label class="field-label">Название канала</label>' +
      '<input class="input" name="name" maxlength="24" placeholder="например, флудилка" required>' +
      '<label class="field-label">Тема <span class="field-opt">(необязательно)</span></label>' +
      '<input class="input" name="topic" maxlength="120" placeholder="О чём этот канал?">' +
      '<div class="modal-actions">' +
        '<button type="button" class="btn ghost" data-close>Отмена</button>' +
        '<button type="submit" class="btn primary">Создать канал</button>' +
      '</div>' +
    '</form>'
  );

  const form = modal.querySelector('form');
  form.querySelector('input[name="name"]').focus();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = form.querySelector('input[name="name"]').value.trim();
    if (!name) return;
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      const res = await api('/guilds/' + guild.id + '/channels', {
        method: 'POST',
        body: { name, topic: form.querySelector('input[name="topic"]').value.trim() }
      });
      addChannel(res.channel);
      close();
      renderRail();
      renderSidebar();
      selectConversation('channel', res.channel.id);
      toast('Канал #' + res.channel.name + ' создан', 'success');
    } catch (err) {
      toast(err.message, 'error');
      submit.disabled = false;
    }
  });
}

function openSettings() {
  const me = state.me;

  const { modal, close } = openModal(
    '<h2>Настройки</h2>' +
    '<p class="modal-sub">Профиль, приглашение и подключение к серверу.</p>' +
    '<form>' +
      '<div class="settings-section">' +
        '<div class="settings-title">Профиль</div>' +
        '<div class="settings-preview">' +
          '<span class="preview-avatar" id="preview-avatar">' + avatarHtml(me, 60, false) + '</span>' +
          '<div><div class="preview-name">' + esc(me.displayName) + '</div>' +
          '<div class="preview-tag">@' + esc(me.username) + '</div></div>' +
        '</div>' +
        '<input type="file" id="avatar-file" accept="image/png,image/jpeg,image/webp,image/gif" hidden>' +
        '<div class="avatar-actions">' +
          '<button type="button" class="btn small ghost" data-action="upload-avatar">Загрузить фото</button>' +
          '<button type="button" class="btn small ghost" data-action="remove-avatar"' + (me.avatar ? '' : ' disabled') + '>Удалить</button>' +
          '<span class="settings-hint inline">PNG, JPEG, WebP или GIF до 5 МБ</span>' +
        '</div>' +
        '<label class="field-label">Отображаемое имя</label>' +
        '<input class="input" name="displayName" maxlength="32" value="' + esc(me.displayName) + '" required>' +
        '<label class="field-label">Цвет аватара</label>' +
        '<div class="color-grid">' +
          PALETTE.map((c) => '<button type="button" class="color-swatch' + (c.toLowerCase() === String(me.avatarColor).toLowerCase() ? ' selected' : '') + '" data-color="' + c + '" style="background:' + c + '" title="' + c + '"></button>').join('') +
        '</div>' +
      '</div>' +
      '<div class="settings-section">' +
        '<div class="settings-title">Приглашение</div>' +
        '<p class="settings-hint">Отправьте адрес другу — он подключится к этому серверу и зарегистрирует свой аккаунт.</p>' +
        '<div class="copy-row"><code data-invite-url>Получаем адрес…</code>' +
          '<button type="button" class="btn small ghost" data-action="copy-invite">' + ICONS.copy + ' Копировать</button></div>' +
        '<div class="invite-alts" data-invite-alts hidden></div>' +
        '<p class="settings-hint">Компьютеры должны быть в одной сети. Если Windows спросит про доступ — разрешите. Адреса выше подходят для локальной сети и VPN.</p>' +
      '</div>' +
      '<div class="settings-section">' +
        '<div class="settings-title">Подключение</div>' +
        '<div class="server-row"><span>Текущий сервер</span><b>' + esc(serverLabel()) + '</b></div>' +
        '<div class="server-row"><span>Аккаунт</span><b>@' + esc(me.username) + '</b>' +
          '<button type="button" class="link-btn" data-account-switch>Сменить</button></div>' +
      '</div>' +
      (state.bridgeReady
        ? '<div class="settings-section">' +
            '<div class="settings-title">Приложение</div>' +
            '<label class="switch-row"><input type="checkbox" name="notifications" ' + (state.prefs.notifications ? 'checked' : '') + '>' +
              '<span><b>Уведомления</b><small>Показывать системные уведомления о новых сообщениях и упоминаниях.</small></span></label>' +
            '<label class="switch-row"><input type="checkbox" name="closeToTray" ' + (state.prefs.closeToTray ? 'checked' : '') + '>' +
              '<span><b>Сворачивать в трей</b><small>Закрытие окна оставляет сервер работать в фоне.</small></span></label>' +
            '<label class="switch-row"><input type="checkbox" name="autoLaunch" ' + (state.autoLaunch ? 'checked' : '') + '>' +
              '<span><b>Запускать вместе с Windows</b><small>Nebula стартует свёрнутой и сразу принимает сообщения.</small></span></label>' +
            '<div class="app-hint"><button type="button" class="link-btn" data-action="show-app">Показать окно из трея</button>' +
              '<button type="button" class="link-btn" data-action="quit-app">Выйти из Nebula</button></div>' +
          '</div>'
        : '') +
      '<div class="settings-section">' +
        '<div class="settings-title">Безопасность</div>' +
        '<label class="field-label">Текущий пароль</label>' +
        '<input class="input" type="password" name="currentPassword" autocomplete="current-password" placeholder="••••••••">' +
        '<label class="field-label">Новый пароль</label>' +
        '<input class="input" type="password" name="newPassword" autocomplete="new-password" placeholder="Минимум 4 символа">' +
        '<button type="button" class="btn ghost password-btn" data-action="change-password">Сменить пароль</button>' +
        '<p class="settings-hint">После смены пароля все другие сеансы будут завершены, а этот останется активным.</p>' +
      '</div>' +
      '<div class="modal-actions">' +
        '<button type="button" class="btn ghost" data-close>Отмена</button>' +
        '<button type="submit" class="btn primary">Сохранить</button>' +
      '</div>' +
    '</form>',
    true
  );

  let color = me.avatarColor;
  let avatar = me.avatar || null;
  let displayName = me.displayName;

  const refreshPreview = () => {
    const nameEl = modal.querySelector('.preview-name');
    if (nameEl) nameEl.textContent = displayName;
    const preview = document.getElementById('preview-avatar');
    if (preview) preview.innerHTML = avatarHtml({ ...me, displayName, avatarColor: color, avatar }, 60, false);
  };

  const syncMe = (user) => {
    if (!user) return;
    state.me = user;
    const idx = state.users.findIndex((u) => u.id === user.id);
    if (idx !== -1) state.users[idx] = user;
    color = user.avatarColor;
    avatar = user.avatar || null;
    displayName = user.displayName;
    refreshPreview();
    renderSidebar();
    renderMembers();
    renderMessages();
  };

  modal.querySelectorAll('.color-swatch').forEach((sw) => {
    sw.addEventListener('click', () => {
      modal.querySelectorAll('.color-swatch').forEach((s) => s.classList.remove('selected'));
      sw.classList.add('selected');
      color = sw.dataset.color;
      refreshPreview();
    });
  });

  const nameInput = modal.querySelector('input[name="displayName"]');
  nameInput.addEventListener('input', () => {
    displayName = nameInput.value || me.displayName;
    refreshPreview();
  });

  const avatarFile = modal.querySelector('#avatar-file');
  const removeAvatar = modal.querySelector('[data-action="remove-avatar"]');
  modal.querySelector('[data-action="upload-avatar"]')?.addEventListener('click', () => avatarFile.click());

  avatarFile.addEventListener('change', async () => {
    const file = avatarFile.files && avatarFile.files[0];
    avatarFile.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return toast('Фото больше 5 МБ', 'error');
    const fd = new FormData();
    fd.append('avatar', file);
    try {
      const res = await api('/me/avatar', { method: 'POST', body: fd });
      syncMe(res.user);
      removeAvatar.disabled = false;
      toast('Аватар обновлён', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  removeAvatar.addEventListener('click', async () => {
    if (!state.me.avatar) return;
    removeAvatar.disabled = true;
    try {
      const res = await api('/me/avatar', { method: 'DELETE' });
      syncMe(res.user);
      removeAvatar.disabled = true;
      toast('Аватар удалён', 'info');
    } catch (err) {
      removeAvatar.disabled = false;
      toast(err.message, 'error');
    }
  });

  modal.querySelector('[data-action="copy-invite"]')?.addEventListener('click', () => copyText(inviteText()));

  modal.querySelector('[data-account-switch]')?.addEventListener('click', () => {
    if (!window.confirm('Выйти из аккаунта, чтобы сменить пользователя или сервер?')) return;
    localStorage.removeItem('nebula_token');
    location.reload();
  });

  modal.querySelector('[data-action="show-app"]')?.addEventListener('click', () => {
    if (window.nebula) window.nebula.show();
  });

  modal.querySelector('[data-action="quit-app"]')?.addEventListener('click', () => {
    if (!window.nebula) return;
    if (!window.confirm('Завершить Nebula? Сервер перестанет быть доступен друзьям.')) return;
    window.nebula.quit();
  });

  modal.querySelector('[data-action="change-password"]')?.addEventListener('click', async (e) => {
    const current = modal.querySelector('input[name="currentPassword"]').value;
    const next = modal.querySelector('input[name="newPassword"]').value;
    if (!current) return toast('Введите текущий пароль', 'error');
    if (next.length < 4) return toast('Новый пароль должен быть не короче 4 символов', 'error');
    e.target.disabled = true;
    try {
      const res = await api('/me/password', {
        method: 'POST',
        body: { currentPassword: current, newPassword: next }
      });
      state.token = res.token;
      localStorage.setItem('nebula_token', res.token);
      modal.querySelector('input[name="currentPassword"]').value = '';
      modal.querySelector('input[name="newPassword"]').value = '';
      toast('Пароль изменён. Другие сеансы завершены.', 'success');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      e.target.disabled = false;
    }
  });

  const form = modal.querySelector('form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const displayName = nameInput.value.trim();
    if (!displayName) return;
    try {
      const res = await api('/me', { method: 'PATCH', body: { displayName, avatarColor: color } });
      state.me = res.user;
      const idx = state.users.findIndex((u) => u.id === res.user.id);
      if (idx !== -1) state.users[idx] = res.user;

      if (state.bridgeReady && window.nebula) {
        const notifications = !!form.querySelector('input[name="notifications"]')?.checked;
        const closeToTray = !!form.querySelector('input[name="closeToTray"]')?.checked;
        const autoLaunch = !!form.querySelector('input[name="autoLaunch"]')?.checked;
        try {
          const saved = await window.nebula.setPrefs({ notifications, closeToTray });
          if (saved) state.prefs = { ...state.prefs, ...saved };
          state.autoLaunch = !!(await window.nebula.setAutoLaunch(autoLaunch));
        } catch (e) { /* ignore */ }
      }

      close();
      renderSidebar();
      renderMembers();
      renderMain();
      updateInviteUi();
      toast('Настройки сохранены', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  updateInviteUi();
}

function openJoinServer(prefillCode) {
  const initial = String(prefillCode || '').replace(/[^a-z0-9]/gi, '').toUpperCase();
  const { modal, close } = openModal(
    '<h2>Присоединиться к серверу</h2>' +
    '<p class="modal-sub">Введите код приглашения или вставьте ссылку <code>nebula://…</code>. Код выдаёт владелец или администратор сервера.</p>' +
    '<form>' +
      '<label class="field-label">Код приглашения</label>' +
      '<input class="input code-input" name="code" maxlength="120" autocomplete="off" spellcheck="false" placeholder="A1B2C3D4" value="' + esc(initial) + '" required>' +
      '<p class="settings-hint">Регистр не важен. Если вам прислали ссылку целиком — просто вставьте её в это поле.</p>' +
      '<div class="modal-actions">' +
        '<button type="button" class="btn ghost" data-close>Отмена</button>' +
        '<button type="submit" class="btn primary">Присоединиться</button>' +
      '</div>' +
    '</form>'
  );

  const input = modal.querySelector('input[name="code"]');
  const form = modal.querySelector('form');
  input.focus();
  if (initial) input.select();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    let value = input.value.trim();
    const fromLink = value.match(/[?&]code=([a-z0-9]+)/i);
    if (fromLink) value = fromLink[1];
    const code = value.replace(/[^a-z0-9]/gi, '').toUpperCase();
    if (!code) return toast('Введите код приглашения', 'error');
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      const res = await api('/invites/' + encodeURIComponent(code) + '/join', { method: 'POST' });
      const known = guildById(res.guild.id);
      if (known) Object.assign(known, res.guild);
      else addGuild(res.guild);
      close();
      renderRail();
      renderSidebar();
      const target = res.guild.channels && res.guild.channels[0];
      if (target) selectConversation('channel', target.id);
      else renderMain();
      toast('Вы присоединились к «' + res.guild.name + '»', 'success');
    } catch (err) {
      toast(err.message, 'error');
      submit.disabled = false;
    }
  });
}

function guildMemberRowsHtml(guild) {
  const me = state.me;
  const admin = isGuildAdmin(guild, me.id);
  const owner = isGuildOwner(guild, me.id);
  const ids = (guild.members || []).slice();
  ids.sort((a, b) => {
    const rank = (id) => (guild.ownerId === id ? 0 : (guild.admins || []).includes(id) ? 1 : 2);
    return rank(a) - rank(b) || String((userById(a) || {}).displayName || '').localeCompare(String((userById(b) || {}).displayName || ''));
  });

  return ids.map((id) => {
    const user = userById(id) || { id, displayName: 'Неизвестный', username: '', avatarColor: '#7c86f5' };
    const role = roleOf(guild, id);
    const roleLabel = role === 'owner' ? 'Владелец' : role === 'admin' ? 'Администратор' : 'Участник';
    let actions = '';
    if (owner && id !== guild.ownerId) {
      actions += role === 'admin'
        ? '<button type="button" class="btn small ghost" data-member-action="demote" data-user="' + id + '">Снять права</button>'
        : '<button type="button" class="btn small ghost" data-member-action="promote" data-user="' + id + '">Сделать админом</button>';
    }
    const canKick = id !== guild.ownerId && id !== me.id &&
      (owner || (admin && role === 'member'));
    if (canKick) {
      actions += '<button type="button" class="btn small danger" data-member-action="kick" data-user="' + id + '">Исключить</button>';
    }
    return '<div class="guild-member-row">' +
      avatarHtml(user, 32, true) +
      '<span class="guild-member-meta"><span class="guild-member-name">' + esc(user.displayName) +
        (id === me.id ? '<span class="you"> (вы)</span>' : '') + '</span>' +
        '<span class="guild-member-role role-' + role + '">' + roleLabel + '</span></span>' +
      '<span class="guild-member-actions">' + actions + '</span>' +
      '</div>';
  }).join('') || '<div class="side-empty">На сервере пока только вы.</div>';
}

function openGuildSettings(guildId) {
  const guild = guildById(guildId);
  if (!guild) return;
  const admin = isGuildAdmin(guild, state.me.id);
  const owner = isGuildOwner(guild, state.me.id);
  const color = guildColor(guild);

  const { modal, close } = openModal(
    '<h2>Настройки сервера</h2>' +
    '<p class="modal-sub">«' + esc(guild.name) + '» · ' + (guild.members || []).length + ' участн. ' +
      (guild.inviteOnly ? '· закрытый' : '· открытый') + '</p>' +
    '<form>' +
      '<div class="settings-section">' +
        '<div class="settings-title">Основное</div>' +
        '<label class="field-label">Название сервера</label>' +
        '<input class="input" name="guildName" maxlength="40" value="' + esc(guild.name) + '"' + (admin ? '' : ' disabled') + '>' +
        '<label class="field-label">Цвет</label>' +
        '<div class="color-grid">' +
          GUILD_PALETTE.map((c) => '<button type="button" class="color-swatch' + (c.toLowerCase() === color.toLowerCase() ? ' selected' : '') + '" data-color="' + c + '" style="background:' + c + '"' + (admin ? '' : ' disabled') + '></button>').join('') +
        '</div>' +
        '<label class="switch-row' + (admin ? '' : ' disabled') + '">' +
          '<input type="checkbox" name="inviteOnly" ' + (guild.inviteOnly ? 'checked' : '') + (admin ? '' : ' disabled') + '>' +
          '<span><b>Закрытый сервер</b><small>Присоединиться можно только по коду приглашения. Если выключить — сервер появится в списке открытых на этом хосте.</small></span>' +
        '</label>' +
      '</div>' +
      '<div class="settings-section">' +
        '<div class="settings-title">Приглашение</div>' +
        '<div class="copy-row"><code data-guild-code>' + esc(guild.inviteCode || '—') + '</code>' +
          '<button type="button" class="btn small ghost" data-action="copy-code">' + ICONS.copy + ' Код</button>' +
          (admin ? '<button type="button" class="btn small ghost" data-action="rotate-code" title="Создать новый код">Новый</button>' : '') +
        '</div>' +
        '<div class="invite-actions">' +
          '<button type="button" class="btn small ghost" data-action="copy-invite-message">Скопировать приглашение</button>' +
          '<button type="button" class="btn small ghost" data-action="show-qr">' + ICONS.qr + ' QR-код</button>' +
        '</div>' +
        '<div class="qr-box" data-qr-box hidden></div>' +
        '<p class="settings-hint">Отправьте другу адрес сервера и код. Или покажите QR-код — в нём зашита ссылка <code>nebula://</code> с адресом и кодом.</p>' +
      '</div>' +
      '<div class="settings-section">' +
        '<div class="settings-title">Участники и роли</div>' +
        '<div class="guild-members" data-guild-members>' + guildMemberRowsHtml(guild) + '</div>' +
        (owner ? '<p class="settings-hint">Вы владелец: можете назначать администраторов и исключать участников. Администраторы тоже могут исключать обычных участников.</p>' :
          admin ? '<p class="settings-hint">Вы администратор: можете исключать обычных участников и управлять каналами.</p>' : '') +
      '</div>' +
      '<div class="settings-section danger-section">' +
        '<div class="settings-title">Опасная зона</div>' +
        (owner
          ? '<button type="button" class="btn danger" data-action="delete-guild">Удалить сервер</button>' +
            '<p class="settings-hint">Удаляет сервер, все его каналы и сообщения. Это действие необратимо.</p>'
          : '<button type="button" class="btn danger" data-action="leave-guild">Покинуть сервер</button>' +
            '<p class="settings-hint">Вы перестанете видеть каналы и сообщения этого сервера.</p>') +
      '</div>' +
      '<div class="modal-actions">' +
        '<button type="button" class="btn ghost" data-close>' + (admin ? 'Отмена' : 'Закрыть') + '</button>' +
        (admin ? '<button type="submit" class="btn primary">Сохранить</button>' : '') +
      '</div>' +
    '</form>',
    true
  );

  let nextColor = color;
  modal.querySelectorAll('.color-swatch').forEach((sw) => {
    sw.addEventListener('click', () => {
      if (!admin) return;
      modal.querySelectorAll('.color-swatch').forEach((s) => s.classList.remove('selected'));
      sw.classList.add('selected');
      nextColor = sw.dataset.color;
    });
  });

  const codeEl = modal.querySelector('[data-guild-code]');
  const setGuild = (next) => {
    const known = guildById(next.id);
    if (known) Object.assign(known, next);
    if (codeEl) codeEl.textContent = next.inviteCode || '—';
    const membersEl = modal.querySelector('[data-guild-members]');
    if (membersEl) membersEl.innerHTML = guildMemberRowsHtml(known || next);
    renderRail();
    renderSidebar();
  };

  const currentCode = () => {
    const known = guildById(guild.id);
    return (known && known.inviteCode) || guild.inviteCode || '';
  };

  modal.querySelector('[data-action="copy-code"]')?.addEventListener('click', () => copyText(currentCode()));
  modal.querySelector('[data-action="copy-invite-message"]')?.addEventListener('click', () => {
    copyText(inviteMessage(guildById(guild.id) || guild));
  });
  modal.querySelector('[data-action="show-qr"]')?.addEventListener('click', async () => {
    const box = modal.querySelector('[data-qr-box]');
    if (!box) return;
    if (!box.hidden) {
      box.hidden = true;
      box.innerHTML = '';
      return;
    }
    if (!window.nebula || typeof window.nebula.qr !== 'function') {
      return toast('QR-код доступен в приложении Nebula', 'error');
    }
    const link = inviteLink(currentCode());
    if (!link) return toast('Адрес сервера пока недоступен', 'error');
    box.hidden = false;
    box.innerHTML = '<div class="qr-loading">Готовим QR-код…</div>';
    const dataUrl = await window.nebula.qr(link);
    if (!dataUrl) {
      box.innerHTML = '<div class="qr-loading">Не удалось создать QR-код</div>';
      return;
    }
    box.innerHTML = '<img class="qr-img" src="' + dataUrl + '" alt="QR-код приглашения">' +
      '<code class="qr-link">' + esc(link) + '</code>';
  });

  modal.querySelector('[data-action="rotate-code"]')?.addEventListener('click', async () => {
    if (!window.confirm('Создать новый код? Старый перестанет работать.')) return;
    try {
      const res = await api('/guilds/' + guild.id + '/invite/rotate', { method: 'POST' });
      setGuild(res.guild);
      toast('Новый код приглашения создан', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  modal.addEventListener('click', async (e) => {
    const memberBtn = e.target.closest('[data-member-action]');
    if (memberBtn) {
      e.preventDefault();
      const action = memberBtn.dataset.memberAction;
      const userId = memberBtn.dataset.user;
      const user = userById(userId);
      const label = user ? user.displayName : 'участника';
      try {
        let res;
        if (action === 'kick') {
          if (!window.confirm('Исключить ' + label + ' с сервера?')) return;
          await api('/guilds/' + guild.id + '/members/' + userId, { method: 'DELETE' });
          const g = guildById(guild.id);
          if (g) {
            g.members = (g.members || []).filter((id) => id !== userId);
            g.admins = (g.admins || []).filter((id) => id !== userId);
          }
          setGuild(g || guild);
          toast(label + ' исключён', 'success');
        } else {
          res = await api('/guilds/' + guild.id + '/members/' + userId, {
            method: 'PATCH',
            body: { admin: action === 'promote' }
          });
          setGuild(res.guild);
          toast(action === 'promote' ? 'Права администратора выданы' : 'Права администратора сняты', 'success');
        }
      } catch (err) {
        toast(err.message, 'error');
      }
      return;
    }

    const action = e.target.closest('[data-action]')?.dataset.action;
    if (action === 'leave-guild') {
      if (!window.confirm('Покинуть сервер «' + guild.name + '»?')) return;
      try {
        await api('/guilds/' + guild.id + '/leave', { method: 'POST' });
        state.guilds = state.guilds.filter((g) => g.id !== guild.id);
        close();
        state.view = { type: 'dm', id: null };
        renderRail();
        renderSidebar();
        renderMain();
        toast('Вы покинули сервер', 'info');
      } catch (err) {
        toast(err.message, 'error');
      }
    } else if (action === 'delete-guild') {
      if (!window.confirm('Удалить сервер «' + guild.name + '» вместе со всеми сообщениями? Это необратимо.')) return;
      try {
        await api('/guilds/' + guild.id, { method: 'DELETE' });
        state.guilds = state.guilds.filter((g) => g.id !== guild.id);
        close();
        state.view = { type: 'dm', id: null };
        renderRail();
        renderSidebar();
        renderMain();
        toast('Сервер удалён', 'info');
      } catch (err) {
        toast(err.message, 'error');
      }
    }
  });

  const form = modal.querySelector('form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!admin) return;
    const name = form.querySelector('input[name="guildName"]').value.trim();
    if (!name) return toast('Введите название сервера', 'error');
    try {
      const res = await api('/guilds/' + guild.id, {
        method: 'PATCH',
        body: {
          name,
          color: nextColor,
          inviteOnly: !!form.querySelector('input[name="inviteOnly"]').checked
        }
      });
      setGuild(res.guild);
      close();
      renderRail();
      renderSidebar();
      renderMain();
      toast('Настройки сервера сохранены', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  });
}

function openQuickSwitcher() {
  if (!state.started) return;
  const items = [];
  for (const guild of state.guilds) {
    for (const channel of guild.channels) {
      items.push({ type: 'channel', id: channel.id, label: '#' + channel.name, sub: guild.name, color: guildColor(guild) });
    }
  }
  for (const dm of state.dms) {
    const peer = dmPeer(dm);
    items.push({ type: 'dm', id: dm.id, label: peer.displayName, sub: 'Личные сообщения', color: peer.avatarColor || '#7c86f5' });
  }

  const { modal, close } = openModal(
    '<h2>Быстрый переход</h2>' +
    '<p class="modal-sub">Начните вводить название канала или имя собеседника.</p>' +
    '<input class="input quick-input" placeholder="Канал или человек…" autocomplete="off">' +
    '<div class="quick-list" data-quick-list></div>',
    true
  );

  const input = modal.querySelector('.quick-input');
  const listEl = modal.querySelector('[data-quick-list]');
  let filtered = items.slice();
  let index = 0;

  const render = () => {
    const query = input.value.trim().toLowerCase();
    filtered = items.filter((item) =>
      !query || item.label.toLowerCase().includes(query) || item.sub.toLowerCase().includes(query));
    if (index >= filtered.length) index = Math.max(0, filtered.length - 1);
    if (!filtered.length) {
      listEl.innerHTML = '<div class="quick-empty">Ничего не нашлось</div>';
      return;
    }
    listEl.innerHTML = filtered.map((item, i) =>
      '<button type="button" class="quick-item' + (i === index ? ' selected' : '') + '" data-quick="' + i + '">' +
        '<span class="quick-dot" style="background:' + esc(item.color) + '"></span>' +
        '<span class="quick-meta"><span class="quick-label">' + esc(item.label) + '</span>' +
        '<span class="quick-sub">' + esc(item.sub) + '</span></span>' +
      '</button>').join('');
    const selected = listEl.querySelector('.quick-item.selected');
    if (selected) selected.scrollIntoView({ block: 'nearest' });
  };

  const choose = (item) => {
    if (!item) return;
    close();
    selectConversation(item.type, item.id);
  };

  input.addEventListener('input', () => { index = 0; render(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      index = Math.min(index + 1, filtered.length - 1);
      render();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      index = Math.max(index - 1, 0);
      render();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(filtered[index]);
    }
  });
  listEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-quick]');
    if (btn) choose(filtered[Number(btn.dataset.quick)]);
  });

  render();
  input.focus();
}

// Стартуем после загрузки всех модулей
boot();
