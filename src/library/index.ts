/**
 * ライブラリ（第2段階）の入口。
 * 2026-12-15 に Dev 版へ組み込んだ（それまでは Dev 試作版だけ）。Release 版には含めない
 * （scripts/check-release.mjs で確認する）。試作版は、これからも新しい機能を先に試す場所として残す。
 */

/** Release 版に混入していないか、Dev 版・試作版に入っているかを確認するための目印 */
export const LIBRARY_ONLY_MARKER = 'MIG-LIB-ONLY-2c9d';

/** 試作版の設定画面に出す案内 */
export function libraryInfoCard(): HTMLElement {
  const card = document.createElement('section');
  card.className = 'card dev-info';
  card.dataset.marker = LIBRARY_ONLY_MARKER;
  card.innerHTML = '<h2>Dev 試作版について</h2>';
  const p = document.createElement('p');
  p.className = 'card-note';
  p.textContent = 'ライブラリ（第2段階）を作って試すための版です。一覧と設定は Dev 版とは別に保管されるので、ここで何を試しても Dev 版の図は変わりません。';
  card.append(p);
  return card;
}
