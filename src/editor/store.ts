/**
 * 端末内の保管（A-70 作成画像一覧、A-22 設定）。localStorage を使う。
 * 図のデータは 1 枚あたり数 KB なので、画像そのものは保存せず、一覧の表示時に描き直す。
 */
import { newId, parse, serialize, type DiagramDoc } from '../core/document';
import { DEFAULT_HEX, PALETTE, type ColorKey } from '../core/scheme';
import { UNPAINTED, type TextSize } from '../core/render';
import type { NamingRule } from '../core/fileName';

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** 保管の名前の頭。Dev 版は 'mig.'、Release 版は 'mig.release.'（同じサイトでも別々に保管する） */
export const DEFAULT_PREFIX = 'mig.';
const galleryKey = (prefix: string) => `${prefix}gallery.v1`;
const settingsKey = (prefix: string) => `${prefix}settings.v1`;

/** 何も描いていない図（一覧に保管しない） */
export function isBlankDoc(doc: DiagramDoc): boolean {
  return Object.keys(doc.stickers).length === 0
    && doc.markers.length === 0
    && !(doc.texts.topOn && doc.texts.top.trim())
    && !(doc.texts.bottomOn && doc.texts.bottom.trim())
    && !(doc.fileName ?? '').trim()
    && !doc.centerColors
    && (doc.centerMode === 'auto' || (doc.centerMode === 'manual' && doc.manualCenters.length === 0));
}

export class Gallery {
  private docs: DiagramDoc[];
  constructor(private readonly storage: KeyValueStorage | null, private readonly prefix = DEFAULT_PREFIX) {
    this.docs = [];
    const raw = storage?.getItem(galleryKey(prefix));
    if (!raw) return;
    try {
      const arr: unknown = JSON.parse(raw);
      if (!Array.isArray(arr)) return;
      for (const d of arr) {
        try { this.docs.push(parse(JSON.stringify(d))); } catch { /* 壊れた 1 件は読み飛ばす */ }
      }
    } catch { /* 読めなければ空から始める */ }
  }

  /** 新しく更新した順 */
  list(): DiagramDoc[] {
    return [...this.docs].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  get(id: string): DiagramDoc | undefined {
    return this.docs.find((d) => d.id === id);
  }

  has(id: string): boolean {
    return this.docs.some((d) => d.id === id);
  }

  /** 追加または上書き。保存できなかったら false */
  put(doc: DiagramDoc): boolean {
    const i = this.docs.findIndex((d) => d.id === doc.id);
    if (i >= 0) this.docs[i] = doc; else this.docs.push(doc);
    return this.persist();
  }

  remove(ids: Iterable<string>): void {
    const set = new Set(ids);
    this.docs = this.docs.filter((d) => !set.has(d.id));
    this.persist();
  }

  /** 複製。新しい ID を付ける（A-60） */
  duplicate(id: string, now = new Date()): DiagramDoc | undefined {
    const src = this.get(id);
    if (!src) return undefined;
    const copy: DiagramDoc = parse(serialize(src));
    copy.id = newId();
    copy.createdAt = now.toISOString();
    copy.updatedAt = now.toISOString();
    if (copy.fileName?.trim()) copy.fileName = `${copy.fileName.trim()}_コピー`;
    this.docs.push(copy);
    this.persist();
    return copy;
  }

  private persist(): boolean {
    if (!this.storage) return true;
    try {
      this.storage.setItem(galleryKey(this.prefix), JSON.stringify(this.docs.map((d) => JSON.parse(serialize(d)))));
      return true;
    } catch {
      return false;
    }
  }
}

export interface AppSettings {
  /** 各色の表示色（A-20） */
  hex: Record<ColorKey, string>;
  /** 未塗装色（A-21） */
  unpainted: string;
  /** グレーの面（センターの自動塗り）を黒で塗る（A-20） */
  grayAsBlack: boolean;
  /** 補助マーカーをまとめて表示（A-43） */
  showMarkers: boolean;
  outputSize: 1200 | 800 | 600;
  namingRule: NamingRule;
  /** 新規作成時の文字の大きさ */
  textSize: TextSize;
  /** アングル固定：ドラッグで回さない */
  lockAngle: boolean;
}

export function defaultSettings(): AppSettings {
  return { hex: { ...DEFAULT_HEX }, unpainted: UNPAINTED, grayAsBlack: false, showMarkers: true, outputSize: 1200, namingRule: 'asIs', textSize: 'medium', lockAngle: false };
}

const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

export function loadSettings(storage: KeyValueStorage | null, prefix = DEFAULT_PREFIX): AppSettings {
  const s = defaultSettings();
  const raw = storage?.getItem(settingsKey(prefix));
  if (!raw) return s;
  try {
    const v = JSON.parse(raw) as Record<string, unknown>;
    const hex = (v.hex ?? {}) as Record<string, unknown>;
    for (const k of PALETTE) if (isHex(hex[k])) s.hex[k] = hex[k] as string;
    if (isHex(v.unpainted)) s.unpainted = v.unpainted;
    if (typeof v.grayAsBlack === 'boolean') s.grayAsBlack = v.grayAsBlack;
    if (typeof v.showMarkers === 'boolean') s.showMarkers = v.showMarkers;
    if (typeof v.lockAngle === 'boolean') s.lockAngle = v.lockAngle;
    if (v.outputSize === 1200 || v.outputSize === 800 || v.outputSize === 600) s.outputSize = v.outputSize;
    if (v.namingRule === 'asIs' || v.namingRule === 'withView' || v.namingRule === 'withDate') s.namingRule = v.namingRule;
    if (v.textSize === 'small' || v.textSize === 'medium' || v.textSize === 'large') s.textSize = v.textSize;
  } catch { /* 既定値のまま */ }
  return s;
}

export function saveSettings(storage: KeyValueStorage | null, s: AppSettings, prefix = DEFAULT_PREFIX): void {
  try { storage?.setItem(settingsKey(prefix), JSON.stringify(s)); } catch { /* 保存できなくても動作は続ける */ }
}

/** localStorage が使えない環境（プライベートモードなど）では null */
export function browserStorage(): KeyValueStorage | null {
  try {
    const k = '__mig_test__';
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    return localStorage;
  } catch {
    return null;
  }
}

