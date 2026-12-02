# Megaminx Image Generator

メガミンクスの解法図を作成し、PNG 画像として出力する Web アプリです。

- ステッカーをタップして色を塗る
- 視点を自由に回転（上面図・斜視図のプリセットあり）
- 見えない面の色を示す補助マーカー
- 画像の上下にテキストを配置
- 出力した PNG に編集データを埋め込み、読み込むと続きから編集できる

## 開発

```bash
npm install
npm run dev:release   # Release 版を開発サーバーで開く
npm run dev:dev       # Dev 版を開発サーバーで開く
npm test              # 自動テスト
npm run build         # Release 版と Dev 版をビルド（dist/）
```

## 構成

| フォルダ | 内容 |
|---|---|
| `src/core/` | 描画、形状計算、PNG データ、配色、ファイル名（両方の版で共通） |
| `src/editor/` | 作成画面（両方の版で共通） |
| `src/dev/` | Dev 版だけの機能（Release 版には含まれない） |
| `apps/release/` | Release 版の入口 |
| `apps/dev/` | Dev 版の入口 |
| `docs/` | 描画仕様 |
| `tools/prototype/` | 描画の試作（Python） |

Release 版のビルドに Dev 版だけの機能が混ざっていないことは、`npm run check:release` で確認します（CI でも毎回実行）。
