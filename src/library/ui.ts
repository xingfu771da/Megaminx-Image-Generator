/**
 * ライブラリの画面（Dev 試作版だけ）。
 * L1：複数の PNG・フォルダの読み込み（B-01）、タグ・文字での絞り込みと並べ替え（B-10）、作成画面で開く（B-15）。
 * L2：親の指定（B-11）、派生を作成（B-12）、樹形図（B-13）、不明な親（B-14）、メモの編集、変えた図の保存。
 * L3：整理して書き出し（タグごとのフォルダ B-20、名前の一括変更 B-21、目次 B-22、公開用 B-24）。
 * L4：共有フォルダ（PC の同期フォルダ）を直接読み書き（B-02）。
 * PC：左にタグ、中央に一覧（または樹形図）、右に選んだ図の詳細。スマホ：タグは横並び、詳細は画面いっぱいに重ねて表示。
 */
import { newId, type DiagramDoc } from '../core/document';
import { formatDate, uniqueFileNames } from '../core/fileName';
import type { ExtraTab, ExtraTabHost } from '../editor/shell';
import { docToPng, extractDoc, saveMany, svgToPng } from '../editor/exportPng';
import { makeZip } from '../core/zip';
import type { NamingRule } from '../core/fileName';
import { exportNames, renderDoc } from '../editor/docRender';
import { browserStorage } from '../editor/store';
import { el } from '../editor/ui';
import { docTags, filterOptions } from '../dev/tags';
import './library.css';
import { LIBRARY_ONLY_MARKER } from '.';
import { Library, UNTAGGED, entryName, queryLibrary, type LibEntry, type LibQuery } from './store';
import { EXPORT_FOLDER_PREFIX, ensurePermission, folderSupported, freePath, pickFolder, readFileAt, recallFolder, rememberFolder, scanPngs, writeFileAt, type DirHandle } from './folder';
import { overviewList, overviewTree, planExport, printPage } from './organize';
import { buildTree, descendants, parentsOf, relationLabel, relations, type Relations, type TreeNode } from './relations';

const fmt = (iso: string) => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

