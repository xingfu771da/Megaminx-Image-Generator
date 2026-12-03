/**
 * タグ（Dev 版だけ。要件定義書 T-01〜T-04）。
 * 「/」で区切ると階層になる（例：S2L/ペア分離）。親のタグで絞り込むと子のタグの図も出る。
 */

export const MAX_TAG_LENGTH = 40;

/** 前後や区切りの空白を取り、全角の「／」も区切りとして扱う。空なら '' */
export function normalizeTag(raw: string): string {
  return raw
    .replace(/／/g, '/')
    .split('/')
    .map((p) => p.trim().replace(/\s+/g, ' '))
    .filter(Boolean)
    .join('/')
    .slice(0, MAX_TAG_LENGTH);
}

export function docTags(doc: { tags?: unknown }): string[] {
  return Array.isArray(doc.tags) ? doc.tags.filter((t): t is string => typeof t === 'string' && t !== '') : [];
}

export function addTag(tags: string[], raw: string): string[] {
  const t = normalizeTag(raw);
  return !t || tags.includes(t) ? tags : [...tags, t];
}

export function removeTag(tags: string[], tag: string): string[] {
  return tags.filter((t) => t !== tag);
}

/** 使われているタグを、よく使う順（同じなら名前順）に */
export function usedTags(docs: { tags?: unknown }[]): string[] {
  const count = new Map<string, number>();
  for (const d of docs) for (const t of docTags(d)) count.set(t, (count.get(t) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ja')).map(([t]) => t);
}

/** 親のタグも含めた、そのタグ自身とその子孫のどれかが付いているか */
export function matchesTag(tags: string[], filter: string): boolean {
  return tags.some((t) => t === filter || t.startsWith(`${filter}/`));
}

export interface FilterOption { tag: string; depth: number; count: number }

/** 絞り込みの選択肢。親のタグ（S2L/ペア分離 なら S2L）も含め、階層順に並べる */
export function filterOptions(docs: { tags?: unknown }[]): FilterOption[] {
  const all = new Set<string>();
  for (const d of docs) for (const t of docTags(d)) {
    const parts = t.split('/');
    for (let i = 1; i <= parts.length; i++) all.add(parts.slice(0, i).join('/'));
  }
  return [...all]
    .sort((a, b) => {
      const pa = a.split('/'), pb = b.split('/');
      for (let i = 0; i < Math.min(pa.length, pb.length); i++) {
        const c = pa[i].localeCompare(pb[i], 'ja');
        if (c) return c;
      }
      return pa.length - pb.length;
    })
    .map((tag) => ({ tag, depth: tag.split('/').length - 1, count: docs.filter((d) => matchesTag(docTags(d), tag)).length }));
}
