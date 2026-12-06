'use strict';

/* ============================================================
   Nebula — сообщения, композер, действия в чате
   ============================================================ */

function loadMessages(id) {
  const seq = ++state.loadSeq;
  api('/conversations/' + id + '/messages')
    .then((res) => {
      if (seq !== state.loadSeq || state.view.id !== id) return;
      state.messages = res.messages || [];
      renderAttachPreview();
      renderMessages(true);
    })
    .catch((err) => toast(err.message, 'error'));
}

function introHtml(convo) {
  if (convo.type === 'channel') {
    return '<div class="channel-intro">' +
      '<div class="intro-badge">#</div>' +
      '<h1>Добро пожаловать в #' + esc(convo.channel.name) + '</h1>' +
      '<p>Это начало канала. Будьте вежливы и пишите по делу.</p>' +
      '</div>';
  }
  const peer = convo.peer;
  return '<div class="channel-intro dm-intro">' +
    avatarHtml(peer, 72, false) +
    '<h1>' + esc(peer.displayName) + '</h1>' +
    '<p>Личные сообщения. Только вы и ' + esc(peer.displayName) + '.</p>' +
    '</div>';
}

function messagesHtml() {
  const convo = getActive();
  if (!convo) return '';

  let html = introHtml(convo);

  if (!state.messages.length) {
    return html + '<div class="no-messages">Пока ни одного сообщения. Напишите первым.</div>';
  }

  let prev = null;
  for (const m of state.messages) {
    const date = new Date(m.createdAt);
    if (!prev || !sameDay(new Date(prev.createdAt), date)) {
      html += '<div class="date-divider"><span>' + esc(fmtDate(m.createdAt)) + '</span></div>';
      prev = null;
    }
    const grouped = !!prev &&
      prev.userId === m.userId &&
      date - new Date(prev.createdAt) < 5 * 60000 &&
      !m.attachment &&
      !prev.attachment;
    html += messageHtml(m, grouped);
    prev = m;
  }

  return html;
}

function messageHtml(m, grouped) {
  const author = m.author || userById(m.userId) || {
    displayName: 'Неизвестный', username: 'unknown', avatarColor: '#7c86f5'
  };
  const mine = m.userId === state.me.id;
  const jumbo = !m.attachment && isEmojiOnly(m.content) ? ' jumbo' : '';

  let attach = '';
  if (m.attachment) attach = attachmentHtml(m.attachment);

  let reactions = '';
  const entries = Object.entries(m.reactions || {});
  if (entries.length) {
    reactions = '<div class="reactions">' + entries.map(([emoji, ids]) => {
      const list = Array.isArray(ids) ? ids : [];
      const isMine = list.includes(state.me.id);
      const title = list.map((id) => (userById(id) || {}).displayName || '?').join(', ');
      return '<button class="reaction' + (isMine ? ' me' : '') + '" data-action="react-toggle" data-emoji="' + esc(emoji) + '" title="' + esc(title) + '">' +
        '<span>' + esc(emoji) + '</span><span class="reaction-count">' + list.length + '</span></button>';
    }).join('') + '</div>';
  }

  const quick = '<div class="quick-react">' +
    QUICK_REACTIONS.map((e) => '<button data-action="react-toggle" data-emoji="' + e + '" title="Реакция ' + e + '">' + e + '</button>').join('') +
    '</div>';

  const edited = m.editedAt ? '<span class="edited-flag">(изменено)</span>' : '';

  return '<div class="msg' + (grouped ? ' grouped' : '') + '" data-msg="' + m.id + '">' +
    (grouped ? '<span class="group-time">' + esc(fmtTime(m.createdAt)) + '</span>' : '') +
    (grouped ? '' : '<div class="msg-avatar">' + avatarHtml(author, 40, false) + '</div>') +
    '<div class="msg-main">' +
      (grouped ? '' :
        '<div class="msg-head"><span class="msg-author">' +
          esc(author.displayName) + '</span>' +
          '<span class="msg-time">' + esc(fmtTime(m.createdAt)) + '</span>' +
        '</div>') +
      (m.content ? '<div class="msg-text' + jumbo + '">' + formatMessage(m.content) + edited + '</div>' : edited) +
      attach + reactions +
    '</div>' +
    '<div class="msg-tools">' +
      '<button class="tool-btn" data-action="react-open" title="Добавить реакцию">' + ICONS.smile + '</button>' +
      (mine ? '<button class="tool-btn" data-action="edit" title="Редактировать">' + ICONS.edit + '</button>' +
        '<button class="tool-btn danger" data-action="delete" title="Удалить">' + ICONS.trash + '</button>' : '') +
    '</div>' +
    quick +
    '</div>';
}

