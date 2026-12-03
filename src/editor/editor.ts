/**
 * 作成画面（M2：塗る操作）。
 * 図・視点の切り替え・元に戻す／やり直し・パレット・センターのモード。
 */
import { buildMegaminx } from '../core/geometry';
import { Camera, VIEW_PRESETS, type PresetName } from '../core/camera';
import { identity, matMul, orthonormalize, rotAxis, type Mat3 } from '../core/vec';
import { render, type TextSize } from '../core/render';
import { FORMAT_VERSION, newId, DocError, type DiagramDoc } from '../core/document';
import { baseFileName, defaultFileName, uniqueFileNames, type ViewKind } from '../core/fileName';
import { svgToPng, embedDoc, extractDoc, savePng } from './exportPng';
import { COLOR_LABELS, DEFAULT_HEX, PALETTE, faceColors, type ColorKey } from '../core/scheme';
import { UNPAINTED } from '../core/render';
import {
  History, clearAll, emptyState, resolveColors, setCenterMode, tapSticker, toggleMarker,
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
  /** 補助マーカーをまとめて表示するか（A-43） */
  let showMarkers = true;
  /** 上下のテキスト（A-50〜A-52）。元に戻すの対象外 */
  const texts = { topOn: true, top: '', bottomOn: false, bottom: '', size: 'medium' as TextSize };
  /** 図の身元（A-60, A-61）と、読み込んだデータのうちこのアプリが知らない項目（C-22） */
  let meta = { id: newId(), createdAt: new Date(), fileName: '', extra: {} as Record<string, unknown> };

  // 図
  const figure = el('div', { className: 'editor-figure' });
  figure.setAttribute('role', 'img');
  figure.setAttribute('aria-label', 'メガミンクスの図。タップで色を塗り、ドラッグで回転します');
  // タップで塗る／ドラッグで回す（A-30）／長押しで補助マーカー（A-41）
  const DRAG_THRESHOLD = 6;
  const LONG_PRESS_MS = 500;
  let drag: { id: number; x: number; y: number; moved: boolean; startRot: Mat3; longPressed: boolean; timer: number } | null = null;
  let frame = 0;
  const pieceAt = (x: number, y: number) => document.elementFromPoint(x, y)?.closest('[data-piece]')?.getAttribute('data-piece') ?? null;
  figure.addEventListener('pointerdown', (ev) => {
    if (drag || ev.button === 2) return;
    const d = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, moved: false, startRot: rot, longPressed: false, timer: 0 };
    d.timer = window.setTimeout(() => {
      if (drag !== d || d.moved) return;
      const piece = pieceAt(d.x, d.y);
      if (!piece) return;
      d.longPressed = true;
      navigator.vibrate?.(15);
      flipMarker(piece);
    }, LONG_PRESS_MS);
    drag = d;
    figure.setPointerCapture(ev.pointerId);
  });
  // PC は右クリックで補助マーカー
  figure.addEventListener('contextmenu', (ev) => {
    ev.preventDefault();
    if (drag?.longPressed) return;
    const piece = pieceAt(ev.clientX, ev.clientY);
    if (piece) flipMarker(piece);
  });
  figure.addEventListener('pointermove', (ev) => {
    if (!drag || ev.pointerId !== drag.id) return;
    const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
    if (drag.longPressed || (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD)) return;
    drag.moved = true;
    clearTimeout(drag.timer);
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
    const wasDrag = drag.moved || drag.longPressed;
    clearTimeout(drag.timer);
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

  // 補助マーカー
  const markerCb = el('input', { type: 'checkbox', checked: showMarkers, onchange: () => { showMarkers = markerCb.checked; draw(); } });
  const markerCard = el('section', { className: 'card' },
    el('label', { className: 'card-row check' }, markerCb, el('span', { textContent: '補助マーカーを表示' })),
    el('p', { className: 'card-note', textContent: 'ピースを長押し（PC は右クリック）すると、そのピースの補助マーカーを ON／OFF できます。見えない側に塗った色が、図の外に丸で表示されます。' }),
  );

  // 上下のテキスト
  const textInputs: (() => void)[] = [];
  const textArea = (key: 'top' | 'bottom', label: string) => {
    const on = key === 'top' ? 'topOn' : 'bottomOn';
    const cb = el('input', { type: 'checkbox', checked: texts[on], onchange: () => { texts[on] = cb.checked; ta.disabled = !cb.checked; draw(); } });
    const ta = el('textarea', { rows: 2, value: texts[key], placeholder: `${label}に入れる文字（改行できます）`, disabled: !texts[on], oninput: () => { texts[key] = ta.value; draw(); } });
    ta.setAttribute('aria-label', `${label}のテキスト`);
    textInputs.push(() => { cb.checked = texts[on]; ta.value = texts[key]; ta.disabled = !texts[on]; });
    return el('div', { className: 'text-field' }, el('label', { className: 'check' }, cb, el('span', { textContent: `${label}にテキストを入れる` })), ta);
  };
  const sizes: [TextSize, string][] = [['small', '小'], ['medium', '中'], ['large', '大']];
  const sizeButtons = sizes.map(([sz, label]) => el('button', { type: 'button', textContent: label, onclick: () => { texts.size = sz; draw(); } }));
  const textCard = el('section', { className: 'card' },
    el('div', { className: 'card-head' }, el('h2', { textContent: 'テキスト' })),
    textArea('top', '上'), textArea('bottom', '下'),
    el('div', { className: 'card-row' }, el('span', { className: 'card-label', textContent: '文字の大きさ' }), el('div', { className: 'segmented', role: 'group' }, ...sizeButtons)),
  );

  const toast = el('div', { className: 'toast', role: 'status' });
  let toastTimer = 0;
  const showToast = (msg: string) => {
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('show'), 2600);
  };

  // ファイル名・出力・読み込み（A-61, A-71〜A-76）
  const nameInput = el('input', { type: 'text', oninput: () => { meta.fileName = nameInput.value; } });
  nameInput.setAttribute('aria-label', 'ファイル名（任意）');
  const sizeSelect = el('select', {}, ...[1200, 800, 600].map((n) => el('option', { value: String(n), textContent: `${n}×${n}` })));
  sizeSelect.setAttribute('aria-label', '出力サイズ');
  const ruleSelect = el('select', {},
    el('option', { value: 'asIs', textContent: 'そのまま' }),
    el('option', { value: 'withView', textContent: 'ファイル名_視点' }),
    el('option', { value: 'withDate', textContent: '日付_ファイル名' }));
  ruleSelect.setAttribute('aria-label', 'ファイル名の付け方');
  const fileInput = el('input', { type: 'file', accept: 'image/png', hidden: true, onchange: () => { void importFile(); } });
  const saveBtn = el('button', { type: 'button', className: 'btn btn-primary', textContent: 'PNGで保存', onclick: () => { void exportPng(); } });
  const loadBtn = el('button', { type: 'button', className: 'btn', textContent: 'PNGを読み込む', onclick: () => fileInput.click() });
  const newBtn = el('button', { type: 'button', className: 'btn', textContent: '新規作成', onclick: () => newDiagram() });
  const fileCard = el('section', { className: 'card' },
    el('div', { className: 'card-head' }, el('h2', { textContent: '保存' })),
    el('label', { className: 'field' }, el('span', { className: 'card-label', textContent: 'ファイル名（任意）' }), nameInput),
    el('div', { className: 'field-row' },
      el('label', { className: 'field' }, el('span', { className: 'card-label', textContent: '出力サイズ' }), sizeSelect),
      el('label', { className: 'field' }, el('span', { className: 'card-label', textContent: '名前の付け方' }), ruleSelect)),
    el('div', { className: 'button-row' }, saveBtn, loadBtn, newBtn, fileInput),
    el('p', { className: 'card-note', textContent: '保存した PNG には編集データが入っています。「PNGを読み込む」で開くと続きから編集できます（SNS などで再圧縮された画像は読み込めません）。' }),
  );

  root.append(figure, toolbar, palette, centers, markerCard, textCard, fileCard, toast);

  const viewKind = (): ViewKind => (rotated ? 'custom' : preset);

  function currentDoc(): DiagramDoc {
    const st = history.value;
    return {
      ...meta.extra,
      formatVersion: FORMAT_VERSION,
      id: meta.id,
      ...(meta.fileName.trim() ? { fileName: meta.fileName.trim() } : {}),
      stickers: st.stickers,
      centerMode: st.centerMode,
      manualCenters: st.manualCenters,
      markers: st.markers,
      view: { preset, rot },
      texts: { ...texts },
      scheme: { ...hex },
      createdAt: meta.createdAt.toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }

  function renderOpts(size = 1200) {
    const st = history.value;
    return {
      view: VIEW_PRESETS[preset],
      rot,
      size,
      colors: resolveColors(st, model, faceColor, hex),
      markers: showMarkers ? st.markers : [],
      texts: { top: texts.topOn ? texts.top : '', bottom: texts.bottomOn ? texts.bottom : '', size: texts.size },
    };
  }

  async function exportPng(): Promise<void> {
    saveBtn.disabled = true;
    try {
      const out = render(model, { ...renderOpts(Number(sizeSelect.value)), background: '#ffffff' });
      const png = embedDoc(await svgToPng(out.svg, out.width, out.height), currentDoc());
      const base = baseFileName({ fileName: meta.fileName, id: meta.id, createdAt: meta.createdAt, view: viewKind() }, ruleSelect.value as 'asIs');
      const [name] = uniqueFileNames([base]);
      const result = await savePng(png, name);
      if (result !== 'cancelled') showToast(`${name} を保存しました`);
    } catch (e) {
      showToast(`保存できませんでした：${(e as Error).message}`);
    } finally {
      saveBtn.disabled = false;
    }
  }

  async function importFile(): Promise<void> {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    try {
      const doc = extractDoc(new Uint8Array(await file.arrayBuffer()));
      loadDoc(doc);
      showToast(`${file.name} を読み込みました`);
    } catch (e) {
      showToast(e instanceof DocError ? e.message : `読み込めませんでした：${(e as Error).message}`);
    }
  }

  function loadDoc(doc: DiagramDoc): void {
    const { formatVersion: _v, id, fileName, stickers, centerMode, manualCenters, markers, view, texts: t, scheme: _s, createdAt, updatedAt: _u, ...extra } = doc;
    meta = { id, createdAt: new Date(createdAt), fileName: fileName ?? '', extra };
    history.reset({ stickers, centerMode, manualCenters, markers });
    preset = view.preset;
    rot = view.rot;
    rotated = !rot.every((row, i) => row.every((x, j) => Math.abs(x - (i === j ? 1 : 0)) < 1e-9));
    Object.assign(texts, t);
    syncInputs();
    draw();
  }

  function newDiagram(): void {
    meta = { id: newId(), createdAt: new Date(), fileName: '', extra: {} };
    history.reset(emptyState());
    preset = 'top'; rot = identity(); rotated = false;
    Object.assign(texts, { topOn: true, top: '', bottomOn: false, bottom: '', size: 'medium' });
    syncInputs();
    draw();
    showToast('新しい図を作成しました');
  }

  function syncInputs(): void {
    nameInput.value = meta.fileName;
    nameInput.placeholder = `空欄なら ${defaultFileName(meta.createdAt, meta.id)}`;
    textInputs.forEach((f) => f());
  }
  syncInputs();

  function flipMarker(piece: string): void {
    const next = toggleMarker(history.value, piece);
    if (!next) { showToast('センターには補助マーカーを付けられません'); return; }
    commit(next);
    const on = next.markers.includes(piece);
    showToast(on ? '補助マーカー：ON（見えない側に色があれば図の外に表示）' : '補助マーカー：OFF');
  }

  function commit(next: PaintState | null): void {
    if (!next) return;
    history.push(next);
    draw();
  }

  function draw(): void {
    const st = history.value;
    figure.innerHTML = render(model, renderOpts()).svg;
    sizeButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(sizes[i][0] === texts.size)));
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
