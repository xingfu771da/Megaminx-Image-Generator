import { describe, expect, it } from 'vitest';
import { buildMegaminx } from '../src/core/geometry';
import { Camera, VIEW_PRESETS } from '../src/core/camera';
import { computeMarkers, convexHull } from '../src/core/markers';
import { render, visibleFaces } from '../src/core/render';
import { emptyState, toggleMarker } from '../src/editor/state';

const model = buildMegaminx();
const cam = new Camera(VIEW_PRESETS.top);
const vis = new Set(visibleFaces(model, cam));

/** 見えている面と見えていない面にまたがるピースを探す */
function mixedPieces(type: 'edge' | 'corner') {
  const by = new Map<string, typeof model.stickers>();
  for (const s of model.stickers) if (s.pieceType === type) by.set(s.pieceId, [...(by.get(s.pieceId) ?? []), s]);
  return [...by.entries()].filter(([, ss]) => ss.some((s) => vis.has(s.face)) && ss.some((s) => !vis.has(s.face)));
}

describe('補助マーカー（A-40〜A-42）', () => {
  it('見えない側の塗った色を、図の輪郭の外に丸で出す', () => {
    const [pieceId, ss] = mixedPieces('edge')[0];
    const hidden = ss.find((s) => !vis.has(s.face))!;
    const ms = computeMarkers(model, cam, vis, { [hidden.id]: '#ff0000' }, [pieceId]);
    expect(ms).toHaveLength(1);
    expect(ms[0].color).toBe('#ff0000');
    const hull = convexHull(model.faces.filter((f) => vis.has(f.index)).flatMap((f) => f.verts.map((v) => cam.project(v))));
    const cx = hull.reduce((s, p) => s + p[0], 0) / hull.length, cy = hull.reduce((s, p) => s + p[1], 0) / hull.length;
    const maxR = Math.max(...hull.map((p) => Math.hypot(p[0] - cx, p[1] - cy)));
    const minR = Math.min(...hull.map((p) => Math.hypot(p[0] - cx, p[1] - cy)));
    const d = Math.hypot(ms[0].x - cx, ms[0].y - cy);
    expect(d).toBeGreaterThan(minR);
    expect(d).toBeLessThan(maxR + 120);
  });
  it('塗っていなければ出さない', () => {
    const [pieceId] = mixedPieces('edge')[0];
    expect(computeMarkers(model, cam, vis, {}, [pieceId])).toHaveLength(0);
  });
  it('隠れていた面が見えるようになったら出さない', () => {
    const [pieceId, ss] = mixedPieces('corner')[0];
    const colors = Object.fromEntries(ss.map((s) => [s.id, '#00ff00']));
    const allVisible = new Set(ss.map((s) => s.face));
    expect(computeMarkers(model, cam, allVisible, colors, [pieceId])).toHaveLength(0);
  });
  it('たくさん付けても丸どうしが重ならない', () => {
    const pieces = [...mixedPieces('edge'), ...mixedPieces('corner')];
    const colors: Record<string, string> = {};
    for (const [, ss] of pieces) for (const s of ss) colors[s.id] = '#123456';
    const ms = computeMarkers(model, cam, vis, colors, pieces.map(([p]) => p));
    expect(ms.length).toBeGreaterThan(5);
    for (let i = 0; i < ms.length; i++) for (let j = i + 1; j < ms.length; j++) {
      expect(Math.hypot(ms[i].x - ms[j].x, ms[i].y - ms[j].y)).toBeGreaterThan(ms[i].r * 2 - 1);
    }
  });
  it('センターには付けられない', () => {
    expect(toggleMarker(emptyState(), 'C0')).toBeNull();
    expect(toggleMarker(emptyState(), 'E1-2')!.markers).toEqual(['E1-2']);
  });
});

describe('上下のテキスト（A-50〜A-52）', () => {
  it('テキストがあると画像が縦に伸び、空なら正方形', () => {
    expect(render(model, { view: VIEW_PRESETS.top }).height).toBe(1200);
    const one = render(model, { view: VIEW_PRESETS.top, texts: { top: "R U R' U'" } });
    const two = render(model, { view: VIEW_PRESETS.top, texts: { top: 'a\nb', bottom: 'c' } });
    expect(one.height).toBeGreaterThan(1200);
    expect(two.height).toBeGreaterThan(one.height);
    expect(one.svg).toContain("R U R' U'");
  });
  it('記号はエスケープされる', () => {
    expect(render(model, { view: VIEW_PRESETS.top, texts: { bottom: '<b>&' } }).svg).toContain('&lt;b&gt;&amp;');
  });
});
