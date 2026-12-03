/**
 * 作成画像一覧（A-70, A-71, A-73）。
 * 表示するのは画像とファイル名だけ（視点や補助マーカーの設定は表示しない）。
 */
import type { DiagramDoc } from '../core/document';
import { defaultFileName, formatDate } from '../core/fileName';
import { docToPng, saveMany } from './exportPng';
import { exportNames, renderDoc } from './docRender';
import type { AppSettings, Gallery } from './store';
import { el } from './ui';

export interface GalleryContext {
  gallery: Gallery;
  settings: AppSettings;
  currentId(): string;
  /** 一覧から図を開く */
  open(doc: DiagramDoc): void;
  /** 開いている図を消したとき */
  removedCurrent(): void;
  /** 「PNGを読み込む」「新規作成」は作成画面の機能を使う */
  importPng(): void;
  newDiagram(): void;
  toast(msg: string, action?: { label: string; run: () => void }): void;
  extension?: (host: GalleryExtHost) => GalleryExtension;
}

/** 一覧に足す部品（Dev のタグ絞り込みなど） */
export interface GalleryExtHost {
  docs(): DiagramDoc[];
  /** 絞り込みが変わったとき */
  changed(): void;
}
export interface GalleryExtension {
  /** 一覧の上に置く部品 */
  node: HTMLElement;
  /** 表示する図か */
  filter(doc: DiagramDoc): boolean;
  /** 各図の下に添える表示 */
  decorate(doc: DiagramDoc): Node | null;
  /** 一覧を描き直す前に呼ぶ */
  refresh(): void;
}

export interface GalleryApi {
  refresh(): void;
}

