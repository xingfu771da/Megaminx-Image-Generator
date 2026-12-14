import { describe, expect, it } from 'vitest';
import { parse } from '../src/core/document';
import { buildTree, descendants, relationLabel, relations, type TreeNode } from '../src/library/relations';

const d = (id: string, parents: string[] = []) => parse(JSON.stringify({ formatVersion: 1, id, parents, createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z' }));
const show = (ns: TreeNode[]): unknown => ns.map((n) => (n.children.length ? { [n.id]: show(n.children) } : n.id));
const cmp = (a: string, b: string) => a.localeCompare(b);

describe('親子関係', () => {
  const docs = [d('A'), d('B', ['A']), d('C', ['A']), d('D', ['B', 'C']), d('E', ['X'])];
  const rel = relations(docs);
  it('派生の数・親の数・不明な親', () => {
    expect(relationLabel(docs[0], rel)).toBe('派生2');
    expect(relationLabel(docs[3], rel)).toBe('親2');
    expect(relationLabel(docs[1], rel)).toBe('親1・派生1');
    expect(relationLabel(docs[4], rel)).toBe('不明な親');
  });
  it('子孫（親に選べない図）', () => {
    expect([...descendants('A', rel)].sort()).toEqual(['B', 'C', 'D']);
    expect([...descendants('D', rel)]).toEqual([]);
  });
  it('樹形図：親が複数の図はそれぞれの親の下に出る', () => {
    const t = buildTree(docs, cmp);
    expect(show(t)).toEqual([{ A: [{ B: ['D'] }, { C: ['D'] }] }, 'E']);
    expect(t[0].children[0].children[0].otherParents).toBe(true);
    expect(t[1].unknownParent).toBe(true);
  });
  it('循環していても止まり、すべての図が出る', () => {
    const t = buildTree([d('P', ['Q']), d('Q', ['P'])], cmp);
    expect(show(t)).toEqual([{ P: ['Q'] }]);
  });
});
