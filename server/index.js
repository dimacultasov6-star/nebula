'use strict';

/**
 * Встроенный сервер Nebula.
 * REST для данных + WebSocket для сообщений, реакций, печати и статусов.
 * Слушает 0.0.0.0, поэтому к нему можно подключиться с другого компьютера
 * в локальной сети (или через VPN), указав адрес вида 192.168.1.5:7310.
 */

const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const multer = require('multer');
const { WebSocketServer } = require('ws');
const { DB } = require('./db');
const pkg = require('../package.json');

const APP_DIR = process.env.NEBULA_APP_DIR || path.resolve(__dirname, '..');
const DATA_DIR = process.env.NEBULA_DATA || path.join(APP_DIR, 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const BACKUPS_DIR = path.join(DATA_DIR, 'backups');
const RENDERER_DIR = path.join(APP_DIR, 'renderer');

const MAX_MESSAGE = 4000;
const MAX_VOICE_SECONDS = 600;

function addressScore(address) {
  if (/^192\.168\./.test(address)) return 0;
  if (/^10\./.test(address)) return 1;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(address)) return 2;
  if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(address)) return 3;
  if (/^169\.254\./.test(address)) return 9;
  return 4;
}

function makeInviteCode() {
  return crypto.randomBytes(5).toString('hex').toUpperCase().slice(0, 8);
}

