'use strict';

/* ============================================================
   Nebula 2.1 — группы и каналы
   Групповой ключ раздаётся участникам запечатанным их личным
   ECDH-ключом. Публичный каталог содержит только метаданные:
   вход в группу подтверждает владелец или админ.
   ============================================================ */

(function (global) {
  const UI = global.NebulaUI;
  const P = global.NebulaProtocol;
  const Store = global.NebulaStore;
  const Net = global.NebulaNet;

  const MAX_MEMBERS = 60;
  const KEY_HISTORY = 6;

  function myId() {
    return Store.identity ? Store.identity.id : '';
  }

  function myProfile() {
    const p = Store.profile || {};
    return {
      id: myId(),
      name: String(p.name || 'Участник').slice(0, 60),
      avatar: p.avatar || '',
      color: p.color || '',
      pub: Store.identity ? Store.identity.pub : ''
    };
  }

  function selfMember(role) {
    return { ...myProfile(), role: role || 'member', joinedAt: Date.now() };
  }

  function roleOf(group) {
    if (!group) return 'member';
    if (group.owner === myId()) return 'owner';
    const member = (group.members || []).find((m) => m.id === myId());
    return member ? member.role : 'member';
  }

  function isOwner(group) {
    return roleOf(group) === 'owner';
  }

  function isAdmin(group) {
    const role = roleOf(group);
    return role === 'owner' || role === 'admin';
  }

  function memberById(group, id) {
    return (group && (group.members || []).find((m) => m.id === id)) || null;
  }

  function keyFor(group, version) {
    if (!group || !Array.isArray(group.keys) || !group.keys.length) return '';
    const wanted = Number(version);
    const exact = group.keys.find((k) => Number(k.v) === wanted);
    if (exact) return exact.key;
    let best = group.keys[0];
    for (const item of group.keys) if (Number(item.v) > Number(best.v)) best = item;
    return best.key;
  }

  function currentKey(group) {
    return keyFor(group, group.keyVersion);
  }

  function ownerName(group) {
    const owner = memberById(group, group.owner);
    return (owner && owner.name) || 'Владелец';
  }

  function publicState(group) {
    return {
      id: group.id,
      type: group.type,
      name: group.name,
      about: group.about || '',
      avatar: group.avatar || '',
      color: group.color || '',
      owner: group.owner,
      members: (group.members || []).map((m) => ({
        id: m.id,
        name: m.name,
        avatar: m.avatar || '',
        color: m.color || '',
        pub: m.pub,
        role: m.role,
        joinedAt: m.joinedAt || 0
      })),
      keyVersion: group.keyVersion || 1,
      rev: group.rev || 1,
      createdAt: group.createdAt || Date.now()
    };
  }

  function publishCatalog(group) {
    if (!group || !group.catalog) return;
    Net.publishCatalog({
      id: group.id,
      type: group.type,
      name: group.name,
      about: group.about,
      avatar: group.avatar || '',
      color: group.color,
      owner: group.owner,
      ownerName: ownerName(group),
      members: group.members
    });
  }

  async function sealTo(member, data) {
    if (!member || !member.pub || !member.id || member.id === myId()) return null;
    const pair = await P.sharedKey(Store.identity, member.id, member.pub);
    return P.sealText(pair, data);
  }

  function groupPackage(group, extra) {
    return {
      v: 1,
      gid: group.id,
      rev: group.rev || 1,
      from: myId(),
      pub: Store.identity.pub,
      at: Date.now(),
      ...(extra || {})
    };
  }

  async function sendStateTo(group, member) {
    const sealed = await sealTo(member, {
      t: 'group',
      group: publicState(group),
      key: currentKey(group),
      at: Date.now()
    });
    if (!sealed) return false;
    return Net.sendGroupPackage(member.id, groupPackage(group, { t: 'group', sealed }));
  }

  async function syncGroup(group) {
    group.rev = (Number(group.rev) || 1) + 1;
    group.updatedAt = Date.now();
    Store.saveGroups();
    const targets = (group.members || []).filter((m) => m.id !== myId() && m.pub);
    await Promise.allSettled(targets.map((member) => sendStateTo(group, member)));
    if (group.catalog) publishCatalog(group);
    Net.syncGroups(Store.groups);
    return group;
  }

  function create(type, data) {
    if (!Store.identity) return null;
    const name = String((data && data.name) || '').trim().slice(0, 80);
    if (name.length < 2) throw new Error('Название должно быть не короче 2 символов');
    const group = {
      id: P.randomId('g_'),
      type: type === 'channel' ? 'channel' : 'group',
      name,
      about: String((data && data.about) || '').trim().slice(0, 240),
      avatar: (data && data.avatar) || '',
      color: (data && data.color) || UI.colorFor(name + Date.now()),
      owner: myId(),
      role: 'owner',
      members: [selfMember('owner')],
      keys: [{ v: 1, key: P.newGroupKey() }],
      keyVersion: 1,
      rev: 1,
      catalog: !!(data && data.catalog),
      joinRequests: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
      unread: 0,
      lastMessage: null
    };
    Store.addGroup(group);
    const saved = Store.getGroup(group.id) || group;
    if (saved.catalog) publishCatalog(saved);
    Net.syncGroups(Store.groups);
    return saved;
  }

  async function addMembers(groupId, friendIds) {
    const group = Store.getGroup(groupId);
    if (!group || !isAdmin(group)) return 0;
    const ids = new Set(friendIds || []);
    let added = 0;
    for (const id of ids) {
      if (!id || id === myId() || memberById(group, id)) continue;
      const friend = Store.getFriend(id);
      if (!friend || !friend.pub) continue;
      if ((group.members || []).length >= MAX_MEMBERS) break;
      group.members.push({
        id: friend.id,
        name: String(friend.name || 'Друг').slice(0, 60),
        avatar: friend.avatar || '',
        color: friend.color || '',
        pub: friend.pub,
        role: 'member',
        joinedAt: Date.now()
      });
      added += 1;
    }
    if (!added) return 0;
    group.updatedAt = Date.now();
    Store.saveGroups();
    await syncGroup(group);
    return added;
  }

  async function setRole(groupId, memberId, role) {
    const group = Store.getGroup(groupId);
    if (!group || !isOwner(group)) return false;
    if (memberId === group.owner) return false;
    const member = memberById(group, memberId);
    if (!member) return false;
    member.role = role === 'admin' ? 'admin' : 'member';
    await syncGroup(group);
    return true;
  }

  async function removeMember(groupId, memberId, options) {
    const group = Store.getGroup(groupId);
    if (!group || !isAdmin(group)) return false;
    if (memberId === group.owner) return false;
    const target = memberById(group, memberId);
    if (!target) return false;
    if (!isOwner(group) && target.role === 'admin') return false;

    if (target.id === myId()) return leaveGroup(groupId);

    group.members = group.members.filter((m) => m.id !== memberId);
    const nextVersion = (Number(group.keyVersion) || 1) + 1;
    group.keys.push({ v: nextVersion, key: P.newGroupKey() });
    group.keys = group.keys.slice(-KEY_HISTORY);
    group.keyVersion = nextVersion;
    group.joinRequests = (group.joinRequests || []).filter((r) => r.from !== memberId);
    group.rev = (Number(group.rev) || 1) + 1;
    group.updatedAt = Date.now();
    Store.saveGroups();

    try {
      const sealed = await sealTo(target, {
        t: 'group-remove',
        gid: group.id,
        name: group.name,
        at: Date.now()
      });
      if (sealed) {
        await Net.sendGroupPackage(target.id, groupPackage(group, { t: 'group-remove', sealed }));
      }
    } catch (e) { /* ignore */ }

    await syncGroup(group);
    if (!(options && options.silent)) {
      UI.toast('<b>' + UI.esc(target.name) + '</b> исключён(а) из «' + UI.esc(group.name) + '»', 'info');
    }
    return true;
  }

  async function setCatalog(groupId, enabled) {
    const group = Store.getGroup(groupId);
    if (!group || !isAdmin(group)) return false;
    group.catalog = !!enabled;
    group.updatedAt = Date.now();
    Store.saveGroups();
    if (group.catalog) publishCatalog(group);
    else await Net.clearCatalog(group.id);
    return true;
  }

  async function approveJoin(groupId, requestId) {
    const group = Store.getGroup(groupId);
    if (!group || !isAdmin(group)) return false;
    const request = (group.joinRequests || []).find((r) => r.id === requestId);
    if (!request) return false;
    let valid = false;
    try {
      valid = (await P.idFromPublic(P.unb64url(request.pub))) === request.from;
    } catch (e) { valid = false; }
    Net.clearGroupJoin(group.id, request.id);
    group.joinRequests = group.joinRequests.filter((r) => r.id !== requestId);
    if (!valid) { Store.saveGroups(); return false; }
    if (!memberById(group, request.from)) {
      if ((group.members || []).length >= MAX_MEMBERS) {
        Store.saveGroups();
        UI.toast('В группе уже максимум участников', 'error');
        return false;
      }
      group.members.push({
        id: request.from,
        name: String(request.name || 'Участник').slice(0, 60),
        avatar: request.avatar || '',
        color: request.color || '',
        pub: request.pub,
        role: 'member',
        joinedAt: Date.now()
      });
    }
    Store.saveGroups();
    await syncGroup(group);
    UI.toast('<b>' + UI.esc(request.name || 'Участник') + '</b> теперь в «' + UI.esc(group.name) + '»', 'success');
    return true;
  }

  async function declineJoin(groupId, requestId) {
    const group = Store.getGroup(groupId);
    if (!group || !isAdmin(group)) return false;
    const request = (group.joinRequests || []).find((r) => r.id === requestId);
    Net.clearGroupJoin(group.id, requestId);
    group.joinRequests = (group.joinRequests || []).filter((r) => r.id !== requestId);
    Store.saveGroups();
    if (request && request.pub) {
      try {
        const sealed = await sealTo(request, { t: 'join-declined', gid: group.id, name: group.name, at: Date.now() });
        if (sealed) {
          await Net.sendGroupPackage(request.from, groupPackage(group, { t: 'join-declined', sealed }));
        }
      } catch (e) { /* ignore */ }
    }
    return true;
  }

  async function leaveGroup(groupId) {
    const group = Store.getGroup(groupId);
    if (!group) return false;
    if (isOwner(group)) {
      UI.toast('Владелец не может выйти. Удалите группу или передайте её.', 'info');
      return false;
    }
    const owner = memberById(group, group.owner);
    if (owner) {
      try {
        const sealed = await sealTo(owner, { t: 'group-leave', gid: group.id, name: group.name, from: myId(), at: Date.now() });
        if (sealed) {
          await Net.sendGroupPackage(owner.id, groupPackage(group, { t: 'group-leave', sealed }));
        }
      } catch (e) { /* ignore */ }
    }
    Store.removeGroup(group.id);
    Net.syncGroups(Store.groups);
    if (UI.state.activeType === 'group' && UI.state.activeId === groupId) UI.closeChat();
    else { UI.renderSide(); UI.renderMain(); }
    UI.toast('Вы вышли из «' + UI.esc(group.name) + '»', 'info');
    return true;
  }

  async function deleteGroup(groupId) {
    const group = Store.getGroup(groupId);
    if (!group || !isOwner(group)) return false;
    const targets = (group.members || []).filter((m) => m.id !== myId() && m.pub);
    await Promise.allSettled(targets.map(async (member) => {
      try {
        const sealed = await sealTo(member, { t: 'group-delete', gid: group.id, name: group.name, at: Date.now() });
        if (sealed) {
          await Net.sendGroupPackage(member.id, groupPackage(group, { t: 'group-delete', sealed }));
        }
      } catch (e) { /* ignore */ }
    }));
    if (group.catalog) await Net.clearCatalog(group.id);
    for (const request of group.joinRequests || []) Net.clearGroupJoin(group.id, request.id);
    Store.removeGroup(group.id);
    Net.syncGroups(Store.groups);
    if (UI.state.activeType === 'group' && UI.state.activeId === groupId) UI.closeChat();
    else { UI.renderSide(); UI.renderMain(); }
    UI.toast('«' + UI.esc(group.name) + '» удалена', 'info');
    return true;
  }

  async function joinFromCatalog(item) {
    if (!item || !item.id) return false;
    if (Store.getGroup(item.id)) {
      UI.openGroup(item.id);
      return true;
    }
    if (Store.isJoinPending(item.id)) {
      UI.toast('Заявка уже отправлена. Дождитесь подтверждения.', 'info');
      return false;
    }
    if (!Net.connected) {
      UI.toast('Нужна связь с relay, чтобы отправить заявку', 'error');
      return false;
    }
    const payload = {
      v: 1,
      id: P.randomId('jr_'),
      gid: item.id,
      from: myId(),
      pub: Store.identity.pub,
      name: myProfile().name,
      avatar: myProfile().avatar,
      color: myProfile().color,
      at: Date.now()
    };
    Store.addJoinPending(item.id);
    const ok = await Net.sendJoinRequest(item.id, payload);
    if (ok) {
      UI.toast('Заявка на вступление отправлена. Владелец подтвердит её, когда будет в сети.', 'success');
      return true;
    }
    UI.toast('Заявка сохранена и уйдёт при подключении', 'info');
    return false;
  }

  async function receiveJoinRequest(payload, topic) {
    if (!payload || !payload.gid || !payload.from || !payload.pub || !payload.id) return;
    const group = Store.getGroup(payload.gid);
    if (!group || !isAdmin(group)) return;
    let valid = false;
    try {
      valid = (await P.idFromPublic(P.unb64url(payload.pub))) === payload.from;
    } catch (e) { valid = false; }
    if (!valid) { Net.clearGroupJoin(group.id, payload.id); return; }
    if (memberById(group, payload.from)) {
      Net.clearGroupJoin(group.id, payload.id);
      return;
    }
    group.joinRequests = group.joinRequests || [];
    if (group.joinRequests.some((r) => r.id === payload.id)) return;
    group.joinRequests.push({
      id: payload.id,
      from: payload.from,
      name: String(payload.name || 'Участник').slice(0, 60),
      avatar: typeof payload.avatar === 'string' ? payload.avatar : '',
      color: payload.color || '',
      pub: payload.pub,
      at: payload.at || Date.now()
    });
    if (group.joinRequests.length > 80) group.joinRequests = group.joinRequests.slice(-80);
    Store.saveGroups();
    UI.toast('<b>' + UI.esc(payload.name || 'Участник') + '</b> просит доступ к «' + UI.esc(group.name) + '»', 'info');
    UI.renderSide();
    if (UI.state.modal && UI.state.modal.type === 'group' && UI.state.modal.id === group.id) UI.openModal({ type: 'group', id: group.id });
    if (typeof UI.notifyJoin === 'function') UI.notifyJoin(group, payload.name);
  }

  function addKey(group, entry) {
    if (!entry || !entry.key) return;
    const version = Number(entry.v) || 1;
    if (group.keys.some((k) => Number(k.v) === version)) return;
    group.keys.push({ v: version, key: entry.key });
    group.keys.sort((a, b) => Number(a.v) - Number(b.v));
    group.keys = group.keys.slice(-KEY_HISTORY);
  }

  function acceptState(group, state, keyEntry) {
    if (!state || !state.id || state.id !== group.id) return false;
    const me = (state.members || []).find((m) => m.id === myId());
    if (!me) return false;
    group.type = state.type === 'channel' ? 'channel' : 'group';
    group.name = String(state.name || group.name).slice(0, 80);
    group.about = String(state.about || '').slice(0, 240);
    group.avatar = typeof state.avatar === 'string' ? state.avatar : '';
    group.color = state.color || group.color;
    group.owner = state.owner || group.owner;
    group.members = (state.members || []).map((m) => ({
      id: m.id,
      name: String(m.name || 'Участник').slice(0, 60),
      avatar: typeof m.avatar === 'string' ? m.avatar : '',
      color: m.color || '',
      pub: m.pub || '',
      role: m.role === 'owner' || m.role === 'admin' ? m.role : 'member',
      joinedAt: m.joinedAt || 0
    }));
    group.role = me.role;
    group.keyVersion = Number(state.keyVersion) || group.keyVersion || 1;
    group.rev = Math.max(Number(state.rev) || 1, Number(group.rev) || 1);
    if (keyEntry) addKey(group, keyEntry);
    group.updatedAt = Date.now();
    return true;
  }

  async function receivePackage(payload, topic) {
    if (!payload || !payload.gid || !payload.from || !payload.sealed || !payload.pub) return;
    if (payload.from === myId()) return;
    let valid = false;
    try {
      valid = (await P.idFromPublic(P.unb64url(payload.pub))) === payload.from;
    } catch (e) { valid = false; }
    if (!valid) { if (topic) Net.clearRetained(topic); return; }

    const local = Store.getGroup(payload.gid);
    const localSender = local ? memberById(local, payload.from) : null;
    if (local && !localSender) {
      if (topic) Net.clearRetained(topic);
      return;
    }

    let pair;
    try {
      pair = await P.sharedKey(Store.identity, payload.from, payload.pub);
    } catch (e) {
      if (topic) Net.clearRetained(topic);
      return;
    }
    let data;
    try {
      data = await P.openText(pair, payload.sealed);
    } catch (e) {
      if (topic) Net.clearRetained(topic);
      return;
    }
    if (topic) Net.clearRetained(topic);
    if (!data || !data.t) return;

    // Менять состав и рассылать состояние может только владелец или админ.
    const senderIsAdmin = !!localSender && (localSender.role === 'owner' || localSender.role === 'admin');
    if (local && (data.t === 'group' || data.t === 'group-remove' || data.t === 'group-delete') && !senderIsAdmin) return;

    if (data.t === 'group-remove') {
      if (local) {
        const name = local.name;
        Store.removeGroup(local.id);
        Net.syncGroups(Store.groups);
        if (UI.state.activeType === 'group' && UI.state.activeId === local.id) UI.closeChat();
        else { UI.renderSide(); UI.renderMain(); }
        UI.toast('Вы больше не участник «' + UI.esc(name) + '»', 'info');
      }
      return;
    }

    if (data.t === 'group-delete') {
      if (local) {
        const name = local.name;
        Store.removeGroup(local.id);
        Net.syncGroups(Store.groups);
        if (UI.state.activeType === 'group' && UI.state.activeId === local.id) UI.closeChat();
        else { UI.renderSide(); UI.renderMain(); }
        UI.toast('«' + UI.esc(name) + '» удалена владельцем', 'info');
      }
      Net.clearCatalog(payload.gid);
      return;
    }

    if (data.t === 'join-declined') {
      Store.removeJoinPending(payload.gid);
      UI.toast('Заявка на вступление отклонена', 'info');
      UI.renderSide();
      if (UI.state.modal && UI.state.modal.type === 'catalog') UI.renderModal();
      return;
    }

    if (data.t === 'group-leave') {
      if (local && isOwner(local) && (!data.from || data.from === payload.from)) {
        await removeMember(local.id, payload.from, { silent: true });
      }
      return;
    }

    if (data.t !== 'group') return;
    const state = data.group;
    if (!state || state.id !== payload.gid || state.owner !== payload.from) {
      // Состояние от админа допустимо, но владелец должен быть в составе.
      const sender = state && (state.members || []).find((m) => m.id === payload.from);
      if (!state || state.id !== payload.gid || !sender || (sender.role !== 'owner' && sender.role !== 'admin')) return;
    }

    if (!Store.getGroup(payload.gid)) {
      const allowed = Store.isJoinPending(payload.gid) || Store.getFriend(payload.from) || Store.getFriend(state.owner);
      if (!allowed) return;
      const me = (state.members || []).find((m) => m.id === myId());
      if (!me) return;
      const group = Store.addGroup({
        id: state.id,
        type: state.type === 'channel' ? 'channel' : 'group',
        name: state.name,
        about: state.about || '',
        avatar: state.avatar || '',
        color: state.color || '',
        owner: state.owner,
        role: me.role,
        members: state.members,
        keys: [{ v: Number(state.keyVersion) || 1, key: data.key }],
        keyVersion: Number(state.keyVersion) || 1,
        rev: Number(state.rev) || 1,
        catalog: false,
        joinRequests: [],
        unread: 0,
        lastMessage: null,
        createdAt: state.createdAt || Date.now()
      });
      Store.removeJoinPending(group.id);
      Net.syncGroups(Store.groups);
      UI.renderSide();
      UI.renderMain();
      UI.toast('Вы вступили в ' + (group.type === 'channel' ? 'канал' : 'группу') + ' «' + UI.esc(group.name) + '»', 'success');
      UI.playSound();
      return;
    }

    if (Number(state.rev) < Number(local.rev)) return;
    if (!acceptState(local, state, data.key ? { v: state.keyVersion, key: data.key } : null)) {
      if (local) {
        Store.removeGroup(local.id);
        Net.syncGroups(Store.groups);
        if (UI.state.activeType === 'group' && UI.state.activeId === local.id) UI.closeChat();
        UI.toast('Вы больше не участник «' + UI.esc(local.name) + '»', 'info');
      }
      return;
    }
    Store.saveGroups();
    Net.syncGroups(Store.groups);
    if (UI.state.activeType === 'group' && UI.state.activeId === local.id) UI.renderMain();
    UI.renderSide();
    if (local.catalog) publishCatalog(local);
  }

  function catalogItem(group) {
    return {
      id: group.id,
      type: group.type,
      name: group.name,
      about: group.about,
      avatar: group.avatar || '',
      color: group.color,
      owner: group.owner,
      ownerName: ownerName(group),
      count: (group.members || []).length,
      local: true
    };
  }

  global.NebulaGroups = {
    MAX_MEMBERS,
    myProfile,
    roleOf,
    isOwner,
    isAdmin,
    memberById,
    keyFor,
    currentKey,
    ownerName,
    publicState,
    publishCatalog,
    syncGroup,
    create,
    addMembers,
    setRole,
    removeMember,
    setCatalog,
    approveJoin,
    declineJoin,
    leaveGroup,
    deleteGroup,
    joinFromCatalog,
    receiveJoinRequest,
    receivePackage,
    catalogItem
  };
})(typeof window !== 'undefined' ? window : globalThis);
