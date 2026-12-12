'use strict';

/* ============================================================
   Nebula — транспорт через публичный MQTT-relay (WSS)
   Сервер не хранит аккаунты и переписку: только передаёт пакеты.
   ============================================================ */

(function (global) {
  const BASE = 'nebula/v1';
  // Порядок важен: публичный EMQX не доставляет retained-пакеты, поэтому он
  // оставлен только как последний резерв для сообщений в реальном времени.
  const RELAYS = [
    { name: 'HiveMQ', url: 'wss://broker.hivemq.com:8884/mqtt' },
    { name: 'Mosquitto', url: 'wss://test.mosquitto.org:8081/mqtt' },
    { name: 'EMQX', url: 'wss://broker.emqx.io:8084/mqtt' }
  ];

  function parseJson(text) {
    try {
      return JSON.parse(String(text || ''));
    } catch (e) {
      return null;
    }
  }

  function shortId() {
    return Math.random().toString(36).slice(2, 10);
  }

  const Net = {
    BASE,
    RELAYS,
    identity: null,
    handlers: {},
    client: null,
    connected: false,
    relayIndex: 0,
    relayName: '',
    friendIds: new Set(),
    adminGroupIds: new Set(),
    catalog: new Map(),
    _catalogTimer: null,
    _manual: false,
    _retry: null,
    _heartbeat: null,
    _failCount: 0,
    _lastError: '',

    topics(id) {
      return {
        inbox: BASE + '/u/' + id + '/m/+',
        request: BASE + '/u/' + id + '/r/+',
        accept: BASE + '/u/' + id + '/a/+',
        event: BASE + '/u/' + id + '/e',
        group: BASE + '/u/' + id + '/g/+',
        status: BASE + '/u/' + id + '/s',
        message: (msgId) => BASE + '/u/' + id + '/m/' + msgId,
        requestFor: (reqId) => BASE + '/u/' + id + '/r/' + reqId,
        acceptFor: (reqId) => BASE + '/u/' + id + '/a/' + reqId,
        groupFor: (pid) => BASE + '/u/' + id + '/g/' + pid
      };
    },

    catalogTopic(gid) {
      return BASE + '/c/' + gid;
    },

    groupJoinTopic(gid) {
      return BASE + '/g/' + gid + '/j/+';
    },

    groupJoinFor(gid, reqId) {
      return BASE + '/g/' + gid + '/j/' + reqId;
    },

    start(identity, relayIndex, handlers) {
      this.stop(true);
      this.identity = identity;
      this.handlers = handlers || {};
      this.relayIndex = Math.max(0, Math.min(RELAYS.length - 1, Number(relayIndex) || 0));
      this._manual = false;
      this._failCount = 0;
      this._connect();
    },

    stop(silent) {
      this._manual = true;
      if (this._retry) clearTimeout(this._retry);
      this._retry = null;
      if (this._heartbeat) clearInterval(this._heartbeat);
      this._heartbeat = null;
      if (this._catalogTimer) clearTimeout(this._catalogTimer);
      this._catalogTimer = null;
      if (this.client) {
        const client = this.client;
        this.client = null;
        try { client.removeAllListeners(); } catch (e) { /* ignore */ }
        try { client.end(true); } catch (e) { /* ignore */ }
      }
      const was = this.connected;
      this.connected = false;
      if (was && !silent) this._emitStatus('offline');
    },

    setRelay(index) {
      const next = Math.max(0, Math.min(RELAYS.length - 1, Number(index) || 0));
      if (next === this.relayIndex && this.connected) return;
      this.relayIndex = next;
      if (!this.identity) return;
      const identity = this.identity;
      const handlers = this.handlers;
      this.start(identity, next, handlers);
    },

    syncFriends(ids) {
      this.friendIds = new Set((ids || []).filter(Boolean));
      if (!this.connected || !this.client) return;
      const list = [...this.friendIds].map((id) => this.topics(id).status);
      if (list.length) this.client.subscribe(list, { qos: 1 }, () => {});
    },

    subscribeFriend(id) {
      if (!id) return;
      this.friendIds.add(id);
      if (!this.connected || !this.client) return;
      this.client.subscribe(this.topics(id).status, { qos: 1 }, () => {});
    },

    syncGroups(groups) {
      this.adminGroupIds = new Set(
        (groups || [])
          .filter((g) => g && g.id && (g.role === 'owner' || g.role === 'admin'))
          .map((g) => g.id)
      );
      if (!this.connected || !this.client) return;
      const list = [...this.adminGroupIds].map((id) => this.groupJoinTopic(id));
      if (list.length) this.client.subscribe(list, { qos: 1 }, () => {});
    },

    discoverCatalog(waitMs) {
      if (!this.connected || !this.client) return false;
      const client = this.client;
      const topic = BASE + '/c/+';
      this.catalog = new Map();
      try {
        client.subscribe(topic, { qos: 1 }, () => {});
      } catch (e) {
        return false;
      }
      if (this._catalogTimer) clearTimeout(this._catalogTimer);
      this._catalogTimer = setTimeout(() => {
        this._catalogTimer = null;
        try {
          if (typeof client.unsubscribe === 'function') client.unsubscribe(topic, () => {});
        } catch (e) { /* ignore */ }
        if (typeof this.handlers.onCatalogDone === 'function') {
          try { this.handlers.onCatalogDone([...this.catalog.values()]); } catch (e) { /* ignore */ }
        }
      }, Math.max(800, Number(waitMs) || 2600));
      return true;
    },

    _emitStatus(state, detail) {
      if (typeof this.handlers.onStatus === 'function') {
        try {
          this.handlers.onStatus({
            state,
            connected: state === 'online',
            relayIndex: this.relayIndex,
            relayName: this.relayName || RELAYS[this.relayIndex].name,
            detail: detail || this._lastError || ''
          });
        } catch (e) { /* ignore */ }
      }
    },

    _connect() {
      if (this._manual || !this.identity) return;
      if (this._retry) clearTimeout(this._retry);
      this._retry = null;
      if (this.client) {
        try { this.client.removeAllListeners(); this.client.end(true); } catch (e) { /* ignore */ }
        this.client = null;
      }
      if (!global.mqtt || typeof global.mqtt.connect !== 'function') {
        this._lastError = 'MQTT-клиент не загрузился';
        this._emitStatus('error', this._lastError);
        return;
      }

      const relay = RELAYS[this.relayIndex];
      this.relayName = relay.name;
      this._emitStatus('connecting');
      const my = this.topics(this.identity.id);
      const clientId = 'nbl_' + this.identity.id.slice(0, 12).toLowerCase() + '_' + shortId();
      let settled = false;

      let client;
      try {
        client = global.mqtt.connect(relay.url, {
          clientId,
          clean: true,
          keepalive: 30,
          connectTimeout: 14000,
          reconnectPeriod: 0,
          protocolVersion: 4,
          resubscribe: false,
          will: {
            topic: my.status,
            payload: JSON.stringify({ t: 'status', id: this.identity.id, online: false, at: Date.now() }),
            qos: 1,
            retain: true
          }
        });
      } catch (err) {
        this._lastError = err && err.message ? err.message : String(err);
        this._fail('relay');
        return;
      }

      this.client = client;

      const failTimer = setTimeout(() => {
        if (!settled) {
          this._lastError = 'Relay не ответил вовремя';
          this._fail('timeout');
        }
      }, 16000);

      client.on('connect', () => {
        settled = true;
        clearTimeout(failTimer);
        if (this.client !== client) return;
        this.connected = true;
        this._failCount = 0;
        this._lastError = '';
        const topics = [
          my.inbox,
          my.request,
          my.accept,
          my.event,
          my.group
        ];
        for (const id of this.friendIds) topics.push(this.topics(id).status);
        for (const id of this.adminGroupIds) topics.push(this.groupJoinTopic(id));
        client.subscribe(topics, { qos: 1 }, (err) => {
          if (err) console.warn('[net] подписка:', err.message);
        });
        this._publishStatus(true);
        this._flushOutbox();
        this._startHeartbeat();
        this._emitStatus('online');
      });

      client.on('message', (topic, payload) => {
        if (this.client !== client) return;
        const text = payload ? payload.toString() : '';
        if (!text) return;
        const data = parseJson(text);
        if (!data) return;
        const prefix = BASE + '/u/' + this.identity.id + '/';
        if (topic.startsWith(prefix)) {
          const rest = topic.slice(prefix.length);
          const slash = rest.indexOf('/');
          const kind = slash >= 0 ? rest.slice(0, slash) : rest;
          const tail = slash >= 0 ? rest.slice(slash + 1) : '';
          this._receive(kind, data, topic, tail);
          return;
        }
        if (topic.startsWith(BASE + '/c/')) {
          const gid = topic.slice((BASE + '/c/').length);
          if (!gid) return;
          this.catalog.set(gid, data);
          if (typeof this.handlers.onCatalog === 'function') {
            try { this.handlers.onCatalog(data, gid); } catch (e) { /* ignore */ }
          }
          return;
        }
        if (topic.startsWith(BASE + '/g/')) {
          const rest = topic.slice((BASE + '/g/').length).split('/');
          if (rest.length >= 3 && rest[1] === 'j') {
            if (typeof this.handlers.onJoinRequest === 'function') {
              try { this.handlers.onJoinRequest(data, topic, rest[0], rest[2]); } catch (e) { /* ignore */ }
            }
          }
          return;
        }
        const statusMatch = /^nebula\/v1\/u\/([^/]+)\/s$/.exec(topic);
        if (statusMatch) {
          this._receive('friend-status', data, topic, statusMatch[1]);
        }
      });

      client.on('error', (err) => {
        this._lastError = err && err.message ? err.message : String(err);
        console.warn('[net]', this._lastError);
        if (!settled) {
          settled = true;
          clearTimeout(failTimer);
          this._fail('error');
        }
      });

      client.on('close', () => {
        clearTimeout(failTimer);
        if (this.client !== client) return;
        const wasOnline = this.connected;
        this.connected = false;
        if (wasOnline) this._emitStatus('offline');
        if (!settled) {
          settled = true;
          this._failCount += 1;
        }
        if (this._manual) return;
        this._scheduleReconnect(wasOnline ? 1200 : 2500);
      });
    },

    _fail(reason) {
      this._lastError = reason === 'timeout' ? 'Relay не ответил' : (this._lastError || 'Ошибка подключения');
      this._failCount += 1;
      if (this.client) {
        try { this.client.end(true); } catch (e) { /* ignore */ }
      }
      this.connected = false;
      this._emitStatus('offline', this._lastError);
      if (this._manual) return;
      this._scheduleReconnect(1200);
    },

    _scheduleReconnect(delay) {
      if (this._manual) return;
      if (this._retry) clearTimeout(this._retry);
      this._retry = setTimeout(() => {
        this._retry = null;
        if (this._manual) return;
        if (this._failCount >= 2) {
          this._failCount = 0;
          this.relayIndex = (this.relayIndex + 1) % RELAYS.length;
        }
        this._connect();
      }, Math.max(600, delay || 2000));
    },

    _startHeartbeat() {
      if (this._heartbeat) clearInterval(this._heartbeat);
      this._heartbeat = setInterval(() => {
        if (this.connected) this._publishStatus(true);
      }, 35000);
    },

    _publishStatus(online) {
      if (!this.connected || !this.client || !this.identity) return;
      const topic = this.topics(this.identity.id).status;
      const payload = JSON.stringify({
        t: 'status',
        id: this.identity.id,
        online: !!online,
        at: Date.now()
      });
      this.client.publish(topic, payload, { qos: 1, retain: true }, () => {});
    },

    goOffline() {
      if (this.connected && this.client) this._publishStatus(false);
    },

    _receive(kind, data, topic, tail) {
      const h = this.handlers;
      if (kind === 'm') {
        if (typeof h.onMessage === 'function') h.onMessage(data, topic, tail);
      } else if (kind === 'r') {
        if (typeof h.onRequest === 'function') h.onRequest(data, topic, tail);
      } else if (kind === 'a') {
        if (typeof h.onAccept === 'function') h.onAccept(data, topic, tail);
      } else if (kind === 'e') {
        if (typeof h.onEvent === 'function') h.onEvent(data, topic);
      } else if (kind === 'g') {
        if (typeof h.onGroupPackage === 'function') h.onGroupPackage(data, topic);
      } else if (kind === 'friend-status') {
        if (typeof h.onPresence === 'function') h.onPresence(data, tail);
      }
    },

    _publish(topic, payload, opts, meta) {
      const text = typeof payload === 'string' ? payload : JSON.stringify(payload);
      if (this.connected && this.client) {
        return new Promise((resolve) => {
          let done = false;
          const finish = (ok) => {
            if (done) return;
            done = true;
            if (ok && meta && typeof this.handlers.onPublished === 'function') {
              try { this.handlers.onPublished(meta); } catch (e) { /* ignore */ }
            }
            resolve(ok);
          };
          try {
            this.client.publish(topic, text, opts, (err) => finish(!err));
          } catch (e) {
            finish(false);
          }
          setTimeout(() => finish(false), 12000);
        });
      }
      this._enqueue(topic, text, opts, meta);
      return Promise.resolve(false);
    },

    _enqueue(topic, text, opts, meta) {
      if (!global.NebulaStore) return;
      const store = global.NebulaStore;
      store.outbox.push({ topic, payload: text, opts: opts || {}, at: Date.now(), meta: meta || null });
      store.saveOutbox();
      if (meta && typeof this.handlers.onQueued === 'function') {
        try { this.handlers.onQueued(meta); } catch (e) { /* ignore */ }
      }
    },

    _flushOutbox() {
      if (!global.NebulaStore || !this.connected || !this.client) return;
      const store = global.NebulaStore;
      const items = store.outbox.slice();
      if (!items.length) return;
      store.outbox = [];
      store.saveOutbox();
      const send = (index) => {
        if (index >= items.length) return;
        const item = items[index];
        const next = () => setTimeout(() => send(index + 1), 60);
        try {
          this.client.publish(item.topic, item.payload, item.opts || { qos: 1 }, (err) => {
            if (!err && item.meta && typeof this.handlers.onPublished === 'function') {
              try { this.handlers.onPublished(item.meta); } catch (e) { /* ignore */ }
            }
            if (err) {
              store.outbox.push(item);
              store.saveOutbox();
            }
            next();
          });
        } catch (e) {
          store.outbox.push(item);
          store.saveOutbox();
          next();
        }
      };
      send(0);
    },

    sendGroupPackage(targetId, payload) {
      const topic = this.topics(targetId).groupFor(payload.gid + '.' + (payload.rev || 0) + '.' + (payload.t || 'group'));
      return this._publish(topic, payload, { qos: 1, retain: true });
    },

    sendJoinRequest(groupId, payload) {
      return this._publish(this.groupJoinFor(groupId, payload.id), payload, { qos: 1, retain: true });
    },

    publishCatalog(group) {
      const payload = {
        v: 1,
        id: group.id,
        type: group.type,
        name: String(group.name || '').slice(0, 80),
        about: String(group.about || '').slice(0, 240),
        avatar: group.avatar || '',
        color: group.color || '',
        owner: group.owner || '',
        ownerName: String(group.ownerName || '').slice(0, 60),
        count: (group.members || []).length,
        at: Date.now()
      };
      return this._publish(this.catalogTopic(group.id), payload, { qos: 1, retain: true });
    },

    clearCatalog(groupId) {
      return this._publish(this.catalogTopic(groupId), '', { qos: 1, retain: true });
    },

    clearGroupJoin(groupId, reqId) {
      return this._publish(this.groupJoinFor(groupId, reqId), '', { qos: 1, retain: true });
    },

    clearRetained(topic) {
      if (!this.connected || !this.client || !topic) return;
      this.client.publish(topic, '', { qos: 1, retain: true }, () => {});
    },

    sendMessage(friendId, envelope, meta) {
      const topic = this.topics(friendId).message(envelope.id);
      return this._publish(topic, envelope, { qos: 1, retain: true }, meta || { friendId, msgId: envelope.id });
    },

    sendRequest(targetId, payload) {
      const topic = this.topics(targetId).requestFor(payload.id);
      return this._publish(topic, payload, { qos: 1, retain: true });
    },

    sendAccept(targetId, payload) {
      const topic = this.topics(targetId).acceptFor(payload.id);
      return this._publish(topic, payload, { qos: 1, retain: true });
    },

    sendEvent(friendId, event) {
      const payload = { at: Date.now(), ...event, from: this.identity ? this.identity.id : event.from };
      return this._publish(this.topics(friendId).event, payload, { qos: 1, retain: false });
    },

    sendReceipt(friendId, ids, type) {
      if (!ids || !ids.length) return Promise.resolve(true);
      return this.sendEvent(friendId, { t: type || 'read', ids: ids.slice(0, 50) });
    }
  };

  global.NebulaNet = Net;
})(typeof window !== 'undefined' ? window : globalThis);
