/**
 * Gerador de QR Code sem dependências externas (modo byte, correção M, versões 1–10).
 * Usado no QR Code de pátio do estoque e na ficha técnica impressa.
 */

const FORMAT_ECL_M = 0;
const VERSION_INFO = { 7: 0x07c94, 8: 0x085bc, 9: 0x09a99, 10: 0x0a4d3 };
const ALIGNMENT_POSITIONS = {
  1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30],
  6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50]
};
const BLOCKS_M = {
  1: { total: 26, ec: 10, blocks: 1 },
  2: { total: 44, ec: 16, blocks: 1 },
  3: { total: 70, ec: 26, blocks: 1 },
  4: { total: 100, ec: 18, blocks: 2 },
  5: { total: 134, ec: 24, blocks: 2 },
  6: { total: 172, ec: 16, blocks: 4 },
  7: { total: 196, ec: 18, blocks: 4 },
  8: { total: 242, ec: 22, blocks: 4 },
  9: { total: 292, ec: 22, blocks: 5 },
  10: { total: 346, ec: 26, blocks: 5 }
};

export const QR_MAX_VERSION = 10;

const bit = (value, index) => ((value >>> index) & 1) !== 0;

function utf8Bytes(text) {
  const value = String(text ?? '');
  if (typeof TextEncoder === 'function') return Array.from(new TextEncoder().encode(value));
  const out = [];
  for (const char of value) {
    const code = char.codePointAt(0);
    if (code < 0x80) out.push(code);
    else if (code < 0x800) out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else if (code < 0x10000) out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    else out.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
  }
  return out;
}

function dataCodewords(version) {
  const spec = BLOCKS_M[version];
  return spec.total - spec.ec * spec.blocks;
}

function charCountBits(version) {
  return version < 10 ? 8 : 16;
}

export function chooseQrVersion(byteLength) {
  for (let version = 1; version <= QR_MAX_VERSION; version += 1) {
    const needed = 4 + charCountBits(version) + byteLength * 8;
    if (needed <= dataCodewords(version) * 8) return version;
  }
  return 0;
}

function gfMultiply(a, b) {
  let result = 0;
  for (let i = 7; i >= 0; i -= 1) {
    result = (result << 1) ^ ((result >>> 7) * 0x11d);
    result ^= ((b >>> i) & 1) * a;
  }
  return result & 0xff;
}

function rsDivisor(degree) {
  const result = new Array(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i += 1) {
    for (let j = 0; j < result.length; j += 1) {
      result[j] = gfMultiply(result[j], root);
      if (j + 1 < result.length) result[j] ^= result[j + 1];
    }
    root = gfMultiply(root, 0x02);
  }
  return result;
}

function rsRemainder(data, divisor) {
  const result = divisor.map(() => 0);
  for (const byte of data) {
    const factor = byte ^ result.shift();
    result.push(0);
    divisor.forEach((coefficient, index) => { result[index] ^= gfMultiply(coefficient, factor); });
  }
  return result;
}

function buildDataCodewords(bytes, version) {
  const capacity = dataCodewords(version);
  const bits = [];
  const push = (value, length) => {
    for (let i = length - 1; i >= 0; i -= 1) bits.push((value >>> i) & 1);
  };
  push(0b0100, 4);
  push(bytes.length, charCountBits(version));
  bytes.forEach(byte => push(byte, 8));
  push(0, Math.min(4, capacity * 8 - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);
  const codewords = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j += 1) byte = (byte << 1) | bits[i + j];
    codewords.push(byte);
  }
  for (let pad = 0xec; codewords.length < capacity; pad ^= 0xec ^ 0x11) codewords.push(pad);
  return codewords;
}

