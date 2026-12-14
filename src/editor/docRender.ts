/**
 * 保存データ（DiagramDoc）と設定から、描画の指定を作る。作成画面・一覧・出力で共通。
 */
import { buildMegaminx } from '../core/geometry';
import { VIEW_PRESETS } from '../core/camera';
import { render, type RenderOptions } from '../core/render';
import { faceColors, type ColorKey } from '../core/scheme';
import type { DiagramDoc } from '../core/document';
import { baseFileName, uniqueFileNames, type ViewKind } from '../core/fileName';
import { resolveColors } from './state';
import { matMul, type Mat3 } from '../core/vec';
import type { AppSettings } from './store';

export const model = buildMegaminx();
const baseFaceColor = faceColors(model);

/** 面ごとの色（センターの配色と、グレーを黒にする設定を反映） */
export function faceColorsFor(s: AppSettings, centerColors?: ColorKey[]): ColorKey[] {
  const base = centerColors ?? baseFaceColor;
  return s.grayAsBlack ? base.map((c) => (c === 'gray' ? 'black' : c)) : base;
}

/** 描画に使う回転：持ち替えのあとに自由回転 */
export function viewRotation(view: DiagramDoc['view']): Mat3 {
  return view.grip ? matMul(view.rot, view.grip) : view.rot;
}

export function isRotated(doc: Pick<DiagramDoc, 'view'>): boolean {
  return !doc.view.rot.every((row, i) => row.every((x, j) => Math.abs(x - (i === j ? 1 : 0)) < 1e-9));
}

export function viewKind(doc: DiagramDoc): ViewKind {
  return isRotated(doc) ? 'custom' : doc.view.preset;
}

export function docRenderOptions(doc: DiagramDoc, s: AppSettings, size = 1200): RenderOptions {
  return {
    view: VIEW_PRESETS[doc.view.preset],
    rot: viewRotation(doc.view),
    size,
    colors: resolveColors(doc, model, faceColorsFor(s, doc.centerColors), s.hex),
    markers: s.showMarkers ? doc.markers : [],
    texts: { top: doc.texts.topOn ? doc.texts.top : '', bottom: doc.texts.bottomOn ? doc.texts.bottom : '', size: doc.texts.size },
    unpainted: s.unpainted,
  };
}

export function renderDoc(doc: DiagramDoc, s: AppSettings, size = 1200, background?: string) {
  return render(model, { ...docRenderOptions(doc, s, size), ...(background ? { background } : {}) });
}

/** 出力するファイル名（重複には _2, _3 を付ける） */
export function exportNames(docs: DiagramDoc[], s: AppSettings, today = new Date()): string[] {
  return uniqueFileNames(docs.map((d) => baseFileName(
    { fileName: d.fileName ?? '', id: d.id, createdAt: new Date(d.createdAt), view: viewKind(d) }, s.namingRule, today)));
}
