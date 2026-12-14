import { describe, expect, it } from 'vitest';
import { buildMegaminx } from '../src/core/geometry';
import { allSchemes, fitScheme, gripFaces, gripRotation, rotations } from '../src/core/orientation';
import { faceColors, OPPOSITE } from '../src/core/scheme';
import { dot, identity, matMul, matVec, type Mat3 } from '../src/core/vec';
import { emptyState, paintCenter, resetCenterColors } from '../src/editor/state';

const model = buildMegaminx();
const n = (i: number) => model.faces[i].normal;
const close = (a: number[], b: number[]) => a.every((x, i) => Math.abs(x - b[i]) < 1e-9);
const adjacent = (a: number, b: number) => dot(n(a), n(b)) > 0.1 && a !== b;

describe('回転対称', () => {
  it('60 通りで、配色も 60 通り', () => {
    expect(rotations(model)).toHaveLength(60);
    expect(new Set(allSchemes(model).map((s) => s.join())).size).toBe(60);
  });
  it('どの配色も、反対側の色が正しい', () => {
    for (const s of allSchemes(model)) {
      for (const f of model.faces) {
        const opp = model.faces.find((g) => dot(g.normal, f.normal) < -0.99)!;
        const [a, b] = [s[f.index], s[opp.index]];
        expect(OPPOSITE[a] === b || OPPOSITE[b] === a).toBe(true);
      }
    }
  });
});

describe('持ち替え x / y / z', () => {
  const g = gripFaces(model);
  const move = (m: Parameters<typeof gripRotation>[1], from: number, to: number) =>
    expect(close(matVec(gripRotation(model, m), n(from)), n(to))).toBe(true);
  it('y：右の面が手前に来る（立方体の y と同じ）', () => move('y', g.R, g.F));
  it('x：手前の面が上に来る（立方体の x と同じ）', () => move('x', g.F, g.U));
  it('z：上の面が右に来る（立方体の z と同じ）', () => move('z', g.U, g.R));
  it("y と y' で元に戻り、y を 5 回で 1 周", () => {
    const y = gripRotation(model, 'y');
    const back = matMul(gripRotation(model, "y'"), y);
    expect(back.flat().every((x, i) => Math.abs(x - identity().flat()[i]) < 1e-9)).toBe(true);
    let m: Mat3 = identity();
    for (let i = 0; i < 5; i++) m = matMul(y, m);
    expect(m.flat().every((x, i) => Math.abs(x - identity().flat()[i]) < 1e-9)).toBe(true);
  });
});

describe('センターの配色を塗った面から決める', () => {
  const base = faceColors(model);
  it('隣り合う 2 面を塗ると、残りが 1 通りに決まる', () => {
    for (const s of allSchemes(model).slice(0, 12)) {
      for (const b of model.faces.filter((f) => adjacent(0, f.index))) {
        const r = fitScheme(model, base, b.index, s[b.index], { face: 0, color: s[0] });
        expect(r!.scheme).toEqual(s);
      }
    }
  });
  it('上を黄、手前を青にする操作', () => {
    const g = gripFaces(model);
    let st = paintCenter(emptyState(), model, g.U, 'yellow').next!;
    expect(st.centerColors![g.U]).toBe('yellow');
    const r = paintCenter(st, model, g.F, 'blue');
    expect(r.anchorDropped).toBe(false);
    st = r.next!;
    expect(st.centerColors![g.U]).toBe('yellow');
    expect(st.centerColors![g.F]).toBe('blue');
    expect(new Set(st.centerColors).size).toBe(12);
    expect(resetCenterColors(st)!.centerColors).toBeUndefined();
  });
  it('隣り合わない色を続けて塗ると、前の面は合わせられない', () => {
    const g = gripFaces(model);
    const st = paintCenter(emptyState(), model, g.U, 'yellow').next!;
    const r = paintCenter(st, model, g.F, 'red');
    expect(r.anchorDropped).toBe(true);
    expect(r.next!.centerColors![g.F]).toBe('red');
  });
  it('同じ面を塗り直すときは、その前に塗った面に合わせる', () => {
    const g = gripFaces(model);
    let st = paintCenter(emptyState(), model, g.U, 'yellow').next!;
    st = paintCenter(st, model, g.F, 'blue').next!;
    const r = paintCenter(st, model, g.F, 'purple');
    expect(r.anchorDropped).toBe(false);
    expect(r.next!.centerColors![g.U]).toBe('yellow');
    expect(r.next!.centerColors![g.F]).toBe('purple');
  });
  it('黒はグレーの面として扱い、標準に戻れば配色を持たない', () => {
    const gray = base.indexOf('gray');
    const r = paintCenter(emptyState(), model, gray, 'black');
    expect(r.invalid).toBe(false);
    expect(r.next!.centerColors).toBeUndefined();
  });
});
