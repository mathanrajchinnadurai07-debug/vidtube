// Zero-dependency 1280x720 RGB PNG generator using Node built-in zlib
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const body = Buffer.concat([t, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function makeGradientPng(width, height, c1, c2, accent) {
  const stride = width * 3 + 1;
  const raw = Buffer.alloc(stride * height);
  const cx = Math.floor(width / 2);
  const cy = Math.floor(height / 2);

  for (let y = 0; y < height; y++) {
    const rowOff = y * stride;
    raw[rowOff] = 0; // filter: None
    const ty = y / (height - 1);
    for (let x = 0; x < width; x++) {
      const tx = x / (width - 1);
      const t = (tx * 0.6 + ty * 0.4);
      let r = Math.round(c1[0] * (1 - t) + c2[0] * t);
      let g = Math.round(c1[1] * (1 - t) + c2[1] * t);
      let b = Math.round(c1[2] * (1 - t) + c2[2] * t);

      // Center play circle badge
      const dx = x - cx;
      const dy = y - cy;
      const dist2 = dx * dx + dy * dy;
      if (dist2 <= 68 * 68) {
        // Play triangle inside circle
        if (dx >= -18 && dx <= 28 && Math.abs(dy) <= (28 - dx) * 0.62) {
          r = 255; g = 255; b = 255;
        } else {
          r = accent[0]; g = accent[1]; b = accent[2];
        }
      }

      const p = rowOff + 1 + x * 3;
      raw[p] = r;
      raw[p + 1] = g;
      raw[p + 2] = b;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type RGB

  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

const outDir = path.join(__dirname, '..', 'public', 'posters');
fs.mkdirSync(outDir, { recursive: true });

const posters = [
  ['bbb.png', [18, 52, 86], [34, 139, 142], [220, 38, 38]],
  ['tos.png', [35, 20, 62], [148, 38, 92], [220, 38, 38]],
  ['k8s-tos.png', [15, 23, 42], [37, 99, 235], [220, 38, 38]],
  ['abr-bench.png', [20, 40, 28], [22, 163, 74], [220, 38, 38]],
  ['audio-sync.png', [68, 28, 16], [217, 119, 6], [220, 38, 38]],
  ['tamil-hls.png', [58, 16, 48], [190, 24, 93], [220, 38, 38]],
];

for (const [name, c1, c2, acc] of posters) {
  fs.writeFileSync(path.join(outDir, name), makeGradientPng(640, 360, c1, c2, acc));
}
console.log('Generated', posters.length, 'posters in', outDir);
