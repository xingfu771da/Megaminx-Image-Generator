import { describe, expect, it } from 'vitest';
import { crc32 as zcrc } from 'node:zlib';
import { _crc32ForTest, readText, writeText } from '../src/core/png';
import { FORMAT_VERSION, PNG_KEYWORD, parse, serialize, DocError } from '../src/core/document';
import { extractDoc, embedDoc } from '../src/editor/exportPng';

// 1×1 の白い PNG
const TINY = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==', 'base64'));

const chunkTypes = (png: Uint8Array) => {
  const out: string[] = [];
  let p = 8;
  const v = new DataView(png.buffer, png.byteOffset, png.byteLength);
  while (p < png.length) { const len = v.getUint32(p); out.push(String.fromCharCode(...png.subarray(p + 4, p + 8))); p += 12 + len; }
  return out;
};

describe('PNG のテキストチャンク', () => {
  it('CRC が zlib と一致する', () => {
    const data = new TextEncoder().encode('iTXtmegaminx-data');
    expect(_crc32ForTest(data)).toBe(zcrc(data));
  });
  it('書き込んで読める（日本語も）・画像データはそのまま', () => {
    const text = JSON.stringify({ a: 'ペア分離', b: [1, 2] });
    const out = writeText(TINY, 'k', text);
    expect(readText(out, 'k')).toBe(text);
    expect(chunkTypes(out)).toEqual(['IHDR', 'iTXt', 'IDAT', 'IEND']);
    expect(out.length - TINY.length).toBe(12 + 1 + 5 + new TextEncoder().encode(text).length);
  });
  it('書き直すと古いものは消える', () => {
    const out = writeText(writeText(TINY, 'k', 'old'), 'k', 'new');
    expect(readText(out, 'k')).toBe('new');
    expect(chunkTypes(out).filter((t) => t === 'iTXt')).toHaveLength(1);
  });
  it('無ければ null', () => {
    expect(readText(TINY, 'k')).toBeNull();
  });
});

const sample = {
  formatVersion: 1, id: 'c04e9a1b-0000-4000-8000-000000000000', fileName: 'S2L-12',
  stickers: { '3:e2': 'red', '5:c1': 'black', 'bad': 'red', '1:e0': 'nope' },
  centerMode: 'manual', manualCenters: [0, 4, 99], markers: ['V2', 'E1-2'],
  view: { preset: 'persp', rot: [[1, 0, 0], [0, 0, -1], [0, 1, 0]] },
  texts: { topOn: true, top: "R U R' U'", bottomOn: true, bottom: 'メモ', size: 'large' },
  scheme: { white: '#fff' }, createdAt: '2026-11-30T13:15:00.000Z', updatedAt: '2026-11-30T13:15:00.000Z',
  tags: ['S2L/ペア分離'], parents: ['p1'], memo: 'memo', futureField: { x: 1 },
};

describe('埋め込むデータ（C-21, C-22）', () => {
  it('読み込むと正しい値だけ残り、知らない項目もそのまま残る', () => {
    const doc = parse(JSON.stringify(sample));
    expect(doc.stickers).toEqual({ '3:e2': 'red', '5:c1': 'black' });
    expect(doc.manualCenters).toEqual([0, 4]);
    expect(doc.view.preset).toBe('persp');
    expect(doc.texts.size).toBe('large');
    expect(doc.tags).toEqual(['S2L/ペア分離']);
    expect(doc.futureField).toEqual({ x: 1 });
    expect(JSON.parse(serialize(doc)).futureField).toEqual({ x: 1 });
  });
  it('新しい形式・壊れたデータはエラー', () => {
    expect(() => parse(JSON.stringify({ ...sample, formatVersion: FORMAT_VERSION + 1 }))).toThrow(/新しいバージョン/);
    expect(() => parse('{')).toThrow(DocError);
    expect(() => parse(JSON.stringify({ formatVersion: 1 }))).toThrow(DocError);
  });
  it('PNG に入れて取り出せる', () => {
    const doc = parse(JSON.stringify(sample));
    const back = extractDoc(embedDoc(TINY, doc));
    expect(back.id).toBe(sample.id);
    expect(back.markers).toEqual(['V2', 'E1-2']);
  });
  it('データの無い PNG・PNG 以外は分かるエラー', () => {
    expect(() => extractDoc(TINY)).toThrow(/編集データが見つかりません/);
    expect(() => extractDoc(new Uint8Array([1, 2, 3]))).toThrow(/PNG 画像ではありません/);
    expect(PNG_KEYWORD).toBe('megaminx-data');
  });
});
