'use strict';

/* Тесты групп и каналов: роли, ключи, приглашения, каталог. */

const memory = new Map();
global.localStorage = {
  getItem(key) { return memory.has(key) ? memory.get(key) : null; },
  setItem(key, value) { memory.set(key, String(value)); },
  removeItem(key) { memory.delete(key); }
};

require('../renderer/protocol.js');
require('../renderer/store.js');

const P = global.NebulaProtocol;
const Store = global.NebulaStore;

const uiState = { activeType: 'friend', activeId: null, modal: null };
const toasts = [];
const ui = {
  state: uiState,
  esc: (value) => String(value == null ? '' : value),
  colorFor: () => '#7c86f5',
  toast: (text) => { toasts.push(text); },
  renderSide() {},
  renderMain() {},
  renderModal() {},
  closeChat() { uiState.activeId = null; },
  openGroup(id) { uiState.activeType = 'group'; uiState.activeId = id; },
  notifyJoin() {},
  playSound() {}
};
global.NebulaUI = ui;

const calls = { packages: [], catalogs: [], clearedCatalogs: [], joins: [], clearedJoins: [] };
global.NebulaNet = {
  connected: true,
  packages: calls.packages,
  syncGroups() {},
  sendGroupPackage(targetId, payload) {
    calls.packages.push({ targetId, payload });
    return Promise.resolve(true);
  },
  sendJoinRequest(groupId, payload) {
    calls.joins.push({ groupId, payload });
    return Promise.resolve(true);
  },
  publishCatalog(group) { calls.catalogs.push(group); return Promise.resolve(true); },
  clearCatalog(id) { calls.clearedCatalogs.push(id); return Promise.resolve(true); },
  clearGroupJoin(groupId, reqId) { calls.clearedJoins.push({ groupId, reqId }); return Promise.resolve(true); },
  clearRetained() {}
};

require('../renderer/groups.js');

const G = global.NebulaGroups;
let failed = 0;

function check(name, condition, detail) {
  if (condition) console.log('  ok   ' + name);
  else { failed += 1; console.error('  FAIL ' + name + (detail ? ' — ' + detail : '')); }
}

