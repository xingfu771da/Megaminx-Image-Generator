/**
 * Dev 版だけの機能の入口。
 * このフォルダのコードは Release 版に含めない（scripts/check-release.mjs で確認する）。
 */

/** Release 版に混入していないかを確認するための目印 */
export const DEV_ONLY_MARKER = 'MIG-DEV-ONLY-7f3a';

export function devFeatures(): { marker: string; features: string[] } {
  return { marker: DEV_ONLY_MARKER, features: ['タグ付け', 'タグ絞り込み', 'ライブラリ（第2段階）'] };
}
