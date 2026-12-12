'use strict';

/* ============================================================
   Nebula — протокол: идентичность, код друга, E2E-шифрование
   Работает и в браузере/WebView, и в Node (для тестов).
   ============================================================ */

(function (global) {
  const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const subtle = global.crypto && global.crypto.subtle;

  const E2E_SALT = enc.encode('nebula-e2e-v1');
  const E2E_INFO = enc.encode('nebula-message-v1');
  const AAD_TEXT = enc.encode('nebula|v1|text');
  const AAD_META = enc.encode('nebula|v1|meta');
  const AAD_BODY = enc.encode('nebula|v1|body');
  const AAD_GROUP = enc.encode('nebula|v1|group');

  function bytesToBase32(bytes) {
    let value = 0;
    let bits = 0;
    let out = '';
    for (let i = 0; i < bytes.length; i += 1) {
      value = (value << 8) | bytes[i];
      bits += 8;
      while (bits >= 5) {
        out += B32[(value >>> (bits - 5)) & 31];
        bits -= 5;
      }
    }
    if (bits > 0) out += B32[(value << (5 - bits)) & 31];
    return out;
  }

  function b64(bytes) {
    let bin = '';
    const view = new Uint8Array(bytes);
    for (let i = 0; i < view.length; i += 1) bin += String.fromCharCode(view[i]);
    return global.btoa(bin);
  }

  function unb64(text) {
    const bin = global.atob(String(text || ''));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
    return out;
  }

  function b64url(bytes) {
    return b64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function unb64url(text) {
    let s = String(text || '').replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    return unb64(s);
  }

  function randomBytes(size) {
    const out = new Uint8Array(size);
    global.crypto.getRandomValues(out);
    return out;
  }

  function randomId(prefix) {
    return (prefix || '') + bytesToBase32(randomBytes(10)).toLowerCase() + Date.now().toString(36);
  }

  function normalizeCode(value) {
    let s = String(value || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
    // Префикс снимаем до замены похожих букв: в «NBL» есть L.
    if (s.length > 24) {
      if (s.slice(0, 6) === 'NEBULA') s = s.slice(6);
      else if (s.slice(0, 3) === 'NBL') s = s.slice(3);
    }
    s = s.replace(/O/g, '0').replace(/[IL]/g, '1').replace(/U/g, 'V');
    return s.slice(0, 24);
  }

  function isValidCode(value) {
    const id = normalizeCode(value);
    if (id.length !== 24) return false;
    for (let i = 0; i < id.length; i += 1) {
      if (B32.indexOf(id[i]) < 0) return false;
    }
    return true;
  }

  function formatCode(value) {
    const id = normalizeCode(value);
    const groups = [];
    for (let i = 0; i < id.length; i += 4) groups.push(id.slice(i, i + 4));
    return 'NBL-' + groups.join('-');
  }

  function codeToId(value) {
    return normalizeCode(value);
  }

  async function sha256(data) {
    return new Uint8Array(await subtle.digest('SHA-256', data));
  }

  async function idFromPublic(pubBytes) {
    const hash = await sha256(pubBytes);
    return bytesToBase32(hash.slice(0, 15));
  }

  async function createIdentity() {
    if (!subtle) throw new Error('WebCrypto недоступен');
    const pair = await subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      ['deriveBits']
    );
    const pubRaw = new Uint8Array(await subtle.exportKey('raw', pair.publicKey));
    const priv = await subtle.exportKey('jwk', pair.privateKey);
    const id = await idFromPublic(pubRaw);
    return {
      v: 2,
      id,
      code: formatCode(id),
      pub: b64url(pubRaw),
      priv,
      createdAt: Date.now()
    };
  }

  async function validateIdentity(identity) {
    if (!identity || !identity.pub || !identity.priv) return false;
    try {
      const pubRaw = unb64url(identity.pub);
      const id = await idFromPublic(pubRaw);
      return id === identity.id;
    } catch (e) {
      return false;
    }
  }

  const keyCache = new Map();

  async function importPrivate(jwk) {
    return subtle.importKey(
      'jwk',
      jwk,
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      ['deriveBits']
    );
  }

  async function importPublic(pubB64) {
    return subtle.importKey(
      'raw',
      unb64url(pubB64),
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      []
    );
  }

  async function sharedKey(myIdentity, peerId, peerPub) {
    const cacheKey = myIdentity.id + '|' + peerId + '|' + peerPub;
    if (keyCache.has(cacheKey)) return keyCache.get(cacheKey);
    const priv = await importPrivate(myIdentity.priv);
    const pub = await importPublic(peerPub);
    const bits = await subtle.deriveBits({ name: 'ECDH', public: pub }, priv, 256);
    const hkdf = await subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
    const ids = [myIdentity.id, peerId].sort().join('|');
    const key = await subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: E2E_SALT,
        info: new Uint8Array([...E2E_INFO, ...enc.encode('|' + ids)])
      },
      hkdf,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
    keyCache.set(cacheKey, key);
    return key;
  }

  async function sealBytes(key, bytes, aad) {
    const iv = randomBytes(12);
    const ct = await subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: aad },
      key,
      bytes
    );
    return { iv: b64(iv), ct: b64(ct) };
  }

  async function openBytes(key, sealed, aad) {
    const iv = unb64(sealed.iv);
    const ct = unb64(sealed.ct);
    const plain = await subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: aad },
      key,
      ct
    );
    return new Uint8Array(plain);
  }

  async function sealText(key, value) {
    return sealBytes(key, enc.encode(JSON.stringify(value)), AAD_TEXT);
  }

  async function openText(key, sealed) {
    const bytes = await openBytes(key, sealed, AAD_TEXT);
    return JSON.parse(dec.decode(bytes));
  }

  async function sealMeta(key, value) {
    return sealBytes(key, enc.encode(JSON.stringify(value)), AAD_META);
  }

  async function openMeta(key, sealed) {
    const bytes = await openBytes(key, sealed, AAD_META);
    return JSON.parse(dec.decode(bytes));
  }

  async function sealBody(key, arrayBuffer) {
    return sealBytes(key, new Uint8Array(arrayBuffer), AAD_BODY);
  }

  async function openBody(key, sealed) {
    return (await openBytes(key, sealed, AAD_BODY)).buffer;
  }

  /* Групповой ключ — случайные 256 бит, общий для всех участников.
     Хранится локально в base64url и раздаётся участникам запечатанным
     их личным ECDH-ключом. */

  function newGroupKey() {
    return b64url(randomBytes(32));
  }

  const groupKeyCache = new Map();

  async function importGroupKey(keyB64) {
    const text = String(keyB64 || '');
    if (!text) throw new Error('Нет группового ключа');
    if (groupKeyCache.has(text)) return groupKeyCache.get(text);
    const raw = unb64url(text);
    if (raw.length !== 32) throw new Error('Групповой ключ повреждён');
    const key = await subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
    groupKeyCache.set(text, key);
    return key;
  }

  async function sealGroup(keyB64, value) {
    return sealBytes(await importGroupKey(keyB64), enc.encode(JSON.stringify(value)), AAD_GROUP);
  }

  async function openGroup(keyB64, sealed) {
    const bytes = await openBytes(await importGroupKey(keyB64), sealed, AAD_GROUP);
    return JSON.parse(dec.decode(bytes));
  }

  function clearKeyCache() {
    keyCache.clear();
    groupKeyCache.clear();
  }

  global.NebulaProtocol = {
    B32,
    normalizeCode,
    isValidCode,
    formatCode,
    codeToId,
    createIdentity,
    validateIdentity,
    idFromPublic,
    sharedKey,
    sealText,
    openText,
    sealMeta,
    openMeta,
    sealBody,
    openBody,
    newGroupKey,
    importGroupKey,
    sealGroup,
    openGroup,
    b64,
    unb64,
    b64url,
    unb64url,
    randomId,
    randomBytes,
    clearKeyCache
  };
})(typeof window !== 'undefined' ? window : globalThis);