function fmtClock(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0');
}

function voiceHtml(a) {
  const src = assetUrl(a.url);
  const duration = Number(a.duration) || 0;
  const bars = Array.from({ length: 24 }, (_, i) =>
    '<i style="--h:' + (24 + ((i * 37 + 11) % 62)) + '%"></i>').join('');
  return '<div class="voice-msg" data-voice data-duration="' + duration + '">' +
    '<button class="voice-play" data-action="voice-toggle" title="Воспроизвести">' + ICONS.play + '</button>' +
    '<span class="voice-wave">' + bars + '</span>' +
    '<span class="voice-time" data-voice-time>' + fmtClock(duration) + '</span>' +
    '<audio preload="metadata" src="' + esc(src) + '"></audio>' +
    '</div>';
}

function attachmentHtml(a) {
  const src = assetUrl(a.url);
  if (a.kind === 'voice') return voiceHtml(a);
  if (String(a.type || '').startsWith('image/')) {
    return '<a class="attach-img" href="' + esc(src) + '" target="_blank" rel="noreferrer">' +
      '<img src="' + esc(src) + '" alt="' + esc(a.name) + '" loading="lazy"></a>';
  }
  return '<a class="attach-file" href="' + esc(src) + '" target="_blank" rel="noreferrer" download="' + esc(a.name) + '">' +
    '<span class="attach-ico">' + ICONS.file + '</span>' +
    '<span class="attach-meta"><span class="attach-name">' + esc(a.name) + '</span>' +
    '<span class="attach-size">' + esc(fmtSize(a.size)) + '</span></span></a>';
}

function renderMessages(forceBottom) {
  const el = document.getElementById('messages');
  if (!el) return;
  const stick = forceBottom || (el.scrollHeight - el.scrollTop - el.clientHeight < 160);
  el.innerHTML = messagesHtml();
  if (stick) el.scrollTop = el.scrollHeight;
}

function upsertMessage(message, forceBottom) {
  if (!message || message.channelId !== state.view.id) return;
  const idx = state.messages.findIndex((m) => m.id === message.id);
  if (idx === -1) state.messages.push(message);
  else state.messages[idx] = message;
  state.messages.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  renderMessages(forceBottom);
}

function removeMessage(id) {
  const idx = state.messages.findIndex((m) => m.id === id);
  if (idx === -1) return;
  state.messages.splice(idx, 1);
  renderMessages();
}

/* ── Обработчики основной области ────────────────────────────── */

function bindMain() {
  els.main.addEventListener('click', onMainClick);
  els.main.addEventListener('input', onMainInput);
  els.main.addEventListener('keydown', onMainKeydown);
  els.main.addEventListener('paste', onMainPaste);
  els.main.addEventListener('change', onMainChange);

  for (const type of ['play', 'pause', 'timeupdate', 'ended']) {
    els.main.addEventListener(type, onVoiceMediaEvent, true);
  }

  els.main.addEventListener('dragover', (e) => {
    if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    showDropHint(true);
  });
  els.main.addEventListener('dragleave', (e) => {
    if (e.target === els.main) showDropHint(false);
  });
  els.main.addEventListener('drop', (e) => {
    if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
    e.preventDefault();
    showDropHint(false);
    if (!getActive()) {
      toast('Сначала откройте канал или диалог', 'error');
      return;
    }
    uploadFile(e.dataTransfer.files[0]);
  });
  document.addEventListener('dragover', (e) => {
    if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) e.preventDefault();
  });
  document.addEventListener('drop', (e) => {
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) e.preventDefault();
  });

  document.addEventListener('click', (e) => {
    const pop = document.getElementById('emoji-pop');
    if (!pop || pop.hidden) return;
    if (e.target.closest('#emoji-pop') || e.target.closest('[data-action="emoji"]')) return;
    pop.hidden = true;
  });
}

