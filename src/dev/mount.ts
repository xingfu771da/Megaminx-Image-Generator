/**
 * Dev 版（と、その試作版）の画面を組み立てる。タグ欄・タグで絞り込み・Dev の表示を差し込む。
 */
import { mountShell, type ShellOptions } from '../editor/shell';
import { devFeatures } from '.';
import { tagEditor, tagFilter } from './tagUi';
import './dev.css';

export interface DevAppOptions {
  /** 端末内の保管の名前の頭（Dev 版と試作版で分ける） */
  storagePrefix: string;
  /** 見出しの横の表示 */
  badgeText: string;
  /** 設定画面のいちばん下に足す部品 */
  moreInfo?: HTMLElement[];
  /** 試作版で足す部品（ライブラリなど） */
  extensions?: Omit<NonNullable<ShellOptions['extensions']>, 'editor' | 'gallery'>;
}

export function mountDevApp(root: HTMLElement, opts: DevAppOptions): void {
  const info = devFeatures();
  const extra = document.createElement('div');
  const card = document.createElement('section');
  card.className = 'card dev-info';
  card.dataset.marker = info.marker;
  card.innerHTML = '<h2>Dev 版だけの機能</h2>';
  const ul = document.createElement('ul');
  for (const f of info.features) {
    const li = document.createElement('li');
    li.textContent = f;
    ul.append(li);
  }
  card.append(ul);
  extra.append(card, ...(opts.moreInfo ?? []));

  mountShell(root, {
    storagePrefix: opts.storagePrefix,
    badge: Object.assign(document.createElement('span'), { className: 'badge-dev', textContent: opts.badgeText }),
    extra,
    extensions: { editor: tagEditor, gallery: tagFilter, ...opts.extensions },
  });
}
