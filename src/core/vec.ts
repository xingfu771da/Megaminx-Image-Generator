/** 3 次元ベクトルと 3x3 行列の最小限の計算 */
export type Vec3 = [number, number, number];
export type Mat3 = [Vec3, Vec3, Vec3];

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const norm = (a: Vec3): number => Math.sqrt(dot(a, a));
export const normalize = (a: Vec3): Vec3 => scale(a, 1 / norm(a));

export const matVec = (m: Mat3, v: Vec3): Vec3 => [dot(m[0], v), dot(m[1], v), dot(m[2], v)];

export function matMul(a: Mat3, b: Mat3): Mat3 {
  const col = (j: number): Vec3 => [b[0][j], b[1][j], b[2][j]];
  return [0, 1, 2].map((i) => [dot(a[i], col(0)), dot(a[i], col(1)), dot(a[i], col(2))]) as Mat3;
}

export const identity = (): Mat3 => [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

export function rotZ(t: number): Mat3 {
  const c = Math.cos(t), s = Math.sin(t);
  return [[c, -s, 0], [s, c, 0], [0, 0, 1]];
}

/** 単位ベクトル a を b に重ねる回転（ロドリゲスの公式） */
export function rotTo(a: Vec3, b: Vec3): Mat3 {
  const v = cross(a, b);
  const c = dot(a, b);
  if (norm(v) < 1e-9) {
    return c > 0 ? identity() : [[-1, 0, 0], [0, -1, 0], [0, 0, -1]];
  }
  const vx: Mat3 = [[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]];
  const vx2 = matMul(vx, vx);
  const k = 1 / (1 + c);
  return [0, 1, 2].map((i) =>
    [0, 1, 2].map((j) => (i === j ? 1 : 0) + vx[i][j] + vx2[i][j] * k),
  ) as Mat3;
}

/** 軸 axis（単位ベクトル）まわりに角度 t（ラジアン）回す回転 */
export function rotAxis(axis: Vec3, t: number): Mat3 {
  const [x, y, z] = axis;
  const c = Math.cos(t), s = Math.sin(t), C = 1 - c;
  return [
    [c + x * x * C, x * y * C - z * s, x * z * C + y * s],
    [y * x * C + z * s, c + y * y * C, y * z * C - x * s],
    [z * x * C - y * s, z * y * C + x * s, c + z * z * C],
  ];
}

/** 数値誤差で歪んだ回転行列を直交に戻す（ドラッグを繰り返したときのため） */
export function orthonormalize(m: Mat3): Mat3 {
  const x = normalize(m[0]);
  const y0 = m[1];
  const y = normalize(sub(y0, scale(x, dot(x, y0))));
  return [x, y, cross(x, y)];
}
