/**
 * ファイル名の決め方（要件定義書 第2部 2.4 / C-30〜C-34、A-76）
 */

/** 出力時のファイル名の付け方（A-76） */
export type NamingRule = 'asIs' | 'withView' | 'withDate';

/** 視点の種類。プリセットに当てはまらない場合は custom */
export type ViewKind = 'top' | 'persp' | 'custom';

/** 「ファイル名_視点」で付ける視点の名前（top＝俯瞰図、persp＝正面図、自由回転） */
export const VIEW_SUFFIX: Record<ViewKind, string> = { top: 'overhead', persp: 'front', custom: 'custom' };

/** ファイル名に使えない文字（C-33）と制御文字 */
// eslint-disable-next-line no-control-regex
const INVALID_CHARS = /[/\\:*?"<>|\u0000-\u001f\u007f]/g;

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** 日付を YYYY-MM-DD にする（端末のローカル時刻） */
export function formatDate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** 空欄のときの名前：作成日時_IDの先頭4文字（C-31）例 2026-11-30_2215_c04e */
export function defaultFileName(createdAt: Date, id: string): string {
  const hhmm = `${pad2(createdAt.getHours())}${pad2(createdAt.getMinutes())}`;
  return `${formatDate(createdAt)}_${hhmm}_${id.replace(/-/g, '').slice(0, 4)}`;
}

/** 使えない文字を「-」に置き換え、前後の空白と末尾のピリオドを取り除く（C-33） */
export function sanitizeFileName(name: string): string {
  return name.replace(INVALID_CHARS, '-').trim().replace(/[. ]+$/, '');
}

/** 拡張子 .png を除いた名前（ユーザーが付けていた場合） */
function stripPng(name: string): string {
  return name.replace(/\.png$/i, '');
}

export interface FileNameSource {
  /** ユーザーが入力したファイル名（任意） */
  fileName?: string;
  /** 内部 ID */
  id: string;
  /** 作成日時 */
  createdAt: Date;
  /** 視点 */
  view: ViewKind;
}

/** 1 枚分の出力ファイル名（拡張子なし）を決める */
export function baseFileName(src: FileNameSource, rule: NamingRule = 'asIs', today: Date = new Date()): string {
  const typed = sanitizeFileName(stripPng(src.fileName ?? ''));
  const base = typed || defaultFileName(src.createdAt, src.id);
  switch (rule) {
    case 'withView':
      return `${base}_${VIEW_SUFFIX[src.view]}`;
    case 'withDate':
      return `${formatDate(today)}_${base}`;
    default:
      return base;
  }
}

/**
 * 複数の名前の重複を避け、.png を付ける（C-32, C-34）。
 * 大文字・小文字の違いだけの名前も重複として扱う（Windows / macOS で衝突するため）。
 */
export function uniqueFileNames(bases: string[]): string[] {
  const used = new Set<string>();
  return bases.map((base) => {
    let name = base;
    let n = 2;
    while (used.has(name.toLowerCase())) {
      name = `${base}_${n++}`;
    }
    used.add(name.toLowerCase());
    return `${name}.png`;
  });
}
