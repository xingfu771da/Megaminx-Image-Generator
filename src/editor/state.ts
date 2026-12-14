/**
 * 作成画面の状態と、元に戻す／やり直し（A-01〜A-03、A-10〜A-11）
 */
import type { MegaminxModel } from '../core/geometry';
import { faceColors, type ColorKey } from '../core/scheme';
import { fitScheme, sameScheme } from '../core/orientation';

export type CenterMode = 'auto' | 'manual' | 'none';

export interface PaintState {
  /** センター以外のステッカー ID → 色。無いものは未塗装 */
  stickers: Record<string, ColorKey>;
  centerMode: CenterMode;
  /** 手動モードで塗るセンター（面の番号） */
  manualCenters: number[];
  /** 補助マーカーを ON にしたピース（A-41） */
  markers: string[];
  /** センターの配色（面の番号 → 色）。省略時は白が上・緑が手前 */
  centerColors?: ColorKey[];
  /** 最近色を塗ったセンター（新しい順に 2 面まで。次に塗る面と合わせて配色を決める） */
  centerAnchors?: { face: number; color: ColorKey }[];
}

export const emptyState = (): PaintState => ({ stickers: {}, centerMode: 'auto', manualCenters: [], markers: [] });

/** ピースの補助マーカーを切り替える。センターは対象外（裏側がないため） */
export function toggleMarker(state: PaintState, pieceId: string): PaintState | null {
  if (pieceId.startsWith('C')) return null;
  const on = state.markers.includes(pieceId);
  return { ...state, markers: on ? state.markers.filter((p) => p !== pieceId) : [...state.markers, pieceId] };
}

/** 道具：色で塗る、または消しゴム */
export type Tool = { kind: 'color'; color: ColorKey } | { kind: 'eraser' };

const isCenter = (id: string) => id.endsWith(':center');
const faceOf = (id: string) => Number(id.split(':')[0]);

/** ステッカーをタップしたときの新しい状態。変化しないときは null */
export function tapSticker(state: PaintState, id: string, tool: Tool): PaintState | null {
  if (isCenter(id)) {
    if (state.centerMode !== 'manual') return null;
    const f = faceOf(id);
    const on = state.manualCenters.includes(f);
    return { ...state, manualCenters: on ? state.manualCenters.filter((x) => x !== f) : [...state.manualCenters, f].sort((a, b) => a - b) };
  }
  if (tool.kind === 'eraser') {
    if (!(id in state.stickers)) return null;
    const { [id]: _removed, ...rest } = state.stickers;
    return { ...state, stickers: rest };
  }
  if (state.stickers[id] === tool.color) return null;
  return { ...state, stickers: { ...state.stickers, [id]: tool.color } };
}

/**
 * 自動モードでセンターを塗る：その面がその色になる配色に変える。
 * 直前に塗った面と隣り合う面を塗ると、残りのセンターがすべて決まる。
 * 結果：next＝新しい状態、invalid＝その色は配色に無い、anchorDropped＝直前の面と隣り合えない色なので前の面を変えた
 */
export function paintCenter(state: PaintState, model: MegaminxModel, face: number, color: ColorKey): { next: PaintState | null; invalid: boolean; anchorDropped: boolean } {
  const current = state.centerColors ?? faceColors(model);
  const anchors = state.centerAnchors ?? [];
  const fit = fitScheme(model, current, face, color, anchors.find((a) => a.face !== face));
  if (!fit) return { next: null, invalid: true, anchorDropped: false };
  const { scheme, anchorDropped } = fit;
  const nextAnchors = [{ face, color: scheme[face] }, ...anchors.filter((a) => a.face !== face && scheme[a.face] === a.color)].slice(0, 2);
  const isDefault = sameScheme(scheme, faceColors(model));
  const { centerColors: _c, centerAnchors: _a, ...rest } = state;
  return { next: { ...rest, ...(isDefault ? {} : { centerColors: scheme }), centerAnchors: nextAnchors }, invalid: false, anchorDropped };
}

/** センターの配色を標準（白が上・緑が手前）に戻す */
export function resetCenterColors(state: PaintState): PaintState | null {
  if (!state.centerColors && !state.centerAnchors) return null;
  const { centerColors: _c, centerAnchors: _a, ...rest } = state;
  return rest;
}

export function setCenterMode(state: PaintState, mode: CenterMode): PaintState | null {
  return state.centerMode === mode ? null : { ...state, centerMode: mode };
}

/** 全リセット（センターのモードはそのまま。補助マーカーも消す） */
export function clearAll(state: PaintState): PaintState | null {
  if (Object.keys(state.stickers).length === 0 && state.manualCenters.length === 0 && state.markers.length === 0) return null;
  return { ...state, stickers: {}, manualCenters: [], markers: [] };
}

/** 描画に使う色（ステッカー ID → 色の値） */
export function resolveColors(
  state: PaintState,
  model: MegaminxModel,
  faceColor: ColorKey[],
  hex: Record<ColorKey, string>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [id, key] of Object.entries(state.stickers)) out[id] = hex[key];
  for (const f of model.faces) {
    const on = state.centerMode === 'auto' || (state.centerMode === 'manual' && state.manualCenters.includes(f.index));
    if (on) out[`${f.index}:center`] = hex[faceColor[f.index]];
  }
  return out;
}

/** 元に戻す／やり直しの履歴 */
export class History<T> {
  private past: T[] = [];
  private future: T[] = [];
  constructor(private current: T, private readonly limit = 200) {}

  get value(): T { return this.current; }
  /** 履歴を捨てて、新しい値から始める（新規作成や読み込みのとき） */
  reset(value: T): void { this.current = value; this.past = []; this.future = []; }
  get canUndo(): boolean { return this.past.length > 0; }
  get canRedo(): boolean { return this.future.length > 0; }

  push(next: T): void {
    this.past.push(this.current);
    if (this.past.length > this.limit) this.past.shift();
    this.current = next;
    this.future = [];
  }
  undo(): void {
    const prev = this.past.pop();
    if (prev === undefined) return;
    this.future.push(this.current);
    this.current = prev;
  }
  redo(): void {
    const next = this.future.pop();
    if (next === undefined) return;
    this.past.push(this.current);
    this.current = next;
  }
}
