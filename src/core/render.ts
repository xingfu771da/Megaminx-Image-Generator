/**
 * メガミンクスを SVG に描く（docs/rendering-spec.md の「描き方」）。
 * 順序：ステッカーを塗る → カット線（太線）→ 面の辺（細線）
 */
import type { MegaminxModel } from './geometry';
import { Camera, ZOOM, type ViewParams } from './camera';
import type { Mat3 } from './vec';

/** 未塗装色（C-11） */
export const UNPAINTED = '#6e6e6e';

/** 1200px のときの線の太さ */
const THICK_AT_1200 = 10;
const THIN_AT_1200 = 5;

export interface RenderOptions {
  view: ViewParams;
  /** 図全体にかける回転（自由回転） */
  rot?: Mat3;
  /** 画像の一辺（px） */
  size?: number;
  /** ステッカー ID（例 "3:e2"）→ 色。無いものは未塗装色 */
  colors?: Record<string, string>;
  /** 背景色。省略時は透明 */
  background?: string;
}

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();
const points = (cam: Camera, poly: Parameters<Camera['project']>[0][]) =>
  poly.map((p) => cam.project(p).map(fmt).join(',')).join(' ');

/** 見えている面の番号 */
export function visibleFaces(model: MegaminxModel, cam: Camera): number[] {
  return model.faces.filter((f) => cam.faces(f.center, f.normal)).map((f) => f.index);
}

export function renderSvg(model: MegaminxModel, opts: RenderOptions): string {
  const size = opts.size ?? 1200;
  const cam = new Camera(opts.view, size, ZOOM, opts.rot);
  const vis = new Set(visibleFaces(model, cam));
  const k = size / 1200;
  const colors = opts.colors ?? {};
  const out: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">`,
  ];
  if (opts.background) out.push(`<rect width="${size}" height="${size}" fill="${opts.background}"/>`);

  out.push('<g class="stickers">');
  for (const s of model.stickers) {
    if (!vis.has(s.face)) continue;
    out.push(`<polygon data-id="${s.id}" data-piece="${s.pieceId}" points="${points(cam, s.polygon)}" fill="${colors[s.id] ?? UNPAINTED}"/>`);
  }
  out.push('</g>');

  out.push(`<g class="cuts" stroke="#000" stroke-width="${fmt(THICK_AT_1200 * k)}" stroke-linecap="butt">`);
  for (const c of model.chords) {
    if (!vis.has(c.face)) continue;
    const [x1, y1] = cam.project(c.from).map(fmt);
    const [x2, y2] = cam.project(c.to).map(fmt);
    out.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`);
  }
  out.push('</g>');

  out.push(`<g class="edges" fill="none" stroke="#000" stroke-width="${fmt(THIN_AT_1200 * k)}" stroke-linejoin="round">`);
  for (const f of model.faces) {
    if (!vis.has(f.index)) continue;
    out.push(`<polygon points="${points(cam, f.verts)}"/>`);
  }
  out.push('</g>');
  out.push('</svg>');
  return out.join('');
}