async function main() {
  Store.load();
  const a = await P.createIdentity();
  const b = await P.createIdentity();
  const c = await P.createIdentity();
  Store.saveIdentity(a);
  Store.saveProfile({ name: 'Алекс', color: '#7c86f5', avatar: '' });
  Store.addFriend({ id: b.id, pub: b.pub, name: 'Борис', color: '#5ba88b', avatar: '' });
  Store.addFriend({ id: c.id, pub: c.pub, name: 'Кира', color: '#d97f9f', avatar: '' });

  console.log('groups: создание и роли');
  const group = G.create('group', { name: 'Команда', about: 'Тестовая группа', catalog: true });
  check('группа создана с id', !!group && /^g_/.test(group.id), group && group.id);
  check('владелец — создатель', group.owner === a.id && G.roleOf(group) === 'owner');
  check('владелец админ', G.isAdmin(group) && G.isOwner(group));
  check('в группе есть групповой ключ', Array.isArray(group.keys) && group.keys.length === 1 && P.unb64url(G.currentKey(group)).length === 32);
  check('публичный каталог отправлен', calls.catalogs.some((g) => g.id === group.id));
  check('публичное состояние не содержит ключей', JSON.stringify(G.publicState(group)).indexOf('"key"') === -1);

  console.log('groups: участники и ключи');
  calls.packages.length = 0;
  const added = await G.addMembers(group.id, [b.id]);
  check('участник добавлен', added === 1 && !!G.memberById(group, b.id));
  check('состояние отправлено участнику', calls.packages.some((p) => p.targetId === b.id && p.payload.gid === group.id));
  check('роль нового участника — member', G.memberById(group, b.id).role === 'member');

  const promoted = await G.setRole(group.id, b.id, 'admin');
  check('владелец может выдать админку', promoted && G.memberById(group, b.id).role === 'admin');
  check('админ проходит проверку isAdmin от лица админа', G.isAdmin({ ...group, owner: a.id }));

  calls.packages.length = 0;
  const beforeVersion = group.keyVersion;
  const removed = await G.removeMember(group.id, b.id);
  check('участник исключён', removed && !G.memberById(group, b.id));
  check('после исключения ключ обновлён', group.keyVersion === beforeVersion + 1 && group.keys.length >= 2);
  check('исключённому отправлен сигнал', calls.packages.some((p) => p.targetId === b.id && (p.payload.t === 'group-remove' || p.payload.t === 'group')));

  console.log('groups: заявки в каталог');
  calls.joins.length = 0;
  const pendingOk = await G.joinFromCatalog({ id: 'g_missing', type: 'group', name: 'Чужая' });
  check('заявка отправлена в неизвестную группу', pendingOk && calls.joins.some((j) => j.groupId === 'g_missing'));
  check('заявка запомнена локально', Store.isJoinPending('g_missing'));

  calls.packages.length = 0;
  const request = {
    v: 1,
    id: P.randomId('jr_'),
    gid: group.id,
    from: c.id,
    pub: c.pub,
    name: 'Кира',
    avatar: '',
    color: '#d97f9f',
    at: Date.now()
  };
  await G.receiveJoinRequest(request, 'topic');
  check('валидная заявка попала в список', (group.joinRequests || []).some((r) => r.id === request.id));
  const approved = await G.approveJoin(group.id, request.id);
  check('заявка принята', approved && !!G.memberById(group, c.id));
  check('retained заявки очищен', calls.clearedJoins.some((j) => j.reqId === request.id));

  const badRequest = { ...request, id: P.randomId('jr_'), from: c.id, pub: (await P.createIdentity()).pub };
  await G.receiveJoinRequest(badRequest, 'topic');
  check('заявка с чужим ключом отклонена', !(group.joinRequests || []).some((r) => r.id === badRequest.id));

  console.log('groups: каталог');
  const off = await G.setCatalog(group.id, false);
  check('группа убирается из каталога', off && group.catalog === false && calls.clearedCatalogs.includes(group.id));
  const item = G.catalogItem(group);
  check('карточка каталога содержит метаданные', item.id === group.id && item.local === true && item.count === (group.members || []).length);

  console.log('groups: вступление по состоянию');
  const ownerIdentity = Store.identity;
  const ownerProfile = Store.profile;
  const join = G.create('channel', { name: 'Новости', about: 'Публикации', catalog: false });
  await G.addMembers(join.id, [c.id]);
  const key = G.currentKey(join);
  const state = G.publicState(join);
  const sealed = await P.sealText(await P.sharedKey(ownerIdentity, c.id, c.pub), { t: 'group', group: state, key, at: Date.now() });

  Store.removeGroup(join.id);
  Store.identity = c;
  Store.profile = { name: 'Кира', color: '#d97f9f', avatar: '' };
  Store.addJoinPending(join.id);
  await G.receivePackage({ v: 1, gid: join.id, rev: state.rev, from: ownerIdentity.id, pub: ownerIdentity.pub, sealed, t: 'group' }, 'topic');
  const joined = Store.getGroup(join.id);
  check('новый участник получил группу', !!joined);
  check('новый участник получил ключ', !!joined && G.currentKey(joined) === key);
  check('новая роль — member', !!joined && G.roleOf(joined) === 'member');
  check('заявка снята после вступления', !Store.isJoinPending(join.id));
  check('канал распознан', !!joined && joined.type === 'channel');

  const sealedText = await P.sealGroup(key, { text: 'Публикация', at: Date.now() });
  check('групповой ключ расшифровывает сообщение', (await P.openGroup(G.currentKey(joined), sealedText)).text === 'Публикация');

  Store.identity = ownerIdentity;
  Store.profile = ownerProfile;

  console.log('groups: права канала');
  const ownerView = { owner: a.id, members: [{ id: a.id, role: 'owner' }, { id: c.id, role: 'member' }] };
  const memberView = { owner: 'someone', members: [{ id: a.id, role: 'member' }] };
  check('владелец канала может публиковать', G.isAdmin(ownerView));
  check('обычный участник не может публиковать', !G.isAdmin(memberView));

  if (failed) {
    console.error('\n' + failed + ' проверок провалилось');
    process.exitCode = 1;
  } else {
    console.log('\nВсе проверки групп пройдены');
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
