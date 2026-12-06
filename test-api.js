'use strict';

/**
 * Интеграционный тест сервера Nebula без Electron.
 * Работает с пустой базой: пользователи регистрируются сами.
 * Запуск: node test-api.js
 */

const fs = require('fs');
const path = require('path');
const os = require('os');

const DATA_DIR = path.join(os.tmpdir(), 'nebula-test-' + Date.now());
process.env.NEBULA_DATA = DATA_DIR;
process.env.NEBULA_APP_DIR = __dirname;

const { start } = require('./server');
const WebSocket = require('ws');

let passed = 0;
let failed = 0;

function check(name, condition, extra) {
  if (condition) {
    passed++;
    console.log('  ✓', name);
  } else {
    failed++;
    console.log('  ✗', name, extra == null ? '' : '→ ' + JSON.stringify(extra));
  }
}

function waitFor(predicate, timeout = 3000) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = () => {
      let value;
      try { value = predicate(); } catch (e) { value = false; }
      if (value) return resolve(value);
      if (Date.now() - started > timeout) return reject(new Error('timeout'));
      setTimeout(tick, 40);
    };
    tick();
  });
}

async function main() {
  const server = await start(0);
  const port = server.address().port;
  const base = 'http://127.0.0.1:' + port;
  console.log('Сервер на порту', port, '| данные:', DATA_DIR);

  const request = async (method, url, body, token) => {
    const headers = {};
    if (token) headers['X-Token'] = token;
    let payload;
    if (body instanceof FormData) payload = body;
    else if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const res = await fetch(base + url, { method, headers, body: payload });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  };

  console.log('\nПубличный доступ и CORS');
  let raw = await fetch(base + '/api/info');
  let info = await raw.json();
  check('GET /api/info доступен без токена', raw.status === 200, info);
  check('сервер называется Nebula', info.name === 'Nebula', info.name);
  check('порт указан', info.port === port, info.port);
  check('список адресов — массив', Array.isArray(info.addresses), info.addresses);
  check('CORS разрешён', raw.headers.get('access-control-allow-origin') === '*');

  raw = await fetch(base + '/api/register', {
    method: 'OPTIONS',
    headers: {
      Origin: 'http://127.0.0.1:9999',
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'X-Token'
    }
  });
  check('preflight возвращает 204', raw.status === 204, raw.status);
  check('preflight разрешает X-Token', String(raw.headers.get('access-control-allow-headers')).includes('X-Token'));
  check('preflight разрешает локальную сеть', raw.headers.get('access-control-allow-private-network') === 'true');

  let res = await request('GET', '/api/health');
  check('health отвечает', res.status === 200 && res.data.name === 'Nebula', res.data);

  console.log('\nПустая база и авторизация');
  res = await request('GET', '/api/bootstrap');
  check('bootstrap без токена → 401', res.status === 401);

  res = await request('POST', '/api/register', {
    username: 'alice',
    displayName: 'Алиса',
    password: 'qwerty'
  });
  check('регистрация первого пользователя', res.status === 200 && res.data.token, res.data);
  let token = res.data.token;
  const alice = res.data.user;

  res = await request('GET', '/api/bootstrap', undefined, token);
  check('bootstrap отвечает', res.status === 200);
  const emptyBoot = res.data;
  check('новая база без серверов', emptyBoot.guilds.length === 0, emptyBoot.guilds.length);
  check('новая база без диалогов', emptyBoot.dms.length === 0, emptyBoot.dms.length);
  check('в базе один пользователь', emptyBoot.users.length === 1, emptyBoot.users.length);
  check('профиль совпадает', emptyBoot.me.username === 'alice' && emptyBoot.me.displayName === 'Алиса');

  res = await request('POST', '/api/register', { username: 'alice', password: 'qwerty' });
  check('дубликат имени отклонён', res.status === 409);
  res = await request('POST', '/api/register', { username: 'x', password: '1' });
  check('валидация логина и пароля', res.status === 400);
  res = await request('POST', '/api/login', { username: 'alice', password: 'wrong' });
  check('неверный пароль отклонён', res.status === 401);
  res = await request('POST', '/api/login', { username: 'alice', password: 'qwerty' });
  check('повторный вход работает', res.status === 200 && res.data.token);

  res = await request('POST', '/api/register', {
    username: 'bob',
    displayName: 'Боб',
    password: 'qwerty'
  });
  check('регистрация второго пользователя', res.status === 200 && res.data.token);
  const token2 = res.data.token;
  const bob = res.data.user;

  console.log('\nСерверы, приглашения и роли');
  res = await request('POST', '/api/guilds', { name: 'Друзья', color: '#5ba88b' }, token);
  check('создание сервера', res.status === 200 && res.data.guild.channels.length === 1, res.data);
  const guild = res.data.guild;
  const general = guild.channels[0];
  check('цвет сервера сохранён', guild.color === '#5ba88b', guild.color);
  check('первый канал создан автоматически', general.name === 'общий', general.name);
  check('код приглашения создан', /^[A-Z0-9]{6,12}$/.test(guild.inviteCode || ''), guild.inviteCode);
  check('сервер по умолчанию закрытый', guild.inviteOnly === true, guild.inviteOnly);
  check('владелец указан', guild.ownerId === alice.id, guild.ownerId);

  res = await request('GET', '/api/bootstrap', undefined, token2);
  check('закрытый сервер не виден посторонним', !res.data.guilds.some((g) => g.id === guild.id), res.data.guilds);

  res = await request('POST', '/api/guilds/' + guild.id + '/channels', { name: 'Чужой канал' }, token2);
  check('посторонний не может создавать каналы', res.status === 404, res.data);

  res = await request('POST', '/api/invites/WRONGCODE/join', undefined, token2);
  check('неверный код приглашения отклонён', res.status === 404, res.data);

  res = await request('POST', '/api/invites/' + guild.inviteCode + '/join', undefined, token2);
  check('вход по коду приглашения', res.status === 200 && res.data.guild.members.includes(bob.id), res.data);
  const joinedGuild = res.data.guild;

  res = await request('GET', '/api/bootstrap', undefined, token2);
  check('после входа сервер виден', res.data.guilds.some((g) => g.id === guild.id), res.data.guilds);

  res = await request('POST', '/api/guilds/' + guild.id + '/channels', { name: 'Новый канал', topic: 'тест' }, token2);
  check('участник без прав не создаёт каналы', res.status === 403, res.data);

  res = await request('PATCH', '/api/guilds/' + guild.id + '/members/' + bob.id, { admin: true }, token);
  check('владелец назначает администратора', res.status === 200 && res.data.guild.admins.includes(bob.id), res.data);

  res = await request('POST', '/api/guilds/' + guild.id + '/channels', { name: 'Новый канал', topic: 'тест' }, token2);
  check('администратор создаёт канал', res.status === 200 && res.data.channel.name === 'новый-канал', res.data);
  const news = res.data.channel;

  res = await request('POST', '/api/guilds/' + guild.id + '/channels', { name: 'Новый канал' }, token);
  check('имя канала уникально', res.status === 200 && res.data.channel.name === 'новый-канал-2', res.data);

  res = await request('PATCH', '/api/guilds/' + guild.id + '/members/' + bob.id, { admin: false }, token);
  check('владелец снимает права администратора', res.status === 200 && !res.data.guild.admins.includes(bob.id), res.data);

  res = await request('POST', '/api/guilds/' + guild.id + '/channels', { name: 'Ещё канал' }, token2);
  check('после снятия прав канал не создаётся', res.status === 403, res.data);

  res = await request('POST', '/api/guilds/' + guild.id + '/leave', undefined, token);
  check('владелец не может покинуть сервер', res.status === 400, res.data);
  res = await request('DELETE', '/api/guilds/' + guild.id, undefined, token2);
  check('участник не может удалить сервер', res.status === 403, res.data);

  res = await request('POST', '/api/guilds', { name: 'Без входа' });
  check('создание сервера без токена → 401', res.status === 401);

  res = await request('POST', '/api/guilds', { name: 'Открытый', inviteOnly: false }, token);
  check('создание открытого сервера', res.status === 200 && res.data.guild.inviteOnly === false, res.data);
  const openGuild = res.data.guild;

  res = await request('GET', '/api/guilds/discover', undefined, token2);
  check('открытый сервер виден в списке', res.data.guilds.some((g) => g.id === openGuild.id), res.data.guilds);
  check('закрытый сервер не попадает в список', !res.data.guilds.some((g) => g.id === guild.id), res.data.guilds);

  res = await request('POST', '/api/guilds/' + openGuild.id + '/join', undefined, token2);
  check('вход на открытый сервер без кода', res.status === 200 && res.data.guild.members.includes(bob.id), res.data);
  res = await request('POST', '/api/guilds/' + openGuild.id + '/leave', undefined, token2);
  check('участник может покинуть открытый сервер', res.status === 200, res.data);
  res = await request('POST', '/api/guilds/' + openGuild.id + '/join', undefined, token2);
  check('повторный вход на открытый сервер', res.status === 200, res.data);
  res = await request('POST', '/api/guilds/' + openGuild.id + '/leave', undefined, token2);
  check('повторный выход с открытого сервера', res.status === 200, res.data);

  console.log('\nСообщения');
  res = await request('POST', '/api/conversations/' + general.id + '/messages', { content: 'привет, Nebula' }, token);
  check('отправка сообщения', res.status === 200 && res.data.message.content === 'привет, Nebula', res.data);
  const message = res.data.message;
  check('автор сообщения указан', message.author && message.author.username === 'alice', message.author);

  res = await request('POST', '/api/conversations/' + general.id + '/messages', { content: '   ' }, token);
  check('пустое сообщение отклонено', res.status === 400);

  res = await request('POST', '/api/messages/' + message.id + '/reactions', { emoji: '🔥' }, token);
  check('реакция поставлена', res.status === 200 && res.data.reactions['🔥'].includes(alice.id), res.data);
  res = await request('POST', '/api/messages/' + message.id + '/reactions', { emoji: '🔥' }, token);
  check('реакция снята повторным нажатием', res.status === 200 && !res.data.reactions['🔥'], res.data);

  res = await request('PATCH', '/api/messages/' + message.id, { content: 'исправленное' }, token);
  check('своё сообщение редактируется', res.status === 200 && res.data.message.content === 'исправленное' && res.data.message.editedAt, res.data);

  res = await request('PATCH', '/api/messages/' + message.id, { content: 'чужое' }, token2);
  check('чужое сообщение не редактируется', res.status === 403);
  res = await request('DELETE', '/api/messages/' + message.id, undefined, token2);
  check('чужое сообщение не удаляется', res.status === 403);

  res = await request('DELETE', '/api/messages/' + message.id, undefined, token);
  check('своё сообщение удаляется', res.status === 200);
  res = await request('GET', '/api/conversations/' + general.id + '/messages', undefined, token);
  check('удалённое сообщение исчезло', res.status === 200 && res.data.messages.every((m) => m.id !== message.id), res.data);

  res = await request('POST', '/api/conversations/' + news.id + '/messages', { content: 'во втором канале' }, token);
  check('сообщение в новом канале', res.status === 200 && res.data.message.channelId === news.id);

  console.log('\nЛичные сообщения');
  res = await request('POST', '/api/dm', { userId: bob.id }, token);
  check('создание диалога', res.status === 200 && res.data.dm.userIds.includes(bob.id), res.data);
  const dmId = res.data.dm.id;

  res = await request('POST', '/api/dm', { userId: bob.id }, token);
  check('повторный вызов возвращает тот же диалог', res.status === 200 && res.data.dm.id === dmId);

  res = await request('POST', '/api/conversations/' + dmId + '/messages', { content: 'привет из теста' }, token);
  check('сообщение в диалоге', res.status === 200);

  res = await request('GET', '/api/bootstrap', undefined, token2);
  const bobDm = res.data.dms.find((d) => d.id === dmId);
  check('диалог виден второму участнику', !!bobDm, res.data.dms);
  check('превью последнего сообщения', !!bobDm && bobDm.lastMessage && bobDm.lastMessage.content === 'привет из теста', bobDm && bobDm.lastMessage);

  res = await request('POST', '/api/dm', { userId: alice.id }, token);
  check('нельзя написать самому себе', res.status === 400);

  res = await request('POST', '/api/register', { username: 'carol', password: 'qwerty' });
  check('регистрация третьего пользователя', res.status === 200);
  const token3 = res.data.token;
  const carol = res.data.user;
  res = await request('GET', '/api/conversations/' + dmId + '/messages', undefined, token3);
  check('чужой диалог недоступен', res.status === 404);

  console.log('\nСмена кода и модерация');
  res = await request('POST', '/api/guilds/' + guild.id + '/invite/rotate', undefined, token);
  check('владелец обновляет код приглашения', res.status === 200 && res.data.inviteCode && res.data.inviteCode !== guild.inviteCode, res.data);
  const freshCode = res.data.inviteCode;
  res = await request('POST', '/api/invites/' + guild.inviteCode + '/join', undefined, token3);
  check('старый код перестал работать', res.status === 404, res.data);
  res = await request('POST', '/api/invites/' + freshCode + '/join', undefined, token3);
  check('новый код приглашает участника', res.status === 200 && res.data.guild.members.includes(carol.id), res.data);

  res = await request('PATCH', '/api/guilds/' + guild.id + '/members/' + bob.id, { admin: true }, token);
  check('повторное назначение администратора', res.status === 200 && res.data.guild.admins.includes(bob.id), res.data);
  res = await request('DELETE', '/api/guilds/' + guild.id + '/members/' + carol.id, undefined, token2);
  check('администратор исключает участника', res.status === 200, res.data);
  res = await request('GET', '/api/conversations/' + general.id + '/messages', undefined, token3);
  check('исключённый теряет доступ к каналу', res.status === 404, res.data);
  res = await request('DELETE', '/api/guilds/' + guild.id + '/members/' + alice.id, undefined, token2);
  check('администратор не может исключить владельца', res.status === 400, res.data);

  console.log('\nВложения');
  const fd = new FormData();
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
  fd.append('file', new Blob([png], { type: 'image/png' }), 'test.png');
  res = await request('POST', '/api/upload', fd, token);
  check('загрузка файла', res.status === 200 && res.data.attachment.url.startsWith('/uploads/'), res.data);
  const attachment = res.data.attachment;

  raw = await fetch(base + attachment.url);
  check('файл доступен по ссылке', raw.status === 200, raw.status);

  res = await request('POST', '/api/conversations/' + general.id + '/messages', { content: '', attachment }, token);
  check('сообщение с вложением', res.status === 200 && res.data.message.attachment.name === 'test.png', res.data);

  const voiceFd = new FormData();
  voiceFd.append('file', new Blob([Buffer.from('4f67675300020000000000000000', 'hex')], { type: 'audio/webm' }), 'voice.webm');
  res = await request('POST', '/api/upload', voiceFd, token);
  check('загрузка голосового файла', res.status === 200 && res.data.attachment.type === 'audio/webm', res.data);
  const voiceAttachment = { ...res.data.attachment, kind: 'voice', duration: 7 };
  res = await request('POST', '/api/conversations/' + general.id + '/messages', { content: '', attachment: voiceAttachment }, token);
  check('голосовое сообщение сохраняется', res.status === 200 && res.data.message.attachment.kind === 'voice' && res.data.message.attachment.duration === 7, res.data);

  const backups = fs.existsSync(path.join(DATA_DIR, 'backups'))
    ? fs.readdirSync(path.join(DATA_DIR, 'backups'))
    : [];
  check('резервная копия базы создана', backups.some((name) => /^nebula-\d{4}-\d{2}-\d{2}\.json$/.test(name)), backups);

  console.log('\nПрофиль');
  res = await request('PATCH', '/api/me', { displayName: 'Алиса П.', avatarColor: '#5ba88b' }, token);
  check('обновление профиля', res.status === 200 && res.data.user.displayName === 'Алиса П.', res.data);
  check('цвет аватара сохранён', res.data.user.avatarColor === '#5ba88b', res.data.user.avatarColor);

  res = await request('PATCH', '/api/me', { avatarColor: 'red' }, token);
  check('некорректный цвет отклонён', res.status === 400);

  console.log('\nАватарки');
  const avatarFd = new FormData();
  avatarFd.append('avatar', new Blob([png], { type: 'image/png' }), 'ava.png');
  res = await request('POST', '/api/me/avatar', avatarFd, token);
  check('аватар загружен', res.status === 200 && String(res.data.user.avatar || '').startsWith('/uploads/'), res.data);
  const firstAvatar = res.data.user.avatar;

  raw = await fetch(base + firstAvatar);
  check('аватар доступен по ссылке', raw.status === 200, raw.status);

  res = await request('GET', '/api/bootstrap', undefined, token2);
  const aliceForBob = res.data.users.find((u) => u.id === alice.id);
  check('аватар виден другим участникам', aliceForBob && aliceForBob.avatar === firstAvatar, aliceForBob);

  const badAvatarFd = new FormData();
  badAvatarFd.append('avatar', new Blob([Buffer.from('hello')], { type: 'text/plain' }), 'note.txt');
  res = await request('POST', '/api/me/avatar', badAvatarFd, token);
  check('не-изображение отклонено', res.status === 400, res.data);

  const secondAvatarFd = new FormData();
  secondAvatarFd.append('avatar', new Blob([png], { type: 'image/png' }), 'ava2.png');
  res = await request('POST', '/api/me/avatar', secondAvatarFd, token);
  check('аватар заменяется', res.status === 200 && res.data.user.avatar !== firstAvatar, res.data);
  const secondAvatar = res.data.user.avatar;

  raw = await fetch(base + firstAvatar);
  check('старый файл аватара удалён', raw.status === 404, raw.status);

  res = await request('DELETE', '/api/me/avatar', undefined, token);
  check('аватар удаляется', res.status === 200 && res.data.user.avatar === null, res.data);
  raw = await fetch(base + secondAvatar);
  check('файл удалённого аватара удалён', raw.status === 404, raw.status);

  res = await request('GET', '/api/me', undefined, token2);
  check('чужой профиль не изменился', res.data.user.displayName === 'Боб', res.data.user);

  res = await request('POST', '/api/me/password', { currentPassword: 'wrong', newPassword: 'newpass' }, token);
  check('неверный текущий пароль отклонён', res.status === 403, res.data);
  res = await request('POST', '/api/me/password', { currentPassword: 'qwerty', newPassword: 'newpass' }, token);
  check('смена пароля работает', res.status === 200 && res.data.token, res.data);
  const oldToken = token;
  token = res.data.token;
  res = await request('GET', '/api/me', undefined, oldToken);
  check('старый токен после смены пароля недействителен', res.status === 401, res.data);
  res = await request('POST', '/api/login', { username: 'alice', password: 'newpass' });
  check('вход с новым паролем', res.status === 200 && res.data.token, res.data);

  console.log('\nWebSocket');
  const ws = new WebSocket('ws://127.0.0.1:' + port + '/ws?token=' + token);
  const events = [];
  ws.on('message', (raw2) => {
    try { events.push(JSON.parse(String(raw2))); } catch (e) { /* ignore */ }
  });
  await new Promise((resolve, reject) => {
    ws.on('open', resolve);
    ws.on('error', reject);
    setTimeout(() => reject(new Error('ws timeout')), 3000);
  });

  await waitFor(() => events.some((e) => e.type === 'presence:init'));
  check('presence:init при подключении', true);

  const ws2 = new WebSocket('ws://127.0.0.1:' + port + '/ws?token=' + token2);
  const events2 = [];
  ws2.on('message', (raw2) => {
    try { events2.push(JSON.parse(String(raw2))); } catch (e) { /* ignore */ }
  });
  await new Promise((resolve, reject) => {
    ws2.on('open', resolve);
    ws2.on('error', reject);
    setTimeout(() => reject(new Error('ws timeout')), 3000);
  });

  await waitFor(() => events.some((e) => e.type === 'presence' && e.userId === bob.id && e.status === 'online'));
  check('статус «в сети» приходит по WS', true);

  await request('POST', '/api/conversations/' + general.id + '/messages', { content: 'через websocket' }, token2);
  await waitFor(() => events.some((e) => e.type === 'message:new' && e.message.content === 'через websocket'));
  check('новое сообщение приходит по WS', true);

  ws2.send(JSON.stringify({ type: 'typing', channelId: general.id }));
  await waitFor(() => events.some((e) => e.type === 'typing' && e.channelId === general.id && e.userId === bob.id));
  check('событие печати доставлено другому клиенту', true);

  console.log('\nСигналинг звонков');
  ws2.send(JSON.stringify({ type: 'call:invite', to: alice.id, callId: 'call-test-1', video: false }));
  const inviteEvent = await waitFor(() => events.find((e) => e.type === 'call:invite' && e.callId === 'call-test-1'));
  check('вызов доставлен получателю', !!inviteEvent && inviteEvent.from.id === bob.id, inviteEvent);

  ws.send(JSON.stringify({ type: 'call:accept', to: bob.id, callId: 'call-test-1' }));
  const acceptEvent = await waitFor(() => events2.find((e) => e.type === 'call:accept' && e.callId === 'call-test-1'));
  check('принятие вызова доставлено звонящему', !!acceptEvent && acceptEvent.from.id === alice.id, acceptEvent);

  ws.send(JSON.stringify({
    type: 'call:ice', to: bob.id, callId: 'call-test-1',
    candidate: { candidate: 'candidate:1 1 UDP 1 127.0.0.1 5000 typ host', sdpMid: '0', sdpMLineIndex: 0 }
  }));
  const iceEvent = await waitFor(() => events2.find((e) => e.type === 'call:ice' && e.callId === 'call-test-1'));
  check('ICE-кандидат доставлен', !!iceEvent && iceEvent.candidate.sdpMLineIndex === 0, iceEvent);

  ws.send(JSON.stringify({ type: 'call:end', to: bob.id, callId: 'call-test-1', reason: 'hangup' }));
  const endEvent = await waitFor(() => events2.find((e) => e.type === 'call:end' && e.callId === 'call-test-1'));
  check('завершение звонка доставлено', !!endEvent && endEvent.reason === 'hangup', endEvent);

  const beforeSelf = events.length;
  ws.send(JSON.stringify({ type: 'call:invite', to: alice.id, callId: 'call-self' }));
  await new Promise((resolve) => setTimeout(resolve, 120));
  check('нельзя позвонить самому себе', !events.slice(beforeSelf).some((e) => e.callId === 'call-self'));

  const beforeUnknown = events.length;
  ws2.send(JSON.stringify({ type: 'call:invite', to: 'u_unknown', callId: 'call-unknown' }));
  await new Promise((resolve) => setTimeout(resolve, 120));
  check('вызов неизвестному не доставляется', !events.slice(beforeUnknown).some((e) => e.callId === 'call-unknown'));

  ws.close();
  ws2.close();
  await new Promise((r) => setTimeout(r, 120));

  console.log('\nИсключение участника');
  res = await request('DELETE', '/api/guilds/' + guild.id + '/members/' + bob.id, undefined, token);
  check('владелец исключает администратора', res.status === 200, res.data);
  res = await request('GET', '/api/bootstrap', undefined, token2);
  check('исключённый больше не видит сервер', !res.data.guilds.some((g) => g.id === guild.id), res.data.guilds);
  res = await request('GET', '/api/conversations/' + general.id + '/messages', undefined, token2);
  check('исключённый не читает канал', res.status === 404, res.data);
  res = await request('POST', '/api/conversations/' + general.id + '/messages', { content: 'после исключения' }, token2);
  check('исключённый не пишет в канал', res.status === 404, res.data);

  console.log('\nОшибки доступа');
  res = await request('GET', '/api/bootstrap', undefined, 'bad-token');
  check('неверный токен → 401', res.status === 401);
  res = await request('GET', '/api/conversations/unknown/messages', undefined, token);
  check('неизвестный диалог → 404', res.status === 404);
  res = await request('GET', '/api/me');
  check('профиль без токена → 401', res.status === 401);

  console.log('\nИтого: ' + passed + ' прошло, ' + failed + ' упало');
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error('FATAL', err);
  try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (e) { /* ignore */ }
  process.exit(1);
});
