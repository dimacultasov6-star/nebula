'use strict';

/* ============================================================
   Nebula — аудиозвонки (WebRTC + сигналинг через WebSocket)
   ============================================================ */

const CALL_TIMEOUT = 45000;
const CALL_ICE = {
  iceServers: [{ urls: ['stun:stun.l.google.com:19302'] }],
  iceCandidatePoolSize: 2
};

function callRoot() {
  let el = document.getElementById('call-root');
  if (!el) {
    el = document.createElement('div');
    el.id = 'call-root';
    document.body.appendChild(el);
  }
  return el;
}

function newCallId() {
  try {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
  } catch (e) { /* ignore */ }
  return 'c_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
}

function callClock(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0');
}

function callSend(type, extra) {
  const call = state.call;
  if (!call || !state.ws || state.ws.readyState !== 1) return false;
  try {
    state.ws.send(JSON.stringify({
      type,
      to: call.peer.id,
      callId: call.id,
      ...(extra || {})
    }));
    return true;
  } catch (e) {
    return false;
  }
}

function callMediaError(err) {
  const name = err && err.name;
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
    return 'Звонки недоступны: откройте Nebula или APK (в браузере нужен HTTPS).';
  }
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Нет доступа к микрофону. Разрешите его в настройках.';
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return 'Микрофон не найден.';
  if (name === 'NotReadableError' || name === 'TrackStartError') return 'Микрофон занят другим приложением.';
  return 'Не удалось включить микрофон: ' + (err && err.message ? err.message : 'неизвестная ошибка');
}

function stopCallStream(stream) {
  if (!stream) return;
  try {
    stream.getTracks().forEach((track) => {
      try { track.stop(); } catch (e) { /* ignore */ }
    });
  } catch (e) { /* ignore */ }
}

function callPeerFromUser(user) {
  if (!user || !user.id) return null;
  return {
    id: user.id,
    username: user.username || '',
    displayName: user.displayName || user.username || 'Пользователь',
    avatar: user.avatar || null,
    avatarColor: user.avatarColor || '#7c86f5',
    presence: user.presence || 'online'
  };
}

function findCallDmId(peerId) {
  const dm = state.dms.find((d) => d.userIds.includes(state.me.id) && d.userIds.includes(peerId));
  return dm ? dm.id : null;
}

function notifyIncomingCall(peer) {
  if (!window.nebula || typeof window.nebula.notify !== 'function') return;
  if (document.hasFocus()) return;
  try {
    window.nebula.notify({
      title: 'Входящий звонок',
      body: peer.displayName + ' звонит вам в Nebula',
      channelId: findCallDmId(peer.id),
      type: 'call'
    }).catch(() => { /* ignore */ });
  } catch (e) { /* ignore */ }
}

/* ── Запуск и приём звонка ───────────────────────────────────── */

async function startCall(userId) {
  const peer = userById(userId);
  if (!peer) return toast('Пользователь не найден', 'error');
  if (peer.id === state.me.id) return toast('Нельзя позвонить самому себе', 'error');
  if (state.call) return toast('Вы уже в звонке', 'error');
  if (statusOf(peer) === 'offline') return toast('Пользователь не в сети', 'error');
  if (!state.ws || state.ws.readyState !== 1) return toast('Нет связи с сервером', 'error');
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
    return toast(callMediaError(), 'error');
  }

  const call = {
    id: newCallId(),
    peer: callPeerFromUser(peer),
    direction: 'out',
    status: 'ringing',
    video: false,
    pc: null,
    localStream: null,
    remoteStream: null,
    pendingCandidates: [],
    muted: false,
    minimized: false,
    startedAt: 0,
    timer: null,
    timeout: null
  };
  state.call = call;
  renderCall();

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false
    });
    if (!state.call || state.call.id !== call.id) {
      stopCallStream(stream);
      return;
    }
    call.localStream = stream;
    if (!callSend('call:invite', { video: false })) {
      closeCall(null);
      return toast('Не удалось отправить звонок', 'error');
    }
    call.timeout = setTimeout(() => {
      if (!state.call || state.call.id !== call.id) return;
      closeCall('call:end', 'no-answer');
      toast('Пользователь не отвечает', 'info');
    }, CALL_TIMEOUT);
    renderCall();
  } catch (err) {
    closeCall(null);
    toast(callMediaError(err), 'error');
  }
}