function addErrorCorrection(data, version) {
  const spec = BLOCKS_M[version];
  const shortBlockLen = Math.floor(spec.total / spec.blocks);
  const numShortBlocks = spec.blocks - (spec.total % spec.blocks);
  const shortDataLen = shortBlockLen - spec.ec;
  const divisor = rsDivisor(spec.ec);
  const blocks = [];
  let offset = 0;
  for (let i = 0; i < spec.blocks; i += 1) {
    const chunk = data.slice(offset, offset + shortDataLen);
    offset += shortDataLen;
    const ecc = rsRemainder(chunk, divisor);
    if (i < numShortBlocks) chunk.push(0);
    blocks.push(chunk.concat(ecc));
  }
  const result = [];
  for (let i = 0; i < blocks[0].length; i += 1) {
    blocks.forEach((block, index) => {
      if (i !== shortDataLen || index >= numShortBlocks) result.push(block[i]);
    });
  }
  return result;
}

function createBoard(version) {
  const size = version * 4 + 17;
  const modules = Array.from({ length: size }, () => new Array(size).fill(false));
  const reserved = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (x, y, dark) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    modules[y][x] = dark;
    reserved[y][x] = true;
  };
  const reserve = (x, y) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    reserved[y][x] = true;
  };

  for (let i = 0; i < size; i += 1) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }

  [[3, 3], [size - 4, 3], [3, size - 4]].forEach(([cx, cy]) => {
    for (let dy = -4; dy <= 4; dy += 1) {
      for (let dx = -4; dx <= 4; dx += 1) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        set(cx + dx, cy + dy, dist !== 2 && dist !== 4);
      }
    }
  });

  const positions = ALIGNMENT_POSITIONS[version];
  positions.forEach((cx, i) => positions.forEach((cy, j) => {
    const corner = (i === 0 && j === 0)
      || (i === 0 && j === positions.length - 1)
      || (i === positions.length - 1 && j === 0);
    if (corner) return;
    for (let dy = -2; dy <= 2; dy += 1) {
      for (let dx = -2; dx <= 2; dx += 1) {
        set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    }
  }));

  for (let i = 0; i <= 8; i += 1) {
    reserve(i, 8);
    reserve(8, i);
  }
  for (let i = 0; i < 8; i += 1) reserve(size - 1 - i, 8);
  for (let i = 0; i < 7; i += 1) reserve(8, size - 1 - i);
  set(8, size - 8, true);

  if (version >= 7) {
    for (let i = 0; i < 18; i += 1) {
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      reserve(a, b);
      reserve(b, a);
    }
  }

  return { size, modules, reserved };
}

function placeData(board, codewords) {
  const { size, modules, reserved } = board;
  let index = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert += 1) {
      for (let j = 0; j < 2; j += 1) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (reserved[y][x]) continue;
        if (index < codewords.length * 8) {
          modules[y][x] = bit(codewords[index >>> 3], 7 - (index & 7));
          index += 1;
        }
      }
    }
  }
}

function maskBit(mask, x, y) {
  switch (mask) {
    case 0: return (x + y) % 2 === 0;
    case 1: return y % 2 === 0;
    case 2: return x % 3 === 0;
    case 3: return (x + y) % 3 === 0;
    case 4: return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
    case 5: return ((x * y) % 2) + ((x * y) % 3) === 0;
    case 6: return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
    default: return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
  }
}

function applyMask(board, mask) {
  const { size, modules, reserved } = board;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (!reserved[y][x] && maskBit(mask, x, y)) modules[y][x] = !modules[y][x];
    }
  }
}

function formatBits(mask) {
  const data = (FORMAT_ECL_M << 3) | mask;
  let remainder = data;
  for (let i = 0; i < 10; i += 1) remainder = (remainder << 1) ^ ((remainder >>> 9) * 0x537);
  return ((data << 10) | remainder) ^ 0x5412;
}

function drawFormat(board, mask) {
  const { size, modules } = board;
  const bits = formatBits(mask);
  for (let i = 0; i <= 5; i += 1) modules[i][8] = bit(bits, i);
  modules[7][8] = bit(bits, 6);
  modules[8][8] = bit(bits, 7);
  modules[8][7] = bit(bits, 8);
  for (let i = 9; i < 15; i += 1) modules[8][14 - i] = bit(bits, i);
  for (let i = 0; i < 8; i += 1) modules[8][size - 1 - i] = bit(bits, i);
  for (let i = 8; i < 15; i += 1) modules[size - 15 + i][8] = bit(bits, i);
  modules[size - 8][8] = true;
}

