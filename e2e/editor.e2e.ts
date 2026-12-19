/**
 * 作成機能（Dev・Release 共通）の操作テスト。
 * ライブラリ（第2段階）を作る間も、仲間が使っている作成機能が壊れていないことを確かめる。
 */
import { expect, test } from '@playwright/test';
import { DEV, NEXT, RELEASE, fill, loadPng, pickColor, readDoc, savePng, sticker, tab } from './helpers';

for (const [edition, url] of [['Release', RELEASE], ['Dev', DEV]] as const) {
  test.describe(`${edition} 版の作成機能`, () => {
    test.beforeEach(async ({ page }) => {
      await page.goto(url);
      await expect(sticker(page, '0:e0')).toBeVisible();
    });

    test('塗る・消す・元に戻す・やり直し・全消去', async ({ page }) => {
      await pickColor(page, '赤');
      await sticker(page, '0:e0').click();
      expect(await fill(page, '0:e0')).toBe('#ff0000');
      await page.getByRole('button', { name: '消しゴム（未塗装に戻す）' }).click();
      await sticker(page, '0:e0').click();
      expect(await fill(page, '0:e0')).toBe('#6e6e6e');
      await page.getByRole('button', { name: '元に戻す' }).click();
      expect(await fill(page, '0:e0')).toBe('#ff0000');
      await page.getByRole('button', { name: 'やり直し' }).click();
      expect(await fill(page, '0:e0')).toBe('#6e6e6e');
      await page.getByRole('button', { name: '元に戻す' }).click();
      await page.getByRole('button', { name: '全消去' }).click();
      expect(await fill(page, '0:e0')).toBe('#6e6e6e');
    });

    test('センター：自動・手動・なし、任意の 2 面から配色', async ({ page }) => {
      expect(await fill(page, '0:center')).toBe('#ffffff');
      await page.getByRole('button', { name: 'なし' }).click();
      expect(await fill(page, '0:center')).toBe('#6e6e6e');
      await page.getByRole('button', { name: '手動' }).click();
      await sticker(page, '0:center').click();
      expect(await fill(page, '0:center')).toBe('#ffffff');
      await page.getByRole('button', { name: '自動' }).click();
      await pickColor(page, '黄');
      await sticker(page, '0:center').click();
      await pickColor(page, '青');
      await sticker(page, '1:center').click();
      expect(await fill(page, '0:center')).toBe('#ffff00');
      expect(await fill(page, '1:center')).toBe('#0000ff');
      await page.getByRole('button', { name: '配色を白上・緑前に戻す' }).click();
      expect(await fill(page, '0:center')).toBe('#ffffff');
    });

    test('ドラッグで回る・アングル固定中は回らない・持ち替え・視点の切り替え', async ({ page }) => {
      const fig = page.locator('.editor-figure');
      const box = (await fig.boundingBox())!;
      const drag = async () => {
        await page.mouse.move(box.x + 40, box.y + 40);
        await page.mouse.down();
        await page.mouse.move(box.x + 200, box.y + 120, { steps: 6 });
        await page.mouse.up();
        await page.waitForTimeout(100);
      };
      const before = await fig.innerHTML();
      await page.getByRole('button', { name: 'アングル固定：OFF' }).click();
      await drag();
      expect(await fig.innerHTML()).toBe(before);
      await page.getByRole('button', { name: 'アングル固定：ON' }).click();
      await drag();
      expect(await fig.innerHTML()).not.toBe(before);
      await page.getByRole('button', { name: '俯瞰図' }).click();
      expect(await fig.innerHTML()).toBe(before);
      await page.getByRole('button', { name: '持ち替え y', exact: true }).click();
      expect(await fig.innerHTML()).not.toBe(before);
      await page.getByRole('button', { name: '持ち替えを標準に戻す' }).click();
      expect(await fig.innerHTML()).toBe(before);
      await page.getByRole('button', { name: '正面図' }).click();
      await expect(page.getByRole('button', { name: '正面図' })).toHaveAttribute('aria-pressed', 'true');
    });

    test('補助マーカー（右クリック）とテキスト', async ({ page }) => {
      await page.getByRole('button', { name: '持ち替え x', exact: true }).click();
      await pickColor(page, '赤');
      const ids = await page.locator('.editor-figure [data-piece^="E"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-id')!));
      await sticker(page, ids[0]).click();
      const piece = await sticker(page, ids[0]).getAttribute('data-piece');
      await sticker(page, ids[0]).click({ button: 'right' });
      await page.getByRole('button', { name: '持ち替えを標準に戻す' }).click();
      const doc = await savePng(page).then(readDoc);
      expect(doc.markers).toContain(piece);
      await page.getByLabel('上のテキスト').fill('R U R\' U\'');
      await expect(page.locator('.editor-figure text').first()).toHaveText("R U R' U'");
    });

    test('PNG で保存して読み込むと元に戻る（ファイル名・視点・配色）', async ({ page }) => {
      await pickColor(page, 'オレンジ');
      await sticker(page, '0:e2').click();
      await page.getByLabel('ファイル名（任意）').fill('E2E-1');
      await page.getByRole('button', { name: '持ち替え z', exact: true }).click();
      const path = await savePng(page);
      const doc = readDoc(path);
      expect(doc.fileName).toBe('E2E-1');
      expect(doc.stickers['0:e2']).toBe('orange');
      expect(doc.view.grip).toBeTruthy();
      const html = await page.locator('.editor-figure').innerHTML();
      await page.getByRole('button', { name: '新規作成' }).click();
      expect(await fill(page, '0:e2')).toBe('#6e6e6e');
      await loadPng(page, path);
      await expect(page.getByLabel('ファイル名（任意）')).toHaveValue('E2E-1');
      expect(await page.locator('.editor-figure').innerHTML()).toBe(html);
    });

    test('別の図として保存（新規）：新しい ID・親は付けない・元の図は一覧に残る', async ({ page }) => {
      await sticker(page, '0:e0').click();
      await page.getByLabel('ファイル名（任意）').fill('S2L-1');
      const orig = readDoc(await savePng(page, page.getByRole('button', { name: 'PNGで保存（上書き）' })));
      await page.getByRole('button', { name: '赤', exact: true }).click();
      await sticker(page, '0:e1').click();
      const child = readDoc(await savePng(page, page.getByRole('button', { name: '別の図として保存（新規）' })));
      expect(child.id).not.toBe(orig.id);
      expect(child.parents).toBeUndefined();
      expect(child.fileName).toBe('S2L-1_コピー');
      expect(child.stickers['0:e1']).toBe('red');
      await expect(page.getByLabel('ファイル名（任意）')).toHaveValue('S2L-1_コピー');
      // 上書きはそのまま同じ ID
      const again = readDoc(await savePng(page, page.getByRole('button', { name: 'PNGで保存（上書き）' })));
      expect(again.id).toBe(child.id);
      await page.waitForTimeout(600);
      await tab(page, 'gallery');
      await expect(page.locator('.gallery-name')).toHaveCount(2);
      expect((await page.locator('.gallery-name').allTextContents()).sort()).toEqual(['S2L-1', 'S2L-1_コピー']);
    });

    test('プリセット F2L・S2L：その状態と視点になり、元に戻せる', async ({ page }) => {
      await sticker(page, '0:e0').click();
      await page.getByRole('button', { name: /^プリセット F2L/ }).click();
      let doc = readDoc(await savePng(page, page.getByRole('button', { name: 'PNGで保存（上書き）' })));
      expect(Object.keys(doc.stickers)).toHaveLength(10);
      expect(doc.stickers['0:e0']).toBe('white');
      expect(doc.markers).toEqual(['V6']);
      expect(doc.view.preset).toBe('persp');
      expect(doc.view.grip).toBeTruthy();
      await page.getByRole('button', { name: /^プリセット S2L/ }).click();
      doc = readDoc(await savePng(page, page.getByRole('button', { name: 'PNGで保存（上書き）' })));
      expect(Object.keys(doc.stickers)).toHaveLength(42);
      expect(doc.stickers['6:e0']).toBe('beige');
      await page.getByRole('button', { name: '元に戻す' }).click();
      await page.getByRole('button', { name: '元に戻す' }).click();
      doc = readDoc(await savePng(page, page.getByRole('button', { name: 'PNGで保存（上書き）' })));
      expect(doc.stickers).toEqual({ '0:e0': 'red' });
    });

    test('一覧：自動で保管・開き直し・複製・削除', async ({ page }) => {
      page.on('dialog', (d) => d.accept());
      await sticker(page, '0:e0').click();
      await page.getByLabel('ファイル名（任意）').fill('A');
      await page.getByRole('button', { name: '新規作成' }).click();
      await sticker(page, '0:e1').click();
      await page.getByLabel('ファイル名（任意）').fill('B');
      await page.waitForTimeout(600);
      await page.reload();
      await expect(page.getByLabel('ファイル名（任意）')).toHaveValue('B');
      await tab(page, 'gallery');
      await expect(page.locator('.gallery-name')).toHaveText(['B', 'A']);
      await page.getByLabel('A を選択').check();
      await page.getByRole('button', { name: '複製' }).click();
      await expect(page.locator('.gallery-name')).toHaveText(['A_コピー', 'B', 'A']);
      await page.getByRole('button', { name: /^削除/ }).click();
      await expect(page.locator('.gallery-name')).toHaveText(['B', 'A']);
      await page.getByRole('button', { name: 'A を開く' }).click();
      await expect(page.getByLabel('ファイル名（任意）')).toHaveValue('A');
    });

    test('設定が保存され、図に反映される', async ({ page }) => {
      await tab(page, 'settings');
      await page.getByLabel('グレーの面を黒にする（黒パネルのキューブ用）').check();
      await page.getByLabel('出力サイズ').selectOption('800');
      await page.reload();
      await tab(page, 'settings');
      await expect(page.getByLabel('グレーの面を黒にする（黒パネルのキューブ用）')).toBeChecked();
      await expect(page.getByLabel('出力サイズ')).toHaveValue('800');
    });
  });
}

