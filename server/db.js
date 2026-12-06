'use strict';

/**
 * Простое JSON-хранилище с отложенной записью на диск.
 * Данные лежат рядом с приложением (userData), поэтому переживают перезапуск
 * и не теряются при обновлении .exe.
 */

const fs = require('fs');
const path = require('path');

class DB {
  constructor(file) {
    this.file = file;
    this.data = {
      users: [],
      guilds: [],
      channels: [],
      messages: [],
      dms: [],
      tokens: {},
      meta: {}
    };
    this._timer = null;
    this._load();
  }

  _load() {
    try {
      const raw = fs.readFileSync(this.file, 'utf8');
      const parsed = JSON.parse(raw);
      for (const key of Object.keys(this.data)) {
        if (parsed[key] !== undefined) this.data[key] = parsed[key];
      }
    } catch (err) {
      if (err.code !== 'ENOENT') {
        console.error('[db] не удалось прочитать базу:', err.message);
      }
    }
  }

  save() {
    if (this._timer) return;
    this._timer = setTimeout(() => {
      this._timer = null;
      this.flush();
    }, 120);
  }

  flush() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2));
    } catch (err) {
      console.error('[db] не удалось сохранить базу:', err.message);
    }
  }

  findUser(id) {
    return this.data.users.find((u) => u.id === id) || null;
  }

  findUserByName(username) {
    const needle = String(username || '').toLowerCase();
    return this.data.users.find((u) => u.username.toLowerCase() === needle) || null;
  }

  userByToken(token) {
    if (!token) return null;
    const id = this.data.tokens[token];
    return id ? this.findUser(id) : null;
  }

  findGuild(id) {
    return this.data.guilds.find((g) => g.id === id) || null;
  }

  findChannel(id) {
    return this.data.channels.find((c) => c.id === id) || null;
  }

  findDm(id) {
    return this.data.dms.find((d) => d.id === id) || null;
  }

  channelsOf(guildId) {
    return this.data.channels.filter((c) => c.guildId === guildId);
  }

  messagesOf(channelId, limit = 60) {
    const list = this.data.messages.filter((m) => m.channelId === channelId);
    list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return list.slice(Math.max(0, list.length - limit));
  }
}

module.exports = { DB };