async function acceptCall() {
  const call = state.call;
  if (!call || call.status !== 'incoming') return;
  call.status = 'connecting';
  renderCall();

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false
    });
    if (!state.call || state.call.id !== call.id) {
      stopCallStream(stream);
      return;
    }
    call.localStream = stream;
    if (!callSend('call:accept')) {
      closeCall(null);
      return toast('Не удалось принять звонок', 'error');
    }
    renderCall();
  } catch (err) {
    closeCall('call:reject', 'media');
    toast(callMediaError(err), 'error');
  }
}

function declineCall() {
  if (!state.call) return;
  closeCall('call:reject', 'declined');
}

function hangupCall() {
  if (!state.call) return;
  closeCall('call:end', 'hangup');
}

function toggleCallMute() {
  const call = state.call;
  if (!call || !call.localStream) return;
  call.muted = !call.muted;
  call.localStream.getAudioTracks().forEach((track) => { track.enabled = !call.muted; });
  const btn = document.querySelector('[data-call-action="mute"]');
  if (btn) {
    btn.innerHTML = call.muted ? ICONS.micOff : ICONS.mic;
    btn.classList.toggle('off', call.muted);
    btn.title = call.muted ? 'Включить микрофон' : 'Выключить микрофон';
  }
}

function toggleCallMinimize() {
  if (!state.call) return;
  state.call.minimized = !state.call.minimized;
  renderCall();
}

/* ── WebRTC ──────────────────────────────────────────────────── */

function callEnsurePeer() {
  const call = state.call;
  if (!call) return null;
  if (call.pc) return call.pc;

  const pc = new RTCPeerConnection(CALL_ICE);
  call.pc = pc;

  if (call.localStream) {
    call.localStream.getTracks().forEach((track) => pc.addTrack(track, call.localStream));
  }

  pc.onicecandidate = (e) => {
    if (!e.candidate || !state.call || state.call.id !== call.id) return;
    callSend('call:ice', { candidate: e.candidate.toJSON ? e.candidate.toJSON() : e.candidate });
  };

  pc.ontrack = (e) => {
    if (!state.call || state.call.id !== call.id) return;
    call.remoteStream = (e.streams && e.streams[0]) || new MediaStream([e.track]);
    const audio = document.getElementById('call-audio');
    if (audio) {
      audio.srcObject = call.remoteStream;
      const playing = audio.play();
      if (playing && typeof playing.catch === 'function') playing.catch(() => { /* ignore */ });
    }
    markCallActive(call);
  };

  pc.onconnectionstatechange = () => {
    if (!state.call || state.call.id !== call.id) return;
    if (pc.connectionState === 'connected') markCallActive(call);
    if (pc.connectionState === 'failed') {
      closeCall('call:end', 'connection');
      toast('Связь прервалась', 'error');
    }
  };

  return pc;
}

function markCallActive(call) {
  if (!call || state.call !== call) return;
  if (call.status === 'active') return;
  call.status = 'active';
  call.startedAt = Date.now();
  if (call.timeout) {
    clearTimeout(call.timeout);
    call.timeout = null;
  }
  renderCall();
  if (!call.timer) {
    call.timer = setInterval(() => {
      if (!state.call || state.call !== call || !call.startedAt) return;
      const el = document.querySelector('[data-call-timer]');
      if (el) el.textContent = callClock((Date.now() - call.startedAt) / 1000);
    }, 1000);
  }
}

async function flushCallCandidates(call) {
  if (!call || !call.pc || !call.pc.remoteDescription) return;
  const list = call.pendingCandidates.splice(0);
  for (const candidate of list) {
    try { await call.pc.addIceCandidate(candidate); } catch (e) { /* ignore */ }
  }
}

async function makeCallOffer() {
  const call = state.call;
  if (!call) return;
  const pc = callEnsurePeer();
  if (!pc) return;
  try {
    const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: false });
    await pc.setLocalDescription(offer);
    callSend('call:offer', { sdp: pc.localDescription.sdp });
    renderCall();
  } catch (err) {
    closeCall('call:end', 'error');
    toast('Не удалось установить соединение', 'error');
  }
}

/* ── Завершение ──────────────────────────────────────────────── */

function cleanupCall() {
  const call = state.call;
  if (!call) return;
  if (call.timeout) clearTimeout(call.timeout);
  if (call.timer) clearInterval(call.timer);
  stopCallStream(call.localStream);
  try { if (call.pc) call.pc.close(); } catch (e) { /* ignore */ }
  state.call = null;
  renderCall();
}

