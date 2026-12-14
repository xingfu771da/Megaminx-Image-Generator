/**
 * ライブラリ（Dev 試作版だけ）の操作テスト。L1：読み込み・一覧・絞り込み・並べ替え・作成画面で開く。
 */
import { expect, test, type Page } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEV, NEXT, readDocBytes, readZip, rewriteDoc, savePng, sticker, tab } from './helpers';

/** ライブラリの図を選ぶ（スマホで詳細が重なっていたら先に閉じる） */
async function openCard(page: Page, name: string) {
  const back = page.locator('.lib-detail').getByRole('button', { name: '← 戻る' });
  if (await back.isVisible()) await back.click();
  await page.getByRole('button', { name: `${name} の詳細` }).click();
}

/** Dev 版で図を作って PNG を保存する */
async function makePng(page: Page, name: string, tags: string[], color: string, stickerId: string): Promise<string> {
  await page.getByRole('button', { name: '新規作成' }).click();
  await page.getByRole('button', { name: color, exact: true }).click();
  await sticker(page, stickerId).click();
  await page.getByLabel('ファイル名（任意）').fill(name);
  for (const t of tags) {
    await page.getByLabel('追加するタグ').fill(t);
    await page.getByLabel('追加するタグ').press('Enter');
  }
  return savePng(page);
}

test('ライブラリ：読み込み・絞り込み・並べ替え・詳細・作成画面で開く', async ({ page, browser }) => {
  const dir = mkdtempSync(join(tmpdir(), 'lib-'));
  const maker = await (await browser.newContext({ acceptDownloads: true })).newPage();
  await maker.goto(DEV);
  const a = await makePng(maker, 'S2L-12', ['S2L/ペア分離'], '赤', '0:e0');
  const b = await makePng(maker, 'S2L-2', ['S2L/基本'], '青', '0:e1');
  const c = await makePng(maker, 'OLL-1', [], '黄', '0:e2');
  const aMemo = join(dir, 'S2L-12.png');
  rewriteDoc(a, aMemo, (d) => { d.memo = 'ペアが分かれている形の基本'; });

  await page.goto(NEXT);
  await expect(page.locator('.tab[data-tab="library"]')).toBeVisible();
  await tab(page, 'library');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.lib').getByRole('button', { name: 'PNGを読み込む' }).click()]);
  await chooser.setFiles([aMemo, b, c]);
  await expect(page.locator('.toast')).toContainText('3 件を追加');
  await expect(page.locator('.lib-card .gallery-name')).toHaveText(['OLL-1', 'S2L-2', 'S2L-12']);

  // 同じ図をもう一度読み込んでも増えない
  const [again] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.lib').getByRole('button', { name: 'PNGを読み込む' }).click()]);
  await again.setFiles([b]);
  await expect(page.locator('.toast')).toContainText('1 件は読み込み済み');
  await expect(page.locator('.lib-card')).toHaveCount(3);

  await page.locator('.lib-tag', { hasText: 'S2L' }).first().click();
  await expect(page.locator('.lib-card .gallery-name')).toHaveText(['S2L-2', 'S2L-12']);
  await page.locator('.lib-tag', { hasText: 'すべて' }).click();
  await page.getByLabel('ライブラリを探す').fill('分かれて');
  await expect(page.locator('.lib-card .gallery-name')).toHaveText(['S2L-12']);
  await page.getByLabel('ライブラリを探す').fill('');
  await page.getByLabel('並べ替え').selectOption('updated');
  await expect(page.locator('.lib-card .gallery-name').first()).toHaveText('OLL-1');

  // 開き直しても残る
  await page.reload();
  await tab(page, 'library');
  await expect(page.locator('.lib-card')).toHaveCount(3);

  await page.getByRole('button', { name: 'S2L-12 の詳細' }).click();
  await expect(page.getByLabel('メモ', { exact: true })).toHaveValue('ペアが分かれている形の基本');
  await expect(page.locator('.lib-detail')).toContainText('S2L/ペア分離');
  await page.locator('.lib-detail').getByRole('button', { name: '作成画面で開く' }).click();
  await expect(page.getByLabel('ファイル名（任意）')).toHaveValue('S2L-12');
  expect(await sticker(page, '0:e0').getAttribute('fill')).toBe('#ff0000');

  // Dev 版にはライブラリのタブがない
  await page.goto(DEV);
  await expect(page.locator('.tab[data-tab="library"]')).toHaveCount(0);
});

