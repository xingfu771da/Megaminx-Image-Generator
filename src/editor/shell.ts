/**
 * 画面の外枠（M0 の仮画面）。作成画面は M1 以降で実装する。
 */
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
  const p = document.createElement('p');
  p.textContent = '準備中です（M0：開発環境の準備）。作成画面は次の段階から実装します。';
  main.append(p);
  if (opts.extra) main.append(opts.extra);
  root.append(header, main);
}