function showDropHint(show) {
  let el = document.getElementById('drop-hint');
  if (!show) {
    if (el) el.hidden = true;
    return;
  }
  if (!el) {
    el = document.createElement('div');
    el.id = 'drop-hint';
    el.className = 'drop-hint';
    el.innerHTML = '<div class="drop-card"><span class="drop-ico">' + ICONS.attach + '</span>' +
      '<b>Отпустите файл</b><span>Он прикрепится к сообщению</span></div>';
    document.body.appendChild(el);
  }
  el.hidden = false;
}

async function onMainClick(e) {
  const callBtn = e.target.closest('[data-action="call-start"]');
  if (callBtn && els.main.contains(callBtn)) {
    startCall(callBtn.dataset.user);
    return;
  }

  const userBtn = e.target.closest('[data-user]');
  if (userBtn && els.main.contains(userBtn)) {
    openDM(userBtn.dataset.user);
    return;
  }

  const btn = e.target.closest('[data-action]');
  if (!btn) return;

  const action = btn.dataset.action;

  if (action === 'toggle-nav') {
    document.body.classList.toggle('nav-open');
    return;
  }

  if (action === 'start-dm') {
    openDM(btn.dataset.user);
    return;
  }

  if (action === 'copy-invite') {
    copyText(inviteText());
    return;
  }

  if (action === 'create-server') {
    openCreateServer();
    return;
  }

  if (action === 'join-code') {
    openJoinServer();
    return;
  }

  if (action === 'join-guild') {
    joinOpenGuild(btn.dataset.guild);
    return;
  }

  if (action === 'voice') {
    startVoiceRecording();
    return;
  }

  if (action === 'voice-cancel') {
    finishVoiceRecording(false);
    return;
  }

  if (action === 'voice-send') {
    finishVoiceRecording(true);
    return;
  }

  if (action === 'voice-toggle') {
    toggleVoice(btn);
    return;
  }

  if (action === 'members') {
    state.showMembers = !state.showMembers;
    const wrap = els.main.querySelector('.chat-wrap');
    if (wrap) wrap.classList.toggle('hide-members', !state.showMembers);
    btn.classList.toggle('active', state.showMembers);
    return;
  }

  if (action === 'attach') {
    const fileInput = document.getElementById('file-input');
    if (fileInput) fileInput.click();
    return;
  }

  if (action === 'emoji') {
    const pop = document.getElementById('emoji-pop');
    if (pop) pop.hidden = !pop.hidden;
    return;
  }

  if (action === 'insert-emoji') {
    insertEmoji(btn.dataset.emoji);
    return;
  }

  if (action === 'send') {
    submitMessage();
    return;
  }

  if (action === 'remove-attach') {
    state.pendingAttachment = null;
    renderAttachPreview();
    return;
  }

  const msgEl = btn.closest('.msg');
  if (!msgEl) return;
  const msg = state.messages.find((m) => m.id === msgEl.dataset.msg);
  if (!msg) return;

  if (action === 'react-open') {
    msgEl.querySelector('.quick-react')?.classList.toggle('open');
    return;
  }

  if (action === 'react-toggle') {
    await toggleReaction(msg, btn.dataset.emoji);
    return;
  }

  if (action === 'edit') {
    startEdit(msg, msgEl);
    return;
  }

  if (action === 'delete') {
    if (!window.confirm('Удалить это сообщение?')) return;
    try {
      await api('/messages/' + msg.id, { method: 'DELETE' });
      removeMessage(msg.id);
    } catch (err) {
      toast(err.message, 'error');
    }
    return;
  }

  if (action === 'edit-cancel') {
    renderMessages();
    return;
  }

  if (action === 'edit-save') {
    const box = msgEl.querySelector('.edit-input');
    if (!box) return;
    const text = box.value.trim();
    if (!text) return toast('Сообщение не может быть пустым', 'error');
    try {
      const res = await api('/messages/' + msg.id, { method: 'PATCH', body: { content: text } });
      const idx = state.messages.findIndex((m) => m.id === msg.id);
      if (idx !== -1) state.messages[idx] = res.message;
      renderMessages();
    } catch (err) {
      toast(err.message, 'error');
    }
  }
}

