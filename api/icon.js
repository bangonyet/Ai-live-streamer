import zlib from 'zlib';

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ -1) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

export default function handler(req, res) {
  const w = 192, h = 192;
  const raw = Buffer.alloc(h * (1 + w * 4));
  for (let y = 0; y < h; y++) {
    const row = y * (1 + w * 4);
    raw[row] = 0;
    for (let x = 0; x < w; x++) {
      const i = row + 1 + x * 4;
      const border = x < 12 || x >= w - 12 || y < 12 || y >= h - 12;
      const dx = x - 96, dy = y - 96, d = Math.hypot(dx, dy);
      if (border) {
        raw[i] = 45; raw[i + 1] = 212; raw[i + 2] = 191; raw[i + 3] = 255;
      } else if (d < 46 && d > 32) {
        raw[i] = 192; raw[i + 1] = 132; raw[i + 2] = 252; raw[i + 3] = 255;
      } else if (d <= 22) {
        raw[i] = 239; raw[i + 1] = 68; raw[i + 2] = 68; raw[i + 3] = 255;
      } else {
        raw[i] = 11; raw[i + 1] = 17; raw[i + 2] = 36; raw[i + 3] = 255;
      }
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.status(200).send(png);
}
