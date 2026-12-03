/**
 * 作成画面（M2：塗る操作）。
 * 図・視点の切り替え・元に戻す／やり直し・パレット・センターのモード。
 */
import { buildMegaminx } from '../core/geometry';
import { Camera, VIEW_PRESETS, type PresetName } from '../core/camera';
import { identity, matMul, orthonormalize, rotAxis, type Mat3 } from '../core/vec';
import { renderSvg } from '../core/render';
import { COLOR_LABELS, DEFAULT_HEX, PALETTE, faceColors, type ColorKey } from '../core/scheme';
import { UNPAINTED } from '../core/render';
import {
  History, clearAll, emptyState, resolveColors, setCenterMode, tapSticker,
  type CenterMode, type PaintState, type Tool,
} from './state';

const model = buildMegaminx();
const faceColor = faceColors(model);

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
}

export function mountEditor(root: HTMLElement): void {
  const history = new History<PaintState>(emptyState());
  let preset: PresetName = 'top';
  /** 自由回転（プリセットを選ぶと回転なしに戻る） */
  let rot: Mat3 = identity();
  let rotated = false;
  let tool: Tool = { kind: 'color', color: 'red' };
  const hex = { ...DEFAULT_HEX };

  // 図
  const figure = el('div', { className: 'editor-figure' });
  figure.setAttribute('role', 'img');
  figure.setAttribute('aria-label', 'メガミンクスの図。タップで色を塗り、ドラッグで回転します');
  // タップで塗る／ドラッグで回す（A-30）。動きが小さければタップとみなす
  const DRAG_THRESHOLD = 6;
  let drag: { id: number; x: number; y: number; moved: boolean; startRot: Mat3 } | null = null;
  let frame = 0;
  figure.addEventListener('pointerdown', (ev) => {
    if (drag) return;
    drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, moved: false, startRot: rot };
    figure.setPointerCapture(ev.pointerId);
  });
  figure.addEventListener('pointermove', (ev) => {
    if (!drag || ev.pointerId !== drag.id) return;
    const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    drag.moved = true;
    // 図の幅いっぱいのドラッグで 180° 回る
    const k = Math.PI / figure.clientWidth;
    const cam = new Camera(VIEW_PRESETS[preset]);
    const r = matMul(rotAxis(cam.right, dy * k), rotAxis(cam.up, dx * k));
    rot = orthonormalize(matMul(r, drag.startRot));
    rotated = true;
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; draw(); });
  });
  const endPointer = (ev: PointerEvent) => {
    if (!drag || ev.pointerId !== drag.id) return;
    const wasDrag = drag.moved;
    drag = null;
    if (wasDrag || ev.type === 'pointercancel') return;
    const target = document.elementFromPoint(ev.clientX, ev.clientY);
    const id = target?.closest('[data-id]')?.getAttribute('data-id');
    if (id) commit(tapSticker(history.value, id, tool));
  };
  figure.addEventListener('pointerup', endPointer);
  figure.addEventListener('pointercancel', endPointer);

  // 視点と履歴
  const presetButtons = (['top', 'persp'] as PresetName[]).map((name) =>
    el('button', { type: 'button', className: 'btn', textContent: name === 'top' ? '上面図' : '斜視図', onclick: () => { preset = name; rot = identity(); rotated = false; draw(); } }),
  );
  const undoBtn = el('button', { type: 'button', className: 'btn btn-icon', textContent: '↶', title: '元に戻す', onclick: () => { history.undo(); draw(); } });
  undoBtn.setAttribute('aria-label', '元に戻す');
  const redoBtn = el('button', { type: 'button', className: 'btn btn-icon', textContent: '↷', title: 'やり直し', onclick: () => { history.redo(); draw(); } });
  redoBtn.setAttribute('aria-label', 'やり直し');
  const clearBtn = el('button', { type: 'button', className: 'btn', textContent: '全消去', onclick: () => commit(clearAll(history.value)) });
  const toolbar = el('div', { className: 'editor-toolbar' }, ...presetButtons, undoBtn, redoBtn, clearBtn);

  // パレット
  const swatches = PALETTE.map((key) => {
    const b = el('button', { type: 'button', className: 'swatch', onclick: () => { tool = { kind: 'color', color: key }; draw(); } });
    b.style.background = hex[key];
    b.setAttribute('aria-label', COLOR_LABELS[key]);
    b.title = COLOR_LABELS[key];
    b.dataset.color = key;
    return b;
  });
  const eraser = el('button', { type: 'button', className: 'swatch swatch-eraser', textContent: '消', onclick: () => { tool = { kind: 'eraser' }; draw(); } });
  eraser.style.background = UNPAINTED;
  eraser.setAttribute('aria-label', '消しゴム（未塗装に戻す）');
  eraser.title = '消しゴム';
  const toolLabel = el('span', { className: 'card-note' });
  const palette = el('section', { className: 'card' },
    el('div', { className: 'card-head' }, el('h2', { textContent: 'カラーパレット' }), toolLabel),
    el('div', { className: 'palette' }, ...swatches, eraser),
  );

  // センター
  const modes: [CenterMode, string][] = [['auto', '自動'], ['manual', '手動'], ['none', 'なし']];
  const modeButtons = modes.map(([mode, label]) =>
    el('button', { type: 'button', textContent: label, onclick: () => commit(setCenterMode(history.value, mode)) }),
  );
  const centerHint = el('p', { className: 'card-note' });
  const centers = el('section', { className: 'card' },
    el('div', { className: 'card-row' }, el('h2', { textContent: 'センター' }), el('div', { className: 'segmented', role: 'group' }, ...modeButtons)),
    centerHint,
  );

  root.append(figure, toolbar, palette, centers);

  function commit(next: PaintState | null): void {
    if (!next) return;
    history.push(next);
    draw();
  }

  function draw(): void {
    const st = history.value;
    figure.innerHTML = renderSvg(model, { view: VIEW_PRESETS[preset], rot, colors: resolveColors(st, model, faceColor, hex) });
    presetButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(!rotated && (i === 0 ? 'top' : 'persp') === preset)));
    undoBtn.disabled = !history.canUndo;
    redoBtn.disabled = !history.canRedo;
    swatches.forEach((b) => b.setAttribute('aria-pressed', String(tool.kind === 'color' && tool.color === b.dataset.color)));
    eraser.setAttribute('aria-pressed', String(tool.kind === 'eraser'));
    toolLabel.textContent = `選択中：${tool.kind === 'eraser' ? '消しゴム' : COLOR_LABELS[tool.color as ColorKey]}`;
    modeButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(modes[i][0] === st.centerMode)));
    centerHint.textContent = {
      auto: 'すべてのセンターを配色どおりに塗ります。',
      manual: 'センターをタップすると、塗る／塗らないが切り替わります（色は配色どおり）。',
      none: 'センターはすべて未塗装になります。',
    }[st.centerMode];
  }
  draw();
}
