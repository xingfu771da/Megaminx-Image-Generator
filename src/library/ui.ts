/**
 * ライブラリの画面（Dev 試作版だけ）。
 * L1：複数の PNG・フォルダの読み込み（B-01）、タグ・文字での絞り込みと並べ替え（B-10）、作成画面で開く（B-15）。
 * PC：左にタグ、中央に一覧、右に選んだ図の詳細。スマホ：タグは横並び、詳細は画面いっぱいに重ねて表示。
 */
import type { DiagramDoc } from '../core/document';
import type { ExtraTab, ExtraTabHost } from '../editor/shell';
import { extractDoc } from '../editor/exportPng';
import { renderDoc } from '../editor/docRender';
import { browserStorage } from '../editor/store';
import { el } from '../editor/ui';
import { docTags, filterOptions } from '../dev/tags';
import './library.css';
import { Library, UNTAGGED, entryName, queryLibrary, type LibEntry, type LibQuery } from './store';

const fmt = (iso: string) => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

export function libraryTab(prefix: string) {
  return (host: ExtraTabHost): ExtraTab[] => [mountLibrary(host, new Library(browserStorage(), prefix))];
}

function mountLibrary(host: ExtraTabHost, lib: Library): ExtraTab {
  const q: LibQuery = { tag: '', text: '', sort: 'name' };
  let selectedId: string | null = null;
  const thumbs = new Map<string, string>();

  // 読み込み
  const fileInput = el('input', { type: 'file', accept: 'image/png', multiple: true, hidden: true, onchange: () => { void importFiles(fileInput); } });
  const folderInput = el('input', { type: 'file', multiple: true, hidden: true, onchange: () => { void importFiles(folderInput); } });
  folderInput.setAttribute('webkitdirectory', '');
  const filesBtn = el('button', { type: 'button', className: 'btn btn-primary', textContent: 'PNGを読み込む', onclick: () => fileInput.click() });
  const folderBtn = el('button', { type: 'button', className: 'btn lib-folder-btn', textContent: 'フォルダを読み込む', onclick: () => folderInput.click() });
  const clearBtn = el('button', { type: 'button', className: 'btn btn-danger', textContent: '空にする', onclick: () => {
    if (!lib.size || !confirm('ライブラリを空にします。読み込んだ PNG ファイルそのものは消えません。よろしいですか？')) return;
    lib.clear();
    selectedId = null;
    refresh();
  } });
  const title = el('h2', { className: 'view-title' });
  const sourceNote = el('p', { className: 'card-note lib-source' });

  // 絞り込み・並べ替え
  const search = el('input', { type: 'search', placeholder: 'ファイル名・メモ・タグで探す', oninput: () => { q.text = search.value; refresh(); } });
  search.setAttribute('aria-label', 'ライブラリを探す');
  const sortSelect = el('select', { onchange: () => { q.sort = sortSelect.value as LibQuery['sort']; refresh(); } },
    el('option', { value: 'name', textContent: 'ファイル名順' }),
    el('option', { value: 'updated', textContent: '更新日順' }),
    el('option', { value: 'created', textContent: '作成日順' }));
  sortSelect.setAttribute('aria-label', '並べ替え');
  const tagList = el('div', { className: 'lib-tags' });
  const side = el('aside', { className: 'lib-side' }, el('span', { className: 'tag-filter-label', textContent: 'タグで絞り込み' }), tagList);

  const grid = el('div', { className: 'lib-grid' });
  const empty = el('p', { className: 'gallery-empty' });

  // 詳細
  const detail = el('section', { className: 'lib-detail' });

  const node = el('div', { className: 'lib' },
    el('div', { className: 'view-head' }, title, el('div', { className: 'button-row' }, filesBtn, folderBtn, clearBtn, fileInput, folderInput)),
    sourceNote,
    el('div', { className: 'lib-tools' }, search, sortSelect),
    el('div', { className: 'lib-body' }, side, el('div', { className: 'lib-main' }, grid, empty), detail),
  );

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

  function refresh(): void {
    const all = lib.list();
    const docs = all.map((e) => e.doc);
    const opts = filterOptions(docs);
    const untagged = docs.filter((d) => docTags(d).length === 0).length;
    if (q.tag && q.tag !== UNTAGGED && !opts.some((o) => o.tag === q.tag)) q.tag = '';
    if (q.tag === UNTAGGED && !untagged) q.tag = '';
    tagList.replaceChildren(
      tagChip('', 'すべて', all.length),
      ...opts.map((o) => tagChip(o.tag, o.tag, o.count, o.depth)),
      ...(untagged && untagged < all.length ? [tagChip(UNTAGGED, 'タグなし', untagged)] : []),
    );
    side.hidden = opts.length === 0;

    const shown = queryLibrary(all, q);
    title.textContent = shown.length === all.length ? `ライブラリ（${all.length}）` : `ライブラリ（${shown.length}／${all.length}）`;
    sourceNote.textContent = all.length
      ? `PNG ${all.length} 件・最終読み込み ${lib.loadedAt ? fmt(lib.loadedAt) : '—'}。同じ図をもう一度読み込むと、更新日時が新しいほうに置き換わります。`
      : '';
    clearBtn.hidden = all.length === 0;
    empty.hidden = shown.length > 0;
    empty.textContent = all.length
      ? '条件に合う図がありません。'
      : '仲間と共有している PNG をまとめて読み込むと、ここに一覧が出ます。PC ではフォルダごと読み込めます。読み込んだ図は、この端末のブラウザ内に保管されます。';
    grid.replaceChildren(...shown.map((e) => {
      const card = el('button', { type: 'button', className: 'lib-card', onclick: () => { selectedId = e.doc.id; refresh(); } });
      const img = el('div', { className: 'lib-thumb' });
      img.innerHTML = thumb(e.doc, 300);
      const tags = docTags(e.doc);
      card.append(img, el('div', { className: 'gallery-name', textContent: entryName(e) }),
        ...(tags.length ? [el('div', { className: 'gallery-tags' }, ...tags.map((t) => el('span', { className: 'gallery-tag', textContent: t })))] : []));
      card.setAttribute('aria-pressed', String(e.doc.id === selectedId));
      card.setAttribute('aria-label', `${entryName(e)} の詳細`);
      return card;
    }));
    drawDetail();
  }

  function drawDetail(): void {
    const e = selectedId ? lib.get(selectedId) : undefined;
    node.classList.toggle('has-detail', !!e);
    if (!e) {
      detail.replaceChildren(el('p', { className: 'card-note', textContent: '図を選ぶと、ここに詳しい内容が出ます。' }));
      return;
    }
    const img = el('div', { className: 'lib-detail-img' });
    img.innerHTML = thumb(e.doc, 600);
    const tags = docTags(e.doc);
    const memo = typeof e.doc.memo === 'string' && e.doc.memo.trim() ? e.doc.memo : '';
    const close = el('button', { type: 'button', className: 'btn lib-close', textContent: '← 一覧に戻る', onclick: () => { selectedId = null; refresh(); } });
    detail.replaceChildren(
      close,
      img,
      el('h3', { className: 'lib-detail-name', textContent: entryName(e) }),
      el('p', { className: 'card-note', textContent: `${e.source}・更新 ${fmt(e.doc.updatedAt)}` }),
      el('div', { className: 'gallery-tags' }, ...(tags.length ? tags.map((t) => el('span', { className: 'gallery-tag', textContent: t })) : [el('span', { className: 'card-note', textContent: 'タグなし' })])),
      el('div', { className: 'lib-memo' }, el('span', { className: 'card-label', textContent: 'メモ（画像には表示されない）' }), el('p', { textContent: memo || 'メモはありません' })),
      el('div', { className: 'button-row' },
        el('button', { type: 'button', className: 'btn btn-primary', textContent: '作成画面で開く', onclick: () => host.openInEditor(e.doc) })),
      el('p', { className: 'card-note', textContent: '作成画面で直した図は「一覧」に入ります。共有フォルダの PNG を新しくするには、PNG で保存し直してください。' }),
    );
  }

  refresh();
  return { id: 'library', label: 'ライブラリ', icon: '❖', node, onShow: refresh };
}
