/**
 * 画面の外枠。
 */
import { mountEditor } from './editor';
export interface ShellOptions {
  edition: 'dev' | 'release';
  /** Dev 版だけで表示する追加情報 */
  extra?: HTMLElement;
}

export function mountShell(root: HTMLElement, opts: ShellOptions): void {
  root.innerHTML = '';
  const header = document.createElement('header');
  header.className = 'app-header';
  const title = document.createElement('h1');
  title.textContent = 'Megaminx Image Generator';
  header.append(title);
  if (opts.edition === 'dev') {
    const badge = document.createElement('span');
    badge.className = 'badge-dev';
    badge.textContent = 'Dev';
    header.append(badge);
  }
  const main = document.createElement('main');
  main.className = 'app-main';
  mountEditor(main);
  const p = document.createElement('p');
  p.className = 'note';
  p.textContent = '開発中（M2：塗る操作）。自由な回転、補助マーカー、PNG出力は次の段階で追加します。';
  main.append(p);
  if (opts.extra) main.append(opts.extra);
  root.append(header, main);
}
