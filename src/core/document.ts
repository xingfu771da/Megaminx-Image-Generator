/**
 * PNG に埋め込むデータの形式（要件定義書 2.3 / C-20〜C-22）。
 * 知らない項目もそのまま残し、次に書き出すときに戻す（Release で編集しても Dev の情報が消えない）。
 */
import type { ColorKey } from './scheme';
import { PALETTE } from './scheme';
import type { Mat3 } from './vec';
import type { PresetName } from './camera';
import type { TextSize } from './render';

export const PNG_KEYWORD = 'megaminx-data';
export const FORMAT_VERSION = 1;

export type CenterMode = 'auto' | 'manual' | 'none';

export interface DiagramDoc {
  formatVersion: number;
  id: string;
  fileName?: string;
  tags?: string[];
  parents?: string[];
  memo?: string;
  stickers: Record<string, ColorKey>;
  centerMode: CenterMode;
  manualCenters: number[];
  markers: string[];
  /** センターの配色（面の番号 → 色）。省略時は白が上・緑が手前 */
  centerColors?: ColorKey[];
  /** rot：自由回転、grip：x/y/z の持ち替え（省略時は持ち替えなし） */
  view: { preset: PresetName; rot: Mat3; grip?: Mat3 };
  texts: { topOn: boolean; top: string; bottomOn: boolean; bottom: string; size: TextSize };
  /** 出力時の配色（色の名前 → 色の値） */
  scheme: Record<ColorKey, string>;
  createdAt: string;
  updatedAt: string;
  /** このアプリが知らない項目（読み込んだときのまま残す） */
  [extra: string]: unknown;
}

export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  // 古いブラウザ向け
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export function serialize(doc: DiagramDoc): string {
  return JSON.stringify(doc);
}

export class DocError extends Error {}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** 読み込んだ JSON を確かめて DiagramDoc にする。足りない項目は既定値で埋める */
export function parse(json: string): DiagramDoc {
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { throw new DocError('データが壊れています'); }
  if (!isObj(raw)) throw new DocError('データの形式が違います');
  const v = Number(raw.formatVersion);
  if (!Number.isFinite(v) || v < 1) throw new DocError('データの形式が違います');
  if (v > FORMAT_VERSION) throw new DocError('新しいバージョンのアプリで作られた画像です。アプリを更新してください');
  if (typeof raw.id !== 'string' || !raw.id) throw new DocError('ID がありません');

  const stickers: Record<string, ColorKey> = {};
  if (isObj(raw.stickers)) {
    for (const [k, c] of Object.entries(raw.stickers)) {
      if (/^\d{1,2}:(e|c)[0-4]$/.test(k) && PALETTE.includes(c as ColorKey)) stickers[k] = c as ColorKey;
    }
  }
  const centerMode: CenterMode = raw.centerMode === 'manual' || raw.centerMode === 'none' ? raw.centerMode : 'auto';
  const nums = (a: unknown) => (Array.isArray(a) ? a.filter((n): n is number => Number.isInteger(n) && n >= 0 && n < 12) : []);
  const strs = (a: unknown) => (Array.isArray(a) ? a.filter((s): s is string => typeof s === 'string') : []);
  const view = isObj(raw.view) ? raw.view : {};
  const isMat = (m: unknown): m is Mat3 => Array.isArray(m) && m.length === 3 && m.every((r) => Array.isArray(r) && r.length === 3 && r.every((x) => typeof x === 'number' && Number.isFinite(x)));
  const rotOk = isMat(view.rot);
  const cc = raw.centerColors;
  const centerColors = Array.isArray(cc) && cc.length === 12 && cc.every((c) => PALETTE.includes(c as ColorKey)) ? (cc as ColorKey[]) : undefined;
  const texts = isObj(raw.texts) ? raw.texts : {};
  const size = texts.size === 'small' || texts.size === 'large' ? texts.size : 'medium';
  const now = new Date().toISOString();

  return {
    ...raw,
    formatVersion: FORMAT_VERSION,
    id: raw.id,
    fileName: typeof raw.fileName === 'string' ? raw.fileName : undefined,
    stickers,
    centerMode,
    manualCenters: nums(raw.manualCenters),
    markers: strs(raw.markers),
    view: {
      preset: view.preset === 'persp' ? 'persp' : 'top',
      rot: rotOk ? (view.rot as Mat3) : [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
      ...(isMat(view.grip) ? { grip: view.grip } : {}),
    },
    centerColors,
    texts: {
      topOn: texts.topOn !== false,
      top: typeof texts.top === 'string' ? texts.top : '',
      bottomOn: texts.bottomOn === true,
      bottom: typeof texts.bottom === 'string' ? texts.bottom : '',
      size,
    },
    scheme: (isObj(raw.scheme) ? raw.scheme : {}) as Record<ColorKey, string>,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
  } as DiagramDoc;
}
