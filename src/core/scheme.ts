/**
 * 配色（要件定義書 2.2 / C-10〜C-12）
 */
import type { MegaminxModel } from './geometry';
import { dot } from './vec';

export type ColorKey =
  | 'white' | 'red' | 'green' | 'purple' | 'yellow' | 'blue'
  | 'gray' | 'orange' | 'lime' | 'pink' | 'beige' | 'lightblue'
  | 'black';

/** パレットの並び（13 色） */
export const PALETTE: ColorKey[] = [
  'white', 'red', 'green', 'purple', 'yellow', 'blue',
  'gray', 'orange', 'lime', 'pink', 'beige', 'lightblue',
  'black',
];

export const COLOR_LABELS: Record<ColorKey, string> = {
  white: '白', red: '赤', green: '緑', purple: '紫', yellow: '黄', blue: '青',
  gray: 'グレー', orange: 'オレンジ', lime: '黄緑', pink: 'ピンク', beige: 'ベージュ', lightblue: '水色',
  black: '黒',
};

/** 初期の色（A-20 で変更できるようにする） */
export const DEFAULT_HEX: Record<ColorKey, string> = {
  white: '#ffffff', red: '#ff0000', green: '#00a651', purple: '#7b2fbe', yellow: '#ffff00', blue: '#0000ff',
  gray: '#b3b3b3', orange: '#ff5500', lime: '#7cfc00', pink: '#ff55ff', beige: '#ffff99', lightblue: '#00ffff',
  black: '#111111',
};

/** 反対側の色（C-12） */
export const OPPOSITE: Partial<Record<ColorKey, ColorKey>> = {
  white: 'gray', red: 'orange', green: 'lime', purple: 'pink', yellow: 'beige', blue: 'lightblue',
};

/**
 * 面の番号 → 色。白を上（面 0）、緑を手前（-y）に置き、
 * 白を真上から見て時計回りに 赤→緑→紫→黄→青 と並べる（C-12）。
 */
export function faceColors(model: MegaminxModel): ColorKey[] {
  const faces = model.faces;
  const top = faces[0];
  const ring = faces
    .filter((f) => f.index !== 0 && dot(f.normal, top.normal) > 0.1)
    .map((f) => ({ f, angle: Math.atan2(f.normal[1], f.normal[0]) }));
  if (ring.length !== 5) throw new Error('白の隣接面が 5 面ではありません');
  // 真上から見た時計回り＝角度が減る向き。手前（角度 -90°）から始める
  const start = -Math.PI / 2;
  const cw = (a: number) => ((start - a) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
  ring.sort((a, b) => cw(a.angle) - cw(b.angle));
  const ringColors: ColorKey[] = ['green', 'purple', 'yellow', 'blue', 'red'];

  const result = new Array<ColorKey>(faces.length);
  result[0] = 'white';
  ring.forEach(({ f }, i) => { result[f.index] = ringColors[i]; });
  for (const f of faces) {
    const key = result[f.index];
    if (!key) continue;
    const opp = faces.find((g) => dot(g.normal, f.normal) < -0.999);
    if (opp && OPPOSITE[key]) result[opp.index] = OPPOSITE[key]!;
  }
  if (result.some((c) => !c) || result.length !== 12) throw new Error('配色を割り当てられない面があります');
  return result;
}