function start(port = 0) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  fs.mkdirSync(BACKUPS_DIR, { recursive: true });

  const db = new DB(path.join(DATA_DIR, 'nebula.json'));

  // ── Миграция старых баз и подготовка ролей ─────────────────────────────
  const usedCodes = new Set();
  for (const guild of db.data.guilds) {
    if (!Array.isArray(guild.members) || !guild.members.length) guild.members = [];
    if (!guild.members.includes(guild.ownerId)) guild.members.unshift(guild.ownerId);
    if (!Array.isArray(guild.admins)) guild.admins = [];
    if (typeof guild.inviteOnly !== 'boolean') guild.inviteOnly = true;
    if (!guild.inviteCode || usedCodes.has(guild.inviteCode)) {
      let code = makeInviteCode();
      while (db.data.guilds.some((g) => g !== guild && g.inviteCode === code) || usedCodes.has(code)) {
        code = makeInviteCode();
      }
      guild.inviteCode = code;
    }
    usedCodes.add(guild.inviteCode);
  }
  db.flush();

  // Одна резервная копия в сутки, храним последние 7 дней.
  function backupDatabase() {
    try {
      const source = path.join(DATA_DIR, 'nebula.json');
      if (!fs.existsSync(source)) return;
      const stamp = new Date().toISOString().slice(0, 10);
      const target = path.join(BACKUPS_DIR, 'nebula-' + stamp + '.json');
      if (!fs.existsSync(target)) fs.copyFileSync(source, target);
      const files = fs.readdirSync(BACKUPS_DIR)
        .filter((name) => /^nebula-\d{4}-\d{2}-\d{2}\.json$/.test(name))
        .map((name) => ({ name, time: fs.statSync(path.join(BACKUPS_DIR, name)).mtimeMs }))
        .sort((a, b) => b.time - a.time);
      for (const old of files.slice(7)) fs.rmSync(path.join(BACKUPS_DIR, old.name), { force: true });
    } catch (err) {
      console.error('[backup] не удалось сохранить копию:', err.message);
    }
  }
  backupDatabase();
  const backupTimer = setInterval(backupDatabase, 6 * 60 * 60 * 1000);
  backupTimer.unref();

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Доступ с других устройств: клиент Nebula открывается со своего localhost,
  // а данные запрашивает у этого сервера — поэтому разрешаем cross-origin.
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Token, Authorization');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
    res.setHeader('Access-Control-Max-Age', '86400');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  // Публичная информация о сервере — нужна экрану входа, чтобы подключиться по адресу.
  app.get('/api/info', (req, res) => {
    const addr = server.address();
    const port = addr && typeof addr === 'object' ? addr.port : null;
    const interfaces = [];
    for (const [name, list] of Object.entries(os.networkInterfaces())) {
      for (const net of list || []) {
        if (net.family === 'IPv4' && !net.internal) {
          interfaces.push({ name, address: net.address });
        }
      }
    }
    interfaces.sort((a, b) => addressScore(a.address) - addressScore(b.address) || a.address.localeCompare(b.address));
    res.json({
      name: 'Nebula',
      version: pkg.version,
      host: os.hostname(),
      port,
      addresses: interfaces.map((item) => item.address),
      interfaces
    });
  });

  // ── Вспомогательные функции ────────────────────────────────────────────

  const uid = (prefix) => prefix + '_' + crypto.randomBytes(8).toString('hex');

  const hashPassword = (salt, password) =>
    crypto.scryptSync(String(password), salt, 32).toString('hex');

  const publicUser = (u) => {
    if (!u) return null;
    return {
      id: u.id,
      username: u.username,
      displayName: u.displayName,
      avatar: u.avatar || null,
      avatarColor: u.avatarColor || '#7c86f5',
      presence: u.presence || 'offline',
      createdAt: u.createdAt
    };
  };

  // Удаляет только файл внутри uploads: имя берём через basename,
  // чтобы нельзя было выйти за пределы каталога через «../».
  const dropUpload = (url) => {
    if (typeof url !== 'string' || !url.startsWith('/uploads/')) return;
    const name = path.basename(url);
    if (!name) return;
    const target = path.join(UPLOADS_DIR, name);
    if (path.dirname(target) !== UPLOADS_DIR) return;
    try { fs.rmSync(target, { force: true }); } catch (e) { /* ignore */ }
  };

  const memberIds = (guild) => {
    if (!Array.isArray(guild.members)) guild.members = [];
    if (!guild.members.includes(guild.ownerId)) guild.members.unshift(guild.ownerId);
    return guild.members;
  };

  const isMember = (guild, userId) => !!guild && memberIds(guild).includes(userId);

  const isAdmin = (guild, userId) =>
    !!guild && (guild.ownerId === userId || (Array.isArray(guild.admins) && guild.admins.includes(userId)));

  const canManage = (guild, userId) => isAdmin(guild, userId);

  const normalizeCode = (value) => String(value || '').replace(/[^a-z0-9]/gi, '').toUpperCase();

  const guildView = (guild) => ({
    id: guild.id,
    name: guild.name,
    icon: guild.icon || null,
    color: guild.color || '',
    ownerId: guild.ownerId,
    members: memberIds(guild).slice(),
    admins: (guild.admins || []).slice(),
    inviteOnly: guild.inviteOnly !== false,
    inviteCode: guild.inviteCode || '',
    channels: db.channelsOf(guild.id).map((c) => ({
      id: c.id,
      guildId: c.guildId,
      name: c.name,
      topic: c.topic || ''
    }))
  });

  const messageWithAuthor = (m) => {
    const author = db.findUser(m.userId);
    return {
      id: m.id,
      channelId: m.channelId,
      userId: m.userId,
      author: publicUser(author),
      content: m.content || '',
      createdAt: m.createdAt,
      editedAt: m.editedAt || null,
      attachment: m.attachment || null,
      reactions: m.reactions || {}
    };
  };

  const lastMessagePreview = (dmId) => {
    const list = db.data.messages.filter((m) => m.channelId === dmId);
    if (!list.length) return null;
    const last = list[list.length - 1];
    return {
      content: last.content || (last.attachment ? 'Вложение' : ''),
      createdAt: last.createdAt,
      userId: last.userId
    };
  };

  const accessConversation = (id, userId) => {
    const channel = db.findChannel(id);
    if (channel) {
      const guild = db.findGuild(channel.guildId);
      if (guild && isMember(guild, userId)) return { type: 'channel', channel, guild };
      return null;
    }
    const dm = db.findDm(id);
    if (dm && dm.userIds.includes(userId)) return { type: 'dm', dm };
    return null;
  };

  const conversationRecipients = (id) => {
    const channel = db.findChannel(id);
    if (channel) {
      const guild = db.findGuild(channel.guildId);
      return guild ? memberIds(guild).slice() : [];
    }
    const dm = db.findDm(id);
    return dm ? dm.userIds.slice() : [];
  };

  const canModerateConversation = (convo, userId) =>
    !!convo && convo.type === 'channel' && canManage(convo.guild, userId);

  const auth = (req, res, next) => {
    const token = req.header('X-Token') || (req.header('Authorization') || '').replace(/^Bearer\s+/i, '');
    req.user = db.userByToken(token);
    req.token = token;
    if (!req.user) return res.status(401).json({ error: 'Требуется авторизация' });
    next();
  };

  const cleanName = (value, max) =>
    String(value || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, max);

  const slugChannel = (value) => {
    let s = String(value || '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}_-]+/gu, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 24);
    return s || 'канал';
  };

  const isColor = (v) => /^#[0-9a-f]{6}$/i.test(String(v || ''));

  const palette = ['#7c86f5', '#d97f9f', '#5ba88b', '#c9a45c', '#cf7070', '#5b9fd0', '#9a82c9', '#c58f6a'];

  // ── Статика ─────────────────────────────────────────────────────────────

  app.use('/uploads', express.static(UPLOADS_DIR, { maxAge: '7d' }));
  app.use(express.static(RENDERER_DIR, { index: 'index.html' }));

  // ── Авторизация ────────────────────────────────────────────────────────

  app.post('/api/register', (req, res) => {
    const username = cleanName(req.body.username, 20).toLowerCase();
    const displayName = cleanName(req.body.displayName, 32) || username;
    const password = String(req.body.password || '');

    if (!/^[a-zа-я0-9_.]{2,20}$/i.test(username)) {
      return res.status(400).json({ error: 'Имя пользователя: 2–20 символов, буквы, цифры, точка или _' });
    }
    if (password.length < 4) {
      return res.status(400).json({ error: 'Пароль должен быть не короче 4 символов' });
    }
    if (db.findUserByName(username)) {
      return res.status(409).json({ error: 'Такое имя уже занято' });
    }

    const salt = crypto.randomBytes(12).toString('hex');
    const user = {
      id: uid('u'),
      username,
      displayName,
      avatarColor: palette[db.data.users.length % palette.length],
      presence: 'offline',
      salt,
      passwordHash: hashPassword(salt, password),
      createdAt: new Date().toISOString()
    };
    db.data.users.push(user);

    const token = crypto.randomBytes(24).toString('hex');
    db.data.tokens[token] = user.id;
    db.save();

    broadcast({ type: 'user:new', user: publicUser(user) });
    res.json({ token, user: publicUser(user) });
  });

  app.post('/api/login', (req, res) => {
    const user = db.findUserByName(cleanName(req.body.username, 32));
    const password = String(req.body.password || '');
    if (!user || hashPassword(user.salt, password) !== user.passwordHash) {
      return res.status(401).json({ error: 'Неверное имя пользователя или пароль' });
    }
    const token = crypto.randomBytes(24).toString('hex');
    db.data.tokens[token] = user.id;
    db.save();
    res.json({ token, user: publicUser(user) });
  });

  app.post('/api/logout', auth, (req, res) => {
    delete db.data.tokens[req.token];
    db.save();
    res.json({ ok: true });
  });

  app.post('/api/logout-all', auth, (req, res) => {
    for (const [token, userId] of Object.entries(db.data.tokens)) {
      if (userId === req.user.id) delete db.data.tokens[token];
    }
    db.save();
    closeUserSockets(req.user.id);
    res.json({ ok: true });
  });

  app.get('/api/me', auth, (req, res) => {
    res.json({ user: publicUser(req.user) });
  });

  app.patch('/api/me', auth, (req, res) => {
    const user = req.user;
    if (req.body.displayName !== undefined) {
      const name = cleanName(req.body.displayName, 32);
      if (name.length < 1) return res.status(400).json({ error: 'Имя не может быть пустым' });
      user.displayName = name;
    }
    if (req.body.avatarColor !== undefined) {
      if (!isColor(req.body.avatarColor)) return res.status(400).json({ error: 'Некорректный цвет' });
      user.avatarColor = req.body.avatarColor;
    }
    db.save();
    broadcast({ type: 'user:update', user: publicUser(user) });
    res.json({ user: publicUser(user) });
  });

  app.post('/api/me/password', auth, (req, res) => {
    const current = String(req.body.currentPassword || '');
    const next = String(req.body.newPassword || '');
    if (hashPassword(req.user.salt, current) !== req.user.passwordHash) {
      return res.status(403).json({ error: 'Текущий пароль неверен' });
    }
    if (next.length < 4) {
      return res.status(400).json({ error: 'Новый пароль должен быть не короче 4 символов' });
    }
    const salt = crypto.randomBytes(12).toString('hex');
    req.user.salt = salt;
    req.user.passwordHash = hashPassword(salt, next);

    for (const [token, userId] of Object.entries(db.data.tokens)) {
      if (userId === req.user.id) delete db.data.tokens[token];
    }
    const token = crypto.randomBytes(24).toString('hex');
    db.data.tokens[token] = req.user.id;
    db.save();
    closeUserSockets(req.user.id);
    res.json({ token, user: publicUser(req.user) });
  });

  // ── Начальные данные ────────────────────────────────────────────────────

  app.get('/api/bootstrap', auth, (req, res) => {
    const guilds = db.data.guilds
      .filter((g) => isMember(g, req.user.id))
      .map(guildView);

    const dms = db.data.dms
      .filter((d) => d.userIds.includes(req.user.id))
      .map((d) => ({
        id: d.id,
        userIds: d.userIds,
        lastMessageAt: d.lastMessageAt || null,
        lastMessage: lastMessagePreview(d.id)
      }))
      .sort((a, b) => String(b.lastMessageAt || '').localeCompare(String(a.lastMessageAt || '')));

    res.json({
      me: publicUser(req.user),
      users: db.data.users.map(publicUser),
      guilds,
      dms,
      online: Array.from(onlineUsers.keys())
    });
  });

  app.get('/api/users', auth, (req, res) => {
    const q = String(req.query.q || '').toLowerCase();
    const list = db.data.users
      .filter((u) => !q || u.username.toLowerCase().includes(q) || u.displayName.toLowerCase().includes(q))
      .map(publicUser);
    res.json({ users: list });
  });

  // ── Серверы и каналы ────────────────────────────────────────────────────

  app.post('/api/guilds', auth, (req, res) => {
    const name = cleanName(req.body.name, 40);
    if (!name) return res.status(400).json({ error: 'Введите название сервера' });

    const color = isColor(req.body.color) ? req.body.color : palette[db.data.guilds.length % palette.length];
    let inviteCode = makeInviteCode();
    while (db.data.guilds.some((g) => g.inviteCode === inviteCode)) inviteCode = makeInviteCode();

    const guild = {
      id: uid('g'),
      name,
      color,
      ownerId: req.user.id,
      members: [req.user.id],
      admins: [],
      inviteOnly: req.body.inviteOnly !== false,
      inviteCode,
      createdAt: new Date().toISOString()
    };
    db.data.guilds.push(guild);

    const channel = {
      id: uid('c'),
      guildId: guild.id,
      name: 'общий',
      topic: 'Первое сообщение — за вами',
      createdAt: new Date().toISOString()
    };
    db.data.channels.push(channel);
    db.save();

    const view = guildView(guild);
    sendToUsers([req.user.id], { type: 'guild:new', guild: view });
    res.json({ guild: view });
  });

  app.patch('/api/guilds/:guildId', auth, (req, res) => {
    const guild = db.findGuild(req.params.guildId);
    if (!guild || !isMember(guild, req.user.id)) {
      return res.status(404).json({ error: 'Сервер не найден' });
    }
    if (!canManage(guild, req.user.id)) {
      return res.status(403).json({ error: 'Недостаточно прав' });
    }
    if (req.body.name !== undefined) {
      const name = cleanName(req.body.name, 40);
      if (!name) return res.status(400).json({ error: 'Введите название сервера' });
      guild.name = name;
    }
    if (req.body.color !== undefined) {
      if (!isColor(req.body.color)) return res.status(400).json({ error: 'Некорректный цвет' });
      guild.color = req.body.color;
    }
    if (req.body.inviteOnly !== undefined) guild.inviteOnly = !!req.body.inviteOnly;
    db.save();

    const view = guildView(guild);
    sendToUsers(memberIds(guild), { type: 'guild:update', guild: view });
    res.json({ guild: view });
  });

  app.post('/api/guilds/:guildId/invite/rotate', auth, (req, res) => {
    const guild = db.findGuild(req.params.guildId);
    if (!guild || !isMember(guild, req.user.id)) {
      return res.status(404).json({ error: 'Сервер не найден' });
    }
    if (!canManage(guild, req.user.id)) {
      return res.status(403).json({ error: 'Недостаточно прав' });
    }
    let code = makeInviteCode();
    while (db.data.guilds.some((g) => g.inviteCode === code)) code = makeInviteCode();
    guild.inviteCode = code;
    db.save();

    const view = guildView(guild);
    sendToUsers(memberIds(guild), { type: 'guild:update', guild: view });
    res.json({ guild: view, inviteCode: code });
  });

  app.post('/api/invites/:code/join', auth, (req, res) => {
    const code = normalizeCode(req.params.code);
    const guild = code
      ? db.data.guilds.find((g) => normalizeCode(g.inviteCode) === code)
      : null;
    if (!guild) return res.status(404).json({ error: 'Код приглашения не найден' });

    if (!isMember(guild, req.user.id)) {
      memberIds(guild).push(req.user.id);
      db.save();
      const view = guildView(guild);
      sendToUsers([req.user.id], { type: 'guild:new', guild: view });
      sendToUsers(memberIds(guild), { type: 'guild:update', guild: view });
      res.json({ guild: view });
      return;
    }
    res.json({ guild: guildView(guild) });
  });

  app.get('/api/guilds/discover', auth, (req, res) => {
    const list = db.data.guilds
      .filter((g) => g.inviteOnly === false && !isMember(g, req.user.id))
      .map((g) => ({
        id: g.id,
        name: g.name,
        color: g.color || '',
        icon: g.icon || null,
        memberCount: memberIds(g).length,
        createdAt: g.createdAt || null
      }))
      .sort((a, b) => (b.memberCount || 0) - (a.memberCount || 0));
    res.json({ guilds: list });
  });

  app.post('/api/guilds/:guildId/join', auth, (req, res) => {
    const guild = db.findGuild(req.params.guildId);
    if (!guild) return res.status(404).json({ error: 'Сервер не найден' });
    if (guild.inviteOnly !== false) {
      return res.status(403).json({ error: 'Это закрытый сервер. Для входа нужен код приглашения.' });
    }
    if (!isMember(guild, req.user.id)) {
      memberIds(guild).push(req.user.id);
      db.save();
      const view = guildView(guild);
      sendToUsers([req.user.id], { type: 'guild:new', guild: view });
      sendToUsers(memberIds(guild), { type: 'guild:update', guild: view });
      return res.json({ guild: view });
    }
    res.json({ guild: guildView(guild) });
  });

  app.post('/api/guilds/:guildId/leave', auth, (req, res) => {
    const guild = db.findGuild(req.params.guildId);
    if (!guild || !isMember(guild, req.user.id)) {
      return res.status(404).json({ error: 'Сервер не найден' });
    }
    if (guild.ownerId === req.user.id) {
      return res.status(400).json({ error: 'Владелец не может покинуть сервер. Передайте сервер или удалите его.' });
    }
    guild.members = memberIds(guild).filter((id) => id !== req.user.id);
    guild.admins = (guild.admins || []).filter((id) => id !== req.user.id);
    db.save();

    sendToUsers([req.user.id], { type: 'guild:delete', guildId: guild.id });
    sendToUsers(memberIds(guild), { type: 'guild:update', guild: guildView(guild) });
    res.json({ ok: true });
  });

  app.delete('/api/guilds/:guildId', auth, (req, res) => {
    const guild = db.findGuild(req.params.guildId);
    if (!guild || !isMember(guild, req.user.id)) {
      return res.status(404).json({ error: 'Сервер не найден' });
    }
    if (guild.ownerId !== req.user.id) {
      return res.status(403).json({ error: 'Удалить сервер может только владелец' });
    }
    const members = memberIds(guild).slice();
    const channelIds = db.channelsOf(guild.id).map((c) => c.id);
    db.data.guilds = db.data.guilds.filter((g) => g.id !== guild.id);
    db.data.channels = db.data.channels.filter((c) => c.guildId !== guild.id);
    db.data.messages = db.data.messages.filter((m) => !channelIds.includes(m.channelId));
    db.save();

    sendToUsers(members, { type: 'guild:delete', guildId: guild.id });
    res.json({ ok: true });
  });

  app.patch('/api/guilds/:guildId/members/:userId', auth, (req, res) => {
    const guild = db.findGuild(req.params.guildId);
    if (!guild || !isMember(guild, req.user.id)) {
      return res.status(404).json({ error: 'Сервер не найден' });
    }
    if (guild.ownerId !== req.user.id) {
      return res.status(403).json({ error: 'Назначать администраторов может только владелец' });
    }
    const target = String(req.params.userId);
    if (!isMember(guild, target)) return res.status(404).json({ error: 'Участник не найден' });
    if (target === guild.ownerId) return res.status(400).json({ error: 'Владелец уже имеет все права' });

    if (!Array.isArray(guild.admins)) guild.admins = [];
    if (req.body.admin) {
      if (!guild.admins.includes(target)) guild.admins.push(target);
    } else {
      guild.admins = guild.admins.filter((id) => id !== target);
    }
    db.save();

    const view = guildView(guild);
    sendToUsers(memberIds(guild), { type: 'guild:update', guild: view });
    res.json({ guild: view });
  });

  app.delete('/api/guilds/:guildId/members/:userId', auth, (req, res) => {
    const guild = db.findGuild(req.params.guildId);
    if (!guild || !isMember(guild, req.user.id)) {
      return res.status(404).json({ error: 'Сервер не найден' });
    }
    if (!canManage(guild, req.user.id)) {
      return res.status(403).json({ error: 'Недостаточно прав' });
    }
    const target = String(req.params.userId);
    if (target === guild.ownerId) return res.status(400).json({ error: 'Владельца нельзя исключить' });
    if (!isMember(guild, target)) return res.status(404).json({ error: 'Участник не найден' });
    if (guild.ownerId !== req.user.id && (guild.admins || []).includes(target)) {
      return res.status(403).json({ error: 'Администратора может исключить только владелец' });
    }
    guild.members = memberIds(guild).filter((id) => id !== target);
    guild.admins = (guild.admins || []).filter((id) => id !== target);
    db.save();

    sendToUsers([target], { type: 'guild:delete', guildId: guild.id });
    sendToUsers(memberIds(guild), { type: 'guild:update', guild: guildView(guild) });
    res.json({ ok: true });
  });

  app.post('/api/guilds/:guildId/channels', auth, (req, res) => {
    const guild = db.findGuild(req.params.guildId);
    if (!guild || !isMember(guild, req.user.id)) {
      return res.status(404).json({ error: 'Сервер не найден' });
    }
    if (!canManage(guild, req.user.id)) {
      return res.status(403).json({ error: 'Создавать каналы могут владелец и администраторы' });
    }

    const base = slugChannel(req.body.name);
    let name = base;
    let n = 2;
    while (db.channelsOf(guild.id).some((c) => c.name === name)) {
      name = base.slice(0, 22) + '-' + n++;
    }

    const channel = {
      id: uid('c'),
      guildId: guild.id,
      name,
      topic: cleanName(req.body.topic, 120),
      createdAt: new Date().toISOString()
    };
    db.data.channels.push(channel);
    db.save();

    sendToUsers(memberIds(guild), { type: 'channel:new', channel });
    res.json({ channel });
  });

  app.delete('/api/channels/:channelId', auth, (req, res) => {
    const channel = db.findChannel(req.params.channelId);
    if (!channel) return res.status(404).json({ error: 'Канал не найден' });
    const guild = db.findGuild(channel.guildId);
    if (!guild || !isMember(guild, req.user.id)) {
      return res.status(404).json({ error: 'Канал не найден' });
    }
    if (!canManage(guild, req.user.id)) {
      return res.status(403).json({ error: 'Удалять каналы могут владелец и администраторы' });
    }
    const channels = db.channelsOf(guild.id);
    if (channels.length <= 1) {
      return res.status(400).json({ error: 'На сервере должен остаться хотя бы один канал' });
    }
    db.data.channels = db.data.channels.filter((c) => c.id !== channel.id);
    db.data.messages = db.data.messages.filter((m) => m.channelId !== channel.id);
    db.save();

    sendToUsers(memberIds(guild), { type: 'channel:delete', channelId: channel.id, guildId: guild.id });
    res.json({ ok: true });
  });

  // ── Сообщения ───────────────────────────────────────────────────────────

  app.get('/api/conversations/:id/messages', auth, (req, res) => {
    const convo = accessConversation(req.params.id, req.user.id);
    if (!convo) return res.status(404).json({ error: 'Диалог не найден' });
    const limit = Math.min(Math.max(Number(req.query.limit) || 60, 1), 200);
    res.json({ messages: db.messagesOf(req.params.id, limit).map(messageWithAuthor) });
  });

  app.post('/api/conversations/:id/messages', auth, (req, res) => {
    const convo = accessConversation(req.params.id, req.user.id);
    if (!convo) return res.status(404).json({ error: 'Диалог не найден' });

    const content = String(req.body.content || '').slice(0, MAX_MESSAGE).trim();
    let attachment = null;
    if (req.body.attachment && typeof req.body.attachment === 'object') {
      const a = req.body.attachment;
      if (typeof a.url === 'string' && a.url.startsWith('/uploads/')) {
        const type = String(a.type || 'application/octet-stream');
        attachment = {
          url: a.url,
          name: String(a.name || 'файл').slice(0, 120),
          size: Math.max(0, Number(a.size) || 0),
          type: type.slice(0, 120)
        };
        if (a.kind === 'voice' && /^audio\//i.test(type)) {
          attachment.kind = 'voice';
          attachment.duration = Math.min(Math.max(Number(a.duration) || 0, 0), MAX_VOICE_SECONDS);
        }
      }
    }
    if (!content && !attachment) {
      return res.status(400).json({ error: 'Сообщение пустое' });
    }

    const message = {
      id: uid('m'),
      channelId: convo.channel ? convo.channel.id : convo.dm.id,
      userId: req.user.id,
      content,
      createdAt: new Date().toISOString(),
      editedAt: null,
      attachment,
      reactions: {}
    };
    db.data.messages.push(message);
    if (convo.dm) convo.dm.lastMessageAt = message.createdAt;
    db.save();

    const payload = { type: 'message:new', message: messageWithAuthor(message) };
    sendToUsers(conversationRecipients(message.channelId), payload);
    res.json({ message: messageWithAuthor(message) });
  });

  app.patch('/api/messages/:id', auth, (req, res) => {
    const message = db.data.messages.find((m) => m.id === req.params.id);
    if (!message) return res.status(404).json({ error: 'Сообщение не найдено' });
    if (!accessConversation(message.channelId, req.user.id)) {
      return res.status(404).json({ error: 'Сообщение не найдено' });
    }
    if (message.userId !== req.user.id) return res.status(403).json({ error: 'Можно редактировать только свои сообщения' });

    const content = String(req.body.content || '').slice(0, MAX_MESSAGE).trim();
    if (!content) return res.status(400).json({ error: 'Сообщение не может быть пустым' });

    message.content = content;
    message.editedAt = new Date().toISOString();
    db.save();

    const payload = { type: 'message:update', message: messageWithAuthor(message) };
    sendToUsers(conversationRecipients(message.channelId), payload);
    res.json({ message: messageWithAuthor(message) });
  });

  app.delete('/api/messages/:id', auth, (req, res) => {
    const idx = db.data.messages.findIndex((m) => m.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Сообщение не найдено' });
    const message = db.data.messages[idx];
    const convo = accessConversation(message.channelId, req.user.id);
    if (!convo) return res.status(404).json({ error: 'Сообщение не найдено' });
    const allowed = message.userId === req.user.id || canModerateConversation(convo, req.user.id);
    if (!allowed) return res.status(403).json({ error: 'Недостаточно прав' });

    db.data.messages.splice(idx, 1);
    db.save();
    sendToUsers(conversationRecipients(message.channelId), {
      type: 'message:delete',
      id: message.id,
      channelId: message.channelId
    });
    res.json({ ok: true });
  });

  app.post('/api/messages/:id/reactions', auth, (req, res) => {
    const message = db.data.messages.find((m) => m.id === req.params.id);
    if (!message) return res.status(404).json({ error: 'Сообщение не найдено' });
    if (!accessConversation(message.channelId, req.user.id)) {
      return res.status(404).json({ error: 'Сообщение не найдено' });
    }

    const emoji = String(req.body.emoji || '').slice(0, 16);
    if (!emoji) return res.status(400).json({ error: 'Некорректная реакция' });

    const reactions = message.reactions || (message.reactions = {});
    const list = reactions[emoji] || [];
    const idx = list.indexOf(req.user.id);
    if (idx === -1) list.push(req.user.id);
    else list.splice(idx, 1);
    if (list.length) reactions[emoji] = list;
    else delete reactions[emoji];

    db.save();
    sendToUsers(conversationRecipients(message.channelId), {
      type: 'reaction:update',
      messageId: message.id,
      channelId: message.channelId,
      reactions
    });
    res.json({ reactions });
  });

  // ── Личные сообщения ────────────────────────────────────────────────────

  app.post('/api/dm', auth, (req, res) => {
    const peer = db.findUser(String(req.body.userId || ''));
    if (!peer) return res.status(404).json({ error: 'Пользователь не найден' });
    if (peer.id === req.user.id) return res.status(400).json({ error: 'Нельзя написать самому себе' });

    let dm = db.data.dms.find(
      (d) => d.userIds.length === 2 && d.userIds.includes(req.user.id) && d.userIds.includes(peer.id)
    );
    if (!dm) {
      dm = {
        id: uid('dm'),
        userIds: [req.user.id, peer.id],
        createdAt: new Date().toISOString(),
        lastMessageAt: null
      };
      db.data.dms.push(dm);
      db.save();
      sendToUsers(dm.userIds, {
        type: 'dm:new',
        dm: { id: dm.id, userIds: dm.userIds, lastMessageAt: null, lastMessage: null }
      });
    }

    res.json({
      dm: { id: dm.id, userIds: dm.userIds, lastMessageAt: dm.lastMessageAt || null, lastMessage: lastMessagePreview(dm.id) },
      peer: publicUser(peer)
    });
  });

  // ── Загрузка файлов ─────────────────────────────────────────────────────

  const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOADS_DIR),
    filename: (req, file, cb) => {
      const ext = (path.extname(file.originalname) || '').slice(0, 12).replace(/[^.\w-]/g, '');
      cb(null, Date.now() + '-' + crypto.randomBytes(6).toString('hex') + ext);
    }
  });
  const upload = multer({ storage, limits: { fileSize: 25 * 1024 * 1024 } });

  // Аватарка: только изображения до 5 МБ. Файл кладём в тот же uploads,
  // в профиле храним относительный URL.
  const avatarUpload = multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    fileFilter: (req, file, cb) => {
      if (!/^image\/(png|jpe?g|webp|gif)$/i.test(String(file.mimetype || ''))) return cb(null, false);
      cb(null, true);
    }
  });

  const avatarMiddleware = (req, res, next) => {
    avatarUpload.single('avatar')(req, res, (err) => {
      if (!err) return next();
      const tooBig = err.code === 'LIMIT_FILE_SIZE';
      res.status(400).json({ error: tooBig ? 'Фото больше 5 МБ' : 'Не удалось загрузить фото' });
    });
  };

  app.post('/api/me/avatar', auth, avatarMiddleware, (req, res) => {
    if (!req.file) {
      return res.status(400).json({ error: 'Нужно изображение PNG, JPEG, WebP или GIF до 5 МБ' });
    }
    const user = req.user;
    dropUpload(user.avatar);
    user.avatar = '/uploads/' + req.file.filename;
    db.save();
    broadcast({ type: 'user:update', user: publicUser(user) });
    res.json({ user: publicUser(user) });
  });

  app.delete('/api/me/avatar', auth, (req, res) => {
    dropUpload(req.user.avatar);
    req.user.avatar = null;
    db.save();
    broadcast({ type: 'user:update', user: publicUser(req.user) });
    res.json({ user: publicUser(req.user) });
  });

  app.post('/api/upload', auth, upload.single('file'), (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Файл не получен' });
    res.json({
      attachment: {
        url: '/uploads/' + req.file.filename,
        name: String(req.file.originalname || req.file.filename).slice(0, 120),
        size: req.file.size,
        type: req.file.mimetype || 'application/octet-stream'
      }
    });
  });

  app.get('/api/health', (req, res) => res.json({
    ok: true,
    name: 'Nebula',
    users: db.data.users.length,
    guilds: db.data.guilds.length
  }));

  // ── HTTP + WebSocket ────────────────────────────────────────────────────

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 256 * 1024 });

  /** userId -> Set<WebSocket> */
  const onlineUsers = new Map();

  function broadcast(event, except) {
    const raw = JSON.stringify(event);
    for (const client of wss.clients) {
      if (client.readyState === 1 && client !== except) {
        try { client.send(raw); } catch (e) { /* ignore */ }
      }
    }
  }

  function sendToUsers(userIds, event, except) {
    const wanted = new Set(Array.isArray(userIds) ? userIds : [userIds]);
    if (!wanted.size) return;
    const raw = JSON.stringify(event);
    for (const [userId, sockets] of onlineUsers) {
      if (!wanted.has(userId)) continue;
      for (const client of sockets) {
        if (client !== except && client.readyState === 1) {
          try { client.send(raw); } catch (e) { /* ignore */ }
        }
      }
    }
  }

  function broadcastConversation(channelId, event, except) {
    sendToUsers(conversationRecipients(channelId), event, except);
  }

  function closeUserSockets(userId) {
    const sockets = onlineUsers.get(userId);
    if (!sockets) return;
    for (const client of Array.from(sockets)) {
      try { client.close(4002, 'session revoked'); } catch (e) { /* ignore */ }
    }
  }

  // Сигналинг звонков. Сервер не хранит медиа: только пересылает
  // SDP/ICE между двумя участниками по их сокетам.
  const CALL_EVENTS = new Set([
    'call:invite', 'call:accept', 'call:reject', 'call:end',
    'call:offer', 'call:answer', 'call:ice'
  ]);

  wss.on('connection', (ws, req) => {
    let token = '';
    let userId = '';
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      token = url.searchParams.get('token') || '';
      userId = db.data.tokens[token] || '';
    } catch (e) { /* ignore */ }

    if (!userId || !db.findUser(userId)) {
      ws.close(4001, 'unauthorized');
      return;
    }

    ws.userId = userId;
    const sockets = onlineUsers.get(userId) || new Set();
    sockets.add(ws);
    onlineUsers.set(userId, sockets);

    ws.send(JSON.stringify({ type: 'presence:init', online: Array.from(onlineUsers.keys()) }));
    broadcast({ type: 'presence', userId, status: 'online' }, ws);

    ws.on('message', (raw) => {
      let event;
      try { event = JSON.parse(String(raw)); } catch (e) { return; }
      if (!event || typeof event !== 'object') return;

      if (CALL_EVENTS.has(event.type)) {
        const from = db.findUser(ws.userId);
        const target = db.findUser(String(event.to || ''));
        if (!from || !target || target.id === from.id) return;
        const callId = String(event.callId || '').slice(0, 80);
        if (!callId) return;
        const payload = {
          type: event.type,
          callId,
          from: publicUser(from),
          fromId: from.id
        };
        if (event.video) payload.video = true;
        if (typeof event.sdp === 'string' && event.sdp.length <= 200000) payload.sdp = event.sdp;
        if (event.candidate && typeof event.candidate === 'object') {
          const c = event.candidate;
          payload.candidate = {
            candidate: String(c.candidate || '').slice(0, 2000),
            sdpMid: c.sdpMid == null ? null : String(c.sdpMid).slice(0, 64),
            sdpMLineIndex: Number.isInteger(c.sdpMLineIndex) ? c.sdpMLineIndex : null,
            usernameFragment: c.usernameFragment == null ? null : String(c.usernameFragment).slice(0, 128)
          };
        }
        if (typeof event.reason === 'string') payload.reason = event.reason.slice(0, 80);
        sendToUsers(target.id, payload, ws);
        return;
      }

      if (event.type === 'typing' && typeof event.channelId === 'string') {
        const user = db.findUser(ws.userId);
        if (!user) return;
        const convo = accessConversation(event.channelId, ws.userId);
        if (!convo) return;
        broadcastConversation(event.channelId, {
          type: 'typing',
          channelId: event.channelId.slice(0, 80),
          userId: user.id,
          displayName: user.displayName
        }, ws);
      }
    });

    ws.on('close', () => {
      const set = onlineUsers.get(userId);
      if (set) {
        set.delete(ws);
        if (!set.size) {
          onlineUsers.delete(userId);
          broadcast({ type: 'presence', userId, status: 'offline' });
        }
      }
    });

    ws.on('error', () => { /* ignore */ });
  });

  server.on('close', () => {
    clearInterval(backupTimer);
    db.flush();
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '0.0.0.0', () => resolve(server));
  });
}

module.exports = { start };
