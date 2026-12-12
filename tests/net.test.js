'use strict';

/* Тесты транспорта: топики, retained-доставка, очередь и presence. */

require('../renderer/net.js');

const Net = global.NebulaNet;
let failed = 0;

function check(name, condition, detail) {
  if (condition) console.log('  ok   ' + name);
  else { failed += 1; console.error('  FAIL ' + name + (detail ? ' — ' + detail : '')); }
}

function fakeClient() {
  const client = {
    handlers: {},
    published: [],
    subscribed: [],
    ended: false,
    on(event, cb) { (this.handlers[event] = this.handlers[event] || []).push(cb); },
    emit(event, ...args) { (this.handlers[event] || []).forEach((cb) => cb(...args)); },
    subscribe(topics, opts, cb) { this.subscribed.push({ topics, opts }); if (cb) cb(null); },
    publish(topic, payload, opts, cb) { this.published.push({ topic, payload, opts }); if (cb) cb(null); },
    removeAllListeners() { this.handlers = {}; },
    end() { this.ended = true; }
  };
  return client;
}

let created = null;
global.mqtt = {
  connect(url, options) {
    created = fakeClient();
    created.url = url;
    created.options = options;
    return created;
  }
};

const store = {
  outbox: [],
  saved: 0,
  saveOutbox() { this.saved += 1; }
};
global.NebulaStore = store;

