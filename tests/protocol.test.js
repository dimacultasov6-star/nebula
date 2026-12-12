'use strict';

/* Тесты протокола Nebula: код друга, ECDH/HKDF, AES-GCM. */

require('../renderer/protocol.js');

const P = global.NebulaProtocol;
let failed = 0;

function check(name, condition, detail) {
  if (condition) {
    console.log('  ok   ' + name);
  } else {
    failed += 1;
    console.error('  FAIL ' + name + (detail ? ' — ' + detail : ''));
  }
}

async function main() {
  console.log('protocol: идентичность и код');

  const a = await P.createIdentity();
  const b = await P.createIdentity();

  check('id состоит из 24 символов base32', /^[0-9A-HJKMNP-TV-Z]{24}$/.test(a.id), a.id);
  check('id выводится из публичного ключа', await P.validateIdentity(a));
  check('код форматируется', P.formatCode(a.id) === 'NBL-' + a.id.match(/.{1,4}/g).join('-'));
  check('код принимает префикс и разделители', P.normalizeCode('nbl-' + a.id.match(/.{1,4}/g).join(' ')) === a.id);
  check('похожие буквы нормализуются', P.normalizeCode('OILU') === '011V');
  check('короткий код отклоняется', !P.isValidCode('NBL-1234'));
  check('два ключа различаются', a.id !== b.id);

  console.log('protocol: общий ключ');
  const ab = await P.sharedKey(a, b.id, b.pub);
  const ba = await P.sharedKey(b, a.id, a.pub);
  const probe = new TextEncoder().encode('nebula-probe');
  const sealedProbe = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: new Uint8Array(12) }, ab, probe);
  const openedProbe = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(12) }, ba, sealedProbe);
  check('ECDH даёт одинаковый ключ с двух сторон', new TextDecoder().decode(openedProbe) === 'nebula-probe');

  console.log('protocol: шифрование');
  const text = { text: 'Привет, это Nebula', at: Date.now() };
  const sealedText = await P.sealText(ab, text);
  check('текст расшифровывается', (await P.openText(ba, sealedText)).text === text.text);

  const meta = { name: 'фото.png', size: 1234, mime: 'image/png', duration: 0 };
  const sealedMeta = await P.sealMeta(ab, meta);
  check('метаданные расшифровываются', (await P.openMeta(ba, sealedMeta)).name === meta.name);

  const body = Uint8Array.from([0, 1, 2, 250, 251, 252, 253, 254, 255]);
  const sealedBody = await P.sealBody(ab, body.buffer);
  const openedBody = new Uint8Array(await P.openBody(ba, sealedBody));
  check('бинарные данные совпадают', openedBody.length === body.length && openedBody.every((v, i) => v === body[i]));

  let tamper = false;
  try {
    const changed = { iv: sealedText.iv, ct: sealedText.ct.slice(0, -4) + 'AAAA' };
    await P.openText(ba, changed);
  } catch (e) {
    tamper = true;
  }
  check('подмена шифротекста обнаруживается', tamper);

  let wrongKey = false;
  try {
    const c = await P.createIdentity();
    await P.openText(await P.sharedKey(c, b.id, b.pub), sealedText);
  } catch (e) {
    wrongKey = true;
  }
  check('чужой ключ не расшифровывает', wrongKey);

  console.log('protocol: групповой ключ');
  const groupKey = P.newGroupKey();
  check('групповой ключ — 32 байта base64url', P.unb64url(groupKey).length === 32, groupKey);
  const groupData = { text: 'Всем привет', at: Date.now() };
  const sealedGroup = await P.sealGroup(groupKey, groupData);
  check('групповое сообщение расшифровывается', (await P.openGroup(groupKey, sealedGroup)).text === groupData.text);

  let groupTamper = false;
  try {
    await P.openGroup(groupKey, { iv: sealedGroup.iv, ct: sealedGroup.ct.slice(0, -4) + 'AAAA' });
  } catch (e) {
    groupTamper = true;
  }
  check('подмена группового шифротекста обнаруживается', groupTamper);

  let groupWrongKey = false;
  try {
    await P.openGroup(P.newGroupKey(), sealedGroup);
  } catch (e) {
    groupWrongKey = true;
  }
  check('другой групповой ключ не расшифровывает', groupWrongKey);

  let groupAad = false;
  try {
    await P.openText(await P.importGroupKey(groupKey), sealedGroup);
  } catch (e) {
    groupAad = true;
  }
  check('групповой AAD не совместим с личным', groupAad);

  if (failed) {
    console.error('\n' + failed + ' проверок провалилось');
    process.exitCode = 1;
  } else {
    console.log('\nВсе проверки протокола пройдены');
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
