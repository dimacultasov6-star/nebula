'use strict';

/* ============================================================
   Nebula 2.0 — переписка, вложения, голосовые
   ============================================================ */

(function (global) {
  const UI = global.NebulaUI;
  const P = global.NebulaProtocol;
  const Store = global.NebulaStore;
  const Net = global.NebulaNet;
  const esc = UI.esc;
  const I = UI.ICONS;

  const MAX_FILE = 1.2 * 1024 * 1024;
  const CHUNK = 16000;
  const MAX_VOICE = 120;

  const transfers = new Map();
  const attachments = new Map();
  const audioCache = new Map();
  let recorder = null;
  let recordTimer = null;
  let recordStart = 0;
  let recordChunks = [];
  let recordStream = null;
  let discardRecord = false;
  let currentlyPlaying = null;

  function friend() { return UI.activeFriend(); }
  function activeGroup() { return UI.activeGroup ? UI.activeGroup() : null; }

  function groupKey(group, version) {
    const raw = global.NebulaGroups.keyFor(group, version);
    if (!raw) throw new Error('Нет ключа группы');
    return P.importGroupKey(raw);
  }

  async function fanout(group, envelope, msgId) {
    const targets = (group.members || []).filter((m) => m.id !== Store.identity.id && m.id !== envelope.from);
    await Promise.allSettled(targets.map((member) =>
      Net.sendMessage(member.id, envelope, { gid: group.id, msgId: msgId })
    ));
  }

  function canPost(group) {
    return !!group && (group.type !== 'channel' || global.NebulaGroups.isAdmin(group));
  }

  function links(text) {
    return esc(text).replace(/(https?:\/\/[^\s<]+)/g, (url) => {
      const clean = url.replace(/[.,;:!?)]+$/, '');
      const tail = url.slice(clean.length);
      return '<a href="' + clean + '" target="_blank" rel="noopener noreferrer">' + clean + '</a>' + tail;
    });
  }

  function tick(status) {
    if (status === 'sending') return '<span class="nb-tick sending" title="Отправляется">' + I.clock + '</span>';
    if (status === 'sent') return '<span class="nb-tick" title="Отправлено">' + I.check + '</span>';
    if (status === 'delivered') return '<span class="nb-tick" title="Доставлено">' + I.checkDouble + '</span>';
    if (status === 'read') return '<span class="nb-tick read" title="Прочитано">' + I.checkDouble + '</span>';
    if (status === 'failed') return '<span class="nb-msg-failed" data-action="retry-message" title="Повторить">Не отправлено</span>';
    return '';
  }

  function bubble(m, f) {
    if (m.kind === 'image') {
      return '<div class="nb-bubble media"><img class="nb-image" data-att="' + esc(m.attachmentId || m.id) + '" data-action="open-image" data-id="' + esc(m.attachmentId || m.id) + '" alt="Изображение"></div>';
    }
    if (m.kind === 'file') {
      const meta = m.meta || {};
      return '<div class="nb-bubble media"><div class="nb-file">' +
        '<span class="nb-file-icon">' + I.file + '</span>' +
        '<span class="nb-file-meta"><b>' + esc(meta.name || 'Файл') + '</b><small>' + esc(UI.formatBytes(meta.size)) + '</small></span>' +
        '<button class="nb-file-dl" data-action="download-file" data-id="' + esc(m.attachmentId || m.id) + '" title="Скачать">' + I.download + '</button>' +
      '</div></div>';
    }
    if (m.kind === 'voice') {
      const meta = m.meta || {};
      const bars = Array.from({ length: 18 }, (_, i) => {
        const h = 6 + ((i * 37) % 17);
        return '<i style="height:' + h + 'px"></i>';
      }).join('');
      return '<div class="nb-bubble media"><div class="nb-voice">' +
        '<button class="nb-voice-play" data-action="play-voice" data-id="' + esc(m.attachmentId || m.id) + '" title="Воспроизвести">' + I.play + '</button>' +
        '<span class="nb-voice-bars">' + bars + '</span>' +
        '<span class="nb-voice-time" data-voice-time="' + esc(m.attachmentId || m.id) + '">' + esc(UI.formatDuration(meta.duration)) + '</span>' +
      '</div></div>';
    }
    if (m.kind === 'call') {
      return '<div class="nb-bubble"><span style="opacity:.8">' + I.phone + '</span> ' + esc(m.text || 'Звонок') + '</div>';
    }
    return '<div class="nb-bubble">' + links(m.text || '') + '</div>';
  }

  function renderMessages() {
    const list = UI.$('#messages');
    const f = friend();
    const group = activeGroup();
    if (!list || (!f && !group)) return;
    const messages = group ? Store.groupMessages(group.id) : Store.messages(f.id);
    const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 160;
    let html = '';
    let lastDay = '';
    let prev = null;

    if (!messages.length) {
      if (group) {
        const isChannel = group.type === 'channel';
        list.innerHTML = '<div class="nb-chat-empty">' +
          '<span class="nb-group-mark">' + (isChannel ? I.channel : I.users) + '</span>' +
          '<b>' + esc(group.name) + '</b><p>' +
          (isChannel
            ? (global.NebulaGroups.isAdmin(group) ? 'Опубликуйте первое сообщение — подписчики увидят его и получат уведомление.' : 'В канале пока нет публикаций. Здесь пишут только владелец и администраторы.')
            : 'Начните переписку. Сообщения шифруются групповым ключом и доступны только участникам.') +
          '</p></div>';
      } else {
        list.innerHTML = '<div class="nb-chat-empty">' + UI.avatarHtml(f, 62, !!f.online) +
          '<b>' + esc(f.name) + '</b><p>Начните личную переписку. Сообщения шифруются на этом устройстве и расшифровываются только у вас и у ' + esc(f.name) + '.</p></div>';
      }
      renderTyping(f);
      return;
    }

    messages.forEach((m) => {
      const day = new Date(m.at || Date.now()).toDateString();
      if (day !== lastDay) {
        html += '<div class="nb-day">' + esc(UI.dayLabel(m.at)) + '</div>';
        lastDay = day;
        prev = null;
      }
      const out = m.dir === 'out';
      const author = out
        ? (Store.profile || { name: 'Я' })
        : (group ? (global.NebulaGroups.memberById(group, m.from) || { id: m.from, name: 'Участник', color: UI.colorFor(m.from) }) : f);
      const grouped = prev && prev.dir === m.dir && prev.from === m.from && (m.at - prev.at < 5 * 60 * 1000);
      const showAuthor = !out && (group ? !grouped : !grouped);
      html += '<div class="nb-msg ' + (out ? 'out' : 'in') + (grouped ? ' grouped' : '') + (group ? ' nb-msg-group' : '') + '" data-mid="' + esc(m.id) + '">' +
        '<div class="nb-msg-avatar">' + UI.avatarHtml(author, 30, null) + '</div>' +
        '<div class="nb-msg-body">' +
          (showAuthor ? '<div class="nb-msg-author">' + esc(author.name || 'Участник') + '</div>' : '') +
          bubble(m, f) +
          '<div class="nb-msg-foot"><span>' + esc(UI.timeShort(m.at)) + '</span>' + (out ? tick(m.status) : '') + '</div>' +
        '</div>' +
      '</div>';
      prev = m;
    });

    list.innerHTML = html;
    hydrateImages(list);
    renderTyping(f);
    if (nearBottom) list.scrollTop = list.scrollHeight;
  }

  function hydrateImages(root) {
    (root || document).querySelectorAll('img[data-att]').forEach((img) => {
      if (img.dataset.loaded) return;
      img.dataset.loaded = '1';
      urlFor(img.dataset.att).then((url) => {
        if (url) img.src = url;
        else img.alt = 'Вложение недоступно';
      }).catch(() => { img.alt = 'Вложение недоступно'; });
    });
  }

  function renderTyping(f) {
    const line = UI.$('#typing-line');
    if (!line) return;
    const until = f && UI.state.typing[f.id];
    line.textContent = until && until > Date.now() ? f.name + ' печатает…' : '';
  }

  async function keyFor(f) {
    return P.sharedKey(Store.identity, f.id, f.pub);
  }

  async function sendText() {
    const f = friend();
    const group = activeGroup();
    const input = UI.$('#composer-input');
    if ((!f && !group) || !input) return;
    if (group && !canPost(group)) { UI.toast('В канале пишут только владелец и администраторы', 'info'); return; }
    const text = input.value.trim();
    if (!text) return;
    const at = Date.now();
    const id = UI.uid('m_');
    const draftKey = group ? 'g:' + group.id : 'f:' + f.id;
    const message = {
      id, from: Store.identity.id, at, kind: 'text', text,
      status: 'sending', dir: 'out', kv: group ? group.keyVersion : undefined
    };
    if (group) Store.addGroupMessage(group.id, message);
    else Store.addMessage(f.id, message);
    input.value = '';
    UI.state.drafts[draftKey] = '';
    UI.autoGrow(input);
    UI.updateSendButton();
    UI.renderSide();
    renderMessages();
    const list = UI.$('#messages');
    if (list) list.scrollTop = list.scrollHeight;

    try {
      if (group) {
        const key = global.NebulaGroups.keyFor(group, group.keyVersion);
        const sealed = await P.sealGroup(key, { text, at });
        const envelope = { v: 1, id, gid: group.id, from: Store.identity.id, at, kv: group.keyVersion, kind: 'text', sealed };
        await fanout(group, envelope, id);
        if (!Net.connected) Store.updateGroupMessage(group.id, id, { status: 'sending' });
      } else {
        const key = await keyFor(f);
        const sealed = await P.sealText(key, { text, at });
        const envelope = { v: 1, id, from: Store.identity.id, at, kind: 'text', sealed };
        await Net.sendMessage(f.id, envelope, { friendId: f.id, msgId: id });
      }
    } catch (err) {
      console.error('[chat] отправка', err);
      if (group) Store.updateGroupMessage(group.id, id, { status: 'failed' });
      else Store.updateMessage(f.id, id, { status: 'failed' });
      renderMessages();
      UI.toast('Не удалось отправить сообщение', 'error');
    }
  }

  function stateOnline() {
    return global.NebulaNet && global.NebulaNet.connected;
  }

  async function compressImage(file) {
    if (!/^image\//.test(file.type)) return file;
    if (file.size < 220 * 1024) return file;
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onerror = () => resolve(file);
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => resolve(file);
        img.onload = () => {
          try {
            const max = 1600;
            const scale = Math.min(1, max / Math.max(img.width, img.height));
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(img.width * scale);
            canvas.height = Math.round(img.height * scale);
            canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
            canvas.toBlob((blob) => resolve(blob && blob.size < file.size ? blob : file), 'image/jpeg', 0.82);
          } catch (e) { resolve(file); }
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }

  async function sendFiles(files) {
    const f = friend();
    const group = activeGroup();
    if ((!f && !group) || !files || !files.length) return;
    if (group && !canPost(group)) { UI.toast('В канале пишут только владелец и администраторы', 'info'); return; }
    for (const original of files.slice(0, 6)) {
      let file = original;
      if (/^image\//.test(file.type)) {
        try { file = await compressImage(file); } catch (e) { file = original; }
      }
      if (file.size > MAX_FILE) {
        UI.toast('Файл «' + original.name + '» больше 2 МБ', 'error');
        continue;
      }
      const kind = /^image\//.test(file.type) ? 'image' : 'file';
      await sendBlob(file, kind, { name: original.name || file.name || 'файл' });
    }
  }

  async function sendBlob(blob, kind, extraMeta) {
    const f = friend();
    const group = activeGroup();
    if (!f && !group) return;
    const mid = UI.uid('a_');
    const at = Date.now();
    const meta = {
      name: (extraMeta && extraMeta.name) || (kind === 'voice' ? 'Голосовое сообщение' : 'Файл'),
      size: blob.size,
      mime: blob.type || 'application/octet-stream',
      duration: (extraMeta && extraMeta.duration) || 0
    };
    const message = {
      id: mid, from: Store.identity.id, at, kind, text: '', meta,
      attachmentId: mid, status: 'sending', dir: 'out', kv: group ? group.keyVersion : undefined
    };
    if (group) Store.addGroupMessage(group.id, message);
    else Store.addMessage(f.id, message);
    await Store.putAttachment(mid, blob);
    attachments.delete(mid);
    UI.renderSide();
    renderMessages();
    const list = UI.$('#messages');
    if (list) list.scrollTop = list.scrollHeight;

    if (!Net.connected) {
      if (group) Store.updateGroupMessage(group.id, mid, { status: 'failed' });
      else Store.updateMessage(f.id, mid, { status: 'failed' });
      renderMessages();
      UI.toast('Нет связи с relay. Вложение останется в чате — отправьте его, когда появится сеть.', 'error');
      return;
    }

    try {
      const key = group ? await groupKey(group, group.keyVersion) : await keyFor(f);
      const buffer = await blob.arrayBuffer();
      const sealed = await P.sealBody(key, buffer);
      const sealedMeta = await P.sealMeta(key, meta);
      const total = Math.max(1, Math.ceil(sealed.ct.length / CHUNK));
      for (let index = 0; index < total; index += 1) {
        const envelope = {
          v: 1,
          id: mid + '.' + index,
          mid,
          from: Store.identity.id,
          at,
          kind: 'file',
          type: kind,
          index,
          total,
          iv: sealed.iv,
          part: sealed.ct.slice(index * CHUNK, (index + 1) * CHUNK),
          meta: sealedMeta,
          gid: group ? group.id : undefined,
          kv: group ? group.keyVersion : undefined
        };
        if (group) await fanout(group, envelope, mid);
        else await Net.sendMessage(f.id, envelope, { friendId: f.id, msgId: mid });
      }
    } catch (err) {
      console.error('[chat] вложение', err);
      if (group) Store.updateGroupMessage(group.id, mid, { status: 'failed' });
      else Store.updateMessage(f.id, mid, { status: 'failed' });
      renderMessages();
      UI.toast('Не удалось отправить вложение', 'error');
    }
  }

  async function receiveChunk(env) {
    let f = null;
    let group = null;
    let key = null;
    if (env.gid) {
      group = Store.getGroup(env.gid);
      if (!group) return null;
      const raw = global.NebulaGroups.keyFor(group, env.kv);
      if (!raw) return null;
      try { key = await P.importGroupKey(raw); } catch (e) { return null; }
    } else {
      f = Store.getFriend(env.from);
      if (!f || !f.pub) return null;
      key = await keyFor(f);
    }
    let transfer = transfers.get(env.mid);
    if (!transfer) {
      transfer = { parts: [], total: Number(env.total) || 0, metaSealed: env.meta, at: env.at, type: env.type, iv: env.iv, gid: env.gid || '' };
      transfers.set(env.mid, transfer);
    }
    transfer.parts[Number(env.index) || 0] = env.part;
    if (!transfer.metaSealed && env.meta) transfer.metaSealed = env.meta;
    if (!transfer.iv && env.iv) transfer.iv = env.iv;
    let received = 0;
    for (let i = 0; i < transfer.total; i += 1) if (typeof transfer.parts[i] === 'string') received += 1;
    if (received < transfer.total) return null;

    const ct = transfer.parts.join('');
    transfers.delete(env.mid);
    try {
      const plain = await P.openBody(key, { iv: transfer.iv, ct });
      const meta = transfer.metaSealed ? await P.openMeta(key, transfer.metaSealed) : {};
      const blob = new Blob([plain], { type: meta.mime || 'application/octet-stream' });
      await Store.putAttachment(env.mid, blob);
      attachments.delete(env.mid);
      return { mid: env.mid, meta, at: transfer.at, type: transfer.type || 'file', gid: transfer.gid, from: env.from };
    } catch (err) {
      console.warn('[chat] не удалось расшифровать вложение', err && err.message);
      return null;
    }
  }

  async function urlFor(id) {
    if (!id) return '';
    if (attachments.has(id)) return attachments.get(id);
    const blob = await Store.getAttachment(id);
    if (!blob) return '';
    const url = URL.createObjectURL(blob);
    attachments.set(id, url);
    return url;
  }

  function openImage(id) {
    UI.state.modal = { type: 'image', id };
    global.NebulaViews.renderModal();
    setTimeout(() => global.NebulaViews.renderModal(), 0);
  }

  async function download(id) {
    const blob = await Store.getAttachment(id);
    if (!blob) { UI.toast('Вложение не найдено', 'error'); return; }
    const message = findAttachmentMessage(id);
    const name = (message && message.meta && message.meta.name) || 'nebula-file';
    if (global.NebulaAndroid && typeof global.NebulaAndroid.saveBase64 === 'function') {
      try {
        const buffer = await blob.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        let binary = '';
        for (let i = 0; i < bytes.length; i += 8192) {
          binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
        }
        global.NebulaAndroid.saveBase64(global.btoa(binary), name, blob.type || 'application/octet-stream');
        UI.toast('Файл сохранён в Загрузки', 'success');
        return;
      } catch (e) { /* fallback */ }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  function findAttachmentMessage(id) {
    for (const friendId of Object.keys(Store.chats)) {
      const found = Store.chats[friendId].find((m) => (m.attachmentId || m.id) === id);
      if (found) return found;
    }
    for (const groupId of Object.keys(Store.groupChats)) {
      const found = Store.groupChats[groupId].find((m) => (m.attachmentId || m.id) === id);
      if (found) return found;
    }
    return null;
  }

  async function retry(id) {
    const f = friend();
    const group = activeGroup();
    if (!f && !group) return;
    const message = group
      ? Store.groupMessages(group.id).find((m) => m.id === id)
      : Store.messages(f.id).find((m) => m.id === id);
    if (!message) return;
    if (!Net.connected) { UI.toast('Нет связи с relay', 'error'); return; }
    if (group) Store.updateGroupMessage(group.id, id, { status: 'sending' });
    else Store.updateMessage(f.id, id, { status: 'sending' });
    renderMessages();
    try {
      if (message.kind === 'text') {
        if (group) {
          const raw = global.NebulaGroups.keyFor(group, group.keyVersion);
          const sealed = await P.sealGroup(raw, { text: message.text, at: message.at });
          await fanout(group, { v: 1, id, gid: group.id, from: Store.identity.id, at: message.at, kv: group.keyVersion, kind: 'text', sealed }, id);
        } else {
          const key = await keyFor(f);
          const sealed = await P.sealText(key, { text: message.text, at: message.at });
          await Net.sendMessage(f.id, { v: 1, id, from: Store.identity.id, at: message.at, kind: 'text', sealed }, { friendId: f.id, msgId: id });
        }
      } else {
        const blob = await Store.getAttachment(message.attachmentId || id);
        if (!blob) throw new Error('нет файла');
        const key = group ? await groupKey(group, group.keyVersion) : await keyFor(f);
        const sealed = await P.sealBody(key, await blob.arrayBuffer());
        const sealedMeta = await P.sealMeta(key, message.meta || {});
        const total = Math.max(1, Math.ceil(sealed.ct.length / CHUNK));
        for (let index = 0; index < total; index += 1) {
          const envelope = {
            v: 1, id: id + '.' + index, mid: id, from: Store.identity.id, at: message.at,
            kind: 'file', type: message.kind, index, total, iv: sealed.iv,
            part: sealed.ct.slice(index * CHUNK, (index + 1) * CHUNK), meta: sealedMeta,
            gid: group ? group.id : undefined, kv: group ? group.keyVersion : undefined
          };
          if (group) await fanout(group, envelope, id);
          else await Net.sendMessage(f.id, envelope, { friendId: f.id, msgId: id });
        }
      }
    } catch (err) {
      if (group) Store.updateGroupMessage(group.id, id, { status: 'failed' });
      else Store.updateMessage(f.id, id, { status: 'failed' });
      renderMessages();
      UI.toast('Повторить не удалось', 'error');
    }
  }

  /* ── Голосовые ─────────────────────────────────────────────── */

  async function toggleRecord() {
    if (recorder && recorder.state === 'recording') { stopRecord(false); return; }
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function' || typeof MediaRecorder === 'undefined') {
      UI.toast('Запись голоса недоступна на этом устройстве', 'error');
      return;
    }
    try {
      recordStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (err) {
      UI.toast(mediaError(err), 'error');
      return;
    }
    recordChunks = [];
    discardRecord = false;
    let mime = '';
    ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'].some((type) => {
      if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(type)) { mime = type; return true; }
      return false;
    });
    try {
      recorder = mime ? new MediaRecorder(recordStream, { mimeType: mime }) : new MediaRecorder(recordStream);
    } catch (e) {
      stopStream();
      UI.toast('Не удалось начать запись', 'error');
      return;
    }
    recorder.ondataavailable = (e) => { if (e.data && e.data.size) recordChunks.push(e.data); };
    recorder.onstop = () => {
      const duration = (Date.now() - recordStart) / 1000;
      const blob = new Blob(recordChunks, { type: recorder.mimeType || 'audio/webm' });
      stopStream();
      hideRecordBar();
      const btn = UI.$('#record-btn');
      if (btn) { btn.classList.remove('recording'); btn.innerHTML = I.mic; }
      if (!discardRecord && blob.size && duration > 0.6) {
        sendBlob(blob, 'voice', { name: 'Голосовое сообщение', duration: Math.round(duration) });
      } else if (!discardRecord) {
        UI.toast('Слишком короткая запись', 'info');
      }
      recorder = null;
      recordChunks = [];
    };
    recorder.start(250);
    recordStart = Date.now();
    discardRecord = false;
    const bar = UI.$('#record-bar');
    if (bar) bar.classList.add('show');
    const btn = UI.$('#record-btn');
    if (btn) { btn.classList.add('recording'); btn.innerHTML = I.close; }
    const time = UI.$('#record-time');
    clearInterval(recordTimer);
    recordTimer = setInterval(() => {
      const elapsed = Math.min(MAX_VOICE, (Date.now() - recordStart) / 1000);
      if (time) time.textContent = UI.formatDuration(elapsed);
      if (elapsed >= MAX_VOICE) stopRecord(false);
    }, 250);
  }

  function stopRecord(discard) {
    discardRecord = !!discard;
    if (recorder && recorder.state !== 'inactive') {
      try { recorder.stop(); } catch (e) { /* ignore */ }
    } else {
      stopStream();
      hideRecordBar();
    }
    clearInterval(recordTimer);
    recordTimer = null;
  }

  function cancelRecord() { stopRecord(true); }

  function stopStream() {
    if (recordStream) {
      try { recordStream.getTracks().forEach((t) => t.stop()); } catch (e) { /* ignore */ }
      recordStream = null;
    }
  }

  function hideRecordBar() {
    const bar = UI.$('#record-bar');
    if (bar) bar.classList.remove('show');
    const time = UI.$('#record-time');
    if (time) time.textContent = '0:00';
  }

  function mediaError(err) {
    const name = err && err.name;
    if (name === 'NotAllowedError' || name === 'SecurityError') return 'Нет доступа к микрофону. Разрешите его в настройках.';
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return 'Микрофон не найден.';
    if (name === 'NotReadableError') return 'Микрофон занят другим приложением.';
    return 'Не удалось включить микрофон: ' + (err && err.message ? err.message : 'ошибка');
  }

  async function playVoice(id, button) {
    if (currentlyPlaying && currentlyPlaying.id === id) {
      if (currentlyPlaying.audio.paused) {
        await currentlyPlaying.audio.play().catch(() => {});
        button.innerHTML = I.pause;
      } else {
        currentlyPlaying.audio.pause();
        button.innerHTML = I.play;
      }
      return;
    }
    stopVoice();
    const blob = await Store.getAttachment(id);
    if (!blob) { UI.toast('Голосовое не найдено', 'error'); return; }
    const audio = new Audio(URL.createObjectURL(blob));
    currentlyPlaying = { id, audio, button, url: audio.src };
    button.innerHTML = I.pause;
    const timeEl = UI.$('[data-voice-time="' + id + '"]');
    const original = timeEl ? timeEl.textContent : '';
    audio.ontimeupdate = () => {
      if (!timeEl) return;
      const left = Math.max(0, (audio.duration || 0) - audio.currentTime);
      timeEl.textContent = UI.formatDuration(left || 0);
    };
    audio.onended = () => {
      if (timeEl) timeEl.textContent = original;
      button.innerHTML = I.play;
      stopVoice();
    };
    audio.onerror = () => { button.innerHTML = I.play; stopVoice(); };
    audio.play().catch(() => { button.innerHTML = I.play; stopVoice(); });
    audioCache.set(id, audio);
  }

  function stopVoice() {
    if (currentlyPlaying) {
      try { currentlyPlaying.audio.pause(); } catch (e) { /* ignore */ }
      try { URL.revokeObjectURL(currentlyPlaying.url); } catch (e) { /* ignore */ }
      if (currentlyPlaying.button) currentlyPlaying.button.innerHTML = I.play;
      currentlyPlaying = null;
    }
  }

  /* ── События ───────────────────────────────────────────────── */

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;
    if (action === 'play-voice') {
      e.preventDefault();
      playVoice(el.dataset.id, el);
    } else if (action === 'open-image') {
      openImage(el.dataset.id);
    } else if (action === 'download-file') {
      download(el.dataset.id);
    } else if (action === 'retry-message') {
      const box = el.closest('.nb-msg');
      retry(box ? box.dataset.mid : '');
    }
  });

  global.NebulaChat = {
    renderMessages, renderTyping, sendText, sendFiles, sendBlob, receiveChunk,
    urlFor, openImage, download, retry, toggleRecord, cancelRecord, hydrateImages
  };
})(typeof window !== 'undefined' ? window : globalThis);
