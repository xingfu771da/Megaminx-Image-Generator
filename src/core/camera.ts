/**
 * 透視投影のカメラ（docs/rendering-spec.md の「カメラ」）。
 * 角度は度で持ち、試作（tools/prototype/render.py の Camera）と同じ式で投影する。
 */
import { type Vec3, type Mat3, cross, dot, normalize, scale, sub, add, matVec, rotZ, identity } from './vec';

export interface ViewParams {
  /** 真上から手前（-y）へ傾ける角度。負なら奥へ傾ける */
  tilt: number;
  /** z 軸まわりの回転 */
  yaw: number;
  /** 視線まわりの回転 */
  roll: number;
  /** 中心からの距離 */
  dist: number;
}

export type PresetName = 'top' | 'persp';

/** プリセット視点（A-31） */
export const VIEW_PRESETS: Record<PresetName, ViewParams> = {
  top: { tilt: -8, yaw: 0, roll: 0, dist: 12 },
  persp: { tilt: 55, yaw: -4, roll: 0, dist: 15 },
};

/** 図の大きさの倍率（参照画像に合わせた値） */
export const ZOOM = 1.12;

const rad = (d: number) => (d * Math.PI) / 180;

export class Camera {
  readonly pos: Vec3;
  readonly fwd: Vec3;
  readonly right: Vec3;
  readonly up: Vec3;
  readonly focal: number;

  /**
   * @param rot 図全体にかける回転（ドラッグでの自由回転）。省略時は回転なし
   */
  constructor(readonly view: ViewParams, readonly size = 1200, zoom = ZOOM, readonly rot: Mat3 = identity()) {
    const t = rad(view.tilt);
    const Rz = rotZ(rad(view.yaw));
    const d = matVec(Rz, [0, -Math.sin(t), Math.cos(t)]);
    this.pos = scale(d, view.dist);
    this.fwd = scale(d, -1);
    const upHint = matVec(Rz, [0, Math.cos(t), Math.sin(t)]);
    let right = normalize(cross(this.fwd, upHint));
    let up = cross(right, this.fwd);
    const r = rad(view.roll);
    const c = Math.cos(r), s = Math.sin(r);
    [right, up] = [add(scale(right, c), scale(up, s)), add(scale(right, -s), scale(up, c))];
    this.right = right;
    this.up = up;
    this.focal = (view.dist * zoom * size) / 2 / 2.3;
  }

  /** 3 次元の点を画面の座標（左上が原点、0〜size）にする */
  project(p: Vec3): [number, number] {
    const r = sub(matVec(this.rot, p), this.pos);
    const z = dot(r, this.fwd);
    return [this.size / 2 + (this.focal * dot(r, this.right)) / z, this.size / 2 - (this.focal * dot(r, this.up)) / z];
  }

  /** 面がカメラの方を向いているか */
  faces(center: Vec3, normal: Vec3): boolean {
    return dot(sub(this.pos, matVec(this.rot, center)), matVec(this.rot, normal)) > 1e-6;
  }
}
