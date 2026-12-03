import { describe, expect, it } from 'vitest';
import { buildMegaminx } from '../src/core/geometry';
import { Camera, VIEW_PRESETS, ZOOM } from '../src/core/camera';
import { visibleFaces } from '../src/core/render';
import { dot, identity, matMul, orthonormalize, rotAxis, type Mat3 } from '../src/core/vec';

const model = buildMegaminx();

const isRotation = (m: Mat3) => {
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) expect(dot(m[i], m[j])).toBeCloseTo(i === j ? 1 : 0, 9);
};

describe('自由回転（A-30）', () => {
  it('回転なしならプリセットと同じ', () => {
    const a = new Camera(VIEW_PRESETS.top);
    const b = new Camera(VIEW_PRESETS.top, 1200, ZOOM, identity());
    expect(visibleFaces(model, b)).toEqual(visibleFaces(model, a));
  });
  it('上の面のまわりに 72° 回しても見え方の数は同じ', () => {
    const cam = new Camera(VIEW_PRESETS.top, 1200, ZOOM, rotAxis([0, 0, 1], (2 * Math.PI) / 5));
    expect(visibleFaces(model, cam)).toHaveLength(visibleFaces(model, new Camera(VIEW_PRESETS.top)).length);
  });
  it('180° ひっくり返すと上の面が見えなくなり、下の面が見える', () => {
    const cam = new Camera(VIEW_PRESETS.top, 1200, ZOOM, rotAxis([1, 0, 0], Math.PI));
    const vis = visibleFaces(model, cam);
    expect(vis).not.toContain(0);
    const bottom = model.faces.find((f) => f.normal[2] < -0.999)!.index;
    expect(vis).toContain(bottom);
  });
  it('何度回しても回転行列のまま', () => {
    let m = identity();
    for (let i = 0; i < 500; i++) m = orthonormalize(matMul(rotAxis([0.3, 0.5, 0.81], 0.37), matMul(rotAxis([1, 0, 0], 0.11), m)));
    isRotation(m);
  });
});