test('ライブラリ：派生を作成・親の指定・メモ・樹形図・不明な親・変更した図の保存', async ({ page, browser }) => {
  page.on('dialog', (d) => d.accept());
  const dir = mkdtempSync(join(tmpdir(), 'lib2-'));
  const maker = await (await browser.newContext({ acceptDownloads: true })).newPage();
  await maker.goto(DEV);
  const base = join(dir, 'S2L-01.png');
  rewriteDoc(await makePng(maker, 'S2L-01', ['S2L'], '赤', '0:e0'), base, () => {});
  const other = join(dir, 'OLL-1.png');
  rewriteDoc(await makePng(maker, 'OLL-1', [], '黄', '0:e2'), other, () => {});
  const orphan = join(dir, 'S2L-09.png');
  rewriteDoc(await makePng(maker, 'S2L-09', ['S2L'], '青', '0:e1'), orphan, (d) => { d.parents = ['zzzz-missing']; });

  await page.goto(NEXT);
  await tab(page, 'library');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.lib').getByRole('button', { name: 'PNGを読み込む' }).click()]);
  await chooser.setFiles([base, other, orphan]);
  await expect(page.locator('.lib-card')).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'S2L-09 の詳細' })).toContainText('不明な親');

  // 派生を作成 → 作成画面で開き、親が付いている
  await openCard(page, 'S2L-01');
  await page.locator('.lib-detail').getByRole('button', { name: '派生を作成' }).click();
  await expect(page.getByLabel('ファイル名（任意）')).toHaveValue('');
  expect(await sticker(page, '0:e0').getAttribute('fill')).toBe('#ff0000');
  await page.getByRole('button', { name: '緑', exact: true }).click();
  await sticker(page, '0:e3').click();
  await page.getByLabel('ファイル名（任意）').fill('S2L-02');
  await page.waitForTimeout(600);
  await tab(page, 'library');
  await expect(page.getByRole('button', { name: 'S2L-02 の詳細' })).toContainText('親1');
  await expect(page.getByRole('button', { name: 'S2L-02 の詳細' })).toContainText('未保存');
  await expect(page.getByRole('button', { name: 'S2L-01 の詳細' })).toContainText('派生1');

  // 親を指定：OLL-1 の親に S2L-02 を選ぶ。S2L-01 の親には子孫（S2L-02）を選べない
  await openCard(page, 'S2L-01');
  await page.locator('.lib-detail').getByRole('button', { name: '親を指定' }).click();
  await expect(page.getByLabel('S2L-02 を親にする')).toHaveCount(0);
  await page.locator('.lib-detail').getByRole('button', { name: 'やめる' }).click();
  await openCard(page, 'OLL-1');
  await page.locator('.lib-detail').getByRole('button', { name: '親を指定' }).click();
  await page.getByLabel('S2L-02 を親にする').check();
  await page.locator('.lib-detail').getByRole('button', { name: '決定' }).click();
  await expect(page.locator('.lib-detail .lib-rels')).toContainText('S2L-02');

  // メモ
  await page.getByLabel('メモ', { exact: true }).fill('ドット形の基本');
  await page.getByLabel('メモ', { exact: true }).blur();

  // 樹形図：S2L-01 → S2L-02 → OLL-1、S2L-09 は別の根
  if (await page.locator('.lib-detail').getByRole('button', { name: '← 戻る' }).isVisible()) await page.locator('.lib-detail').getByRole('button', { name: '← 戻る' }).click();
  await page.getByRole('button', { name: '樹形図', exact: true }).click();
  const tree = page.locator('.lib-tree-list');
  await expect(tree.locator(':scope > li > .lib-tree-row .gallery-name')).toHaveText(['OLL-1', 'S2L-01', 'S2L-09'].filter((n) => n !== 'OLL-1'));
  await expect(tree.locator(':scope > li > ul > li > .lib-tree-row .gallery-name')).toHaveText(['S2L-02']);
  await expect(tree.locator(':scope > li > ul > li > ul > li > .lib-tree-row .gallery-name')).toHaveText(['OLL-1']);

  // 変更した図を保存（S2L-02・OLL-1 の 2 件）→ ZIP、印が消える
  const save = page.getByRole('button', { name: '変更した図を保存（2）' });
  const [dl] = await Promise.all([page.waitForEvent('download'), save.click()]);
  expect(dl.suggestedFilename()).toMatch(/\.zip$/);
  await expect(page.getByRole('button', { name: /変更した図を保存/ })).toBeHidden();

  // 開き直しても親・メモが残る
  await page.reload();
  await tab(page, 'library');
  await openCard(page, 'OLL-1');
  await expect(page.getByLabel('メモ', { exact: true })).toHaveValue('ドット形の基本');
  await expect(page.locator('.lib-detail .lib-rels')).toContainText('S2L-02');
});

