/**
 * 設定画面（A-20〜A-22, A-43, A-72, A-76）。変更はすぐ端末内に保存する。
 */
import { COLOR_LABELS, DEFAULT_HEX, PALETTE, type ColorKey } from '../core/scheme';
import { UNPAINTED, type TextSize } from '../core/render';
import type { NamingRule } from '../core/fileName';
import type { AppSettings } from './store';
import { el } from './ui';

export interface SettingsContext {
  settings: AppSettings;
  /** 保存して、ほかの画面に反映する */
  changed(): void;
}

export interface SettingsApi {
  refresh(): void;
}

export function mountSettings(root: HTMLElement, ctx: SettingsContext, extra?: HTMLElement): SettingsApi {
  const s = ctx.settings;
  const syncs: (() => void)[] = [];

  const colorRow = (label: string, get: () => string, set: (v: string) => void) => {
    const input = el('input', { type: 'color', oninput: () => { set(input.value); ctx.changed(); } });
    input.setAttribute('aria-label', `${label}の色`);
    syncs.push(() => { input.value = get(); });
    return el('label', { className: 'color-row' }, input, el('span', { textContent: label }));
  };
  const colorGrid = el('div', { className: 'color-grid' },
    ...PALETTE.map((k: ColorKey) => colorRow(COLOR_LABELS[k], () => s.hex[k], (v) => { s.hex[k] = v; })),
    colorRow('未塗装', () => s.unpainted, (v) => { s.unpainted = v; }),
  );
  const grayCb = el('input', { type: 'checkbox', onchange: () => { s.grayAsBlack = grayCb.checked; ctx.changed(); } });
  syncs.push(() => { grayCb.checked = s.grayAsBlack; });
  const resetBtn = el('button', { type: 'button', className: 'btn', textContent: '配色を初期値に戻す', onclick: () => {
    if (!confirm('配色を初期値に戻します。よろしいですか？')) return;
    Object.assign(s.hex, DEFAULT_HEX);
    s.unpainted = UNPAINTED;
    s.grayAsBlack = false;
    ctx.changed();
    refresh();
  } });
  const schemeCard = el('section', { className: 'card' },
    el('div', { className: 'card-head' }, el('h2', { textContent: '配色' })),
    el('label', { className: 'card-row check' }, grayCb, el('span', { textContent: 'グレーの面を黒にする（黒パネルのキューブ用）' })),
    colorGrid,
    el('p', { className: 'card-note', textContent: '色を変えると、パレット・センター・一覧・保存する画像のすべてに反映されます。' }),
    el('div', { className: 'button-row' }, resetBtn),
  );

  const markerCb = el('input', { type: 'checkbox', onchange: () => { s.showMarkers = markerCb.checked; ctx.changed(); } });
  syncs.push(() => { markerCb.checked = s.showMarkers; });
  const sizes: [TextSize, string][] = [['small', '小'], ['medium', '中'], ['large', '大']];
  const sizeButtons = sizes.map(([sz, label]) => el('button', { type: 'button', textContent: label, onclick: () => { s.textSize = sz; ctx.changed(); refresh(); } }));
  syncs.push(() => sizeButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(sizes[i][0] === s.textSize))));
  const viewCard = el('section', { className: 'card' },
    el('div', { className: 'card-head' }, el('h2', { textContent: '表示' })),
    el('label', { className: 'card-row check' }, markerCb, el('span', { textContent: '補助マーカーを表示' })),
    el('div', { className: 'card-row' }, el('span', { className: 'card-label', textContent: '新しい図の文字の大きさ' }), el('div', { className: 'segmented', role: 'group' }, ...sizeButtons)),
  );

  const sizeSelect = el('select', { onchange: () => { s.outputSize = Number(sizeSelect.value) as AppSettings['outputSize']; ctx.changed(); } },
    ...[1200, 800, 600].map((n) => el('option', { value: String(n), textContent: `${n}×${n}` })));
  sizeSelect.setAttribute('aria-label', '出力サイズ');
  const ruleSelect = el('select', { onchange: () => { s.namingRule = ruleSelect.value as NamingRule; ctx.changed(); } },
    el('option', { value: 'asIs', textContent: 'そのまま' }),
    el('option', { value: 'withView', textContent: 'ファイル名_視点' }),
    el('option', { value: 'withDate', textContent: '日付_ファイル名' }));
  ruleSelect.setAttribute('aria-label', '名前の付け方');
  syncs.push(() => { sizeSelect.value = String(s.outputSize); ruleSelect.value = s.namingRule; });
  const outputCard = el('section', { className: 'card' },
    el('div', { className: 'card-head' }, el('h2', { textContent: 'PNG の保存' })),
    el('div', { className: 'field-row' },
      el('label', { className: 'field' }, el('span', { className: 'card-label', textContent: '出力サイズ' }), sizeSelect),
      el('label', { className: 'field' }, el('span', { className: 'card-label', textContent: '名前の付け方' }), ruleSelect)),
    el('p', { className: 'card-note', textContent: '上下にテキストを入れると、その分だけ画像が縦に長くなります。' }),
  );

  root.append(el('h2', { className: 'view-title', textContent: '設定' }), schemeCard, viewCard, outputCard);
  if (extra) root.append(extra);

  function refresh(): void { syncs.forEach((f) => f()); }
  refresh();
  return { refresh };
}
