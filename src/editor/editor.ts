/**
 * 作成画面。
 * 図・視点の切り替え・元に戻す／やり直し・パレット・センター・補助マーカー・テキスト・保存。
 * 図を塗るたびに作成画像一覧へ自動で保管する（A-70）。
 */
import { Camera, VIEW_PRESETS, type PresetName } from '../core/camera';
import { identity, matMul, orthonormalize, rotAxis, type Mat3 } from '../core/vec';
import { render, type TextSize } from '../core/render';
import { FORMAT_VERSION, newId, DocError, type DiagramDoc } from '../core/document';
import { defaultFileName } from '../core/fileName';
import { extractDoc, savePng, docToPng } from './exportPng';
import { COLOR_LABELS, PALETTE, type ColorKey } from '../core/scheme';
import {
  History, clearAll, emptyState, paintCenter, resetCenterColors, setCenterMode, tapSticker, toggleMarker,
  type CenterMode, type PaintState, type Tool,
} from './state';
import { docRenderOptions, exportNames, isRotated, model } from './docRender';
import { isBlankDoc, type AppSettings } from './store';
import { el } from './ui';
import { GRIP_MOVES, gripRotation } from '../core/orientation';
import { STATE_PRESETS, type StatePreset } from '../core/presets';

export interface EditorContext {
  settings: AppSettings;
  /** 設定を変えたとき（補助マーカーの表示など） */
  saveSettings(): void;
  /** 図が変わったとき（一覧に保管する） */
  onChange(doc: DiagramDoc): void;
  /** PNG を読み込んだとき（一覧に追加する） */
  onImport(docs: DiagramDoc[]): void;
  toast(msg: string, action?: { label: string; run: () => void }): void;
  extension?: (host: EditorExtHost) => EditorExtension;
}

/** 作成画面に足す欄（Dev のタグ欄など）。データは保存データの追加項目として持つ */
export interface EditorExtHost {
  get(key: string): unknown;
  /** 値を変える（undefined で項目ごと消す）。一覧への保管も行う */
  set(key: string, value: unknown): void;
}
export interface EditorExtension {
  node: HTMLElement;
  /** 図を開いたとき・新規作成したとき */
  load(doc: DiagramDoc): void;
}

export interface EditorApi {
  open(doc: DiagramDoc): void;
  newDiagram(opts?: { quiet?: boolean }): void;
  currentId(): string;
  /** 設定画面での変更を反映する */
  refresh(): void;
  /** 未保管の変更をすぐ一覧に入れる */
  flush(): void;
}

const isIdentity = (m: Mat3) => m.every((row, i) => row.every((x, j) => Math.abs(x - (i === j ? 1 : 0)) < 1e-9));