function onMainInput(e) {
  if (e.target.id !== 'msg-input') return;
  state.drafts[state.view.id] = e.target.value;
  autoGrow(e.target);
  sendTyping();
}

function onMainKeydown(e) {
  if (e.target.id === 'msg-input') {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitMessage();
    }
    return;
  }
  if (e.target.classList.contains('edit-input')) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const msgEl = e.target.closest('.msg');
      msgEl?.querySelector('[data-action="edit-save"]')?.click();
    } else if (e.key === 'Escape') {
      renderMessages();
    }
  }
}

function onMainPaste(e) {
  if (e.target.id !== 'msg-input') return;
  const items = e.clipboardData && e.clipboardData.files;
  if (!items || !items.length) return;
  const file = Array.from(items).find((f) => f.type.startsWith('image/'));
  if (!file) return;
  e.preventDefault();
  uploadFile(file);
}

function onMainChange(e) {
  if (e.target.id !== 'file-input') return;
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (file) uploadFile(file);
}

/* ── Действия с сообщениями ──────────────────────────────────── */

async function toggleReaction(message, emoji) {
  if (!emoji) return;
  try {
    const res = await api('/messages/' + message.id + '/reactions', {
      method: 'POST',
      body: { emoji }
    });
    message.reactions = res.reactions;
    renderMessages();
  } catch (err) {
    toast(err.message, 'error');
  }
}

function startEdit(msg, msgEl) {
  let target = msgEl.querySelector('.msg-text');
  const wrap = document.createElement('div');
  wrap.className = 'edit-wrap';
  wrap.innerHTML = '<textarea class="edit-input" maxlength="4000"></textarea>' +
    '<div class="edit-actions">' +
      '<button class="btn small primary" data-action="edit-save">Сохранить</button>' +
      '<button class="btn small ghost" data-action="edit-cancel">Отмена</button>' +
    '</div>';
  const box = wrap.querySelector('.edit-input');
  box.value = msg.content;

  if (target) target.replaceWith(wrap);
  else msgEl.querySelector('.msg-main').appendChild(wrap);

  box.focus();
  box.selectionStart = box.selectionEnd = box.value.length;
  autoGrow(box);
}

/* ── Композер ────────────────────────────────────────────────── */

function autoGrow(el) {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 168) + 'px';
}

function insertEmoji(emoji) {
  const input = document.getElementById('msg-input');
  if (!input) return;
  const start = input.selectionStart == null ? input.value.length : input.selectionStart;
  const end = input.selectionEnd == null ? input.value.length : input.selectionEnd;
  input.value = input.value.slice(0, start) + emoji + input.value.slice(end);
  input.selectionStart = input.selectionEnd = start + emoji.length;
  state.drafts[state.view.id] = input.value;
  autoGrow(input);
  input.focus();
  const pop = document.getElementById('emoji-pop');
  if (pop) pop.hidden = true;
}

async function submitMessage() {
  const convo = getActive();
  if (!convo) return;
  const input = document.getElementById('msg-input');
  if (!input) return;

  const content = input.value.trim();
  const attachment = state.pendingAttachment;
  if (!content && !attachment) return;

  input.value = '';
  autoGrow(input);
  delete state.drafts[convo.id];
  state.pendingAttachment = null;
  renderAttachPreview();

  try {
    const res = await api('/conversations/' + convo.id + '/messages', {
      method: 'POST',
      body: { content, attachment }
    });
    upsertMessage(res.message, true);
  } catch (err) {
    toast(err.message, 'error');
    input.value = content;
    state.pendingAttachment = attachment;
    state.drafts[convo.id] = content;
    renderAttachPreview();
    autoGrow(input);
  }
}

