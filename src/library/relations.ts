/**
 * 親子関係（B-11〜B-14）。親は doc.parents（親の内部 ID の配列。複数可）に持つ。
 */
import type { DiagramDoc } from '../core/document';

export function parentsOf(doc: DiagramDoc): string[] {
  return Array.isArray(doc.parents) ? doc.parents.filter((p): p is string => typeof p === 'string' && p !== '') : [];
}

export interface Relations {
  /** 親 ID → 子の ID（読み込んだ図だけ） */
  children: Map<string, string[]>;
  /** 図 ID → 読み込まれていない親の ID */
  unknownParents: Map<string, string[]>;
}

export function relations(docs: DiagramDoc[]): Relations {
  const ids = new Set(docs.map((d) => d.id));
  const children = new Map<string, string[]>();
  const unknownParents = new Map<string, string[]>();
  for (const d of docs) {
    for (const p of parentsOf(d)) {
      if (ids.has(p)) children.set(p, [...(children.get(p) ?? []), d.id]);
      else unknownParents.set(d.id, [...(unknownParents.get(d.id) ?? []), p]);
    }
  }
  return { children, unknownParents };
}

/** 子孫の ID（自分は含まない）。親に選べない図を決めるのに使う */
export function descendants(id: string, rel: Relations): Set<string> {
  const out = new Set<string>();
  const stack = [...(rel.children.get(id) ?? [])];
  while (stack.length) {
    const c = stack.pop()!;
    if (out.has(c) || c === id) continue;
    out.add(c);
    stack.push(...(rel.children.get(c) ?? []));
  }
  return out;
}

/** 一覧に添える関係の短い表示（例：「親1・派生3」「不明な親」） */
export function relationLabel(doc: DiagramDoc, rel: Relations): string {
  const parts: string[] = [];
  const known = parentsOf(doc).length - (rel.unknownParents.get(doc.id)?.length ?? 0);
  if (known) parts.push(`親${known}`);
  if (rel.unknownParents.has(doc.id)) parts.push('不明な親');
  const kids = rel.children.get(doc.id)?.length ?? 0;
  if (kids) parts.push(`派生${kids}`);
  return parts.join('・');
}

export interface TreeNode {
  id: string;
  children: TreeNode[];
  /** ほかにも親がある（別の枝にも出てくる） */
  otherParents: boolean;
  /** 読み込まれていない親がある */
  unknownParent: boolean;
}

/**
 * 樹形図（B-13）。元の図（読み込んだ親がない図）を根にして、派生へ枝分かれさせる。
 * 親が複数ある図は、それぞれの親の下に出す。循環があっても止まるように、同じ枝で同じ図は 2 度たどらない。
 */
export function buildTree(docs: DiagramDoc[], order: (a: string, b: string) => number): TreeNode[] {
  const rel = relations(docs);
  const ids = new Set(docs.map((d) => d.id));
  const byId = new Map(docs.map((d) => [d.id, d]));
  const knownParents = (id: string) => parentsOf(byId.get(id)!).filter((p) => ids.has(p));
  const make = (id: string, path: Set<string>): TreeNode => {
    const next = new Set(path).add(id);
    const kids = (rel.children.get(id) ?? []).filter((c) => !next.has(c)).sort(order);
    return {
      id,
      children: [...new Set(kids)].map((c) => make(c, next)),
      otherParents: knownParents(id).length > 1,
      unknownParent: rel.unknownParents.has(id),
    };
  };
  const roots = docs.filter((d) => knownParents(d.id).length === 0).map((d) => d.id);
  // 循環だけでできていて根がない図も、どこかに出す
  const reached = new Set<string>();
  const mark = (n: TreeNode) => { reached.add(n.id); n.children.forEach(mark); };
  const tree = roots.sort(order).map((r) => make(r, new Set()));
  tree.forEach(mark);
  const rest = docs.map((d) => d.id).filter((id) => !reached.has(id)).sort(order);
  for (const id of rest) {
    if (reached.has(id)) continue;
    const n = make(id, new Set());
    mark(n);
    tree.push(n);
  }
  return tree;
}
