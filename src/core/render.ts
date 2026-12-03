/**
 * メガミンクスを SVG に描く（docs/rendering-spec.md の「描き方」）。
 * 順序：ステッカーを塗る → カット線（太線）→ 面の辺（細線）→ 補助マーカー。
 * 上下のテキストがあるときは、図の上と下に帯を足す（A-50〜A-52）。
 */
import type { MegaminxModel } from './geometry';
import { Camera, ZOOM, type ViewParams } from './camera';
import { computeMarkers } from './markers';
import type { Mat3 } from './vec';

/** 未塗装色（C-11） */
export const UNPAINTED = '#6e6e6e';

/** 1200px のときの線の太さ */
const THICK_AT_1200 = 10;
const THIN_AT_1200 = 5;

/** 文字の大きさ（1200px のとき） */
export const TEXT_SIZES = { small: 40, medium: 52, large: 68 } as const;
export type TextSize = keyof typeof TEXT_SIZES;

export interface TextOptions {
  /** 上のテキスト。空または省略なら上の帯は付けない */
  top?: string;
  /** 下のテキスト */
  bottom?: string;
  size?: TextSize;
}

export interface RenderOptions {
  view: ViewParams;
  /** 図全体にかける回転（自由回転） */
  rot?: Mat3;
  /** 画像の幅（px）。図の部分は正方形 */
  size?: number;
  /** ステッカー ID（例 "3:e2"）→ 色。無いものは未塗装色 */
  colors?: Record<string, string>;
  /** 補助マーカーを ON にしたピース */
  markers?: string[];
  texts?: TextOptions;
  /** 背景色。省略時は透明 */
  background?: string;
  /** 未塗装色（A-21）。省略時は UNPAINTED */
  unpainted?: string;
}

export interface RenderResult {
  svg: string;
  width: number;
  height: number;
}

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();
const points = (cam: Camera, poly: Parameters<Camera['project']>[0][]) =>
  poly.map((p) => cam.project(p).map(fmt).join(',')).join(' ');
const escapeXml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** 見えている面の番号 */
export function visibleFaces(model: MegaminxModel, cam: Camera): number[] {
  return model.faces.filter((f) => cam.faces(f.center, f.normal)).map((f) => f.index);
}

/** テキストの帯：高さと行 */
function textBlock(text: string | undefined, size: number, fontPx: number): { height: number; lines: string[] } {
  const lines = (text ?? '').replace(/\r\n?/g, '\n').split('\n');
  while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
  if (lines.length === 0) return { height: 0, lines: [] };
  const pad = size * 0.03;
  return { height: pad * 2 + lines.length * fontPx * 1.35, lines };
}

export function render(model: MegaminxModel, opts: RenderOptions): RenderResult {
  const size = opts.size ?? 1200;
  const k = size / 1200;
  const cam = new Camera(opts.view, size, ZOOM, opts.rot);
  const vis = new Set(visibleFaces(model, cam));
  const colors = opts.colors ?? {};

  const fontPx = TEXT_SIZES[opts.texts?.size ?? 'medium'] * k;
  const top = textBlock(opts.texts?.top, size, fontPx);
  const bottom = textBlock(opts.texts?.bottom, size, fontPx);
  const width = size;
  const height = Math.round(top.height + size + bottom.height);

  const out: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">`,
  ];
  if (opts.background) out.push(`<rect width="${width}" height="${height}" fill="${opts.background}"/>`);

  const textLines = (block: { height: number; lines: string[] }, y0: number, cls: string) => {
    if (!block.lines.length) return;
    const pad = size * 0.03;
    out.push(`<g class="${cls}" font-family="'Noto Sans JP','Hiragino Sans','Yu Gothic',sans-serif" font-size="${fmt(fontPx)}" fill="#1c1917" text-anchor="middle">`);
    block.lines.forEach((line, i) => {
      const y = y0 + pad + fontPx * 1.35 * i + fontPx * 1.05;
      out.push(`<text x="${fmt(width / 2)}" y="${fmt(y)}" xml:space="preserve">${escapeXml(line)}</text>`);
    });
    out.push('</g>');
  };
  textLines(top, 0, 'text-top');

  out.push(`<g class="figure" transform="translate(0 ${fmt(top.height)})">`);
  out.push('<g class="stickers">');
  for (const s of model.stickers) {
    if (!vis.has(s.face)) continue;
    out.push(`<polygon data-id="${s.id}" data-piece="${s.pieceId}" points="${points(cam, s.polygon)}" fill="${colors[s.id] ?? opts.unpainted ?? UNPAINTED}"/>`);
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

  const markers = computeMarkers(model, cam, vis, colors, opts.markers ?? []);
  if (markers.length) {
    out.push(`<g class="markers" stroke="#000" stroke-opacity="0.35" stroke-width="${fmt(2 * k)}">`);
    for (const m of markers) {
      out.push(`<circle data-marker="${m.stickerId}" cx="${fmt(m.x)}" cy="${fmt(m.y)}" r="${fmt(m.r)}" fill="${m.color}"/>`);
    }
    out.push('</g>');
  }
  out.push('</g>');

  textLines(bottom, top.height + size, 'text-bottom');
  out.push('</svg>');
  return { svg: out.join(''), width, height };
}

/** SVG の文字列だけがほしいとき */
export function renderSvg(model: MegaminxModel, opts: RenderOptions): string {
  return render(model, opts).svg;
}
