/**
 * タグの画面部品（Dev 版だけ）：作成画面のタグ欄と、一覧の「タグで絞り込み」。
 */
import type { DiagramDoc } from '../core/document';
import type { EditorExtHost, EditorExtension } from '../editor/editor';
import type { GalleryExtHost, GalleryExtension } from '../editor/gallery';
import { el } from '../editor/ui';
import { addTag, docTags, filterOptions, matchesTag, removeTag, usedTags } from './tags';

const SUGGEST_LIMIT = 12;

/** 作成画面のタグ欄（T-01〜T-03） */
export function tagEditor(host: EditorExtHost, allDocs: () => DiagramDoc[]): EditorExtension {
  let tags: string[] = [];
  let currentId = '';

  const chips = el('div', { className: 'tag-list' });
  const listId = 'tag-suggestions';
  const datalist = el('datalist', { id: listId });
  const input = el('input', { type: 'text', placeholder: '例：S2L/ペア分離', enterKeyHint: 'done' });
  input.setAttribute('list', listId);
  input.setAttribute('aria-label', '追加するタグ');
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !ev.isComposing) { ev.preventDefault(); add(input.value); }
  });
  const addBtn = el('button', { type: 'button', className: 'btn', textContent: '追加', onclick: () => add(input.value) });
  const suggestLabel = el('span', { className: 'card-label', textContent: 'よく使うタグ' });
  const suggest = el('div', { className: 'tag-list' });
  const suggestRow = el('div', { className: 'tag-suggest' }, suggestLabel, suggest);

  const node = el('section', { className: 'card tag-card' },
    el('div', { className: 'card-head' }, el('h2', { textContent: 'タグ' }), el('span', { className: 'card-note', textContent: 'Dev 版だけ' })),
    chips,
    el('div', { className: 'tag-input-row' }, input, addBtn, datalist),
    suggestRow,
    el('p', { className: 'card-note', textContent: '「/」で区切ると階層になります（例：S2L/ペア分離）。タグは保存した PNG の中にも入ります。' }),
  );

  function add(raw: string): void {
    const next = addTag(tags, raw);
    input.value = '';
    if (next === tags) return;
    set(next);
  }

  function set(next: string[]): void {
    tags = next;
    host.set('tags', tags.length ? tags : undefined);
    draw();
  }

  function draw(): void {
    chips.replaceChildren(...(tags.length ? tags.map((t) => {
      const x = el('button', { type: 'button', className: 'tag-remove', textContent: '×', onclick: () => set(removeTag(tags, t)) });
      x.setAttribute('aria-label', `タグ「${t}」を外す`);
      return el('span', { className: 'tag-chip' }, el('span', { textContent: t }), x);
    }) : [el('span', { className: 'card-note', textContent: 'タグはまだありません' })]));
    // 候補：ほかの図で使ったタグ（この図に付いていないもの）
    const used = usedTags(allDocs().filter((d) => d.id !== currentId)).filter((t) => !tags.includes(t));
    datalist.replaceChildren(...used.map((t) => el('option', { value: t })));
    const top = used.slice(0, SUGGEST_LIMIT);
    suggestRow.hidden = top.length === 0;
    suggest.replaceChildren(...top.map((t) => el('button', { type: 'button', className: 'tag-chip tag-chip-add', textContent: `＋ ${t}`, onclick: () => add(t) })));
  }

  return {
    node,
    load(doc) {
      currentId = doc.id;
      tags = docTags(doc);
      input.value = '';
      draw();
    },
  };
}

const ALL = '';
const UNTAGGED = '\u0000untagged';

/** 一覧の「タグで絞り込み」（T-04）と、各図のタグ表示 */
export function tagFilter(host: GalleryExtHost): GalleryExtension {
  let current = ALL;
  const row = el('div', { className: 'tag-filter-chips' });
  const node = el('div', { className: 'tag-filter' }, el('span', { className: 'tag-filter-label', textContent: 'タグで絞り込み' }), row);

  const chip = (value: string, label: string, count: number, depth = 0) => {
    const b = el('button', { type: 'button', className: 'filter-chip', onclick: () => { current = value; host.changed(); } });
    b.append(el('span', { textContent: depth ? `└ ${label.split('/').pop()}` : label }), el('span', { className: 'filter-count', textContent: String(count) }));
    b.setAttribute('aria-pressed', String(current === value));
    if (depth) b.title = label;
    return b;
  };

  return {
    node,
    filter(doc) {
      if (current === ALL) return true;
      const tags = docTags(doc);
      return current === UNTAGGED ? tags.length === 0 : matchesTag(tags, current);
    },
    decorate(doc) {
      const tags = docTags(doc);
      if (!tags.length) return null;
      return el('div', { className: 'gallery-tags' }, ...tags.map((t) => el('span', { className: 'gallery-tag', textContent: t })));
    },
    refresh() {
      const docs = host.docs();
      const opts = filterOptions(docs);
      const untagged = docs.filter((d) => docTags(d).length === 0).length;
      // 選んでいたタグが無くなったら「すべて」に戻す
      if (current !== ALL && current !== UNTAGGED && !opts.some((o) => o.tag === current)) current = ALL;
      if (current === UNTAGGED && untagged === 0) current = ALL;
      node.hidden = opts.length === 0;
      row.replaceChildren(
        chip(ALL, 'すべて', docs.length),
        ...opts.map((o) => chip(o.tag, o.tag, o.count, o.depth)),
        ...(untagged && untagged < docs.length ? [chip(UNTAGGED, 'タグなし', untagged)] : []),
      );
    },
  };
}
