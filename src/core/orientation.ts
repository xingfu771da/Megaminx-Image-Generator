/**
 * メガミンクスの向き（回転対称の 60 通り）。
 * - 持ち替え x / y / z（立方体と同じ対応：x＝R の軸、y＝U の軸、z＝F の軸。1 回 72°）
 * - センターの配色を、塗った面から決める（任意の 2 面から残りを決める）
 */
import type { MegaminxModel } from './geometry';
import { faceColors, type ColorKey } from './scheme';
import { dot, identity, matMul, matVec, rotAxis, type Mat3 } from './vec';

const STEP = (2 * Math.PI) / 5;

export interface Rotation {
  m: Mat3;
  /** perm[i] = 面 i が移る先の面 */
  perm: number[];
}

function permOf(model: MegaminxModel, m: Mat3): number[] {
  return model.faces.map((f) => {
    const v = matVec(m, f.normal);
    let best = 0, bestDot = -Infinity;
    for (const g of model.faces) {
      const d = dot(v, g.normal);
      if (d > bestDot) { bestDot = d; best = g.index; }
    }
    return best;
  });
}

const cache = new WeakMap<MegaminxModel, Rotation[]>();

/** 回転対称の 60 通り（面の入れ替えが同じものは 1 つにまとめる） */
export function rotations(model: MegaminxModel): Rotation[] {
  const hit = cache.get(model);
  if (hit) return hit;
  const gens = [rotAxis(model.faces[0].normal, STEP), rotAxis(model.faces[1].normal, STEP)];
  const seen = new Map<string, Rotation>();
  const queue: Mat3[] = [identity()];
  while (queue.length) {
    const m = queue.shift()!;
    const perm = permOf(model, m);
    const key = perm.join(',');
    if (seen.has(key)) continue;
    seen.set(key, { m, perm });
    for (const g of gens) queue.push(matMul(g, m));
  }
  const list = [...seen.values()];
  cache.set(model, list);
  return list;
}

/** 標準の向き（白が上・緑が手前）での U・F・R の面の番号 */
export function gripFaces(model: MegaminxModel): { U: number; F: number; R: number } {
  const fc = faceColors(model);
  return { U: fc.indexOf('white'), F: fc.indexOf('green'), R: fc.indexOf('red') };
}

export type GripMove = 'x' | "x'" | 'y' | "y'" | 'z' | "z'";
export const GRIP_MOVES: GripMove[] = ['x', "x'", 'y', "y'", 'z', "z'"];

/**
 * 持ち替えの回転（標準の向きでの座標）。
 * 立方体と同じく、x は R、y は U、z は F を時計回りに回す向き（その面を正面から見て）。
 */
export function gripRotation(model: MegaminxModel, move: GripMove): Mat3 {
  const g = gripFaces(model);
  const face = { x: g.R, y: g.U, z: g.F }[move[0] as 'x' | 'y' | 'z'];
  // 面を正面から見て時計回り＝面の外向きの軸のまわりに負の向き
  return rotAxis(model.faces[face].normal, move.endsWith("'") ? STEP : -STEP);
}

/** 灰色と黒は同じ面として扱う（「グレーの面を黒にする」設定のため） */
const norm = (c: ColorKey): ColorKey => (c === 'black' ? 'gray' : c);

/** 配色として正しい 60 通り（面の番号 → 色） */
export function allSchemes(model: MegaminxModel): ColorKey[][] {
  const base = faceColors(model);
  return rotations(model).map(({ perm }) => {
    const out = new Array<ColorKey>(base.length);
    perm.forEach((to, from) => { out[to] = base[from]; });
    return out;
  });
}

export function sameScheme(a: ColorKey[], b: ColorKey[]): boolean {
  return a.length === b.length && a.every((c, i) => norm(c) === norm(b[i]));
}

/**
 * 面 face のセンターを color にしたときの配色。
 * anchor（直前に塗った別の面）も満たすものを優先し、それでも複数あれば今の配色に近いものを選ぶ。
 * その色が配色に無い（例：グレーの代わりの黒以外の、配色に使わない色）ときは null。
 */
export function fitScheme(
  model: MegaminxModel,
  current: ColorKey[],
  face: number,
  color: ColorKey,
  anchor?: { face: number; color: ColorKey },
): { scheme: ColorKey[]; anchorDropped: boolean } | null {
  let anchorDropped = false;
  let cands = allSchemes(model).filter((s) => s[face] === norm(color));
  if (!cands.length) return null;
  if (anchor && anchor.face !== face) {
    const withAnchor = cands.filter((s) => s[anchor.face] === norm(anchor.color));
    if (withAnchor.length) cands = withAnchor; else anchorDropped = true;
  }
  const score = (s: ColorKey[]) => s.reduce((n, c, i) => n + (c === norm(current[i]) ? 1 : 0), 0);
  return { scheme: cands.reduce((best, s) => (score(s) > score(best) ? s : best)), anchorDropped };
}