test('ライブラリ：整理して書き出し（タグごとのフォルダ・公開用・名前の付け方・目次・印刷用ページ）', async ({ page, browser }) => {
  const dir = mkdtempSync(join(tmpdir(), 'lib3-'));
  const maker = await (await browser.newContext({ acceptDownloads: true })).newPage();
  await maker.goto(DEV);
  const a = join(dir, 'S2L-12.png');
  rewriteDoc(await makePng(maker, 'S2L-12', ['S2L/ペア分離', '要復習'], '赤', '0:e0'), a, (d) => { d.memo = '秘密のメモ'; });
  const b = join(dir, 'OLL-1.png');
  rewriteDoc(await makePng(maker, 'OLL-1', [], '黄', '0:e2'), b, () => {});

  await page.goto(NEXT);
  await tab(page, 'library');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.lib').getByRole('button', { name: 'PNGを読み込む' }).click()]);
  await chooser.setFiles([a, b]);
  await page.getByRole('button', { name: '整理して書き出し' }).click();
  const panel = page.locator('.lib-organize');

  // タグごとのフォルダ（複数タグはすべてに複製、タグなし）
  let [dl] = await Promise.all([page.waitForEvent('download'), panel.getByRole('button', { name: 'PNG をまとめて保存（ZIP）' }).click()]);
  let zip = readZip((await dl.path())!);
  expect([...zip.keys()].sort()).toEqual(['S2L/ペア分離/S2L-12.png', 'タグなし/OLL-1.png', '要復習/S2L-12.png']);
  expect(readDocBytes(zip.get('要復習/S2L-12.png')!).memo).toBe('秘密のメモ');

  // 公開用＋名前の付け方（フォルダ分けなし）
  await panel.getByText('タグごとのフォルダに分ける', { exact: false }).click();
  await panel.getByText('公開用', { exact: false }).click();
  await panel.getByLabel('書き出すファイル名の付け方').selectOption('withView');
  [dl] = await Promise.all([page.waitForEvent('download'), panel.getByRole('button', { name: 'PNG をまとめて保存（ZIP）' }).click()]);
  zip = readZip((await dl.path())!);
  expect([...zip.keys()].sort()).toEqual(['OLL-1_overhead.png', 'S2L-12_overhead.png']);
  const pub = readDocBytes(zip.get('S2L-12_overhead.png')!);
  expect(pub.tags).toBeUndefined();
  expect(pub.memo).toBeUndefined();
  expect(pub.stickers['0:e0']).toBe('red');

  // 目次の画像
  [dl] = await Promise.all([page.waitForEvent('download'), panel.getByRole('button', { name: '目次を画像で保存' }).click()]);
  expect(dl.suggestedFilename()).toMatch(/^megaminx_index_list_.*\.png$/);

  // 印刷用ページ（タグとメモを載せない）
  await panel.getByText('タグとメモも載せる', { exact: false }).click();
  const [popup] = await Promise.all([page.waitForEvent('popup'), panel.getByRole('button', { name: '印刷用ページを開く' }).click()]);
  await expect(popup.locator('figcaption')).toHaveCount(2);
  await expect(popup.locator('body')).not.toContainText('秘密のメモ');
});
