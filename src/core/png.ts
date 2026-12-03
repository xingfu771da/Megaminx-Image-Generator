/**
 * PNG のテキストチャンク（iTXt）の書き込みと読み込み（要件定義書 2.3 / C-20）。
 * 画像そのもの（IDAT）には手を付けないので、見た目と画質は変わらない。
 */

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

let crcTable: Uint32Array | null = null;
export function crc32(bytes: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (const b of bytes) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
export { crc32 as _crc32ForTest };

interface Chunk { type: string; data: Uint8Array; offset: number; length: number }

export function isPng(bytes: Uint8Array): boolean {
  return bytes.length > 8 && SIGNATURE.every((b, i) => bytes[i] === b);
}

function* chunks(bytes: Uint8Array): Generator<Chunk> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let p = 8;
  while (p + 12 <= bytes.length) {
    const len = view.getUint32(p);
    const type = String.fromCharCode(...bytes.subarray(p + 4, p + 8));
    if (p + 12 + len > bytes.length) return;
    yield { type, data: bytes.subarray(p + 8, p + 8 + len), offset: p, length: 12 + len };
    p += 12 + len;
    if (type === 'IEND') return;
  }
}

const enc = new TextEncoder();
const dec = new TextDecoder();

function makeChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(enc.encode(type), 4);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

function itxtData(keyword: string, text: string): Uint8Array {
  // keyword \0 圧縮フラグ(0) 圧縮方式(0) 言語タグ \0 翻訳キーワード \0 本文(UTF-8)
  const k = enc.encode(keyword);
  const t = enc.encode(text);
  const out = new Uint8Array(k.length + 5 + t.length);
  out.set(k, 0);
  out.set([0, 0, 0, 0, 0], k.length);
  out.set(t, k.length + 5);
  return out;
}

function parseItxt(data: Uint8Array): { keyword: string; text: string } | null {
  const z = data.indexOf(0);
  if (z < 0 || data.length < z + 3) return null;
  const keyword = dec.decode(data.subarray(0, z));
  const compressed = data[z + 1];
  if (compressed !== 0) return null; // 圧縮されたものは扱わない（このアプリは書かない）
  const langEnd = data.indexOf(0, z + 3);
  if (langEnd < 0) return null;
  const transEnd = data.indexOf(0, langEnd + 1);
  if (transEnd < 0) return null;
  return { keyword, text: dec.decode(data.subarray(transEnd + 1)) };
}

/** iTXt を IHDR の直後に入れる。同じ keyword の古い iTXt は取り除く */
export function writeText(png: Uint8Array, keyword: string, text: string): Uint8Array {
  if (!isPng(png)) throw new Error('PNG ではありません');
  const parts: Uint8Array[] = [png.subarray(0, 8)];
  for (const c of chunks(png)) {
    if (c.type === 'iTXt' && parseItxt(c.data)?.keyword === keyword) continue;
    parts.push(png.subarray(c.offset, c.offset + c.length));
    if (c.type === 'IHDR') parts.push(makeChunk('iTXt', itxtData(keyword, text)));
  }
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

/** keyword の iTXt を読む。無ければ null */
export function readText(png: Uint8Array, keyword: string): string | null {
  if (!isPng(png)) return null;
  for (const c of chunks(png)) {
    if (c.type !== 'iTXt') continue;
    const t = parseItxt(c.data);
    if (t?.keyword === keyword) return t.text;
  }
  return null;
}
