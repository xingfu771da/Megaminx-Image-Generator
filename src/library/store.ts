/**
 * ライブラリの保管と検索（B-01, B-10）。
 * 読み込んだ PNG の編集データ（画像そのものは持たない）を、元のファイル名と一緒に端末内に保管する。
 */
import { parse, serialize, type DiagramDoc } from '../core/document';
import type { KeyValueStorage } from '../editor/store';
import { docTags, matchesTag } from '../dev/tags';

export interface LibEntry {
  doc: DiagramDoc;
  /** 読み込んだ PNG のファイル名（フォルダを読み込んだときはフォルダからの道筋）。ライブラリで新しく作った図は '' */
  source: string;
  /** ライブラリや作成画面で変えたが、まだ PNG に保存していない */
  dirty?: boolean;
}

export interface AddResult { added: number; updated: number; unchanged: number; /** 端末内に保管できたか */ saved: boolean }

export class Library {
  private entries: LibEntry[] = [];
  /** 最後に読み込んだ日時 */
  loadedAt: string | null = null;

  constructor(private readonly storage: KeyValueStorage | null, private readonly prefix: string) {
    const raw = storage?.getItem(this.key());
    if (!raw) return;
    try {
      const v = JSON.parse(raw) as { loadedAt?: string; entries?: { source?: unknown; doc?: unknown }[] };
      this.loadedAt = typeof v.loadedAt === 'string' ? v.loadedAt : null;
      for (const e of v.entries ?? []) {
        try { this.entries.push({ source: typeof e.source === 'string' ? e.source : '', doc: parse(JSON.stringify(e.doc)), ...((e as { dirty?: unknown }).dirty === true ? { dirty: true } : {}) }); } catch { /* 壊れた 1 件は読み飛ばす */ }
      }
    } catch { /* 読めなければ空から始める */ }
  }

  private key(): string { return `${this.prefix}library.v1`; }

  list(): LibEntry[] { return [...this.entries]; }
  get(id: string): LibEntry | undefined { return this.entries.find((e) => e.doc.id === id); }
  get size(): number { return this.entries.length; }

  /**
   * 読み込んだ図を足す。同じ ID の図がすでにあれば、更新日時が新しいほうを残す。
   */
  add(items: LibEntry[], now = new Date()): AddResult {
    const r = { added: 0, updated: 0, unchanged: 0 };
    for (const item of items) {
      const i = this.entries.findIndex((e) => e.doc.id === item.doc.id);
      if (i < 0) { this.entries.push(item); r.added++; continue; }
      if (item.doc.updatedAt > this.entries[i].doc.updatedAt) { this.entries[i] = item; r.updated++; } else r.unchanged++;
    }
    this.loadedAt = now.toISOString();
    return { ...r, saved: this.persist() };
  }

  /** 図を変えた（または新しく作った）。PNG に保存するまで「未保存」の印を付ける */
  update(doc: DiagramDoc, source = ''): boolean {
    const i = this.entries.findIndex((e) => e.doc.id === doc.id);
    if (i >= 0) this.entries[i] = { ...this.entries[i], doc, dirty: true };
    else this.entries.push({ doc, source, dirty: true });
    return this.persist();
  }

  /** PNG に保存したので「未保存」の印を消す */
  markSaved(ids: Iterable<string>): void {
    const set = new Set(ids);
    this.entries = this.entries.map((e) => (set.has(e.doc.id) ? { doc: e.doc, source: e.source } : e));
    this.persist();
  }

  dirtyEntries(): LibEntry[] { return this.entries.filter((e) => e.dirty); }

  clear(): void {
    this.entries = [];
    this.loadedAt = null;
    this.persist();
  }

  /** 保存できなかったら false（端末の保存領域がいっぱいなど） */
  persist(): boolean {
    if (!this.storage) return true;
    try {
      this.storage.setItem(this.key(), JSON.stringify({ loadedAt: this.loadedAt, entries: this.entries.map((e) => ({ source: e.source, doc: JSON.parse(serialize(e.doc)), ...(e.dirty ? { dirty: true } : {}) })) }));
      return true;
    } catch {
      return false;
    }
  }
}

/** 表示名：ファイル名（任意）があればそれ、なければ元の PNG のファイル名 */
export function entryName(e: LibEntry): string {
  if (e.doc.fileName?.trim()) return e.doc.fileName.trim();
  const base = e.source.split('/').pop() ?? '';
  return base.replace(/\.png$/i, '') || e.doc.id.slice(0, 8);
}

export const UNTAGGED = '\u0000untagged';

export interface LibQuery {
  /** タグ（親タグで子タグの図も出る）。'' はすべて、UNTAGGED はタグなし */
  tag: string;
  /** ファイル名・元のファイル名・メモ・タグに含まれる文字（大文字小文字は区別しない） */
  text: string;
  sort: 'name' | 'updated' | 'created';
}

export function queryLibrary(entries: LibEntry[], q: LibQuery): LibEntry[] {
  const words = q.text.toLowerCase().split(/\s+/).filter(Boolean);
  const out = entries.filter((e) => {
    const tags = docTags(e.doc);
    if (q.tag === UNTAGGED ? tags.length > 0 : q.tag && !matchesTag(tags, q.tag)) return false;
    if (!words.length) return true;
    const hay = [entryName(e), e.source, typeof e.doc.memo === 'string' ? e.doc.memo : '', ...tags].join('\n').toLowerCase();
    return words.every((w) => hay.includes(w));
  });
  const byName = (a: LibEntry, b: LibEntry) => entryName(a).localeCompare(entryName(b), 'ja', { numeric: true });
  return out.sort(q.sort === 'name' ? byName
    : q.sort === 'updated' ? (a, b) => b.doc.updatedAt.localeCompare(a.doc.updatedAt) || byName(a, b)
    : (a, b) => b.doc.createdAt.localeCompare(a.doc.createdAt) || byName(a, b));
}
