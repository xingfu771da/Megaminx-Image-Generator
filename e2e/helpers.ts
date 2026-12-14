import { expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

export const RELEASE = '/';
export const DEV = '/dev-pgpe3cwhin/';
export const NEXT = '/dev-pgpe3cwhin/next/';

export const sticker = (page: Page, id: string) => page.locator(`[data-id="${id}"]`);
export const fill = (page: Page, id: string) => sticker(page, id).getAttribute('fill');

export async function pickColor(page: Page, label: string) {
  await page.getByRole('button', { name: label, exact: true }).click();
}

export async function tab(page: Page, name: 'editor' | 'gallery' | 'settings') {
  await page.locator(`.tab[data-tab="${name}"]`).click();
}

/** 保存ボタンを押して、ダウンロードされた PNG の場所を返す */
export async function savePng(page: Page, button = page.getByRole('button', { name: 'PNGで保存' })): Promise<string> {
  const [dl] = await Promise.all([page.waitForEvent('download'), button.click()]);
  const path = await dl.path();
  expect(path).toBeTruthy();
  return path!;
}

export async function loadPng(page: Page, files: string | string[]) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'PNGを読み込む' }).first().click()]);
  await chooser.setFiles(files);
}

/** PNG に埋め込まれた編集データを読む */
export function readDoc(path: string): Record<string, any> {
  const d = readFileSync(path);
  let i = 8;
  while (i < d.length) {
    const n = d.readUInt32BE(i);
    const type = d.toString('latin1', i + 4, i + 8);
    if (type === 'iTXt') {
      const body = d.subarray(i + 8, i + 8 + n);
      let p = body.indexOf(0) + 1;
      const compressed = body[p];
      p += 2;
      p = body.indexOf(0, p) + 1;
      p = body.indexOf(0, p) + 1;
      const txt = body.subarray(p);
      return JSON.parse((compressed ? inflateSync(txt) : txt).toString('utf8'));
    }
    i += 12 + n;
  }
  throw new Error('編集データがありません');
}
