// Minimalist Muji-style blood pressure logbook icon (3 aligned readout bars on warm card).
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function number(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}

function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([number(data.length), input, number(crc32(input))]);
}

function inRoundedRect(x, y, rx, ry, rw, rh, r) {
  if (x < rx || x > rx + rw || y < ry || y > ry + rh) return false;
  const cx = Math.max(rx + r, Math.min(x, rx + rw - r));
  const cy = Math.max(ry + r, Math.min(y, ry + rh - r));
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= r * r;
}

mkdirSync('icons', { recursive: true });

for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  const pad = n * 0.16;
  const cardW = n - pad * 2;
  const cardH = n - pad * 2;
  const cardR = n * 0.12;

  const barX = n * 0.27;
  const barH = n * 0.088;
  const barR = barH * 0.48;
  const sysY = n * 0.29;
  const diaY = n * 0.465;
  const pulY = n * 0.64;

  const sysW = n * 0.46;
  const diaW = n * 0.36;
  const pulW = n * 0.25;

  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      let color = 0x2c5242; // deep botanical green background

      if (inRoundedRect(px, py, pad, pad, cardW, cardH, cardR)) {
        color = 0xf6f4ee; // warm paper card
        if (inRoundedRect(px, py, barX, sysY, sysW, barH, barR)) {
          color = 0x1c2620; // SYS top bar (longest, deep ink)
        } else if (inRoundedRect(px, py, barX, diaY, diaW, barH, barR)) {
          color = 0x2c5242; // DIA middle bar (medium, accent green)
        } else if (inRoundedRect(px, py, barX, pulY, pulW, barH, barR)) {
          color = 0x8f5616; // PULSE bottom bar (short, warm amber)
        }
      }
      data.writeUIntBE(color, y * (n * 3 + 1) + 1 + x * 3, 3);
    }
  }

  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([number(n), number(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png);
}
