/**
 * 補助マーカー（要件定義書 3.5 / A-40〜A-43）
 * 補助マーカーを ON にしたピースのうち、見えない面にある塗装済みステッカーの色を、
 * 図の輪郭の外側に丸で示す。位置は自動で決め、隠れていた面が見えるようになったら出さない。
 */
import type { MegaminxModel, Sticker } from './geometry';
import type { Camera } from './camera';
import { add, scale, type Vec3 } from './vec';

export interface Marker {
  pieceId: string;
  stickerId: string;
  x: number;
  y: number;
  r: number;
  color: string;
}

type P = [number, number];

/** 1200px のときの丸の半径と、輪郭からの間隔 */
const RADIUS_AT_1200 = 34;
const GAP_AT_1200 = 22;

/** 凸包（Andrew の方法） */
export function convexHull(pts: P[]): P[] {
  const s = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: P, a: P, b: P) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: P[] = [];
  for (const p of s) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); }
  const upper: P[] = [];
  for (const p of [...s].reverse()) { while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p); }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

/** 点 c から向き d に進んだとき、凸包の辺にぶつかるまでの距離 */
function rayToHull(c: P, d: P, hull: P[]): number {
  let best = 0;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i], b = hull[(i + 1) % hull.length];
    const ex = b[0] - a[0], ey = b[1] - a[1];
    const den = d[0] * ey - d[1] * ex;
    if (Math.abs(den) < 1e-9) continue;
    const t = ((a[0] - c[0]) * ey - (a[1] - c[1]) * ex) / den;
    const u = ((a[0] - c[0]) * d[1] - (a[1] - c[1]) * d[0]) / den;
    if (t > 0 && u >= 0 && u <= 1) best = Math.max(best, t);
  }
  return best;
}

const centroid3 = (pts: Vec3[]): Vec3 => scale(pts.reduce(add, [0, 0, 0] as Vec3), 1 / pts.length);

/**
 * 表示する補助マーカーを求める。
 * @param colors ステッカー ID → 色（塗装済みのものだけ）
 * @param pieces 補助マーカーを ON にしたピース
 */
export function computeMarkers(
  model: MegaminxModel,
  cam: Camera,
  visible: Set<number>,
  colors: Record<string, string>,
  pieces: string[],
): Marker[] {
  if (pieces.length === 0) return [];
  const k = cam.size / 1200;
  const r = RADIUS_AT_1200 * k;
  const gap = GAP_AT_1200 * k;

  const hullPts: P[] = model.faces.filter((f) => visible.has(f.index)).flatMap((f) => f.verts.map((v) => cam.project(v)));
  const hull = convexHull(hullPts);
  const c: P = hull.reduce<P>((s, p) => [s[0] + p[0] / hull.length, s[1] + p[1] / hull.length], [0, 0]);

  const byPiece = new Map<string, Sticker[]>();
  for (const s of model.stickers) {
    if (!byPiece.has(s.pieceId)) byPiece.set(s.pieceId, []);
    byPiece.get(s.pieceId)!.push(s);
  }

  type Item = Marker & { angle: number; dist: number };
  const items: Item[] = [];
  for (const pieceId of pieces) {
    const sts = byPiece.get(pieceId) ?? [];
    const shown = sts.filter((s) => visible.has(s.face));
    const hidden = sts.filter((s) => !visible.has(s.face) && colors[s.id]);
    if (shown.length === 0 || hidden.length === 0) continue;
    const anchor = cam.project(centroid3(shown.flatMap((s) => s.polygon)));
    let dx = anchor[0] - c[0], dy = anchor[1] - c[1];
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    const dist = rayToHull(c, [dx, dy], hull) + gap + r;
    const angle = Math.atan2(dy, dx);
    // 同じピースに隠れたステッカーが2枚あるときは、接線方向に並べる。
    // 並び順は、隠れたステッカーが実際にある側（投影した位置の角度）に合わせる
    const wrap = (t: number) => Math.atan2(Math.sin(t), Math.cos(t));
    const sideOf = (s: Sticker) => {
      const p = cam.project(centroid3(s.polygon));
      return wrap(Math.atan2(p[1] - c[1], p[0] - c[0]) - angle);
    };
    hidden.sort((s1, s2) => sideOf(s1) - sideOf(s2));
    const step = (2 * r + gap / 2) / dist;
    hidden.forEach((s, i) => {
      items.push({ pieceId, stickerId: s.id, x: 0, y: 0, r, color: colors[s.id], angle: angle + (i - (hidden.length - 1) / 2) * step, dist });
    });
  }

  // 重なりをほどく：角度順に並べ、近すぎるものを押し広げる
  const minGap = (i: Item, j: Item) => (2 * r + 6 * k) / Math.min(i.dist, j.dist);
  for (let iter = 0; iter < 30; iter++) {
    items.sort((a, b) => a.angle - b.angle);
    let moved = false;
    for (let i = 0; i < items.length; i++) {
      const a = items[i], b = items[(i + 1) % items.length];
      if (items.length < 2) break;
      let diff = b.angle - a.angle;
      if (i === items.length - 1) diff += 2 * Math.PI;
      const need = minGap(a, b);
      if (diff < need) {
        const push = (need - diff) / 2;
        a.angle -= push; b.angle += push;
        moved = true;
      }
    }
    if (!moved) break;
  }

  return items.map((m) => {
    // 角度が変わったら、その向きでの輪郭からの距離を取り直す
    const d: P = [Math.cos(m.angle), Math.sin(m.angle)];
    const dist = rayToHull(c, d, hull) + gap + r;
    const x = Math.min(Math.max(c[0] + d[0] * dist, r), cam.size - r);
    const y = Math.min(Math.max(c[1] + d[1] * dist, r), cam.size - r);
    return { pieceId: m.pieceId, stickerId: m.stickerId, x, y, r: m.r, color: m.color };
  });
}
