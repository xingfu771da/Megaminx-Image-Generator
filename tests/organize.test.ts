import { describe, expect, it } from 'vitest';
import { parse } from '../src/core/document';
import { defaultSettings } from '../src/editor/store';
import { flattenTree, overviewList, overviewTree, planExport, printPage, publicDoc, tagFolder } from '../src/library/organize';
import { buildTree } from '../src/library/relations';
import type { LibEntry } from '../src/library/store';

const e = (id: string, extra: Record<string, unknown> = {}, source = `${id}.png`): LibEntry => ({
  source,
  doc: parse(JSON.stringify({ formatVersion: 1, id, createdAt: '2026-12-01T12:00:00Z', updatedAt: '2026-12-01T12:00:00Z', stickers: { '0:e0': 'red' }, ...extra })),
});

describe('公開用に書き出し', () => {
  it('タグ・親・メモと知らない項目を取り除き、図の情報は残す', () => {
    const d = publicDoc(e('a', { tags: ['S2L'], parents: ['p'], memo: 'm', secret: 1, fileName: 'S2L-1' }).doc);
    expect(d.tags).toBeUndefined();
    expect(d.parents).toBeUndefined();
    expect(d.memo).toBeUndefined();
    expect(d.secret).toBeUndefined();
    expect(d.fileName).toBe('S2L-1');
    expect(d.stickers).toEqual({ '0:e0': 'red' });
  });
});

describe('書き出すファイルの道筋', () => {
  const all = [
    e('a', { fileName: 'S2L-12', tags: ['S2L/ペア分離', '要復習'] }),
    e('b', { fileName: 'OLL-1' }),
    e('c', { fileName: 'S2L-12', tags: ['S2L/ペア分離'] }),
    e('d', { fileName: 'a:b', tags: ['x/y?'] }),
  ];
  it('タグごとのフォルダ：複数タグはすべてに複製、タグなし、同名は _2', () => {
    expect(planExport(all, { rule: 'asIs', byTag: true, public: false }).map((p) => p.path)).toEqual([
      'S2L/ペア分離/S2L-12.png', '要復習/S2L-12.png', 'タグなし/OLL-1.png', 'S2L/ペア分離/S2L-12_2.png', 'x/y-/a-b.png',
    ]);
  });
  it('名前の付け方を一括で変える', () => {
    expect(planExport(all.slice(0, 2), { rule: 'withView', byTag: false, public: false }).map((p) => p.path)).toEqual(['S2L-12_overhead.png', 'OLL-1_overhead.png']);
    expect(planExport(all.slice(1, 2), { rule: 'withDate', byTag: false, public: false, today: new Date('2026-12-15T09:00:00') }).map((p) => p.path)).toEqual(['2026-12-15_OLL-1.png']);
  });
  it('公開用はタグを取り除く', () => {
    expect(planExport(all.slice(0, 1), { rule: 'asIs', byTag: false, public: true })[0].doc.tags).toBeUndefined();
  });
  it('タグのフォルダ名', () => expect(tagFolder('S2L/ペア:分離')).toBe('S2L/ペア-分離'));
});

describe('目次', () => {
  const s = defaultSettings();
  it('一覧：40 枚ずつのページ、名前は文字として安全に入る', () => {
    const many = Array.from({ length: 41 }, (_, i) => e(`id${i}`, { fileName: i === 0 ? 'A<B>&"C' : `N${i}`, tags: ['T'], memo: 'メモ' }));
    const pages = overviewList(many, { title: '解法集', details: true, settings: s });
    expect(pages).toHaveLength(2);
    expect(pages[0].svg).toContain('A&lt;B&gt;&amp;&quot;C');
    expect(pages[0].svg).toContain('メモ');
    expect(pages[0].svg).toContain('解法集（1／2）');
    expect(overviewList(many.slice(0, 2), { title: 'X', details: false, settings: s })[0].svg).not.toContain('メモ');
  });
  it('樹形図：深さつきで並ぶ', () => {
    const docs = [e('A'), e('B', { parents: ['A'] }), e('C', { parents: ['B'] })];
    const tree = buildTree(docs.map((x) => x.doc), (a, b) => a.localeCompare(b));
    expect(flattenTree(tree).map((r) => `${r.id}${r.depth}`)).toEqual(['A0', 'B1', 'C2']);
    const pages = overviewTree(tree, (id) => docs.find((x) => x.doc.id === id)!, { title: '樹形図', details: false, settings: s });
    expect(pages[0].svg.match(/<path /g)).toHaveLength(2);
  });
  it('印刷用ページ', () => {
    const html = printPage([e('a', { fileName: 'S2L-1', memo: '秘密' })], { title: '解法集', details: false, settings: s });
    expect(html).toContain('S2L-1');
    expect(html).not.toContain('秘密');
  });
});