function closeCall(sendType, reason) {
  const call = state.call;
  if (!call) return;
  const canSend = sendType && state.ws && state.ws.readyState === 1;
  const payload = canSend
    ? JSON.stringify({ type: sendType, to: call.peer.id, callId: call.id, reason: reason || '' })
    : '';
  cleanupCall();
  if (payload) {
    try { state.ws.send(payload); } catch (e) { /* ignore */ }
  }
}

/* ── События сигналинга ──────────────────────────────────────── */

function handleCallEvent(ev) {
  const call = state.call;
  const peer = callPeerFromUser(ev.from);

  switch (ev.type) {
    case 'call:invite': {
      if (!peer) return;
      const exists = state.call;
      if (exists && exists.peer && exists.peer.id === peer.id && exists.id === ev.callId) return;
      if (exists) {
        if (state.ws && state.ws.readyState === 1) {
          try {
            state.ws.send(JSON.stringify({
              type: 'call:reject', to: peer.id, callId: ev.callId, reason: 'busy'
            }));
          } catch (e) { /* ignore */ }
        }
        return;
      }
      state.call = {
        id: ev.callId,
        peer,
        direction: 'in',
        status: 'incoming',
        video: !!ev.video,
        pc: null,
        localStream: null,
        remoteStream: null,
        pendingCandidates: [],
        muted: false,
        minimized: false,
        startedAt: 0,
        timer: null,
        timeout: null
      };
      renderCall();
      notifyIncomingCall(peer);
      break;
    }

    case 'call:accept': {
      if (!call || call.id !== ev.callId || call.direction !== 'out') return;
      call.status = 'connecting';
      if (call.timeout) {
        clearTimeout(call.timeout);
        call.timeout = null;
      }
      renderCall();
      makeCallOffer();
      break;
    }

    case 'call:reject': {
      if (!call || call.id !== ev.callId) return;
      const reason = ev.reason || '';
      cleanupCall();
      if (reason === 'busy') toast(peer ? peer.displayName + ' уже разговаривает' : 'Пользователь занят', 'info');
      else if (reason === 'media') toast('У собеседника нет доступа к микрофону', 'error');
      else toast('Звонок отклонён', 'info');
      break;
    }

    case 'call:end': {
      if (!call || call.id !== ev.callId) return;
      const wasIncoming = call.status === 'incoming';
      const wasActive = call.status === 'active';
      const reason = ev.reason || '';
      cleanupCall();
      if (wasIncoming) toast('Звонок отменён', 'info');
      else if (wasActive) toast('Звонок завершён', 'info');
      else if (reason === 'no-answer') toast('Пользователь не отвечает', 'info');
      else toast('Звонок завершён', 'info');
      break;
    }

    case 'call:offer': {
      if (!call || call.id !== ev.callId || !ev.sdp) return;
      (async () => {
        try {
          const pc = callEnsurePeer();
          if (!pc) return;
          await pc.setRemoteDescription({ type: 'offer', sdp: ev.sdp });
          await flushCallCandidates(call);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          callSend('call:answer', { sdp: pc.localDescription.sdp });
          renderCall();
        } catch (err) {
          closeCall('call:end', 'error');
          toast('Не удалось установить соединение', 'error');
        }
      })();
      break;
    }

    case 'call:answer': {
      if (!call || call.id !== ev.callId || !ev.sdp) return;
      (async () => {
        try {
          const pc = callEnsurePeer();
          if (!pc) return;
          await pc.setRemoteDescription({ type: 'answer', sdp: ev.sdp });
          await flushCallCandidates(call);
          renderCall();
        } catch (err) {
          closeCall('call:end', 'error');
          toast('Не удалось установить соединение', 'error');
        }
      })();
      break;
    }

    case 'call:ice': {
      if (!call || call.id !== ev.callId || !ev.candidate) return;
      const candidate = ev.candidate;
      if (call.pc && call.pc.remoteDescription) {
        call.pc.addIceCandidate(candidate).catch(() => { /* ignore */ });
      } else {
        call.pendingCandidates.push(candidate);
      }
      break;
    }

    default:
      break;
  }
}

function handleCallSocketLost() {
  if (state.call) {
    cleanupCall();
    toast('Связь с сервером потеряна — звонок завершён', 'error');
  }
}

/* ── Отрисовка ───────────────────────────────────────────────── */