const shortDate = (d: Date) => `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

export function mountGallery(root: HTMLElement, ctx: GalleryContext): GalleryApi {
  const selected = new Set<string>();
  const thumbCache = new Map<string, string>();

  const title = el('h2', { className: 'view-title' });
  const importBtn = el('button', { type: 'button', className: 'btn', textContent: 'PNGを読み込む', onclick: () => ctx.importPng() });
  const newBtn = el('button', { type: 'button', className: 'btn', textContent: '新規作成', onclick: () => ctx.newDiagram() });
  const head = el('div', { className: 'view-head' }, title, el('div', { className: 'button-row' }, importBtn, newBtn));

  const selectAllBtn = el('button', { type: 'button', className: 'btn', onclick: () => {
    const docs = visibleDocs();
    if (selected.size === docs.length) selected.clear(); else docs.forEach((d) => selected.add(d.id));
    refresh();
  } });
  const exportBtn = el('button', { type: 'button', className: 'btn btn-primary', onclick: () => { void exportSelected(); } });
  const dupBtn = el('button', { type: 'button', className: 'btn', textContent: '複製', onclick: () => duplicateSelected() });
  const delBtn = el('button', { type: 'button', className: 'btn btn-danger', textContent: '削除', onclick: () => deleteSelected() });
  const actions = el('div', { className: 'gallery-actions' }, selectAllBtn, exportBtn, dupBtn, delBtn);

  const grid = el('div', { className: 'gallery-grid' });
  const empty = el('p', { className: 'gallery-empty', textContent: 'まだ図がありません。「作成」で色を塗ると、ここに自動で保管されます。' });
  const note = el('p', { className: 'card-note', textContent: '図はこの端末のブラウザ内に保管されます。ブラウザのデータを消すと一覧も消えるので、残したい図は PNG で保存してください。図をタップすると作成画面で開きます。' });

  const ext = ctx.extension?.({ docs: () => ctx.gallery.list(), changed: () => refresh() });
  const filteredOut = el('p', { className: 'gallery-empty' });

  root.append(head, ...(ext ? [ext.node] : []), actions, grid, empty, filteredOut, note);

  function thumb(doc: DiagramDoc): string {
    const key = `${doc.id}|${doc.updatedAt}|${JSON.stringify(ctx.settings)}`;
    let svg = thumbCache.get(key);
    if (!svg) {
      svg = renderDoc(doc, ctx.settings, 400).svg;
      thumbCache.set(key, svg);
    }
    return svg;
  }

  function displayName(doc: DiagramDoc): string {
    return doc.fileName?.trim() || defaultFileName(new Date(doc.createdAt), doc.id);
  }

  function refresh(): void {
    ext?.refresh();
    const all = ctx.gallery.list();
    const docs = ext ? all.filter((d) => ext.filter(d)) : all;
    const shown = new Set(docs.map((d) => d.id));
    // 絞り込みで見えなくなった図は選択から外す（見えない図をまとめて消さないため）
    for (const id of [...selected]) if (!shown.has(id)) selected.delete(id);
    title.textContent = docs.length === all.length ? `作成画像一覧（${all.length}）` : `作成画像一覧（${docs.length}／${all.length}）`;
    empty.hidden = all.length > 0;
    filteredOut.hidden = !(all.length > 0 && docs.length === 0);
    filteredOut.textContent = '絞り込みに合う図がありません。';
    actions.hidden = docs.length === 0;
    const n = selected.size;
    selectAllBtn.textContent = n === docs.length && n > 0 ? '選択解除' : 'すべて選択';
    exportBtn.textContent = n ? `保存（${n}）` : '保存';
    for (const b of [exportBtn, dupBtn, delBtn]) b.disabled = n === 0;
    const current = ctx.currentId();
    grid.replaceChildren(...docs.map((doc) => {
      const cb = el('input', { type: 'checkbox', checked: selected.has(doc.id), onchange: () => {
        if (cb.checked) selected.add(doc.id); else selected.delete(doc.id);
        refresh();
      } });
      cb.setAttribute('aria-label', `${displayName(doc)} を選択`);
      const img = el('button', { type: 'button', className: 'gallery-thumb', onclick: () => ctx.open(doc) });
      img.innerHTML = thumb(doc);
      img.setAttribute('aria-label', `${displayName(doc)} を開く`);
      const item = el('div', { className: 'gallery-item' },
        img,
        el('label', { className: 'gallery-check' }, cb),
        el('div', { className: 'gallery-name', textContent: displayName(doc) }),
        el('div', { className: 'gallery-date', textContent: `更新 ${shortDate(new Date(doc.updatedAt))}` }),
      );
      const extra = ext?.decorate(doc);
      if (extra) item.append(extra);
      if (doc.id === current) item.append(el('span', { className: 'gallery-badge', textContent: '編集中' }));
      item.classList.toggle('selected', selected.has(doc.id));
      return item;
    }));
    if (thumbCache.size > 300) thumbCache.clear();
  }

  function visibleDocs(): DiagramDoc[] {
    const all = ctx.gallery.list();
    return ext ? all.filter((d) => ext.filter(d)) : all;
  }

  function selectedDocs(): DiagramDoc[] {
    return ctx.gallery.list().filter((d) => selected.has(d.id));
  }

  async function exportSelected(): Promise<void> {
    const docs = selectedDocs();
    if (!docs.length) return;
    exportBtn.disabled = true;
    try {
      const names = exportNames(docs, ctx.settings);
      const files = [];
      for (let i = 0; i < docs.length; i++) files.push({ name: names[i], bytes: await docToPng(docs[i], ctx.settings, ctx.settings.outputSize) });
      const result = await saveMany(files, `megaminx_${formatDate(new Date())}.zip`);
      if (result === 'cancelled') return;
      // 書き出した図はアプリ内から削除する（A-73）。保存を確かめてから消せるよう、ボタンで選んでもらう
      const ids = docs.map((d) => d.id);
      ctx.toast(`${docs.length} 枚を保存しました`, { label: '一覧から削除', run: () => removeIds(ids) });
    } catch (e) {
      ctx.toast(`保存できませんでした：${(e as Error).message}`);
    } finally {
      refresh();
    }
  }

  function duplicateSelected(): void {
    const docs = selectedDocs();
    selected.clear();
    for (const d of docs) {
      const c = ctx.gallery.duplicate(d.id);
      if (c) selected.add(c.id);
    }
    ctx.toast(`${docs.length} 枚を複製しました`);
    refresh();
  }

  function deleteSelected(): void {
    const n = selected.size;
    if (!n || !confirm(`選んだ ${n} 枚を一覧から削除します。元に戻せません。よろしいですか？`)) return;
    removeIds([...selected]);
  }

  function removeIds(ids: string[]): void {
    const hadCurrent = ids.includes(ctx.currentId());
    ctx.gallery.remove(ids);
    ids.forEach((id) => selected.delete(id));
    if (hadCurrent) ctx.removedCurrent();
    ctx.toast(`${ids.length} 枚を一覧から削除しました`);
    refresh();
  }

  refresh();
  return { refresh };
}
