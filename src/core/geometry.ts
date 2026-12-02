/**
 * メガミンクスの形状（docs/rendering-spec.md）。
 * tools/prototype/render.py と同じ計算・同じ順番で作る（tests/geometry.test.ts で一致を確認）。
 */
import { type Vec3, add, cross, dot, norm, normalize, scale, sub, matVec, rotTo, rotZ, matMul, type Mat3 } from './vec';

export const PHI = (1 + Math.sqrt(5)) / 2;

/** カット線の位置（辺の長さに対する頂点からの比） */
export const CUT_RATIO = 0.4;

/** ステッカーの種類：center / e0..e4（辺 i）/ c0..c4（頂点 i） */
export type StickerKey = 'center' | `e${0 | 1 | 2 | 3 | 4}` | `c${0 | 1 | 2 | 3 | 4}`;

export const STICKER_KEYS: StickerKey[] = ['center', 'e0', 'e1', 'e2', 'e3', 'e4', 'c0', 'c1', 'c2', 'c3', 'c4'];

export interface Face {
  index: number;
  normal: Vec3;
  /** 面の頂点（法線の向きから見て反時計回り） */
  verts: Vec3[];
  center: Vec3;
  /** verts[i] が多面体全体の何番目の頂点か */
  vertIds: number[];
}

export interface Sticker {
  /** 例 "3:e2" */
  id: string;
  face: number;
  key: StickerKey;
  polygon: Vec3[];
  /** 同じピースのステッカーは同じ pieceId を持つ */
  pieceId: string;
  pieceType: 'center' | 'edge' | 'corner';
}

export interface Chord {
  face: number;
  from: Vec3;
  to: Vec3;
}

export interface MegaminxModel {
  faces: Face[];
  stickers: Sticker[];
  chords: Chord[];
}

function baseVertices(): Vec3[] {
  const v: Vec3[] = [];
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) v.push([x, y, z]);
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) {
      v.push([0, a / PHI, b * PHI]);
      v.push([a / PHI, b * PHI, 0]);
      v.push([a * PHI, 0, b / PHI]);
    }
  }
  return v;
}

function baseNormals(): Vec3[] {
  const n: Vec3[] = [];
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) {
      n.push([0, a * PHI, b]);
      n.push([a, 0, b * PHI]);
      n.push([a * PHI, b, 0]);
    }
  }
  return n.map(normalize);
}

function buildFaces(): Face[] {
  const verts = baseVertices();
  return baseNormals().map((normal, index) => {
    const d = verts.map((p) => dot(p, normal));
    const max = Math.max(...d);
    const ids = d.flatMap((x, i) => (x > max - 1e-6 ? [i] : []));
    if (ids.length !== 5) throw new Error(`face ${index}: ${ids.length} vertices`);
    const pts = ids.map((i) => verts[i]);
    const c = scale(pts.reduce(add, [0, 0, 0] as Vec3), 1 / 5);
    const u = normalize(sub(pts[0], c));
    const w = cross(normal, u);
    const ang = pts.map((p) => Math.atan2(dot(sub(p, c), w), dot(sub(p, c), u)));
    const order = ang.map((a, i) => [a, i] as const).sort((x, y) => x[0] - y[0]).map(([, i]) => i);
    return { index, normal, verts: order.map((i) => pts[i]), center: c, vertIds: order.map((i) => ids[i]) };
  });
}

/** faces[0] を +z（上）に置き、その頂点の1つを奥（+y）に向ける */
function orientation(faces: Face[]): Mat3 {
  const f0 = faces[0];
  let R = rotTo(f0.normal, [0, 0, 1]);
  const d = sub(matVec(R, f0.verts[0]), matVec(R, f0.center));
  R = matMul(rotZ(Math.PI / 2 - Math.atan2(d[1], d[0])), R);
  return R;
}

/** 同一平面上の2直線 p1 + t d1 と p2 + s d2 の交点 */
function intersect(p1: Vec3, d1: Vec3, p2: Vec3, d2: Vec3): Vec3 {
  // 最小二乗で t を求める（試作の lstsq と同じ）
  const a11 = dot(d1, d1), a12 = -dot(d1, d2), a22 = dot(d2, d2);
  const r = sub(p2, p1);
  const b1 = dot(d1, r), b2 = -dot(d2, r);
  const det = a11 * a22 - a12 * a12;
  const t = (b1 * a22 - a12 * b2) / det;
  return add(p1, scale(d1, t));
}

const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => add(a, scale(sub(b, a), t));

export function buildMegaminx(): MegaminxModel {
  const raw = buildFaces();
  const R = orientation(raw);
  const faces: Face[] = raw.map((f) => ({
    ...f,
    normal: matVec(R, f.normal),
    verts: f.verts.map((v) => matVec(R, v)),
    center: matVec(R, f.center),
  }));

  const stickers: Sticker[] = [];
  const chords: Chord[] = [];
  const A = CUT_RATIO;
  for (const f of faces) {
    const V = f.verts;
    const at = (i: number) => V[(i + 5) % 5];
    const lines: [Vec3, Vec3][] = [];
    for (let i = 0; i < 5; i++) {
      const P = lerp(at(i), at(i - 1), A);
      const Q = lerp(at(i + 1), at(i + 2), A);
      lines.push([P, Q]);
      chords.push({ face: f.index, from: P, to: Q });
    }
    const inner: Vec3[] = [];
    for (let i = 0; i < 5; i++) {
      const [p1, q1] = lines[(i + 4) % 5];
      const [p2, q2] = lines[i];
      inner.push(intersect(p1, sub(q1, p1), p2, sub(q2, p2)));
    }
    stickers.push({ id: `${f.index}:center`, face: f.index, key: 'center', polygon: inner, pieceId: `C${f.index}`, pieceType: 'center' });
    for (let i = 0; i < 5; i++) {
      const j = (i + 1) % 5;
      const vi = f.vertIds[i], vj = f.vertIds[j];
      stickers.push({
        id: `${f.index}:e${i}`, face: f.index, key: `e${i}` as StickerKey,
        polygon: [lerp(at(i), at(j), A), lerp(at(j), at(i), A), inner[j], inner[i]],
        pieceId: `E${Math.min(vi, vj)}-${Math.max(vi, vj)}`, pieceType: 'edge',
      });
    }
    for (let i = 0; i < 5; i++) {
      const j = (i + 1) % 5;
      stickers.push({
        id: `${f.index}:c${i}`, face: f.index, key: `c${i}` as StickerKey,
        polygon: [at(i), lerp(at(i), at(j), A), inner[i], lerp(at(i), at(i - 1), A)],
        pieceId: `V${f.vertIds[i]}`, pieceType: 'corner',
      });
    }
  }
  return { faces, stickers, chords };
}

/** 面の外接円の大きさ（描画範囲の目安） */
export function circumradius(model: MegaminxModel): number {
  return Math.max(...model.faces.flatMap((f) => f.verts.map(norm)));
}