function callCardHtml(call) {
  const peer = call.peer;
  const timer = call.status === 'active'
    ? callClock((Date.now() - call.startedAt) / 1000)
    : call.status === 'ringing' ? 'Звоним…' : 'Соединяем…';

  if (call.minimized) {
    return '<div class="call-mini">' +
      avatarHtml(peer, 34, true) +
      '<span class="call-mini-meta"><b>' + esc(peer.displayName) + '</b>' +
        '<span data-call-timer>' + esc(timer) + '</span></span>' +
      '<button class="call-mini-btn' + (call.muted ? ' off' : '') + '" data-call-action="mute" title="Микрофон">' +
        (call.muted ? ICONS.micOff : ICONS.mic) + '</button>' +
      '<button class="call-mini-btn" data-call-action="expand" title="Развернуть">' + ICONS.members + '</button>' +
      '<button class="call-mini-btn danger" data-call-action="hangup" title="Завершить">' + ICONS.phoneOff + '</button>' +
    '</div>';
  }

  if (call.status === 'incoming') {
    return '<div class="call-card">' +
      '<div class="call-avatar">' + avatarHtml(peer, 92, true) + '</div>' +
      '<p class="call-eyebrow">ВХОДЯЩИЙ ЗВОНОК</p>' +
      '<h2 class="call-name">' + esc(peer.displayName) + '</h2>' +
      '<p class="call-hint">Аудиозвонок · Nebula</p>' +
      '<div class="call-actions">' +
        '<button class="call-round decline" data-call-action="decline" title="Отклонить">' + ICONS.phoneOff + '</button>' +
        '<button class="call-round accept" data-call-action="accept" title="Принять">' + ICONS.phone + '</button>' +
      '</div>' +
    '</div>';
  }

  const isActive = call.status === 'active';
  return '<div class="call-card">' +
    '<button class="call-collapse" data-call-action="minimize" title="Свернуть">' + ICONS.close + '</button>' +
    '<div class="call-avatar">' + avatarHtml(peer, 92, true) + '</div>' +
    '<p class="call-eyebrow">' + (isActive ? 'ЗВОНОК' : 'СОЕДИНЕНИЕ') + '</p>' +
    '<h2 class="call-name">' + esc(peer.displayName) + '</h2>' +
    '<p class="call-hint" data-call-timer>' + esc(timer) + '</p>' +
    '<div class="call-actions">' +
      '<button class="call-round' + (call.muted ? ' off' : '') + '" data-call-action="mute" title="' + (call.muted ? 'Включить микрофон' : 'Выключить микрофон') + '">' +
        (call.muted ? ICONS.micOff : ICONS.mic) + '</button>' +
      '<button class="call-round decline" data-call-action="hangup" title="Завершить">' + ICONS.phoneOff + '</button>' +
    '</div>' +
  '</div>';
}

function renderCall() {
  const root = callRoot();
  const call = state.call;
  if (!call) {
    root.innerHTML = '';
    root.className = '';
    return;
  }
  root.className = 'call-root' + (call.status === 'active' ? ' active' : '') + (call.minimized ? ' minimized' : '');
  root.innerHTML = '<div class="call-layer">' + callCardHtml(call) + '<audio id="call-audio" autoplay playsinline></audio></div>';

  const audio = document.getElementById('call-audio');
  if (audio && call.remoteStream) {
    audio.srcObject = call.remoteStream;
    const playing = audio.play();
    if (playing && typeof playing.catch === 'function') playing.catch(() => { /* ignore */ });
  }

  if (call.status === 'active' && call.startedAt) {
    const el = document.querySelector('[data-call-timer]');
    if (el) el.textContent = callClock((Date.now() - call.startedAt) / 1000);
  }
}

/* ── Привязка кнопок ─────────────────────────────────────────── */

(function initCalls() {
  const root = callRoot();
  root.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-call-action]');
    if (!btn) return;
    const action = btn.dataset.callAction;
    if (action === 'accept') acceptCall();
    else if (action === 'decline') declineCall();
    else if (action === 'hangup') hangupCall();
    else if (action === 'mute') toggleCallMute();
    else if (action === 'minimize') toggleCallMinimize();
    else if (action === 'expand') toggleCallMinimize();
  });

  window.addEventListener('beforeunload', () => {
    if (state.call) {
      try {
        if (state.ws && state.ws.readyState === 1) {
          state.ws.send(JSON.stringify({
            type: 'call:end', to: state.call.peer.id, callId: state.call.id, reason: 'window'
          }));
        }
      } catch (err) { /* ignore */ }
    }
  });

  // Закрытие окна/перезагрузка WebView также должны завершать звонок.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && state.call && state.call.status === 'incoming') {
      // Оставляем звонок: пользователь может вернуться и ответить.
    }
  });
})();
