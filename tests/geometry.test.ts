import { describe, expect, it } from 'vitest';
import fixture from './fixtures/prototype.json';
import { buildMegaminx } from '../src/core/geometry';
import { Camera, VIEW_PRESETS, type PresetName } from '../src/core/camera';
import { visibleFaces } from '../src/core/render';

const model = buildMegaminx();

describe('形状', () => {
  it('12 面・132 枚のステッカー', () => {
    expect(model.faces).toHaveLength(12);
    expect(model.stickers).toHaveLength(132);
  });
  it('ピースの数：センター12、エッジ30、コーナー20', () => {
    const count = (t: string) => new Set(model.stickers.filter((s) => s.pieceType === t).map((s) => s.pieceId)).size;
    expect(count('center')).toBe(12);
    expect(count('edge')).toBe(30);
    expect(count('corner')).toBe(20);
  });
  it('エッジは2枚、コーナーは3枚のステッカーでできている', () => {
    const sizes = new Map<string, number>();
    for (const s of model.stickers) sizes.set(s.pieceId, (sizes.get(s.pieceId) ?? 0) + 1);
    for (const [id, n] of sizes) expect(n).toBe(id.startsWith('E') ? 2 : id.startsWith('V') ? 3 : 1);
  });
  it('面 0 が上を向いている', () => {
    expect(model.faces[0].normal[2]).toBeCloseTo(1, 9);
  });
});

describe('Python の試作と同じ図になる', () => {
  for (const name of ['top', 'persp'] as PresetName[]) {
    it(name, () => {
      const cam = new Camera(VIEW_PRESETS[name], 1200);
      const ref = (fixture as Record<string, { visible: number[]; stickers: Record<string, number[][]> }>)[name];
      expect(visibleFaces(model, cam)).toEqual(ref.visible);
      for (const s of model.stickers) {
        const expected = ref.stickers[s.id];
        if (!expected) continue;
        const got = s.polygon.map((p) => cam.project(p));
        got.forEach(([x, y], i) => {
          expect(x).toBeCloseTo(expected[i][0], 2);
          expect(y).toBeCloseTo(expected[i][1], 2);
        });
      }
    });
  }
});