test('Release 版に Dev 版の表示が出ない', async ({ page }) => {
  await page.goto(RELEASE);
  for (const t of ['editor', 'gallery', 'settings'] as const) {
    await tab(page, t);
    const text = await page.locator('body').innerText();
    for (const word of ['Dev', 'タグ', 'ライブラリ']) expect(text, `${t} に「${word}」`).not.toContain(word);
  }
});

test('Dev 版のタグ：付ける・絞り込む・Release 版で編集しても残る', async ({ page, browser }) => {
  await page.goto(DEV);
  await sticker(page, '0:e0').click();
  await page.getByLabel('ファイル名（任意）').fill('T1');
  await page.getByLabel('追加するタグ').fill('S2L／ペア分離');
  await page.getByLabel('追加するタグ').press('Enter');
  await expect(page.locator('.tag-chip')).toHaveText(/S2L\/ペア分離/);
  const path = await savePng(page);
  await page.getByRole('button', { name: '新規作成' }).click();
  await sticker(page, '0:e1').click();
  await page.getByLabel('ファイル名（任意）').fill('T2');
  await page.waitForTimeout(600);
  await tab(page, 'gallery');
  await page.locator('.filter-chip', { hasText: 'S2L' }).first().click();
  await expect(page.locator('.gallery-name')).toHaveText(['T1']);

  const rel = await (await browser.newContext({ acceptDownloads: true })).newPage();
  await rel.goto(RELEASE);
  await loadPng(rel, path);
  await rel.getByRole('button', { name: '青', exact: true }).click();
  await rel.locator('[data-id="0:e3"]').click();
  const doc = readDoc(await savePng(rel));
  expect(doc.tags).toEqual(['S2L/ペア分離']);
  expect(doc.stickers['0:e3']).toBe('blue');
});

test('Dev 試作版：作成機能が動き、一覧は Dev 版と別', async ({ page }) => {
  await page.goto(DEV);
  await sticker(page, '0:e0').click();
  await page.getByLabel('ファイル名（任意）').fill('Dev の図');
  await page.waitForTimeout(600);
  await page.goto(NEXT);
  await expect(page.locator('.badge-dev')).toHaveText('Dev 試作');
  await tab(page, 'gallery');
  await expect(page.locator('.gallery-item')).toHaveCount(0);
  await tab(page, 'editor');
  await sticker(page, '0:e1').click();
  await page.getByLabel('ファイル名（任意）').fill('試作の図');
  await page.waitForTimeout(600);
  await page.goto(DEV);
  await tab(page, 'gallery');
  await expect(page.locator('.gallery-name')).toHaveText(['Dev の図']);
});
