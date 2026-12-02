import { describe, expect, it } from 'vitest';
import { buildMegaminx } from '../src/core/geometry';
import { OPPOSITE, faceColors } from '../src/core/scheme';
import { dot } from '../src/core/vec';

const model = buildMegaminx();
const colors = faceColors(model);
const faceOf = (c: string) => model.faces[colors.indexOf(c as never)];

describe('初期配色（C-12）', () => {
  it('12 面すべてに別々の色が付く（黒は使わない）', () => {
    expect(new Set(colors).size).toBe(12);
    expect(colors).not.toContain('black');
  });
  it('白が上、緑が手前', () => {
    expect(faceOf('white').normal[2]).toBeCloseTo(1, 6);
    const g = faceOf('green').normal;
    expect(Math.atan2(g[1], g[0])).toBeCloseTo(-Math.PI / 2, 6);
  });
  it('反対側の色', () => {
    for (const [a, b] of Object.entries(OPPOSITE)) {
      expect(dot(faceOf(a).normal, faceOf(b!).normal)).toBeCloseTo(-1, 6);
    }
  });
  it('白を真上から見て時計回りに 赤→緑→紫→黄→青', () => {
    const order = ['red', 'green', 'purple', 'yellow', 'blue'];
    const ang = order.map((c) => { const n = faceOf(c).normal; return Math.atan2(n[1], n[0]); });
    for (let i = 0; i < 5; i++) {
      // 時計回り＝角度が 72° ずつ減る
      let d = ang[i] - ang[(i + 1) % 5];
      d = ((d % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      expect(d).toBeCloseTo((2 * Math.PI) / 5, 6);
    }
  });
  it('グレーの隣は 黄緑・オレンジ・水色・ベージュ・ピンク', () => {
    const gray = faceOf('gray').normal;
    const ring = model.faces.filter((f) => dot(f.normal, gray) > 0.1 && dot(f.normal, gray) < 0.99).map((f) => colors[f.index]);
    expect(ring.sort()).toEqual(['beige', 'lightblue', 'lime', 'orange', 'pink']);
  });
});