async function uploadFile(file, meta) {
  if (!file) return;
  if (file.size > 25 * 1024 * 1024) {
    toast('Файл больше 25 МБ', 'error');
    return;
  }
  const fd = new FormData();
  fd.append('file', file);
  toast('Загружаем «' + file.name + '»…');
  try {
    const res = await api('/upload', { method: 'POST', body: fd });
    const attachment = res.attachment;
    if (meta && meta.kind) {
      attachment.kind = meta.kind;
      if (meta.duration !== undefined) attachment.duration = meta.duration;
    }
    state.pendingAttachment = attachment;
    renderAttachPreview();
  } catch (err) {
    toast(err.message, 'error');
  }
}

/* ── Голосовые сообщения ─────────────────────────────────────── */

function setRecordingUi(on) {
  const composer = document.querySelector('.composer');
  const recorder = document.getElementById('recorder');
  if (composer) composer.hidden = on;
  if (recorder) recorder.hidden = !on;
}

async function startVoiceRecording() {
  if (state.recording) return;
  if (!getActive()) return toast('Сначала откройте канал или диалог', 'error');
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
    return toast('Запись голоса недоступна на этом устройстве', 'error');
  }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    });
  } catch (err) {
    toast('Нет доступа к микрофону. Разрешите доступ в настройках Windows.', 'error');
    return;
  }

  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
  const mime = candidates.find((type) => {
    try { return MediaRecorder.isTypeSupported(type); } catch (e) { return false; }
  }) || '';
  let recorder;
  try {
    recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
  } catch (err) {
    stream.getTracks().forEach((track) => track.stop());
    return toast('Не удалось начать запись', 'error');
  }

  const rec = {
    recorder,
    stream,
    chunks: [],
    startedAt: Date.now(),
    timer: null,
    cancelled: false,
    send: false
  };
  state.recording = rec;

  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size) rec.chunks.push(e.data);
  };
  recorder.onstop = () => {
    clearInterval(rec.timer);
    stream.getTracks().forEach((track) => track.stop());
    if (state.recording === rec) state.recording = null;
    setRecordingUi(false);
    if (rec.cancelled || !rec.send) return;
    const duration = Math.min(600, Math.max(1, Math.round((Date.now() - rec.startedAt) / 1000)));
    const type = recorder.mimeType || mime || 'audio/webm';
    const blob = new Blob(rec.chunks, { type });
    if (!blob.size) return toast('Запись пустая — попробуйте ещё раз', 'error');
    sendVoiceBlob(blob, duration);
  };

  recorder.start();
  setRecordingUi(true);
  const tick = () => {
    if (!state.recording) return;
    const elapsed = (Date.now() - rec.startedAt) / 1000;
    const el = document.getElementById('rec-time');
    if (el) el.textContent = fmtClock(elapsed);
    const bar = document.getElementById('recorder');
    if (bar) bar.classList.toggle('warn', elapsed >= 540);
    if (elapsed >= 600) finishVoiceRecording(true);
  };
  tick();
  rec.timer = setInterval(tick, 250);
}

function finishVoiceRecording(send) {
  const rec = state.recording;
  if (!rec) return;
  rec.send = !!send;
  rec.cancelled = !send;
  try {
    if (rec.recorder.state !== 'inactive') rec.recorder.stop();
    else {
      clearInterval(rec.timer);
      rec.stream.getTracks().forEach((track) => track.stop());
      state.recording = null;
      setRecordingUi(false);
    }
  } catch (e) {
    state.recording = null;
    setRecordingUi(false);
  }
}

