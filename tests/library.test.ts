import { describe, expect, it } from 'vitest';
import { parse } from '../src/core/document';
import { Library, UNTAGGED, entryName, queryLibrary, type LibEntry } from '../src/library/store';
import type { KeyValueStorage } from '../src/editor/store';

class Mem implements KeyValueStorage {
  m = new Map<string, string>();
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}
const e = (id: string, source: string, extra: Record<string, unknown> = {}): LibEntry => ({
  source,
  doc: parse(JSON.stringify({ formatVersion: 1, id, createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', ...extra })),
});

describe('ライブラリの保管', () => {
  it('同じ ID は新しいほうを残し、次回起動時も残る', () => {
    const st = new Mem();
    const lib = new Library(st, 'mig.next.');
    expect(lib.add([e('a', 'a.png'), e('b', 'b.png')])).toMatchObject({ added: 2, updated: 0, unchanged: 0, saved: true });
    expect(lib.add([e('a', 'a2.png', { updatedAt: '2026-12-05T00:00:00Z' }), e('b', 'old.png', { updatedAt: '2026-11-01T00:00:00Z' })]))
      .toMatchObject({ added: 0, updated: 1, unchanged: 1 });
    const lib2 = new Library(st, 'mig.next.');
    expect(lib2.size).toBe(2);
    expect(lib2.get('a')!.source).toBe('a2.png');
    expect(lib2.get('b')!.source).toBe('b.png');
    expect(new Library(st, 'mig.').size).toBe(0);
    lib2.clear();
    expect(new Library(st, 'mig.next.').size).toBe(0);
  });
  it('表示名：ファイル名（任意）、なければ元のファイル名', () => {
    expect(entryName(e('a', 'S2L/S2L-12_front.png', { fileName: 'S2L-12' }))).toBe('S2L-12');
    expect(entryName(e('a', 'S2L/S2L-12_front.png'))).toBe('S2L-12_front');
  });
});

describe('ライブラリの絞り込みと並べ替え', () => {
  const all = [
    e('1', 'x.png', { fileName: 'S2L-12', tags: ['S2L/ペア分離'], memo: '基本形から派生', updatedAt: '2026-12-03T00:00:00Z' }),
    e('2', 'y.png', { fileName: 'S2L-2', tags: ['S2L/基本'], updatedAt: '2026-12-02T00:00:00Z', createdAt: '2026-12-02T00:00:00Z' }),
    e('3', 'z.png', { fileName: 'OLL-1', updatedAt: '2026-12-04T00:00:00Z' }),
  ];
  const names = (q: Partial<Parameters<typeof queryLibrary>[1]>) => queryLibrary(all, { tag: '', text: '', sort: 'name', ...q }).map(entryName);
  it('ファイル名順は数字を数として並べる', () => expect(names({})).toEqual(['OLL-1', 'S2L-2', 'S2L-12']));
  it('更新日順・作成日順', () => {
    expect(names({ sort: 'updated' })).toEqual(['OLL-1', 'S2L-12', 'S2L-2']);
    expect(names({ sort: 'created' })[0]).toBe('S2L-2');
  });
  it('タグ（親タグで子も）・タグなし', () => {
    expect(names({ tag: 'S2L' })).toEqual(['S2L-2', 'S2L-12']);
    expect(names({ tag: UNTAGGED })).toEqual(['OLL-1']);
  });
  it('文字で探す：ファイル名・メモ・タグ、複数語はすべて含むもの', () => {
    expect(names({ text: '派生' })).toEqual(['S2L-12']);
    expect(names({ text: 'ペア' })).toEqual(['S2L-12']);
    expect(names({ text: 's2l 基本' })).toEqual(['S2L-2', 'S2L-12']);
    expect(names({ text: 'oll' })).toEqual(['OLL-1']);
  });
});

describe('共有フォルダ用の記録', () => {
  it('読み込んだ版・フォルダの中の道筋・保存した道筋が残る', () => {
    const st = new Mem();
    const lib = new Library(st, 'mig.next.');
    lib.add([{ ...e('a', 'S2L/a.png'), inFolder: true }]);
    expect(lib.get('a')).toMatchObject({ base: '2026-12-01T00:00:00Z', inFolder: true });
    const changed = { ...lib.get('a')!.doc, memo: 'x', updatedAt: '2026-12-02T00:00:00Z' };
    lib.update(changed);
    expect(lib.get('a')).toMatchObject({ dirty: true, base: '2026-12-01T00:00:00Z' });
    lib.update({ ...e('n', '').doc });
    lib.markSaved(['a', 'n'], new Map([['a', 'S2L/a.png'], ['n', 'n.png']]));
    const again = new Library(st, 'mig.next.');
    expect(again.get('a')).toMatchObject({ base: '2026-12-02T00:00:00Z', inFolder: true, source: 'S2L/a.png' });
    expect(again.get('a')!.dirty).toBeUndefined();
    expect(again.get('n')).toMatchObject({ source: 'n.png', inFolder: true });
  });
});
