/**
 * ライブラリ（第2段階）の入口。
 * このフォルダのコードは「Dev 試作版」にだけ入れる。仲間が使っている Dev 版と、Release 版には含めない
 * （scripts/check-release.mjs で確認する）。完成してオーナーの OK が出たら Dev 版に組み込む。
 */

/** Dev 版・Release 版に混入していないかを確認するための目印 */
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