async function sendVoiceBlob(blob, duration) {
  const convo = getActive();
  if (!convo) return toast('Диалог закрыт — голосовое не отправлено', 'error');
  const mime = blob.type || 'audio/webm';
  const ext = /mp4|m4a/i.test(mime) ? 'm4a' : /ogg/i.test(mime) ? 'ogg' : 'webm';
  const file = new File([blob], 'voice-' + Date.now() + '.' + ext, { type: mime });
  const fd = new FormData();
  fd.append('file', file);
  toast('Отправляем голосовое…');
  let attachment;
  try {
    const up = await api('/upload', { method: 'POST', body: fd });
    attachment = up.attachment;
    attachment.kind = 'voice';
    attachment.duration = duration;
    const res = await api('/conversations/' + convo.id + '/messages', {
      method: 'POST',
      body: { content: '', attachment }
    });
    upsertMessage(res.message, true);
  } catch (err) {
    toast(err.message, 'error');
    if (attachment) {
      state.pendingAttachment = attachment;
      renderAttachPreview();
    }
  }
}

function toggleVoice(btn) {
  const box = btn.closest('.voice-msg');
  if (!box) return;
  const audio = box.querySelector('audio');
  if (!audio) return;
  if (!audio.paused) {
    audio.pause();
    return;
  }
  document.querySelectorAll('.voice-msg audio').forEach((other) => {
    if (other !== audio) other.pause();
  });
  const playing = audio.play();
  if (playing && typeof playing.catch === 'function') {
    playing.catch(() => toast('Не удалось воспроизвести запись', 'error'));
  }
}

function paintVoiceProgress(box, ratio) {
  const bars = box.querySelectorAll('.voice-wave i');
  const count = bars.length || 1;
  bars.forEach((bar, i) => {
    bar.classList.toggle('played', i / count < ratio);
  });
}

function onVoiceMediaEvent(e) {
  const audio = e.target;
  if (!audio || audio.tagName !== 'AUDIO') return;
  const box = audio.closest('.voice-msg');
  if (!box) return;
  const btn = box.querySelector('.voice-play');
  const time = box.querySelector('[data-voice-time]');
  const stored = Number(box.dataset.duration) || 0;

  if (e.type === 'play') {
    box.classList.add('playing');
    if (btn) btn.innerHTML = ICONS.pause;
  } else if (e.type === 'pause') {
    box.classList.remove('playing');
    if (btn) btn.innerHTML = ICONS.play;
  } else if (e.type === 'ended') {
    box.classList.remove('playing');
    if (btn) btn.innerHTML = ICONS.play;
    if (time) time.textContent = fmtClock(stored);
    paintVoiceProgress(box, 0);
    audio.currentTime = 0;
  } else if (e.type === 'timeupdate') {
    const total = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : stored;
    const ratio = total > 0 ? Math.min(1, audio.currentTime / total) : 0;
    paintVoiceProgress(box, ratio);
    if (time) time.textContent = fmtClock(audio.currentTime);
  }
}

function renderAttachPreview() {
  const el = document.getElementById('attach-preview');
  if (!el) return;
  const a = state.pendingAttachment;
  if (!a) {
    el.hidden = true;
    el.innerHTML = '';
    return;
  }
  el.hidden = false;
  const src = assetUrl(a.url);
  const thumb = a.kind === 'voice'
    ? '<span class="chip-ico voice-chip">' + ICONS.mic + '</span>'
    : String(a.type || '').startsWith('image/')
      ? '<img class="chip-thumb" src="' + esc(src) + '" alt="">'
      : '<span class="chip-ico">' + ICONS.file + '</span>';
  const name = a.kind === 'voice' ? 'Голосовое сообщение' : a.name;
  const size = a.kind === 'voice' ? fmtClock(a.duration) : fmtSize(a.size);
  el.innerHTML = '<div class="attach-chip">' + thumb +
    '<span class="chip-name">' + esc(name) + '</span>' +
    '<span class="chip-size">' + esc(size) + '</span>' +
    '<button class="chip-x" data-action="remove-attach" title="Убрать">' + ICONS.close + '</button>' +
    '</div>';
}

/* ── Личные сообщения ────────────────────────────────────────── */

async function openDM(userId) {
  if (!userId || userId === state.me.id) {
    toast('Это вы');
    return;
  }
  try {
    const res = await api('/dm', { method: 'POST', body: { userId } });
    addDm(res.dm);
    selectConversation('dm', res.dm.id);
  } catch (err) {
    toast(err.message, 'error');
  }
}