export function mountEditor(root: HTMLElement, ctx: EditorContext): EditorApi {
  const s = ctx.settings;
  const history = new History<PaintState>(emptyState());
  let preset: PresetName = 'top';
  /** 自由回転（プリセットを選ぶと回転なしに戻る） */
  let rot: Mat3 = identity();
  let rotated = false;
  /** x / y / z の持ち替え（プリセットを選んでもそのまま） */
  let grip: Mat3 = identity();
  let tool: Tool = { kind: 'color', color: 'red' };
  /** 上下のテキスト（A-50〜A-52）。元に戻すの対象外 */
  const texts = { topOn: true, top: '', bottomOn: false, bottom: '', size: s.textSize as TextSize };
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
    // アングル固定中は回さない（指がずれたときは塗らずに終わる）
    if (s.lockAngle) return;
    // 図の幅いっぱいのドラッグで 180° 回る
    const k = Math.PI / figure.clientWidth;
    const cam = new Camera(VIEW_PRESETS[preset]);
    const r = matMul(rotAxis(cam.right, dy * k), rotAxis(cam.up, dx * k));
    rot = orthonormalize(matMul(r, drag.startRot));
    rotated = true;
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; changed(); });
  });
  const endPointer = (ev: PointerEvent) => {
    if (!drag || ev.pointerId !== drag.id) return;
    const wasDrag = drag.moved || drag.longPressed;
    clearTimeout(drag.timer);
    drag = null;
    if (wasDrag || ev.type === 'pointercancel') return;
    const target = document.elementFromPoint(ev.clientX, ev.clientY);
    const id = target?.closest('[data-id]')?.getAttribute('data-id');
    if (id) tap(id);
  };

  function tap(id: string): void {
    const st = history.value;
    if (!id.endsWith(':center') || st.centerMode !== 'auto') { commit(tapSticker(st, id, tool)); return; }
    // 自動モードのセンター：塗った色に合わせて配色を変える
    if (tool.kind === 'eraser') { ctx.toast('自動モードのセンターは消せません（センターを「なし」にすると未塗装になります）'); return; }
    const face = Number(id.split(':')[0]);
    const prev = st.centerAnchors?.find((a) => a.face !== face);
    const r = paintCenter(st, model, face, tool.color);
    if (r.invalid) { ctx.toast(`${COLOR_LABELS[tool.color]}はセンターの配色にない色です`); return; }
    commit(r.next);
    if (r.anchorDropped && prev) {
      ctx.toast(`${COLOR_LABELS[prev.color]}と${COLOR_LABELS[tool.color]}は隣り合わない色のため、前に塗った面も変わりました`);
    }
  }
  figure.addEventListener('pointerup', endPointer);
  figure.addEventListener('pointercancel', endPointer);

  // 視点と履歴
  // 正面図＝persp（手前へ 55°）、俯瞰図＝top（真上から手前へ 12°）
  const presetOrder: PresetName[] = ['persp', 'top'];
  const presetButtons = presetOrder.map((name) =>
    el('button', { type: 'button', className: 'btn', textContent: name === 'persp' ? '正面図' : '俯瞰図', onclick: () => { preset = name; rot = identity(); rotated = false; changed(); } }),
  );
  const undoBtn = el('button', { type: 'button', className: 'btn btn-icon', textContent: '↶', title: '元に戻す', onclick: () => { history.undo(); changed(); } });
  undoBtn.setAttribute('aria-label', '元に戻す');
  const redoBtn = el('button', { type: 'button', className: 'btn btn-icon', textContent: '↷', title: 'やり直し', onclick: () => { history.redo(); changed(); } });
  redoBtn.setAttribute('aria-label', 'やり直し');
  const clearBtn = el('button', { type: 'button', className: 'btn', textContent: '全消去', onclick: () => commit(clearAll(history.value)) });
  const toolbar = el('div', { className: 'editor-toolbar' }, ...presetButtons, undoBtn, redoBtn, clearBtn);

  // アングル固定と持ち替え
  const lockBtn = el('button', { type: 'button', className: 'btn grip-btn', onclick: () => { s.lockAngle = !s.lockAngle; ctx.saveSettings(); draw(); } });
  lockBtn.title = 'アングル固定（ドラッグで回らなくする）';
  const gripButtons = GRIP_MOVES.map((m) => {
    const b = el('button', { type: 'button', className: 'btn grip-btn', textContent: m, onclick: () => { grip = orthonormalize(matMul(gripRotation(model, m), grip)); changed(); } });
    b.setAttribute('aria-label', `持ち替え ${m}`);
    return b;
  });
  const gripReset = el('button', { type: 'button', className: 'btn grip-btn', textContent: '標準', onclick: () => { grip = identity(); changed(); } });
  gripReset.title = '持ち替えを標準（白が上・緑が手前）に戻す';
  gripReset.setAttribute('aria-label', '持ち替えを標準に戻す');
  const gripBar = el('div', { className: 'grip-bar' }, lockBtn, ...gripButtons, gripReset);

  // パレット
  const swatches = PALETTE.map((key) => {
    const b = el('button', { type: 'button', className: 'swatch', onclick: () => { tool = { kind: 'color', color: key }; draw(); } });
    b.setAttribute('aria-label', COLOR_LABELS[key]);
    b.title = COLOR_LABELS[key];
    b.dataset.color = key;
    return b;
  });
  const eraser = el('button', { type: 'button', className: 'swatch swatch-eraser', textContent: '消', onclick: () => { tool = { kind: 'eraser' }; draw(); } });
  eraser.setAttribute('aria-label', '消しゴム（未塗装に戻す）');
  eraser.title = '消しゴム';
  const toolLabel = el('span', { className: 'card-note' });
  const palette = el('section', { className: 'card' },
    el('div', { className: 'card-head' }, el('h2', { textContent: 'カラーパレット' }), toolLabel),
    el('div', { className: 'palette' }, ...swatches, eraser),
  );

  // 状態のプリセット（F2L・S2L）。押すとその状態に塗り替え、視点も合わせる（元に戻すで戻せる）
  const applyPreset = (p: StatePreset) => {
    history.push({ stickers: { ...p.stickers }, centerMode: 'auto', manualCenters: [], markers: [...p.markers] });
    preset = p.view.preset;
    rot = p.view.rot.map((r) => [...r]) as Mat3;
    grip = p.view.grip.map((r) => [...r]) as Mat3;
    rotated = false;
    changed();
    ctx.toast(`${p.label} の状態にしました（色は「元に戻す」で戻せます）`);
  };
  const presetCard = el('section', { className: 'card' },
    el('div', { className: 'card-row' }, el('h2', { textContent: 'プリセット' }),
      el('div', { className: 'button-row preset-buttons' }, ...STATE_PRESETS.map((p) => {
        const b = el('button', { type: 'button', className: 'btn', textContent: p.label, onclick: () => applyPreset(p) });
        b.title = p.title;
        b.setAttribute('aria-label', `プリセット ${p.label}：${p.title}`);
        return b;
      }))),
  );

  // センター
  const modes: [CenterMode, string][] = [['auto', '自動'], ['manual', '手動'], ['none', 'なし']];
  const modeButtons = modes.map(([mode, label]) =>
    el('button', { type: 'button', textContent: label, onclick: () => commit(setCenterMode(history.value, mode)) }),
  );
  const centerHint = el('p', { className: 'card-note' });
  const centerReset = el('button', { type: 'button', className: 'btn', textContent: '配色を白上・緑前に戻す', onclick: () => commit(resetCenterColors(history.value)) });
  const centers = el('section', { className: 'card' },
    el('div', { className: 'card-row' }, el('h2', { textContent: 'センター' }), el('div', { className: 'segmented', role: 'group' }, ...modeButtons)),
    centerHint,
    el('div', { className: 'button-row' }, centerReset),
  );

  // 補助マーカー（表示の ON/OFF は設定として保存する）
  const markerCb = el('input', { type: 'checkbox', checked: s.showMarkers, onchange: () => { s.showMarkers = markerCb.checked; ctx.saveSettings(); draw(); } });
  const markerCard = el('section', { className: 'card' },
    el('label', { className: 'card-row check' }, markerCb, el('span', { textContent: '補助マーカーを表示' })),
    el('p', { className: 'card-note', textContent: 'ピースを長押し（PC は右クリック）すると、そのピースの補助マーカーを ON／OFF できます。見えない側に塗った色が、図の外に丸で表示されます。' }),
  );

  // 上下のテキスト
  const textInputs: (() => void)[] = [];
  const textArea = (key: 'top' | 'bottom', label: string) => {
    const on = key === 'top' ? 'topOn' : 'bottomOn';
    const cb = el('input', { type: 'checkbox', checked: texts[on], onchange: () => { texts[on] = cb.checked; ta.disabled = !cb.checked; changed(); } });
    const ta = el('textarea', { rows: 2, value: texts[key], placeholder: `${label}に入れる文字（改行できます）`, disabled: !texts[on], oninput: () => { texts[key] = ta.value; changed(); } });
    ta.setAttribute('aria-label', `${label}のテキスト`);
    textInputs.push(() => { cb.checked = texts[on]; ta.value = texts[key]; ta.disabled = !texts[on]; });
    return el('div', { className: 'text-field' }, el('label', { className: 'check' }, cb, el('span', { textContent: `${label}にテキストを入れる` })), ta);
  };
  const sizes: [TextSize, string][] = [['small', '小'], ['medium', '中'], ['large', '大']];
  const sizeButtons = sizes.map(([sz, label]) => el('button', { type: 'button', textContent: label, onclick: () => { texts.size = sz; changed(); } }));
  const textCard = el('section', { className: 'card' },
    el('div', { className: 'card-head' }, el('h2', { textContent: 'テキスト' })),
    textArea('top', '上'), textArea('bottom', '下'),
    el('div', { className: 'card-row' }, el('span', { className: 'card-label', textContent: '文字の大きさ' }), el('div', { className: 'segmented', role: 'group' }, ...sizeButtons)),
  );

  // ファイル名・出力・読み込み（A-61, A-71〜A-76）。出力サイズと名前の付け方は設定画面で選ぶ
  const nameInput = el('input', { type: 'text', oninput: () => { meta.fileName = nameInput.value; changed(); } });
  nameInput.setAttribute('aria-label', 'ファイル名（任意）');
  const fileInput = el('input', { type: 'file', accept: 'image/png', multiple: true, hidden: true, onchange: () => { void importFiles(); } });
  // 「PNGで保存（上書き）」は同じ図（同じ ID）の新しい版として保存する。
  // 「別の図として保存（新規）」は新しい ID を付けて保存する。親は付けない（2026-12-15 決定）
  const saveBtn = el('button', { type: 'button', className: 'btn btn-primary', textContent: 'PNGで保存（上書き）', onclick: () => { void exportPng(); } });
  const saveNewBtn = el('button', { type: 'button', className: 'btn', textContent: '別の図として保存（新規）', onclick: () => { void exportAsNew(); } });
  const loadBtn = el('button', { type: 'button', className: 'btn', textContent: 'PNGを読み込む', onclick: () => fileInput.click() });
  const newBtn = el('button', { type: 'button', className: 'btn', textContent: '新規作成', onclick: () => newDiagram() });
  const outputNote = el('p', { className: 'card-note' });
  const fileCard = el('section', { className: 'card' },
    el('div', { className: 'card-head' }, el('h2', { textContent: '保存' })),
    el('label', { className: 'field' }, el('span', { className: 'card-label', textContent: 'ファイル名（任意）' }), nameInput),
    el('div', { className: 'button-row' }, saveBtn, saveNewBtn, loadBtn, newBtn, fileInput),
    el('p', { className: 'card-note', textContent: '「上書き」は同じ図の新しい版として保存します。元の図を残して別の図にしたいときは「別の図として保存（新規）」を使ってください（元の図は「一覧」に残ります）。' }),
    outputNote,
    el('p', { className: 'card-note', textContent: '作った図は「一覧」に自動で保管されます。保存した PNG には編集データが入っていて、「PNGを読み込む」で続きから編集できます（SNS などで再圧縮された画像は読み込めません）。' }),
  );

  const ext = ctx.extension?.({
    get: (key) => meta.extra[key],
    set: (key, value) => {
      if (value === undefined) delete meta.extra[key]; else meta.extra[key] = value;
      changed();
    },
  });

  // PC の幅では、左に図（stage）、右に操作欄（panel）の 2 列にする。スマホではこの順に縦に並ぶ
  root.classList.add('editor-view');
  root.append(
    el('div', { className: 'editor-stage' }, figure, toolbar, gripBar),
    el('div', { className: 'editor-panel' }, palette, presetCard, centers, markerCard, textCard, ...(ext ? [ext.node] : []), fileCard),
  );
  ext?.load(currentDoc());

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
      ...(st.centerColors ? { centerColors: st.centerColors } : {}),
      view: { preset, rot, ...(isIdentity(grip) ? {} : { grip }) },
      texts: { ...texts },
      scheme: { ...s.hex },
      createdAt: meta.createdAt.toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }

  // 一覧への自動保管（少し待ってからまとめて保存する）
  let saveTimer = 0;
  let dirty = false;
  function flush(): void {
    clearTimeout(saveTimer);
    if (!dirty) return;
    dirty = false;
    const doc = currentDoc();
    if (!isBlankDoc(doc)) ctx.onChange(doc);
  }
  function changed(): void {
    dirty = true;
    clearTimeout(saveTimer);
    saveTimer = window.setTimeout(flush, 400);
    draw();
  }

  async function exportPng(): Promise<void> {
    saveBtn.disabled = true;
    try {
      flush();
      const doc = currentDoc();
      const png = await docToPng(doc, s, s.outputSize);
      const [name] = exportNames([doc], s);
      const result = await savePng(png, name);
      if (result !== 'cancelled') ctx.toast(`${name} を保存しました`);
    } catch (e) {
      ctx.toast(`保存できませんでした：${(e as Error).message}`);
    } finally {
      saveBtn.disabled = false;
    }
  }

  /** 別の図として保存（新規）：新しい ID・作成日時を付ける（親・メモは引き継がない）。作成画面は新しい図に切り替わる */
  async function exportAsNew(): Promise<void> {
    saveNewBtn.disabled = true;
    try {
      flush();
      const src = currentDoc();
      const now = new Date().toISOString();
      const { memo: _m, parents: _p, ...rest } = src;
      const child: DiagramDoc = {
        ...rest,
        id: newId(),
        createdAt: now,
        updatedAt: now,
        ...(src.fileName ? { fileName: `${src.fileName}_コピー` } : {}),
      };
      loadDoc(child);
      ctx.onChange(child);
      const png = await docToPng(child, s, s.outputSize);
      const [name] = exportNames([child], s);
      const result = await savePng(png, name);
      ctx.toast(result === 'cancelled'
        ? '別の図にしました（PNG は保存していません）。元の図は「一覧」に残っています'
        : `別の図として ${name} を保存しました。元の図は「一覧」に残っています`);
    } catch (e) {
      ctx.toast(`保存できませんでした：${(e as Error).message}`);
    } finally {
      saveNewBtn.disabled = false;
    }
  }

  async function importFiles(): Promise<void> {
    const files = [...(fileInput.files ?? [])];
    fileInput.value = '';
    if (!files.length) return;
    const docs: DiagramDoc[] = [];
    const errors: string[] = [];
    for (const file of files) {
      try {
        docs.push(extractDoc(new Uint8Array(await file.arrayBuffer())));
      } catch (e) {
        errors.push(`${file.name}：${e instanceof DocError ? e.message : (e as Error).message}`);
      }
    }
    if (docs.length) {
      flush();
      ctx.onImport(docs);
      loadDoc(docs[0]);
    }
    if (files.length === 1) {
      ctx.toast(docs.length ? `${files[0].name} を読み込みました` : errors[0]);
    } else {
      ctx.toast(`${docs.length} 枚を読み込み、一覧に追加しました${errors.length ? `（${errors.length} 枚は読み込めませんでした）` : ''}`);
    }
  }

  function loadDoc(doc: DiagramDoc): void {
    const { formatVersion: _v, id, fileName, stickers, centerMode, manualCenters, markers, centerColors, view, texts: t, scheme: _s, createdAt, updatedAt: _u, ...extra } = doc;
    clearTimeout(saveTimer);
    dirty = false;
    meta = { id, createdAt: new Date(createdAt), fileName: fileName ?? '', extra };
    history.reset({ stickers, centerMode, manualCenters, markers, ...(centerColors ? { centerColors } : {}) });
    preset = view.preset;
    rot = view.rot;
    grip = view.grip ?? identity();
    rotated = isRotated(doc);
    Object.assign(texts, t);
    syncInputs();
    ext?.load(doc);
    draw();
  }

  function newDiagram(opts: { quiet?: boolean } = {}): void {
    flush();
    meta = { id: newId(), createdAt: new Date(), fileName: '', extra: {} };
    history.reset(emptyState());
    preset = 'top'; rot = identity(); rotated = false; grip = identity();
    Object.assign(texts, { topOn: true, top: '', bottomOn: false, bottom: '', size: s.textSize });
    syncInputs();
    ext?.load(currentDoc());
    draw();
    if (!opts.quiet) ctx.toast('新しい図を作成しました');
  }

  function syncInputs(): void {
    nameInput.value = meta.fileName;
    nameInput.placeholder = `空欄なら ${defaultFileName(meta.createdAt, meta.id)}`;
    markerCb.checked = s.showMarkers;
    textInputs.forEach((f) => f());
  }
  syncInputs();

  function flipMarker(piece: string): void {
    const next = toggleMarker(history.value, piece);
    if (!next) { ctx.toast('センターには補助マーカーを付けられません'); return; }
    commit(next);
    const on = next.markers.includes(piece);
    ctx.toast(on ? '補助マーカー：ON（見えない側に色があれば図の外に表示）' : '補助マーカー：OFF');
  }

  function commit(next: PaintState | null): void {
    if (!next) return;
    history.push(next);
    changed();
  }

  function draw(): void {
    const st = history.value;
    figure.innerHTML = render(model, docRenderOptions(currentDoc(), s)).svg;
    sizeButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(sizes[i][0] === texts.size)));
    presetButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(!rotated && presetOrder[i] === preset)));
    undoBtn.disabled = !history.canUndo;
    redoBtn.disabled = !history.canRedo;
    swatches.forEach((b) => {
      b.style.background = s.hex[b.dataset.color as ColorKey];
      b.setAttribute('aria-pressed', String(tool.kind === 'color' && tool.color === b.dataset.color));
    });
    eraser.style.background = s.unpainted;
    eraser.setAttribute('aria-pressed', String(tool.kind === 'eraser'));
    toolLabel.textContent = `選択中：${tool.kind === 'eraser' ? '消しゴム' : COLOR_LABELS[tool.color as ColorKey]}`;
    modeButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(modes[i][0] === st.centerMode)));
    lockBtn.textContent = s.lockAngle ? '🔒固定' : '🔓固定';
    lockBtn.setAttribute('aria-pressed', String(s.lockAngle));
    lockBtn.setAttribute('aria-label', s.lockAngle ? 'アングル固定：ON' : 'アングル固定：OFF');
    gripReset.disabled = isIdentity(grip);
    centerReset.hidden = !st.centerColors;
    centerHint.textContent = {
      auto: 'すべてのセンターを配色どおりに塗ります。センターに色を塗ると、その色に合わせて配色が変わります（隣り合う 2 面を塗ると残りが決まります）。',
      manual: 'センターをタップすると、塗る／塗らないが切り替わります（色は配色どおり）。',
      none: 'センターはすべて未塗装になります。',
    }[st.centerMode];
    const naming = { asIs: 'そのまま', withView: 'ファイル名_視点', withDate: '日付_ファイル名' }[s.namingRule];
    outputNote.textContent = `出力サイズ ${s.outputSize}px・名前の付け方「${naming}」（「設定」で変更できます）`;
  }
  draw();

  return {
    open: loadDoc,
    newDiagram,
    currentId: () => meta.id,
    refresh: () => { syncInputs(); draw(); },
    flush,
  };
}
