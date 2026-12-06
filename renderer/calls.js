'use strict';

/* ============================================================
   Nebula 2.0 — аудиозвонки (WebRTC + сигналинг через relay)
   ============================================================ */

(function (global) {
  const UI = global.NebulaUI;
  const Store = global.NebulaStore;
  const esc = UI.esc;
  const I = UI.ICONS;

  const CALL_TIMEOUT = 45000;
  const ICE = {
    iceServers: [
      { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
      { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
      { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
      { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' }
    ],
    iceCandidatePoolSize: 2
  };

  let call = null;

  function root() {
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
      if (global.crypto && typeof global.crypto.randomUUID === 'function') return global.crypto.randomUUID();
    } catch (e) { /* ignore */ }
    return 'c_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
  }

  function mediaError(err) {
    const name = err && err.name;
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      return 'Звонки недоступны на этом устройстве.';
    }
    if (name === 'NotAllowedError' || name === 'SecurityError') return 'Нет доступа к микрофону. Разрешите его в настройках.';
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return 'Микрофон не найден.';
    if (name === 'NotReadableError') return 'Микрофон занят другим приложением.';
    return 'Не удалось включить микрофон: ' + (err && err.message ? err.message : 'ошибка');
  }

  function stopStream(stream) {
    if (!stream) return;
    try { stream.getTracks().forEach((t) => { try { t.stop(); } catch (e) { /* ignore */ } }); } catch (e) { /* ignore */ }
  }

  function signal(action, extra) {
    if (!call) return;
    const friend = Store.getFriend(call.peerId);
    if (!friend) return;
    UI.sendEncryptedEvent(friend.id, {
      t: 'call',
      action,
      callId: call.id,
      video: false,
      ...(extra || {})
    }).catch(() => { /* relay недоступен */ });
  }

  async function start(friendId) {
    const friend = Store.getFriend(friendId);
    if (!friend) return UI.toast('Друг не найден', 'error');
    if (call) return UI.toast('Вы уже в звонке', 'error');
    if (!global.NebulaNet.connected) return UI.toast('Нет связи с relay — звонок невозможен', 'error');
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      return UI.toast('Звонки недоступны на этом устройстве', 'error');
    }
    if (!friend.online) {
      UI.toast(friend.name + ' сейчас не в сети. Звонок может не дойти.', 'info');
    }
    call = {
      id: newCallId(), peerId: friend.id, direction: 'out', status: 'ringing',
      pc: null, localStream: null, remoteStream: null, pending: [],
      muted: false, minimized: false, startedAt: 0, timer: null, timeout: null
    };
    const callId = call.id;
    render();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
      if (!call || call.id !== callId) { stopStream(stream); return; }
      call.localStream = stream;
      signal('invite');
      call.timeout = setTimeout(() => {
        if (!call) return;
        end('no-answer');
        UI.toast('Пользователь не отвечает', 'info');
      }, CALL_TIMEOUT);
      render();
    } catch (err) {
      cleanup();
      UI.toast(mediaError(err), 'error');
    }
  }

  async function accept() {
    if (!call || call.status !== 'incoming') return;
    call.status = 'connecting';
    render();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
      if (!call) { stopStream(stream); return; }
      call.localStream = stream;
      signal('accept');
      render();
    } catch (err) {
      signal('reject', { reason: 'media' });
      cleanup();
      UI.toast(mediaError(err), 'error');
    }
  }

  function decline() {
    if (!call) return;
    signal('reject', { reason: 'declined' });
    cleanup();
  }

  function hangup() {
    if (!call) return;
    signal('end', { reason: 'hangup' });
    const wasActive = call.status === 'active';
    const seconds = wasActive && call.startedAt ? Math.round((Date.now() - call.startedAt) / 1000) : 0;
    const peerId = call.peerId;
    cleanup();
    if (wasActive && seconds > 2) addCallMessage(peerId, seconds);
  }

  function toggleMute() {
    if (!call || !call.localStream) return;
    call.muted = !call.muted;
    call.localStream.getAudioTracks().forEach((t) => { t.enabled = !call.muted; });
    const btn = document.querySelector('[data-call-action="mute"]');
    if (btn) {
      btn.innerHTML = call.muted ? I.micOff : I.mic;
      btn.classList.toggle('off', call.muted);
      btn.title = call.muted ? 'Включить микрофон' : 'Выключить микрофон';
    }
  }

  function minimize() {
    if (!call) return;
    call.minimized = !call.minimized;
    render();
  }

  function ensurePeer() {
    if (!call) return null;
    if (call.pc) return call.pc;
    let pc;
    try { pc = new RTCPeerConnection(ICE); } catch (e) {
      UI.toast('WebRTC недоступен на этом устройстве', 'error');
      return null;
    }
    call.pc = pc;
    if (call.localStream) call.localStream.getTracks().forEach((track) => pc.addTrack(track, call.localStream));
    pc.onicecandidate = (e) => {
      if (!e.candidate || !call) return;
      signal('ice', { candidate: e.candidate.toJSON ? e.candidate.toJSON() : e.candidate });
    };
    pc.ontrack = (e) => {
      if (!call) return;
      call.remoteStream = (e.streams && e.streams[0]) || new MediaStream([e.track]);
      const audio = document.getElementById('call-audio');
      if (audio) {
        audio.srcObject = call.remoteStream;
        audio.play().catch(() => { /* ignore */ });
      }
      markActive();
    };
    pc.onconnectionstatechange = () => {
      if (!call || call.pc !== pc) return;
      if (pc.connectionState === 'connected') markActive();
      if (pc.connectionState === 'failed') {
        signal('end', { reason: 'connection' });
        cleanup();
        UI.toast('Не удалось установить соединение. Возможно, провайдер блокирует WebRTC.', 'error');
      }
    };
    return pc;
  }

  function markActive() {
    if (!call) return;
    if (call.status === 'active') return;
    call.status = 'active';
    call.startedAt = Date.now();
    if (call.timeout) { clearTimeout(call.timeout); call.timeout = null; }
    render();
    if (!call.timer) {
      call.timer = setInterval(() => {
        if (!call || !call.startedAt) return;
        const el = document.querySelector('[data-call-timer]');
        if (el) el.textContent = clock((Date.now() - call.startedAt) / 1000);
      }, 1000);
    }
  }

  async function makeOffer() {
    if (!call) return;
    const pc = ensurePeer();
    if (!pc) return;
    try {
      const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: false });
      await pc.setLocalDescription(offer);
      signal('offer', { sdp: pc.localDescription.sdp });
      render();
    } catch (e) {
      signal('end', { reason: 'error' });
      cleanup();
      UI.toast('Не удалось установить соединение', 'error');
    }
  }

  async function flush() {
    if (!call || !call.pc || !call.pc.remoteDescription) return;
    const list = call.pending.splice(0);
    for (const candidate of list) {
      try { await call.pc.addIceCandidate(candidate); } catch (e) { /* ignore */ }
    }
  }

  function cleanup() {
    if (!call) return;
    if (call.timeout) clearTimeout(call.timeout);
    if (call.timer) clearInterval(call.timer);
    stopStream(call.localStream);
    try { if (call.pc) call.pc.close(); } catch (e) { /* ignore */ }
    call = null;
    render();
  }

  function end(reason) {
    if (!call) return;
    signal('end', { reason: reason || 'hangup' });
    const wasActive = call.status === 'active';
    const seconds = wasActive && call.startedAt ? Math.round((Date.now() - call.startedAt) / 1000) : 0;
    const peerId = call.peerId;
    cleanup();
    if (wasActive && seconds > 2) addCallMessage(peerId, seconds);
  }

  function addCallMessage(peerId, seconds) {
    const friend = Store.getFriend(peerId);
    if (!friend) return;
    Store.addMessage(peerId, {
      id: UI.uid('call_'), from: Store.identity.id, at: Date.now(), kind: 'call',
      text: 'Звонок · ' + clock(seconds), status: 'read', dir: 'out'
    });
    UI.renderSide();
    if (UI.state.activeId === peerId) global.NebulaChat.renderMessages();
  }

  /* ── Обработка событий ─────────────────────────────────────── */

  function handle(ev) {
    if (!ev || !ev.action || !ev.callId) return;
    const friend = Store.getFriend(ev.from);
    if (!friend) return;

    switch (ev.action) {
      case 'invite': {
        if (call) {
          if (call.peerId === friend.id && call.id === ev.callId) return;
          UI.sendEncryptedEvent(friend.id, { t: 'call', action: 'reject', callId: ev.callId, reason: 'busy' }).catch(() => {});
          return;
        }
        call = {
          id: ev.callId, peerId: friend.id, direction: 'in', status: 'incoming',
          pc: null, localStream: null, remoteStream: null, pending: [],
          muted: false, minimized: false, startedAt: 0, timer: null, timeout: null
        };
        render();
        notifyIncoming(friend);
        break;
      }
      case 'accept': {
        if (!call || call.id !== ev.callId || call.direction !== 'out') return;
        call.status = 'connecting';
        if (call.timeout) { clearTimeout(call.timeout); call.timeout = null; }
        render();
        makeOffer();
        break;
      }
      case 'reject': {
        if (!call || call.id !== ev.callId) return;
        const reason = ev.reason || '';
        cleanup();
        if (reason === 'busy') UI.toast(friend.name + ' уже разговаривает', 'info');
        else if (reason === 'media') UI.toast('У собеседника нет доступа к микрофону', 'error');
        else UI.toast('Звонок отклонён', 'info');
        break;
      }
      case 'end': {
        if (!call || call.id !== ev.callId) return;
        const wasIncoming = call.status === 'incoming';
        const wasActive = call.status === 'active';
        const seconds = wasActive && call.startedAt ? Math.round((Date.now() - call.startedAt) / 1000) : 0;
        cleanup();
        if (wasActive) {
          UI.toast('Звонок завершён', 'info');
          if (seconds > 2) addCallMessage(friend.id, seconds);
        } else if (wasIncoming) UI.toast('Звонок отменён', 'info');
        else UI.toast(ev.reason === 'no-answer' ? 'Пользователь не отвечает' : 'Звонок завершён', 'info');
        break;
      }
      case 'offer': {
        if (!call || call.id !== ev.callId || !ev.sdp) return;
        (async () => {
          try {
            const pc = ensurePeer();
            if (!pc) return;
            await pc.setRemoteDescription({ type: 'offer', sdp: ev.sdp });
            await flush();
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            signal('answer', { sdp: pc.localDescription.sdp });
            render();
          } catch (e) {
            signal('end', { reason: 'error' });
            cleanup();
            UI.toast('Не удалось установить соединение', 'error');
          }
        })();
        break;
      }
      case 'answer': {
        if (!call || call.id !== ev.callId || !ev.sdp) return;
        (async () => {
          try {
            const pc = ensurePeer();
            if (!pc) return;
            await pc.setRemoteDescription({ type: 'answer', sdp: ev.sdp });
            await flush();
            render();
          } catch (e) {
            signal('end', { reason: 'error' });
            cleanup();
            UI.toast('Не удалось установить соединение', 'error');
          }
        })();
        break;
      }
      case 'ice': {
        if (!call || call.id !== ev.callId || !ev.candidate) return;
        if (call.pc && call.pc.remoteDescription) {
          call.pc.addIceCandidate(ev.candidate).catch(() => {});
        } else {
          call.pending.push(ev.candidate);
        }
        break;
      }
      default: break;
    }
  }

  function notifyIncoming(friend) {
    if (document.hasFocus() && document.visibilityState === 'visible') return;
    try {
      if (global.nebula && typeof global.nebula.notify === 'function') {
        global.nebula.notify({ title: 'Входящий звонок', body: friend.name + ' звонит вам в Nebula', friendId: friend.id, type: 'call' }).catch(() => {});
      } else if (global.NebulaAndroid && typeof global.NebulaAndroid.notify === 'function') {
        global.NebulaAndroid.notify('Входящий звонок', friend.name + ' звонит вам в Nebula', friend.id);
      }
    } catch (e) { /* ignore */ }
    UI.playSound();
  }

  /* ── Отрисовка ─────────────────────────────────────────────── */

  function clock(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0');
  }

  function render() {
    const host = root();
    if (!call) {
      host.innerHTML = '';
      host.className = '';
      return;
    }
    const friend = Store.getFriend(call.peerId) || { name: 'Nebula' };
    const timer = call.status === 'active' ? clock((Date.now() - call.startedAt) / 1000) :
      call.status === 'ringing' ? 'Звоним…' : 'Соединяем…';
    host.className = 'call-root' + (call.status === 'active' ? ' active' : '') + (call.minimized ? ' minimized' : '');

    if (call.minimized) {
      host.innerHTML = '<div class="call-layer"><div class="call-mini">' +
        UI.avatarHtml(friend, 34, true) +
        '<span class="call-mini-meta"><b>' + esc(friend.name) + '</b><span data-call-timer>' + esc(timer) + '</span></span>' +
        '<button class="call-mini-btn' + (call.muted ? ' off' : '') + '" data-call-action="mute" title="Микрофон">' + (call.muted ? I.micOff : I.mic) + '</button>' +
        '<button class="call-mini-btn" data-call-action="expand" title="Развернуть">' + I.users + '</button>' +
        '<button class="call-mini-btn danger" data-call-action="hangup" title="Завершить">' + I.phoneOff + '</button>' +
      '</div></div>';
      return;
    }

    if (call.status === 'incoming') {
      host.innerHTML = '<div class="call-layer"><div class="call-card">' +
        '<div class="call-avatar">' + UI.avatarHtml(friend, 92, true) + '</div>' +
        '<p class="call-eyebrow">ВХОДЯЩИЙ ЗВОНОК</p>' +
        '<h2 class="call-name">' + esc(friend.name) + '</h2>' +
        '<p class="call-hint">Аудиозвонок · Nebula P2P</p>' +
        '<div class="call-actions">' +
          '<button class="call-round decline" data-call-action="decline" title="Отклонить">' + I.phoneOff + '</button>' +
          '<button class="call-round accept" data-call-action="accept" title="Принять">' + I.phone + '</button>' +
        '</div></div></div>';
      return;
    }

    const active = call.status === 'active';
    host.innerHTML = '<div class="call-layer"><div class="call-card">' +
      '<button class="call-collapse" data-call-action="minimize" title="Свернуть">' + I.close + '</button>' +
      '<div class="call-avatar">' + UI.avatarHtml(friend, 92, true) + '</div>' +
      '<p class="call-eyebrow">' + (active ? 'ЗВОНОК' : 'СОЕДИНЕНИЕ') + '</p>' +
      '<h2 class="call-name">' + esc(friend.name) + '</h2>' +
      '<p class="call-hint" data-call-timer>' + esc(timer) + '</p>' +
      '<div class="call-actions">' +
        '<button class="call-round' + (call.muted ? ' off' : '') + '" data-call-action="mute" title="' + (call.muted ? 'Включить микрофон' : 'Выключить микрофон') + '">' + (call.muted ? I.micOff : I.mic) + '</button>' +
        '<button class="call-round decline" data-call-action="hangup" title="Завершить">' + I.phoneOff + '</button>' +
      '</div></div><audio id="call-audio" autoplay playsinline></audio></div>';

    const audio = document.getElementById('call-audio');
    if (audio && call.remoteStream) {
      audio.srcObject = call.remoteStream;
      audio.play().catch(() => {});
    }
  }

  (function init() {
    const host = root();
    host.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-call-action]');
      if (!btn) return;
      const action = btn.dataset.callAction;
      if (action === 'accept') accept();
      else if (action === 'decline') decline();
      else if (action === 'hangup') hangup();
      else if (action === 'mute') toggleMute();
      else if (action === 'minimize' || action === 'expand') minimize();
    });
    global.addEventListener('beforeunload', () => {
      if (call) signal('end', { reason: 'window' });
    });
  })();

  global.NebulaCalls = {
    start, handle, hangup, decline, accept, toggleMute, minimize,
    active: () => call, hasActive: () => !!call
  };
})(typeof window !== 'undefined' ? window : globalThis);
