/**
 * 作成画面の「F2L」「S2L」プリセット（2026-12-19 追加。オーナーが作った図の状態をそのまま使う）。
 * 色は標準の配色（白が上・緑が手前）での色。視点は正面図＋持ち替え。
 */
import type { ColorKey } from './scheme';
import type { Mat3 } from './vec';

export interface StatePreset {
  label: string;
  /** ボタンの説明 */
  title: string;
  stickers: Record<string, ColorKey>;
  markers: string[];
  view: { preset: 'top' | 'persp'; rot: Mat3; grip: Mat3 };
}

const I: Mat3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

export const STATE_PRESETS: StatePreset[] = [
  {
    label: 'F2L',
    title: '白の星（クロス）がそろった、F2L を始める前の状態',
    stickers: {
      '0:e0': 'white', '0:e1': 'white', '0:e2': 'white', '0:e3': 'white', '0:e4': 'white',
      '1:e1': 'green', '2:e2': 'purple', '3:e3': 'yellow', '7:e2': 'red', '8:e1': 'blue',
    },
    markers: ['V6'],
    view: {
      preset: 'persp',
      rot: I,
      grip: [
        [0.49999999999999933, -0.6881909602355865, 0.5257311121191348],
        [-0.16245984811645287, -0.6708203932499376, -0.7236067977499784],
        [0.8506508083520405, 0.2763932022500202, -0.4472135954999576],
      ],
    },
  },
  {
    label: 'S2L',
    title: '白の面と 1・2 層目（F2L）がそろった、S2L を始める前の状態',
    stickers: {
      '0:c0': 'white', '0:c1': 'white', '0:c2': 'white', '0:c3': 'white', '0:c4': 'white',
      '0:e0': 'white', '0:e1': 'white', '0:e2': 'white', '0:e3': 'white', '0:e4': 'white',
      '1:c0': 'green', '1:c1': 'green', '1:c2': 'green', '1:e0': 'green', '1:e1': 'green', '1:e2': 'green', '1:e4': 'green',
      '2:c2': 'purple', '2:c3': 'purple', '2:e1': 'purple', '2:e2': 'purple', '2:e3': 'purple',
      '3:c3': 'yellow', '3:c4': 'yellow', '3:e2': 'yellow', '3:e3': 'yellow', '3:e4': 'yellow',
      '6:c1': 'beige', '6:e0': 'beige', '6:e1': 'beige',
      '7:c2': 'red', '7:c3': 'red', '7:c4': 'red', '7:e1': 'red', '7:e2': 'red', '7:e3': 'red', '7:e4': 'red',
      '8:c1': 'blue', '8:c2': 'blue', '8:e0': 'blue', '8:e1': 'blue', '8:e2': 'blue',
    },
    markers: [],
    view: {
      preset: 'persp',
      rot: I,
      grip: [
        [-0.8090169943749477, -0.5877852522924729, 0],
        [-0.5877852522924729, 0.8090169943749476, 0],
        [0, 0, -1],
      ],
    },
  },
];