async function main() {
  const identity = { id: 'ABCDEFGHJKMNPQRSTVWXYZ01', pub: 'x', priv: {} };
  const friend = 'ZZZZZZZZZZZZZZZZZZZZZZZZ';
  const statuses = [];
  const queued = [];
  const published = [];

  console.log('net: подключение и подписки');
  Net.start(identity, 0, {
    onStatus(info) { statuses.push(info.state); },
    onQueued(meta) { queued.push(meta); },
    onPublished(meta) { published.push(meta); }
  });

  check('используется публичный WSS-relay', /^wss:\/\//.test(created.url), created.url);
  check('по умолчанию HiveMQ (доставляет retained)', Net.RELAYS[0].name === 'HiveMQ', Net.RELAYS.map((r) => r.name).join(','));
  check('все relay работают по WSS', Net.RELAYS.every((r) => /^wss:\/\//.test(r.url)));
  check('статус connecting отправлен', statuses[0] === 'connecting', statuses.join(','));
  check('will публикует offline в retained-топик', created.options.will.topic === 'nebula/v1/u/' + identity.id + '/s' && created.options.will.retain === true);
  check('will содержит online:false', JSON.parse(created.options.will.payload).online === false);

  created.emit('connect');
  check('статус online отправлен', statuses.includes('online'), statuses.join(','));
  const subs = created.subscribed[0].topics;
  check('подписка на личные топики', ['/m/+', '/r/+', '/a/+', '/e'].every((suffix) => subs.some((t) => t.endsWith(suffix))), subs.join(','));
  check('presence опубликован retained', created.published.some((p) => p.topic.endsWith('/s') && p.opts.retain === true));

  Net.syncFriends([friend]);
  check('presence друга в подписках', created.subscribed.some((s) => s.topics.includes('nebula/v1/u/' + friend + '/s')));

  console.log('net: отправка');
  created.published.length = 0;
  await Net.sendMessage(friend, { v: 1, id: 'msg1', from: identity.id, kind: 'text' }, { friendId: friend, msgId: 'msg1' });
  const msgPublish = created.published.find((p) => p.topic === 'nebula/v1/u/' + friend + '/m/msg1');
  check('сообщение уходит в топик получателя', !!msgPublish);
  check('сообщение retained qos1', msgPublish && msgPublish.opts.retain === true && msgPublish.opts.qos === 1);
  check('onPublished получил msgId', published.some((m) => m.msgId === 'msg1'));

  await Net.sendRequest(friend, { id: 'req1' });
  check('заявка уходит в /r/', created.published.some((p) => p.topic === 'nebula/v1/u/' + friend + '/r/req1'));
  await Net.sendAccept(friend, { id: 'req1' });
  check('принятие уходит в /a/', created.published.some((p) => p.topic === 'nebula/v1/u/' + friend + '/a/req1'));
  await Net.sendEvent(friend, { t: 'typing', on: true });
  const eventPublish = created.published.filter((p) => p.topic === 'nebula/v1/u/' + friend + '/e').pop();
  check('событие не retained', eventPublish && eventPublish.opts.retain === false);
  check('событие содержит from', eventPublish && JSON.parse(eventPublish.payload).from === identity.id);

  console.log('net: входящие');
  let received = null;
  Net.handlers.onMessage = (data) => { received = data; };
  created.emit('message', 'nebula/v1/u/' + identity.id + '/m/msg9', Buffer.from(JSON.stringify({ id: 'msg9' })));
  check('входящее сообщение разобрано', received && received.id === 'msg9');

  let presence = null;
  Net.handlers.onPresence = (data, id) => { presence = { data, id }; };
  created.emit('message', 'nebula/v1/u/' + friend + '/s', Buffer.from(JSON.stringify({ online: true })));
  check('presence друга разобран', presence && presence.id === friend && presence.data.online === true);

  console.log('net: группы и каталог');
  created.subscribed.length = 0;
  Net.syncGroups([{ id: 'grp1', role: 'owner' }, { id: 'grp2', role: 'member' }]);
  check('админ подписан на заявки группы', created.subscribed.some((s) => s.topics.includes('nebula/v1/g/grp1/j/+')));
  check('участник не подписан на заявки', !created.subscribed.some((s) => s.topics.includes('nebula/v1/g/grp2/j/+')));

  created.published.length = 0;
  await Net.sendGroupPackage(friend, { v: 1, gid: 'grp1', rev: 3, t: 'group', sealed: {} });
  const groupPublish = created.published.find((p) => p.topic === 'nebula/v1/u/' + friend + '/g/grp1.3.group');
  check('состояние группы уходит адресату', !!groupPublish);
  check('состояние группы retained qos1', groupPublish && groupPublish.opts.retain === true && groupPublish.opts.qos === 1);

  await Net.sendJoinRequest('grp1', { id: 'jr1', from: identity.id });
  const joinPublish = created.published.find((p) => p.topic === 'nebula/v1/g/grp1/j/jr1');
  check('заявка в группу уходит в топик группы', !!joinPublish && joinPublish.opts.retain === true);

  await Net.publishCatalog({ id: 'grp1', type: 'group', name: 'Тест', owner: identity.id, ownerName: 'Я', members: [1, 2] });
  const catalogPublish = created.published.find((p) => p.topic === 'nebula/v1/c/grp1');
  check('каталог публикуется retained', !!catalogPublish && catalogPublish.opts.retain === true);
  check('каталог содержит метаданные', catalogPublish && JSON.parse(catalogPublish.payload).name === 'Тест');

  let packaged = null;
  Net.handlers.onGroupPackage = (data, topic) => { packaged = { data, topic }; };
  created.emit('message', 'nebula/v1/u/' + identity.id + '/g/pkg1', Buffer.from(JSON.stringify({ gid: 'grp9', t: 'group' })));
  check('входящий пакет группы разобран', packaged && packaged.data.gid === 'grp9');

  let joinRequest = null;
  Net.handlers.onJoinRequest = (data, topic, gid, reqId) => { joinRequest = { gid, reqId }; };
  created.emit('message', 'nebula/v1/g/grp1/j/jr2', Buffer.from(JSON.stringify({ id: 'jr2' })));
  check('входящая заявка в группу разобрана', joinRequest && joinRequest.gid === 'grp1' && joinRequest.reqId === 'jr2');

  let catalogItem = null;
  let catalogDone = null;
  Net.handlers.onCatalog = (data, gid) => { catalogItem = { data, gid }; };
  Net.handlers.onCatalogDone = (items) => { catalogDone = items; };
  created.emit('message', 'nebula/v1/c/grp7', Buffer.from(JSON.stringify({ id: 'grp7', name: 'Каталог' })));
  check('публичная запись каталога разобрана', catalogItem && catalogItem.gid === 'grp7' && catalogItem.data.name === 'Каталог');
  check('каталог кэшируется в транспорте', Net.catalog.get('grp7') && Net.catalog.get('grp7').name === 'Каталог');

  created.published.length = 0;
  await Net.clearCatalog('grp1');
  check('запись каталога снимается пустым retained-пакетом', created.published.some((p) => p.topic === 'nebula/v1/c/grp1' && p.payload === ''));

  console.log('net: очистка retained');
  created.published.length = 0;
  Net.clearRetained('nebula/v1/u/' + identity.id + '/m/msg9');
  const clear = created.published.find((p) => p.topic.endsWith('/m/msg9'));
  check('retained очищается пустым пакетом', clear && clear.payload === '' && clear.opts.retain === true);

  console.log('net: офлайн-очередь');
  Net.stop(true);
  store.outbox.length = 0;
  created = null;
  const queuedResult = await Net.sendMessage(friend, { v: 1, id: 'msg2' }, { friendId: friend, msgId: 'msg2' });
  check('без relay сообщение в outbox', queuedResult === false && store.outbox.length === 1);
  check('в outbox сохранён топик', store.outbox[0].topic === 'nebula/v1/u/' + friend + '/m/msg2');
  check('onQueued уведомил интерфейс', queued.some((m) => m.msgId === 'msg2'));

  if (failed) {
    console.error('\n' + failed + ' проверок провалилось');
    process.exitCode = 1;
  } else {
    console.log('\nВсе проверки транспорта пройдены');
  }
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
