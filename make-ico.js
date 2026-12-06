'use strict';

/**
 * Собирает assets/icon.ico из assets/icon.png (PNG внутри ICO, 256×256).
 * Используется только при подготовке сборки Nebula.
 */

const fs = require('fs');
const path = require('path');

const png = fs.readFileSync(path.join(__dirname, 'assets', 'icon.png'));

const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0); // reserved
header.writeUInt16LE(1, 2); // type: icon
header.writeUInt16LE(1, 4); // image count

const entry = Buffer.alloc(16);
entry.writeUInt8(0, 0);        // width 256
entry.writeUInt8(0, 1);        // height 256
entry.writeUInt8(0, 2);        // palette
entry.writeUInt8(0, 3);        // reserved
entry.writeUInt16LE(1, 4);     // planes
entry.writeUInt16LE(32, 6);    // bpp
entry.writeUInt32LE(png.length, 8);
entry.writeUInt32LE(22, 12);   // offset

fs.writeFileSync(path.join(__dirname, 'assets', 'icon.ico'), Buffer.concat([header, entry, png]));
console.log('icon.ico created,', png.length + 22, 'bytes');