/** ファイルをダウンロードする（スマホでも ZIP はダウンロード。フォルダ分けを保つため） */
function download(bytes: Uint8Array, name: string, type: string): void {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function libraryTab(prefix: string) {
  return (host: ExtraTabHost): ExtraTab[] => [mountLibrary(host, new Library(browserStorage(), prefix), `${prefix}folder`)];
}

function mountLibrary(host: ExtraTabHost, lib: Library, folderDb: string): ExtraTab {
  const q: LibQuery = { tag: '', text: '', sort: 'name' };
  let view: 'list' | 'tree' = 'list';
  let selectedId: string | null = null;
  /** 親を選んでいる最中の図 */
  let pickingFor: string | null = null;
  const thumbs = new Map<string, string>();
  /** 共有フォルダ（L4）。ready＝読み書きの許可がある */
  let folder: DirHandle | null = null;
  let folderReady = false;
  const canFolder = folderSupported();

  // 読み込み・保存
  const fileInput = el('input', { type: 'file', accept: 'image/png', multiple: true, hidden: true, onchange: () => { void importFiles(fileInput); } });
  const folderInput = el('input', { type: 'file', multiple: true, hidden: true, onchange: () => { void importFiles(folderInput); } });
  folderInput.setAttribute('webkitdirectory', '');
  const filesBtn = el('button', { type: 'button', className: 'btn btn-primary', textContent: 'PNGを読み込む', onclick: () => fileInput.click() });
  const folderBtn = el('button', { type: 'button', className: 'btn lib-folder-btn', textContent: 'フォルダを読み込む', onclick: () => folderInput.click() });
  const saveBtn = el('button', { type: 'button', className: 'btn lib-save-btn', onclick: () => { void saveChanged(); } });
  const clearBtn = el('button', { type: 'button', className: 'btn btn-danger', textContent: '空にする', onclick: () => {
    if (!lib.size) return;
    const dirty = lib.dirtyEntries().length;
    const warn = dirty ? `\nまだ PNG に保存していない変更が ${dirty} 件あります。空にすると、その変更は失われます。` : '';
    if (!confirm(`ライブラリを空にします。読み込んだ PNG ファイルそのものは消えません。${warn}\nよろしいですか？`)) return;
    lib.clear();
    selectedId = null;
    refresh();
  } });
  // 共有フォルダ（L4）
  const connectBtn = el('button', { type: 'button', className: 'btn', textContent: '共有フォルダを開く', onclick: () => { void connect(); } });
  const reconnectBtn = el('button', { type: 'button', className: 'btn btn-primary', onclick: () => { void reconnect(); } });
  const rescanBtn = el('button', { type: 'button', className: 'btn', textContent: '共有フォルダから読み込み直す', onclick: () => { void scanFolder(); } });
  const disconnectBtn = el('button', { type: 'button', className: 'btn', textContent: 'つながりを外す', onclick: () => {
    folder = null; folderReady = false;
    void rememberFolder(folderDb, null);
    host.toast('共有フォルダとのつながりを外しました。読み込んだ図はライブラリに残ります');
    refresh();
  } });
  const folderNote = el('span', { className: 'card-note' });
  const folderRow = el('div', { className: 'lib-folder-row' }, folderNote, el('div', { className: 'button-row' }, connectBtn, reconnectBtn, rescanBtn, disconnectBtn));

  const organizeBtn = el('button', { type: 'button', className: 'btn', textContent: '整理して書き出し', onclick: () => { organize.hidden = !organize.hidden; refresh(); } });
  const title = el('h2', { className: 'view-title' });

  // 整理して書き出し（L3）
  const scopeShown = el('input', { type: 'radio', name: 'lib-scope', checked: true });
  const scopeAll = el('input', { type: 'radio', name: 'lib-scope' });
  const scopeShownLabel = el('span');
  const scopeAllLabel = el('span');
  const ruleSelect = el('select', {},
    el('option', { value: 'asIs', textContent: 'そのまま' }),
    el('option', { value: 'withView', textContent: 'ファイル名_視点' }),
    el('option', { value: 'withDate', textContent: '日付_ファイル名' }));
  ruleSelect.setAttribute('aria-label', '書き出すファイル名の付け方');
  const byTagCb = el('input', { type: 'checkbox', checked: true });
  const publicCb = el('input', { type: 'checkbox' });
  const detailsCb = el('input', { type: 'checkbox', checked: true });
  const zipBtn = el('button', { type: 'button', className: 'btn btn-primary', textContent: 'PNG をまとめて保存（ZIP）', onclick: () => { void exportZip(); } });
  const toFolderBtn = el('button', { type: 'button', className: 'btn', textContent: '共有フォルダの中に書き出す', onclick: () => { void exportZip(true); } });
  const overviewBtn = el('button', { type: 'button', className: 'btn', textContent: '目次を画像で保存', onclick: () => { void exportOverview(); } });
  const printBtn = el('button', { type: 'button', className: 'btn', textContent: '印刷用ページを開く', onclick: () => openPrint() });
  const organize = el('section', { className: 'card lib-organize', hidden: true },
    el('div', { className: 'card-head' }, el('h2', { textContent: '整理して書き出し' }),
      el('button', { type: 'button', className: 'btn', textContent: '閉じる', onclick: () => { organize.hidden = true; } })),
    el('div', { className: 'lib-org-row' }, el('span', { className: 'card-label', textContent: '対象' }),
      el('label', { className: 'check' }, scopeShown, scopeShownLabel), el('label', { className: 'check' }, scopeAll, scopeAllLabel)),
    el('label', { className: 'lib-org-row' }, el('span', { className: 'card-label', textContent: 'ファイル名' }), ruleSelect),
    el('label', { className: 'check' }, byTagCb, el('span', { textContent: 'タグごとのフォルダに分ける（タグが複数ある図は、すべてのタグのフォルダに入れます。タグのない図は「タグなし」）' })),
    el('label', { className: 'check' }, publicCb, el('span', { textContent: '公開用（タグ・親・メモを取り除く。図を直すのに必要な情報だけ残す）' })),
    el('div', { className: 'button-row' }, zipBtn, toFolderBtn),
    el('p', { className: 'card-note lib-to-folder-note', textContent: `「共有フォルダの中に書き出す」は、共有フォルダに「${EXPORT_FOLDER_PREFIX}日付」のフォルダを作って入れます（このフォルダは読み込みの対象外です）。` }),
    el('h3', { className: 'lib-org-sub', textContent: '目次（解法集の一覧）' }),
    el('p', { className: 'card-note', textContent: '今の表示（一覧なら絞り込み・並び順どおり、樹形図なら枝分かれのまま）で作ります。' }),
    el('label', { className: 'check' }, detailsCb, el('span', { textContent: 'タグとメモも載せる（仲間内向け。公開する目次では外してください）' })),
    el('div', { className: 'button-row' }, overviewBtn, printBtn),
  );
  const sourceNote = el('p', { className: 'card-note lib-source' });

  // 絞り込み・並べ替え・表示
  const search = el('input', { type: 'search', placeholder: 'ファイル名・メモ・タグで探す', oninput: () => { q.text = search.value; refresh(); } });
  search.setAttribute('aria-label', 'ライブラリを探す');
  const sortSelect = el('select', { onchange: () => { q.sort = sortSelect.value as LibQuery['sort']; refresh(); } },
    el('option', { value: 'name', textContent: 'ファイル名順' }),
    el('option', { value: 'updated', textContent: '更新日順' }),
    el('option', { value: 'created', textContent: '作成日順' }));
  sortSelect.setAttribute('aria-label', '並べ替え');
  const viewButtons = (['list', 'tree'] as const).map((v) => el('button', { type: 'button', textContent: v === 'list' ? '一覧' : '樹形図', onclick: () => { view = v; refresh(); } }));
  const viewSwitch = el('div', { className: 'segmented lib-view-switch', role: 'group' }, ...viewButtons);
  viewSwitch.setAttribute('aria-label', '表示');
  const tagList = el('div', { className: 'lib-tags' });
  const side = el('aside', { className: 'lib-side' }, el('span', { className: 'tag-filter-label', textContent: 'タグで絞り込み' }), tagList);

  const grid = el('div', { className: 'lib-grid' });
  const tree = el('div', { className: 'lib-tree' });
  const treeNote = el('p', { className: 'card-note' });
  const empty = el('p', { className: 'gallery-empty' });
  const detail = el('section', { className: 'lib-detail' });

  const node = el('div', { className: 'lib' },
    el('div', { className: 'view-head' }, title, el('div', { className: 'button-row' }, filesBtn, folderBtn, saveBtn, organizeBtn, clearBtn, fileInput, folderInput)),
    sourceNote,
    folderRow,
    organize,
    el('div', { className: 'lib-tools' }, search, sortSelect, viewSwitch),
    el('div', { className: 'lib-body' }, side, el('div', { className: 'lib-main' }, treeNote, grid, tree, empty), detail),
  );

  node.dataset.marker = LIBRARY_ONLY_MARKER;

  async function importFiles(input: HTMLInputElement): Promise<void> {
    // フォルダを読み込んだときは PNG 以外のファイルを黙って飛ばす（選んだファイルはすべて試す）
    const files = [...(input.files ?? [])].filter((f) => input !== folderInput || /\.png$/i.test(f.name) || f.type === 'image/png');
    input.value = '';
    if (!files.length) { host.toast('PNG ファイルが見つかりませんでした'); return; }
    const items: LibEntry[] = [];
    let skipped = 0;
    for (const f of files) {
      try {
        items.push({ doc: extractDoc(new Uint8Array(await f.arrayBuffer())), source: (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name });
      } catch {
        skipped++;
      }
    }
    const r = lib.add(items);
    thumbs.clear();
    refresh();
    const parts = [`${r.added} 件を追加`];
    if (r.updated) parts.push(`${r.updated} 件を新しい版に更新`);
    if (r.unchanged) parts.push(`${r.unchanged} 件は読み込み済み`);
    if (skipped) parts.push(`${skipped} 件は編集データがないため読み込めませんでした`);
    host.toast(r.saved ? parts.join('・') : `${parts.join('・')}。端末の保存領域がいっぱいで、次に開いたときには残りません`);
  }

  /** 変えた図を PNG に保存する。共有フォルダにつながっていれば直接上書き、なければダウンロード（3-A） */
  async function saveChanged(): Promise<void> {
    const entries = lib.dirtyEntries();
    if (!entries.length) return;
    if (folder && await folderUsable()) { await saveToFolder(entries); return; }
    saveBtn.disabled = true;
    try {
      // 読み込んだ図は元のファイル名のまま（置き換えやすいように）、新しい図はファイル名のルールで付ける
      const fresh = entries.filter((e) => !e.source);
      const freshNames = exportNames(fresh.map((e) => e.doc), host.settings).map((n) => n.replace(/\.png$/i, ''));
      const bases = entries.map((e) => (e.source ? e.source.replace(/\.png$/i, '') : freshNames[fresh.indexOf(e)]));
      const names = uniqueFileNames(bases);
      const files = [];
      for (let i = 0; i < entries.length; i++) {
        files.push({ name: entries.length === 1 ? names[i].split('/').pop()! : names[i], bytes: await docToPng(entries[i].doc, host.settings, host.settings.outputSize) });
      }
      const result = await saveMany(files, `megaminx_changed_${formatDate(new Date())}.zip`);
      if (result === 'cancelled') return;
      lib.markSaved(entries.map((e) => e.doc.id));
      host.toast(`${entries.length} 件を保存しました。共有フォルダの同じ名前のファイルと置き換えてください`);
    } catch (e) {
      host.toast(`保存できませんでした：${(e as Error).message}`);
    } finally {
      saveBtn.disabled = false;
      refresh();
    }
  }

  /** 書き出しの対象：表示中の図（一覧の絞り込みどおり）か、すべて */
  function targets(): LibEntry[] {
    const all = lib.list();
    return scopeAll.checked || view === 'tree' ? queryLibrary(all, { tag: '', text: '', sort: q.sort }) : queryLibrary(all, q);
  }

  async function exportZip(intoFolder = false): Promise<void> {
    const list = targets();
    if (!list.length) return;
    if (intoFolder && !(await folderUsable())) return;
    zipBtn.disabled = toFolderBtn.disabled = true;
    try {
      const plan = planExport(list, { rule: ruleSelect.value as NamingRule, byTag: byTagCb.checked, public: publicCb.checked });
      const files = [];
      const cache = new Map<DiagramDoc, Uint8Array>();
      for (const f of plan) {
        let bytes = cache.get(f.doc);
        if (!bytes) { bytes = await docToPng(f.doc, host.settings, host.settings.outputSize); cache.set(f.doc, bytes); }
        files.push({ name: f.path, data: bytes });
      }
      const kind = publicCb.checked ? 'public' : byTagCb.checked ? 'by-tag' : 'all';
      if (intoFolder && folder) {
        const now = new Date();
        const sub = `${EXPORT_FOLDER_PREFIX}${formatDate(now)}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;
        for (const f of files) await writeFileAt(folder, `${sub}/${f.name}`, f.data);
        host.toast(`共有フォルダの「${sub}」に ${files.length} 個の PNG を書き出しました`);
      } else {
        download(makeZip(files), `megaminx_${kind}_${formatDate(new Date())}.zip`, 'application/zip');
        host.toast(`${list.length} 枚の図を ${files.length} 個の PNG にして ZIP で保存しました`);
      }
    } catch (e) {
      host.toast(`保存できませんでした：${(e as Error).message}`);
    } finally {
      zipBtn.disabled = toFolderBtn.disabled = false;
    }
  }

  const overviewOpts = () => ({ title: `メガミンクス解法集（${formatDate(new Date())}）`, details: detailsCb.checked, settings: host.settings });

  async function exportOverview(): Promise<void> {
    const all = lib.list();
    if (!all.length) return;
    overviewBtn.disabled = true;
    try {
      const pages = view === 'tree'
        ? overviewTree(buildTree(all.map((e) => e.doc), nameOrder), (id) => lib.get(id)!, overviewOpts())
        : overviewList(targets(), overviewOpts());
      const pngs = [];
      for (const pg of pages) pngs.push(await svgToPng(pg.svg, pg.width, pg.height));
      const base = `megaminx_index_${view === 'tree' ? 'tree' : 'list'}_${formatDate(new Date())}`;
      if (pngs.length === 1) download(pngs[0], `${base}.png`, 'image/png');
      else download(makeZip(pngs.map((b, i) => ({ name: `${base}_${i + 1}.png`, data: b }))), `${base}.zip`, 'application/zip');
      host.toast(pngs.length === 1 ? '目次を画像で保存しました' : `目次を ${pngs.length} ページの画像にして ZIP で保存しました`);
    } catch (e) {
      host.toast(`保存できませんでした：${(e as Error).message}`);
    } finally {
      overviewBtn.disabled = false;
    }
  }

  function openPrint(): void {
    const list = view === 'tree' ? queryLibrary(lib.list(), { tag: '', text: '', sort: 'name' }) : targets();
    const w = window.open('', '_blank');
    if (!w) { host.toast('新しいタブを開けませんでした。ポップアップを許可してください'); return; }
    w.document.write(printPage(list, overviewOpts()));
    w.document.close();
  }

  const nameOrder = (a: string, b: string) => entryName(lib.get(a)!).localeCompare(entryName(lib.get(b)!), 'ja', { numeric: true });

  /** 共有フォルダに直接保存する。ほかの人が先に新しい版を保存していたら、上書きするか確かめる（B-30） */
  async function saveToFolder(entries: LibEntry[]): Promise<void> {
    const root = folder!;
    saveBtn.disabled = true;
    try {
      const conflicts: LibEntry[] = [];
      const ok: LibEntry[] = [];
      for (const e of entries) {
        if (!e.inFolder || !e.source) { ok.push(e); continue; }
        const bytes = await readFileAt(root, e.source);
        let newer = false;
        if (bytes) { try { newer = !!e.base && extractDoc(bytes).updatedAt > e.base; } catch { /* 読めないファイルは上書きしてよい */ } }
        (newer ? conflicts : ok).push(e);
      }
      if (conflicts.length && confirm(`次の ${conflicts.length} 件は、ほかの人が共有フォルダに新しい版を保存しています。\n${conflicts.map(entryName).join('、')}\n上書きしますか？（「キャンセル」ならこの図は保存せず、あとで読み込み直して確かめられます）`)) {
        ok.push(...conflicts.splice(0));
      }
      const fresh = ok.filter((e) => !e.inFolder || !e.source);
      const freshNames = exportNames(fresh.map((e) => e.doc), host.settings);
      const where = new Map<string, string>();
      for (const e of ok) {
        const path = e.inFolder && e.source ? e.source : await freePath(root, freshNames[fresh.indexOf(e)]);
        await writeFileAt(root, path, await docToPng(e.doc, host.settings, host.settings.outputSize));
        where.set(e.doc.id, path);
      }
      lib.markSaved(where.keys(), where);
      host.toast(`共有フォルダに ${ok.length} 件を保存しました${conflicts.length ? `（${conflicts.length} 件は保存していません）` : ''}`);
    } catch (e) {
      host.toast(`共有フォルダに保存できませんでした：${(e as Error).message}`);
    } finally {
      saveBtn.disabled = false;
      refresh();
    }
  }

  /** 共有フォルダを開く（初めて、または別のフォルダに変える） */
  async function connect(): Promise<void> {
    try {
      folder = await pickFolder();
    } catch (e) {
      if ((e as Error).name !== 'AbortError') host.toast(`共有フォルダを開けませんでした：${(e as Error).message}`);
      return;
    }
    folderReady = await ensurePermission(folder, true);
    await rememberFolder(folderDb, folder);
    if (folderReady) await scanFolder(); else refresh();
  }

  async function reconnect(): Promise<void> {
    if (!folder) return;
    folderReady = await ensurePermission(folder, true);
    if (folderReady) await scanFolder(); else { host.toast('共有フォルダを読み書きする許可がありません'); refresh(); }
  }

  async function folderUsable(): Promise<boolean> {
    if (!folder) return false;
    if (!folderReady) folderReady = await ensurePermission(folder, true);
    if (!folderReady) host.toast('共有フォルダを読み書きする許可がありません。「開き直す」を押してください');
    return folderReady;
  }

  /** 共有フォルダの PNG をすべて読み込む（下のフォルダも） */
  async function scanFolder(): Promise<void> {
    if (!(await folderUsable())) return;
    rescanBtn.disabled = true;
    try {
      const found = await scanPngs(folder!);
      const items: LibEntry[] = [];
      let skipped = 0;
      for (const f of found) {
        try { items.push({ doc: extractDoc(new Uint8Array(await f.file.arrayBuffer())), source: f.path, inFolder: true }); } catch { skipped++; }
      }
      const r = lib.add(items);
      thumbs.clear();
      const parts = [`共有フォルダの PNG ${found.length} 件を読み込み`, `${r.added} 件を追加`];
      if (r.updated) parts.push(`${r.updated} 件を新しい版に更新`);
      if (skipped) parts.push(`${skipped} 件は編集データがないため読み込めませんでした`);
      host.toast(parts.join('・'));
    } catch (e) {
      host.toast(`共有フォルダを読み込めませんでした：${(e as Error).message}`);
    } finally {
      rescanBtn.disabled = false;
      refresh();
    }
  }

  function changeDoc(doc: DiagramDoc, patch: Partial<DiagramDoc>): void {
    const next: DiagramDoc = { ...doc, ...patch, updatedAt: new Date().toISOString() };
    for (const [k, v] of Object.entries(patch)) if (v === undefined) delete (next as Record<string, unknown>)[k];
    if (!lib.update(next)) host.toast('端末の保存領域がいっぱいで、変更を保管できませんでした');
  }

  /** 派生を作成（B-12）：選んだ図を複製して作成画面で開き、親を自動で設定する（Q4：1-A） */
  function derive(e: LibEntry): void {
    const now = new Date().toISOString();
    const { memo: _m, fileName: _f, ...rest } = e.doc;
    const child: DiagramDoc = { ...rest, id: newId(), parents: [e.doc.id], createdAt: now, updatedAt: now };
    lib.update(child);
    selectedId = child.id;
    refresh();
    host.openInEditor(child);
    host.toast(`「${entryName(e)}」の派生を作りました（親は自動で設定済み）。ファイル名を付けて仕上げてください`);
  }

  function thumb(doc: DiagramDoc, size: number): string {
    const key = `${doc.id}|${doc.updatedAt}|${size}|${JSON.stringify(host.settings)}`;
    let svg = thumbs.get(key);
    if (!svg) { svg = renderDoc(doc, host.settings, size).svg; thumbs.set(key, svg); }
    return svg;
  }

  const tagChip = (value: string, label: string, count: number, depth = 0) => {
    const b = el('button', { type: 'button', className: 'filter-chip lib-tag', onclick: () => { q.tag = value; refresh(); } });
    b.append(el('span', { textContent: depth ? `${'　'.repeat(depth - 1)}└ ${label.split('/').pop()}` : label }), el('span', { className: 'filter-count', textContent: String(count) }));
    b.setAttribute('aria-pressed', String(q.tag === value));
    if (depth) b.title = label;
    return b;
  };

  const tagSpans = (doc: DiagramDoc) => docTags(doc).map((t) => el('span', { className: 'gallery-tag', textContent: t }));

  const marksRow = (labels: string[], dirty?: boolean) => (labels.length || dirty
    ? [el('div', { className: 'lib-rel' }, ...labels.map((m) => el('span', { textContent: m })), ...(dirty ? [el('span', { className: 'lib-dirty', textContent: '未保存' })] : []))]
    : []);

  function refresh(): void {
    const all = lib.list();
    const docs = all.map((e) => e.doc);
    const rel = relations(docs);
    const opts = filterOptions(docs);
    const untagged = docs.filter((d) => docTags(d).length === 0).length;
    if (q.tag && q.tag !== UNTAGGED && !opts.some((o) => o.tag === q.tag)) q.tag = '';
    if (q.tag === UNTAGGED && !untagged) q.tag = '';
    tagList.replaceChildren(
      tagChip('', 'すべて', all.length),
      ...opts.map((o) => tagChip(o.tag, o.tag, o.count, o.depth)),
      ...(untagged && untagged < all.length ? [tagChip(UNTAGGED, 'タグなし', untagged)] : []),
    );
    side.hidden = opts.length === 0 || view === 'tree';
    viewButtons.forEach((b, i) => b.setAttribute('aria-pressed', String((i === 0 ? 'list' : 'tree') === view)));
    search.hidden = sortSelect.hidden = view === 'tree';
    node.classList.toggle('tree-mode', view === 'tree');

    const dirty = lib.dirtyEntries().length;
    saveBtn.hidden = dirty === 0;
    saveBtn.textContent = folder && folderReady ? `変更した図を共有フォルダに保存（${dirty}）` : `変更した図を保存（${dirty}）`;
    folderRow.hidden = !canFolder;
    folderBtn.hidden = canFolder;
    connectBtn.hidden = !!folder;
    reconnectBtn.hidden = !folder || folderReady;
    reconnectBtn.textContent = `共有フォルダ「${folder?.name ?? ''}」を開き直す`;
    rescanBtn.hidden = disconnectBtn.hidden = !folder || !folderReady;
    folderNote.textContent = folder
      ? folderReady ? `共有フォルダ「${folder.name}」につながっています。変えた図はこのフォルダに直接保存されます。` : `共有フォルダ「${folder.name}」を前に開きました。「開き直す」を押すと、最新の PNG を読み込み直して続けられます。`
      : 'PC（Chrome・Edge）では、Google ドライブなどの同期フォルダを開いて、直接読み書きできます。';
    toFolderBtn.hidden = !folder || !folderReady;
    (organize.querySelector('.lib-to-folder-note') as HTMLElement).hidden = toFolderBtn.hidden;
    clearBtn.hidden = all.length === 0;
    sourceNote.textContent = all.length
      ? `PNG ${all.length} 件・最終読み込み ${lib.loadedAt ? fmt(lib.loadedAt) : '—'}。同じ図をもう一度読み込むと、更新日時が新しいほうに置き換わります。${dirty ? `まだ PNG に保存していない変更が ${dirty} 件あります。` : ''}`
      : '';

    const shown = queryLibrary(all, q);
    organizeBtn.hidden = all.length === 0;
    organizeBtn.setAttribute('aria-pressed', String(!organize.hidden));
    scopeShownLabel.textContent = view === 'tree' ? '表示中の図（樹形図ではすべて）' : `表示中の図（${shown.length}）`;
    scopeAllLabel.textContent = `すべて（${all.length}）`;
    if (!all.length) organize.hidden = true;
    title.textContent = view === 'list' && shown.length !== all.length ? `ライブラリ（${shown.length}／${all.length}）` : `ライブラリ（${all.length}）`;
    empty.hidden = (view === 'list' ? shown.length : all.length) > 0;
    empty.textContent = all.length
      ? '条件に合う図がありません。'
      : '仲間と共有している PNG をまとめて読み込むと、ここに一覧が出ます。PC ではフォルダごと読み込めます。読み込んだ図は、この端末のブラウザ内に保管されます。';
    grid.hidden = view !== 'list';
    tree.hidden = treeNote.hidden = view !== 'tree' || all.length === 0;

    if (view === 'list') {
      grid.replaceChildren(...shown.map((e) => {
        const card = el('button', { type: 'button', className: 'lib-card', onclick: () => select(e.doc.id) });
        const img = el('div', { className: 'lib-thumb' });
        img.innerHTML = thumb(e.doc, 300);
        const label = relationLabel(e.doc, rel);
        const tags = tagSpans(e.doc);
        card.append(img, el('div', { className: 'gallery-name', textContent: entryName(e) }),
          ...marksRow(label ? [label] : [], e.dirty),
          ...(tags.length ? [el('div', { className: 'gallery-tags' }, ...tags)] : []));
        card.setAttribute('aria-pressed', String(e.doc.id === selectedId));
        card.setAttribute('aria-label', `${entryName(e)} の詳細`);
        return card;
      }));
    } else {
      const order = nameOrder;
      treeNote.textContent = '元の図から派生へ枝分かれして表示します。親が 2 つ以上ある図は、それぞれの親の下に出ます。';
      tree.replaceChildren(el('ul', { className: 'lib-tree-list' }, ...buildTree(docs, order).map(treeItem)));
    }
    drawDetail(rel);
  }

  function treeItem(n: TreeNode): HTMLElement {
    const e = lib.get(n.id)!;
    const row = el('button', { type: 'button', className: 'lib-tree-row', onclick: () => select(n.id) });
    const img = el('div', { className: 'lib-tree-thumb' });
    img.innerHTML = thumb(e.doc, 160);
    const marks: string[] = [];
    if (n.otherParents) marks.push('ほかにも親あり');
    if (n.unknownParent) marks.push('不明な親あり');
    row.append(img, el('div', { className: 'lib-tree-text' },
      el('div', { className: 'gallery-name', textContent: entryName(e) }),
      ...marksRow(marks, e.dirty),
      el('div', { className: 'gallery-tags' }, ...tagSpans(e.doc))));
    row.setAttribute('aria-pressed', String(n.id === selectedId));
    row.dataset.node = n.id;
    row.setAttribute('aria-label', `${entryName(e)} の詳細`);
    return el('li', {}, row, ...(n.children.length ? [el('ul', {}, ...n.children.map(treeItem))] : []));
  }

  function select(id: string): void {
    selectedId = id;
    pickingFor = null;
    refresh();
  }

  function nameLink(id: string): HTMLElement {
    const e = lib.get(id);
    if (!e) return el('span', { className: 'lib-unknown', textContent: `不明な親（${id.slice(0, 4)}…。この図の PNG を読み込むと表示されます）` });
    return el('button', { type: 'button', className: 'lib-link', textContent: entryName(e), onclick: () => select(id) });
  }

  function drawDetail(rel: Relations): void {
    const e = selectedId ? lib.get(selectedId) : undefined;
    node.classList.toggle('has-detail', !!e);
    if (!e) {
      detail.replaceChildren(el('p', { className: 'card-note', textContent: '図を選ぶと、ここに詳しい内容が出ます。' }));
      return;
    }
    if (pickingFor === e.doc.id) { drawPicker(e, rel); return; }
    const img = el('div', { className: 'lib-detail-img' });
    img.innerHTML = thumb(e.doc, 600);
    const parents = parentsOf(e.doc);
    const kids = rel.children.get(e.doc.id) ?? [];
    const memo = el('textarea', { rows: 3, value: typeof e.doc.memo === 'string' ? e.doc.memo : '', placeholder: 'メモ（画像には表示されない）', onchange: () => {
      const v = memo.value.trim();
      changeDoc(e.doc, { memo: v || undefined });
      refresh();
      host.toast('メモを変えました。「変更した図を保存」で PNG に保存してください');
    } });
    memo.setAttribute('aria-label', 'メモ');
    const close = el('button', { type: 'button', className: 'btn lib-close', textContent: '← 戻る', onclick: () => { selectedId = null; refresh(); } });
    detail.replaceChildren(
      close,
      img,
      el('h3', { className: 'lib-detail-name', textContent: entryName(e) }),
      el('p', { className: 'card-note', textContent: `${e.source || '（ライブラリで作った図）'}・更新 ${fmt(e.doc.updatedAt)}${e.dirty ? '・未保存の変更あり' : ''}` }),
      el('div', { className: 'gallery-tags' }, ...(docTags(e.doc).length ? tagSpans(e.doc) : [el('span', { className: 'card-note', textContent: 'タグなし' })])),
      el('dl', { className: 'lib-rels' },
        el('dt', { textContent: '親' }), el('dd', {}, ...(parents.length ? parents.map(nameLink) : [el('span', { className: 'card-note', textContent: 'なし（元の図）' })])),
        el('dt', { textContent: '派生' }), el('dd', {}, ...(kids.length ? kids.map(nameLink) : [el('span', { className: 'card-note', textContent: 'なし' })]))),
      el('label', { className: 'lib-memo' }, el('span', { className: 'card-label', textContent: 'メモ（画像には表示されない）' }), memo),
      el('div', { className: 'button-row' },
        el('button', { type: 'button', className: 'btn btn-primary', textContent: '作成画面で開く', onclick: () => host.openInEditor(e.doc) }),
        el('button', { type: 'button', className: 'btn', textContent: '派生を作成', onclick: () => derive(e) }),
        el('button', { type: 'button', className: 'btn', textContent: '親を指定', onclick: () => { pickingFor = e.doc.id; refresh(); } }),
        el('button', { type: 'button', className: 'btn', textContent: '樹形図で見る', onclick: () => {
          view = 'tree';
          refresh();
          tree.querySelector<HTMLElement>(`[data-node="${CSS.escape(e.doc.id)}"]`)?.scrollIntoView({ block: 'center' });
        } })),
      el('p', { className: 'card-note', textContent: '作成画面で直した図や、メモ・親を変えた図には「未保存」の印が付きます。「変更した図を保存」で PNG にして、共有フォルダの同じ名前のファイルと置き換えてください。' }),
    );
  }

  /** 親を選ぶ（B-11）。自分自身と子孫は選べない（循環を防ぐ） */
  function drawPicker(e: LibEntry, rel: Relations): void {
    const blocked = descendants(e.doc.id, rel).add(e.doc.id);
    const chosen = new Set(parentsOf(e.doc));
    const unknown = [...chosen].filter((p) => !lib.get(p));
    const filter = el('input', { type: 'search', placeholder: '親にする図を探す', oninput: () => drawList() });
    filter.setAttribute('aria-label', '親にする図を探す');
    const list = el('div', { className: 'lib-pick-list' });
    const drawList = () => {
      const cands = queryLibrary(lib.list().filter((c) => !blocked.has(c.doc.id)), { tag: '', text: filter.value, sort: 'name' });
      list.replaceChildren(
        ...unknown.map((p) => {
          const cb = el('input', { type: 'checkbox', checked: chosen.has(p), onchange: () => { if (cb.checked) chosen.add(p); else chosen.delete(p); } });
          return el('label', { className: 'lib-pick' }, cb, el('span', { className: 'lib-unknown', textContent: `不明な親（${p.slice(0, 4)}…）` }));
        }),
        ...cands.map((c) => {
          const cb = el('input', { type: 'checkbox', checked: chosen.has(c.doc.id), onchange: () => { if (cb.checked) chosen.add(c.doc.id); else chosen.delete(c.doc.id); } });
          cb.setAttribute('aria-label', `${entryName(c)} を親にする`);
          const img = el('div', { className: 'lib-pick-thumb' });
          img.innerHTML = thumb(c.doc, 120);
          return el('label', { className: 'lib-pick' }, cb, img, el('span', { textContent: entryName(c) }));
        }),
      );
    };
    drawList();
    detail.replaceChildren(
      el('h3', { className: 'lib-detail-name', textContent: `「${entryName(e)}」の親を選ぶ` }),
      el('p', { className: 'card-note', textContent: '親（派生元）は複数選べます。チェックを外すと解除です。この図の派生（子や孫）は選べません。' }),
      filter,
      list,
      el('div', { className: 'button-row lib-pick-actions' },
        el('button', { type: 'button', className: 'btn btn-primary', textContent: '決定', onclick: () => {
          const before = parentsOf(e.doc);
          const after = [...before.filter((p) => chosen.has(p)), ...[...chosen].filter((p) => !before.includes(p))];
          pickingFor = null;
          if (after.join() !== before.join()) {
            changeDoc(e.doc, { parents: after.length ? after : undefined });
            host.toast('親を変えました。「変更した図を保存」で PNG に保存してください');
          }
          refresh();
        } }),
        el('button', { type: 'button', className: 'btn', textContent: 'やめる', onclick: () => { pickingFor = null; refresh(); } })),
    );
  }

  refresh();
  // 前に開いた共有フォルダは、ライブラリを初めて開いたときに思い出す。
  // 読み込み直すのはボタンを押したときだけ（アプリを開いたときに勝手にフォルダを読まない）
  let recalled = false;
  const recall = () => {
    if (recalled || !canFolder) return;
    recalled = true;
    void recallFolder(folderDb).then((h) => {
      if (!h || folder) return;
      folder = h;
      folderReady = false;
      refresh();
    });
  };
  return {
    id: 'library',
    label: 'ライブラリ',
    icon: '❖',
    node,
    onShow: () => { refresh(); recall(); },
    // 作成画面で直した図がライブラリにあれば、ライブラリも新しくして「未保存」にする
    onDocChange: (doc) => { if (lib.get(doc.id)) lib.update(doc); },
  };
}