function drawVersionInfo(board, version) {
  if (version < 7) return;
  const { size, modules } = board;
  const bits = VERSION_INFO[version];
  for (let i = 0; i < 18; i += 1) {
    const dark = bit(bits, i);
    const a = size - 11 + (i % 3);
    const b = Math.floor(i / 3);
    modules[b][a] = dark;
    modules[a][b] = dark;
  }
}

function penaltyScore(modules) {
  const size = modules.length;
  let score = 0;
  const runScore = line => {
    let total = 0;
    let run = 1;
    for (let i = 1; i < line.length; i += 1) {
      if (line[i] === line[i - 1]) run += 1;
      else {
        if (run >= 5) total += 3 + (run - 5);
        run = 1;
      }
    }
    if (run >= 5) total += 3 + (run - 5);
    return total;
  };
  for (let y = 0; y < size; y += 1) score += runScore(modules[y]);
  for (let x = 0; x < size; x += 1) score += runScore(modules.map(row => row[x]));
  for (let y = 0; y < size - 1; y += 1) {
    for (let x = 0; x < size - 1; x += 1) {
      const value = modules[y][x];
      if (value === modules[y][x + 1] && value === modules[y + 1][x] && value === modules[y + 1][x + 1]) score += 3;
    }
  }
  const pattern = [true, false, true, true, true, false, true, false, false, false, false];
  const matches = line => {
    let total = 0;
    for (let i = 0; i + pattern.length <= line.length; i += 1) {
      let forward = true;
      let backward = true;
      for (let j = 0; j < pattern.length; j += 1) {
        if (line[i + j] !== pattern[j]) forward = false;
        if (line[i + j] !== pattern[pattern.length - 1 - j]) backward = false;
      }
      if (forward || backward) total += 40;
    }
    return total;
  };
  for (let y = 0; y < size; y += 1) score += matches(modules[y]);
  for (let x = 0; x < size; x += 1) score += matches(modules.map(row => row[x]));
  let dark = 0;
  for (const row of modules) for (const value of row) if (value) dark += 1;
  const total = size * size;
  score += Math.floor(Math.abs(dark * 20 - total * 10) / total) * 10;
  return score;
}

function cloneBoard(board) {
  return {
    size: board.size,
    modules: board.modules.map(row => row.slice()),
    reserved: board.reserved.map(row => row.slice())
  };
}

export function encodeQr(text, { version, mask: forcedMask } = {}) {
  const bytes = utf8Bytes(text);
  const chosen = version || chooseQrVersion(bytes.length);
  if (!chosen) throw new Error('Conteúdo excede a capacidade do QR Code (versão 10, correção M).');
  const codewords = addErrorCorrection(buildDataCodewords(bytes, chosen), chosen);
  const base = createBoard(chosen);
  placeData(base, codewords);
  let best = null;
  for (let mask = 0; mask < 8; mask += 1) {
    if (forcedMask !== undefined && mask !== forcedMask) continue;
    const candidate = cloneBoard(base);
    applyMask(candidate, mask);
    drawFormat(candidate, mask);
    drawVersionInfo(candidate, chosen);
    const score = penaltyScore(candidate.modules);
    if (!best || score < best.score) best = { score, mask, board: candidate };
  }
  return { version: chosen, size: best.board.size, mask: best.mask, modules: best.board.modules };
}

export function qrSvgMarkup(qr, { size = 240, margin = 4, dark = '#4a3413', light = '#fffaf0', title = 'QR Code' } = {}) {
  const modules = qr?.modules || [];
  const count = modules.length;
  if (!count) throw new Error('QR Code inválido para renderização.');
  const total = count + margin * 2;
  const rects = [];
  for (let y = 0; y < count; y += 1) {
    for (let x = 0; x < count; x += 1) {
      if (modules[y][x]) rects.push(`<rect x="${x + margin}" y="${y + margin}" width="1" height="1"/>`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${title}" viewBox="0 0 ${total} ${total}" width="${size}" height="${size}" shape-rendering="crispEdges">`
    + `<rect width="${total}" height="${total}" fill="${light}"/>`
    + `<g fill="${dark}">${rects.join('')}</g>`
    + '</svg>';
}
