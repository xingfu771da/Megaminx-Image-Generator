import { expect, type Page } from '@playwright/test';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, inflateSync } from 'node:zlib';

export const RELEASE = '/';
export const DEV = '/dev-pgpe3cwhin/';
export const NEXT = '/dev-pgpe3cwhin/next/';

export const sticker = (page: Page, id: string) => page.locator(`.editor-figure [data-id="${id}"]`);
export const fill = (page: Page, id: string) => sticker(page, id).getAttribute('fill');

export async function pickColor(page: Page, label: string) {
  await page.getByRole('button', { name: label, exact: true }).click();
}

export async function tab(page: Page, name: string) {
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

/** PNG の編集データを書き換えた複製を作る（テスト用：メモや親を足す） */
export function rewriteDoc(src: string, dst: string, change: (doc: Record<string, any>) => void): void {
  const doc = readDoc(src);
  change(doc);
  const d = readFileSync(src);
  const parts: Buffer[] = [d.subarray(0, 8)];
  let i = 8;
  while (i < d.length) {
    const n = d.readUInt32BE(i);
    const type = d.toString('latin1', i + 4, i + 8);
    if (type === 'iTXt') {
      const body = Buffer.concat([Buffer.from('megaminx-data\0\0\0\0\0', 'latin1'), Buffer.from(JSON.stringify(doc), 'utf8')]);
      const head = Buffer.alloc(8); head.writeUInt32BE(body.length, 0); head.write('iTXt', 4, 'latin1');
      const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from('iTXt', 'latin1'), body])) >>> 0, 0);
      parts.push(head, body, crc);
    } else parts.push(d.subarray(i, i + 12 + n));
    i += 12 + n;
  }
  writeFileSync(dst, Buffer.concat(parts));
}

/** 圧縮なしの ZIP（このアプリが作るもの）の中身を取り出す */
export function readZip(path: string): Map<string, Buffer> {
  const d = readFileSync(path);
  const out = new Map<string, Buffer>();
  let i = 0;
  while (d.readUInt32LE(i) === 0x04034b50) {
    const size = d.readUInt32LE(i + 18);
    const nameLen = d.readUInt16LE(i + 26);
    const extra = d.readUInt16LE(i + 28);
    const name = d.toString('utf8', i + 30, i + 30 + nameLen);
    const start = i + 30 + nameLen + extra;
    out.set(name, d.subarray(start, start + size));
    i = start + size;
  }
  return out;
}

export function readDocBytes(bytes: Buffer): Record<string, any> {
  const p = join(mkdtempSync(join(tmpdir(), 'png-')), 'x.png');
  writeFileSync(p, bytes);
  return readDoc(p);
}
