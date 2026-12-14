import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from '../src/core/document';
import { makeZip } from '../src/core/zip';
import { Gallery, isBlankDoc, loadSettings, saveSettings, defaultSettings, type KeyValueStorage } from '../src/editor/store';

class MemStorage implements KeyValueStorage {
  m = new Map<string, string>();
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}

const doc = (id: string, updatedAt: string, extra: Record<string, unknown> = {}) => parse(JSON.stringify({
  formatVersion: 1, id, stickers: { '0:e0': 'red' }, createdAt: updatedAt, updatedAt, ...extra,
}));

describe('作成画像一覧の保管', () => {
  it('保存・並び順・削除が次回起動時にも残る', () => {
    const st = new MemStorage();
    const g = new Gallery(st);
    g.put(doc('a', '2026-12-01T00:00:00Z'));
    g.put(doc('b', '2026-12-02T00:00:00Z', { tags: ['OLL'], future: 1 }));
    const g2 = new Gallery(st);
    expect(g2.list().map((d) => d.id)).toEqual(['b', 'a']);
    expect(g2.get('b')!.tags).toEqual(['OLL']);
    expect(g2.get('b')!.future).toBe(1);
    g2.remove(['b']);
    expect(new Gallery(st).list().map((d) => d.id)).toEqual(['a']);
  });
  it('複製は新しい ID で、名前に「_コピー」が付く', () => {
    const g = new Gallery(new MemStorage());
    g.put(doc('a', '2026-12-01T00:00:00Z', { fileName: 'S2L-1' }));
    const c = g.duplicate('a', new Date('2026-12-03T00:00:00Z'))!;
    expect(c.id).not.toBe('a');
    expect(c.fileName).toBe('S2L-1_コピー');
    expect(c.stickers).toEqual({ '0:e0': 'red' });
    expect(g.list()[0].id).toBe(c.id);
  });
  it('壊れたデータがあっても起動できる', () => {
    const st = new MemStorage();
    st.setItem('mig.gallery.v1', '{oops');
    expect(new Gallery(st).list()).toEqual([]);
  });
  it('何も描いていない図は空とみなす', () => {
    const blank = parse(JSON.stringify({ formatVersion: 1, id: 'x', createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z' }));
    expect(isBlankDoc(blank)).toBe(true);
    expect(isBlankDoc(doc('a', '2026-12-01T00:00:00Z'))).toBe(false);
  });
});

describe('Dev 版と Release 版の保管を分ける', () => {
  it('名前の頭が違えば、一覧も設定も別々', () => {
    const st = new MemStorage();
    new Gallery(st, 'mig.').put(doc('dev1', '2026-12-01T00:00:00Z'));
    expect(new Gallery(st, 'mig.release.').list()).toEqual([]);
    const s = defaultSettings(); s.grayAsBlack = true;
    saveSettings(st, s, 'mig.release.');
    expect(loadSettings(st, 'mig.').grayAsBlack).toBe(false);
    expect(loadSettings(st, 'mig.release.').grayAsBlack).toBe(true);
  });
});

describe('設定の保存', () => {
  it('保存した値が戻り、不正な値は既定値になる', () => {
    const st = new MemStorage();
    const s = defaultSettings();
    s.hex.gray = '#222222';
    s.grayAsBlack = true;
    s.outputSize = 800;
    saveSettings(st, s);
    expect(loadSettings(st)).toEqual(s);
    st.setItem('mig.settings.v1', JSON.stringify({ outputSize: 999, unpainted: 'red' }));
    expect(loadSettings(st)).toEqual(defaultSettings());
  });
});

describe('ZIP', () => {
  it('Python の zipfile で開け、中身が一致する', () => {
    const a = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
    const b = new TextEncoder().encode('こんにちは');
    const zip = makeZip([{ name: 'メガミンクス_1.png', data: a }, { name: 'b.txt', data: b }]);
    const dir = mkdtempSync(join(tmpdir(), 'zip-'));
    const file = join(dir, 'out.zip');
    writeFileSync(file, zip);
    const out = execFileSync('python3', ['-c', `
import zipfile, sys, json
z = zipfile.ZipFile(sys.argv[1])
assert z.testzip() is None
print(json.dumps({i.filename: list(z.read(i.filename)) for i in z.infolist()}))`, file]).toString();
    expect(JSON.parse(out)).toEqual({ 'メガミンクス_1.png': [...a], 'b.txt': [...b] });
  });
});

describe('グレーの面を黒にする', () => {
  it('自動センターのグレー面だけが黒の色になる', async () => {
    const { docRenderOptions, model } = await import('../src/editor/docRender');
    const { faceColors } = await import('../src/core/scheme');
    const grayFace = faceColors(model).indexOf('gray');
    const d = parse(JSON.stringify({ formatVersion: 1, id: 'x', createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z' }));
    const s = defaultSettings();
    expect(docRenderOptions(d, s).colors![`${grayFace}:center`]).toBe(s.hex.gray);
    s.grayAsBlack = true;
    expect(docRenderOptions(d, s).colors![`${grayFace}:center`]).toBe(s.hex.black);
    expect(docRenderOptions(d, s).colors!['0:center']).toBe(s.hex.white);
  });
});
