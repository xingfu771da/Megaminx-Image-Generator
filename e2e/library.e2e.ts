/**
 * ライブラリ（Dev 試作版だけ）の操作テスト。L1：読み込み・一覧・絞り込み・並べ替え・作成画面で開く。
 */
import { expect, test, type Page } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEV, NEXT, rewriteDoc, savePng, sticker, tab } from './helpers';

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
  await expect(page.locator('.lib-detail')).toContainText('ペアが分かれている形の基本');
  await expect(page.locator('.lib-detail')).toContainText('S2L/ペア分離');
  await page.locator('.lib-detail').getByRole('button', { name: '作成画面で開く' }).click();
  await expect(page.getByLabel('ファイル名（任意）')).toHaveValue('S2L-12');
  expect(await sticker(page, '0:e0').getAttribute('fill')).toBe('#ff0000');

  // Dev 版にはライブラリのタブがない
  await page.goto(DEV);
  await expect(page.locator('.tab[data-tab="library"]')).toHaveCount(0);
});
