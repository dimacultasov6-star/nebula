'use strict';

/* ============================================================
   Nebula — локальное хранилище: профиль, друзья, переписка
   Ничего не отправляется на серверы, кроме шифрованных пакетов.
   ============================================================ */

(function (global) {
  const PREFIX = 'nebula.v2.';
  const KEYS = {
    identity: PREFIX + 'identity',
    profile: PREFIX + 'profile',
    friends: PREFIX + 'friends',
    requests: PREFIX + 'requests',
    chats: PREFIX + 'chats',
    settings: PREFIX + 'settings',
    blocked: PREFIX + 'blocked',
    outbox: PREFIX + 'outbox',
    groups: PREFIX + 'groups',
    groupChats: PREFIX + 'groupChats',
    joinPending: PREFIX + 'joinPending'
  };

  const MAX_MESSAGES = 800;

  const DEFAULT_SETTINGS = {
    notifications: true,
    sound: true,
    closeToTray: true,
    relay: 0,
    sendOnEnter: true
  };

  function readJson(key, fallback) {
    try {
      const raw = global.localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed == null ? fallback : parsed;
    } catch (e) {
      return fallback;
    }
  }

  function writeJson(key, value) {
    try {
      global.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      console.error('[store] не удалось сохранить', key, e && e.message);
      return false;
    }
  }

  function removeKey(key) {
    try { global.localStorage.removeItem(key); } catch (e) { /* ignore */ }
  }

  let dbPromise = null;

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!global.indexedDB) return reject(new Error('IndexedDB недоступен'));
      const req = global.indexedDB.open('nebula-v2', 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('attachments')) db.createObjectStore('attachments');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('IndexedDB не открылся'));
    });
    return dbPromise;
  }

  async function idb(mode, fn) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('attachments', mode);
      const store = tx.objectStore('attachments');
      let request;
      try {
        request = fn(store);
      } catch (e) {
        reject(e);
        return;
      }
      tx.oncomplete = () => resolve(request && request.result);
      tx.onerror = () => reject(tx.error || new Error('Ошибка IndexedDB'));
      tx.onabort = () => reject(tx.error || new Error('Транзакция отменена'));
    });
  }

  const Store = {
    KEYS,
    DEFAULT_SETTINGS,
    identity: null,
    profile: null,
    friends: [],
    requests: { incoming: [], outgoing: [] },
    chats: {},
    settings: { ...DEFAULT_SETTINGS },
    blocked: [],
    outbox: [],
    groups: [],
    groupChats: {},
    joinPending: [],

    load() {
      this.identity = readJson(KEYS.identity, null);
      this.profile = readJson(KEYS.profile, null);
      this.friends = readJson(KEYS.friends, []);
      this.requests = readJson(KEYS.requests, { incoming: [], outgoing: [] });
      if (!this.requests.incoming) this.requests.incoming = [];
      if (!this.requests.outgoing) this.requests.outgoing = [];
      this.chats = readJson(KEYS.chats, {});
      this.settings = { ...DEFAULT_SETTINGS, ...readJson(KEYS.settings, {}) };
      this.blocked = readJson(KEYS.blocked, []);
      this.outbox = readJson(KEYS.outbox, []);
      this.groups = readJson(KEYS.groups, []);
      if (!Array.isArray(this.groups)) this.groups = [];
      this.groups.forEach((g) => {
        if (!Array.isArray(g.members)) g.members = [];
        if (!Array.isArray(g.keys)) g.keys = [];
        if (!Array.isArray(g.joinRequests)) g.joinRequests = [];
      });
      this.groupChats = readJson(KEYS.groupChats, {});
      this.joinPending = readJson(KEYS.joinPending, []);
      if (!Array.isArray(this.joinPending)) this.joinPending = [];
      return this;
    },

    hasIdentity() {
      return !!(this.identity && this.identity.id && this.identity.priv && this.profile && this.profile.name);
    },

    saveIdentity(identity) {
      this.identity = identity;
      writeJson(KEYS.identity, identity);
    },

    saveProfile(profile) {
      this.profile = { ...(this.profile || {}), ...profile };
      writeJson(KEYS.profile, this.profile);
      return this.profile;
    },

    saveFriends() {
      writeJson(KEYS.friends, this.friends);
    },

    saveRequests() {
      writeJson(KEYS.requests, this.requests);
    },

    saveChats() {
      writeJson(KEYS.chats, this.chats);
    },

    saveSettings(next) {
      this.settings = { ...this.settings, ...(next || {}) };
      writeJson(KEYS.settings, this.settings);
      return this.settings;
    },

    saveBlocked() {
      writeJson(KEYS.blocked, this.blocked);
    },

    saveOutbox() {
      writeJson(KEYS.outbox, this.outbox.slice(-200));
    },

    getFriend(id) {
      return this.friends.find((f) => f.id === id) || null;
    },

    addFriend(friend) {
      if (!friend || !friend.id || friend.id === (this.identity && this.identity.id)) return null;
      if (this.isBlocked(friend.id)) return null;
      const existing = this.getFriend(friend.id);
      if (existing) {
        Object.assign(existing, friend, { id: existing.id });
        this.saveFriends();
        return existing;
      }
      const record = {
        id: friend.id,
        name: friend.name || 'Друг',
        avatar: friend.avatar || '',
        color: friend.color || '',
        pub: friend.pub || '',
        addedAt: Date.now(),
        lastSeen: friend.lastSeen || 0,
        online: !!friend.online,
        unread: 0,
        lastMessage: null
      };
      this.friends.unshift(record);
      this.saveFriends();
      return record;
    },

    updateFriend(id, patch) {
      const friend = this.getFriend(id);
      if (!friend) return null;
      Object.assign(friend, patch);
      this.saveFriends();
      return friend;
    },

    removeFriend(id) {
      this.friends = this.friends.filter((f) => f.id !== id);
      delete this.chats[id];
      this.saveFriends();
      this.saveChats();
    },

    /* ── Группы и каналы ─────────────────────────────────────── */

    saveGroups() {
      writeJson(KEYS.groups, this.groups);
    },

    saveGroupChats() {
      writeJson(KEYS.groupChats, this.groupChats);
    },

    saveJoinPending() {
      writeJson(KEYS.joinPending, this.joinPending.slice(-60));
    },

    getGroup(id) {
      return this.groups.find((g) => g.id === id) || null;
    },

    addGroup(group) {
      if (!group || !group.id) return null;
      const existing = this.getGroup(group.id);
      if (existing) {
        Object.assign(existing, group, { id: existing.id });
        this.saveGroups();
        return existing;
      }
      const record = {
        type: 'group',
        name: 'Группа',
        about: '',
        avatar: '',
        color: '',
        owner: '',
        role: 'member',
        members: [],
        keys: [],
        keyVersion: 1,
        rev: 1,
        catalog: false,
        joinRequests: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
        unread: 0,
        lastMessage: null,
        ...group
      };
      this.groups.unshift(record);
      this.saveGroups();
      return record;
    },

    updateGroup(id, patch) {
      const group = this.getGroup(id);
      if (!group) return null;
      Object.assign(group, patch);
      group.updatedAt = Date.now();
      this.saveGroups();
      return group;
    },

    removeGroup(id) {
      this.groups = this.groups.filter((g) => g.id !== id);
      delete this.groupChats[id];
      this.joinPending = this.joinPending.filter((gid) => gid !== id);
      this.saveGroups();
      this.saveGroupChats();
      this.saveJoinPending();
    },

    groupMessages(groupId) {
      if (!this.groupChats[groupId]) this.groupChats[groupId] = [];
      return this.groupChats[groupId];
    },

    addGroupMessage(groupId, message) {
      const list = this.groupMessages(groupId);
      const index = list.findIndex((m) => m.id === message.id);
      if (index >= 0) {
        list[index] = { ...list[index], ...message };
      } else {
        list.push(message);
        list.sort((a, b) => (a.at || 0) - (b.at || 0));
        if (list.length > MAX_MESSAGES) list.splice(0, list.length - MAX_MESSAGES);
      }
      this.saveGroupChats();
      const group = this.getGroup(groupId);
      if (group) {
        const last = list[list.length - 1];
        if (last && (!group.lastMessage || (last.at || 0) >= (group.lastMessage.at || 0))) {
          group.lastMessage = {
            at: last.at,
            kind: last.kind,
            text: last.text || (last.kind === 'voice' ? 'Голосовое сообщение' : last.kind === 'image' ? 'Изображение' : last.kind === 'file' ? 'Файл' : ''),
            from: last.from || ''
          };
          this.saveGroups();
        }
      }
      return message;
    },

    updateGroupMessage(groupId, messageId, patch) {
      const list = this.groupMessages(groupId);
      const item = list.find((m) => typeof m.id === 'string' && (m.id === messageId || m.id.startsWith(messageId + '.')));
      if (!item) return null;
      Object.assign(item, patch);
      this.saveGroupChats();
      return item;
    },

    markGroupRead(groupId) {
      const group = this.getGroup(groupId);
      if (group && group.unread) {
        group.unread = 0;
        this.saveGroups();
      }
    },

    incGroupUnread(groupId) {
      const group = this.getGroup(groupId);
      if (!group) return;
      group.unread = (group.unread || 0) + 1;
      this.saveGroups();
    },

    clearGroupChat(groupId) {
      this.groupChats[groupId] = [];
      const group = this.getGroup(groupId);
      if (group) {
        group.lastMessage = null;
        group.unread = 0;
        this.saveGroups();
      }
      this.saveGroupChats();
    },

    isJoinPending(groupId) {
      return this.joinPending.includes(groupId);
    },

    addJoinPending(groupId) {
      if (!this.joinPending.includes(groupId)) this.joinPending.push(groupId);
      this.saveJoinPending();
    },

    removeJoinPending(groupId) {
      this.joinPending = this.joinPending.filter((gid) => gid !== groupId);
      this.saveJoinPending();
    },

    isBlocked(id) {
      return this.blocked.includes(id);
    },

    block(id) {
      if (!this.blocked.includes(id)) this.blocked.push(id);
      this.saveBlocked();
      this.removeFriend(id);
    },

    unblock(id) {
      this.blocked = this.blocked.filter((x) => x !== id);
      this.saveBlocked();
    },

    messages(friendId) {
      if (!this.chats[friendId]) this.chats[friendId] = [];
      return this.chats[friendId];
    },

    addMessage(friendId, message) {
      const list = this.messages(friendId);
      const index = list.findIndex((m) => m.id === message.id);
      if (index >= 0) {
        list[index] = { ...list[index], ...message };
      } else {
        list.push(message);
        list.sort((a, b) => (a.at || 0) - (b.at || 0));
        if (list.length > MAX_MESSAGES) list.splice(0, list.length - MAX_MESSAGES);
      }
      this.saveChats();
      const friend = this.getFriend(friendId);
      if (friend) {
        const last = list[list.length - 1];
        if (last && (!friend.lastMessage || (last.at || 0) >= (friend.lastMessage.at || 0))) {
          friend.lastMessage = {
            at: last.at,
            kind: last.kind,
            text: last.text || (last.kind === 'voice' ? 'Голосовое сообщение' : last.kind === 'image' ? 'Изображение' : last.kind === 'file' ? 'Файл' : '')
          };
          this.saveFriends();
        }
      }
      return message;
    },

    updateMessage(friendId, messageId, patch) {
      const list = this.messages(friendId);
      const item = list.find((m) => m.id === messageId);
      if (!item) return null;
      Object.assign(item, patch);
      this.saveChats();
      return item;
    },

    markRead(friendId) {
      const friend = this.getFriend(friendId);
      if (friend && friend.unread) {
        friend.unread = 0;
        this.saveFriends();
      }
    },

    incUnread(friendId) {
      const friend = this.getFriend(friendId);
      if (!friend) return;
      friend.unread = (friend.unread || 0) + 1;
      this.saveFriends();
    },

    unreadTotal() {
      return this.friendsUnreadTotal() + this.groupsUnreadTotal();
    },

    friendsUnreadTotal() {
      return this.friends.reduce((sum, f) => sum + (f.unread || 0), 0);
    },

    groupsUnreadTotal() {
      return this.groups.reduce((sum, g) => sum + (g.unread || 0), 0);
    },

    clearChat(friendId) {
      this.chats[friendId] = [];
      const friend = this.getFriend(friendId);
      if (friend) {
        friend.lastMessage = null;
        friend.unread = 0;
        this.saveFriends();
      }
      this.saveChats();
    },

    upsertIncoming(request) {
      if (!request || !request.id) return false;
      const list = this.requests.incoming;
      const index = list.findIndex((r) => r.id === request.id);
      if (index >= 0) list[index] = { ...list[index], ...request };
      else list.unshift(request);
      this.requests.incoming = list.slice(0, 80);
      this.saveRequests();
      return index < 0;
    },

    removeIncoming(id) {
      this.requests.incoming = this.requests.incoming.filter((r) => r.id !== id);
      this.saveRequests();
    },

    addOutgoing(request) {
      if (!request || !request.id) return;
      if (!this.requests.outgoing.some((r) => r.id === request.id)) {
        this.requests.outgoing.unshift(request);
        this.requests.outgoing = this.requests.outgoing.slice(0, 80);
        this.saveRequests();
      }
    },

    removeOutgoing(id) {
      this.requests.outgoing = this.requests.outgoing.filter((r) => r.id !== id);
      this.saveRequests();
    },

    async putAttachment(id, blob) {
      await idb('readwrite', (store) => store.put(blob, id));
      return id;
    },

    async getAttachment(id) {
      try {
        return await idb('readonly', (store) => store.get(id));
      } catch (e) {
        return null;
      }
    },

    async deleteAttachment(id) {
      try { await idb('readwrite', (store) => store.delete(id)); } catch (e) { /* ignore */ }
    },

    async reset() {
      Object.values(KEYS).forEach(removeKey);
      try {
        global.localStorage.removeItem(PREFIX + 'lastRelay');
      } catch (e) { /* ignore */ }
      try {
        if (global.indexedDB) global.indexedDB.deleteDatabase('nebula-v2');
      } catch (e) { /* ignore */ }
      this.identity = null;
      this.profile = null;
      this.friends = [];
      this.requests = { incoming: [], outgoing: [] };
      this.chats = {};
      this.settings = { ...DEFAULT_SETTINGS };
      this.blocked = [];
      this.outbox = [];
      this.groups = [];
      this.groupChats = {};
      this.joinPending = [];
    }
  };

  global.NebulaStore = Store;
})(typeof window !== 'undefined' ? window : globalThis);
