/**
 * 作成画面の状態と、元に戻す／やり直し（A-01〜A-03、A-10〜A-11）
 */
import type { MegaminxModel } from '../core/geometry';
import type { ColorKey } from '../core/scheme';

export type CenterMode = 'auto' | 'manual' | 'none';

export interface PaintState {
  /** センター以外のステッカー ID → 色。無いものは未塗装 */
  stickers: Record<string, ColorKey>;
  centerMode: CenterMode;
  /** 手動モードで塗るセンター（面の番号） */
  manualCenters: number[];
  /** 補助マーカーを ON にしたピース（A-41） */
  markers: string[];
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
