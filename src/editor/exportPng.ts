/**
 * PNG の書き出しと読み込み（A-71〜A-75）。ブラウザでだけ動く部分。
 */
import { PNG_KEYWORD, parse, serialize, DocError, type DiagramDoc } from '../core/document';
import { readText, writeText, isPng } from '../core/png';
import { makeZip } from '../core/zip';
import { renderDoc } from './docRender';
import type { AppSettings } from './store';

/** SVG を PNG（バイト列）にする */
export async function svgToPng(svg: string, width: number, height: number): Promise<Uint8Array> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise<void>((ok, ng) => {
      img.onload = () => ok();
      img.onerror = () => ng(new Error('画像を作れませんでした'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('画像を作れませんでした');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/png'));
    if (!blob) throw new Error('画像を作れませんでした');
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** PNG に編集データを埋め込む（A-74） */
export function embedDoc(png: Uint8Array, doc: DiagramDoc): Uint8Array {
  return writeText(png, PNG_KEYWORD, serialize(doc));
}

/** PNG から編集データを取り出す。無い・壊れているときは理由つきのエラー（C-23） */
export function extractDoc(bytes: Uint8Array): DiagramDoc {
  if (!isPng(bytes)) throw new DocError('PNG 画像ではありません');
  const text = readText(bytes, PNG_KEYWORD);
  if (text === null) {
    throw new DocError('編集データが見つかりません。このアプリで出力した画像か確かめてください（SNS などで再圧縮された画像は読み込めません）');
  }
  return parse(text);
}

const isTouch = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

/**
 * PNG を保存する。スマホでは共有メニュー（写真やファイルに保存できる）、PC ではダウンロード。
 * @returns 'shared' | 'downloaded' | 'cancelled'
 */
export async function savePng(bytes: Uint8Array, fileName: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const blob = new Blob([bytes as BlobPart], { type: 'image/png' });
  const file = new File([blob], fileName, { type: 'image/png' });
  if (isTouch() && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled';
      // 共有できないときはダウンロードにする
    }
  }
  download(blob, fileName);
  return 'downloaded';
}

export type ExportResult = 'shared' | 'downloaded' | 'cancelled';

function download(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * 複数の PNG をまとめて保存する（A-71）。
 * スマホ：共有メニューにまとめて渡す。PC（または共有できないとき）：1 つの ZIP にしてダウンロード。
 */
export async function saveMany(files: { name: string; bytes: Uint8Array }[], zipName: string): Promise<ExportResult> {
  if (files.length === 1) return savePng(files[0].bytes, files[0].name);
  const list = files.map((f) => new File([f.bytes as BlobPart], f.name, { type: 'image/png' }));
  if (isTouch() && navigator.canShare?.({ files: list })) {
    try {
      await navigator.share({ files: list });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled';
    }
  }
  const zip = makeZip(files.map((f) => ({ name: f.name, data: f.bytes })));
  download(new Blob([zip as BlobPart], { type: 'application/zip' }), zipName);
  return 'downloaded';
}

/** 図のデータから、データ入りの PNG を作る */
export async function docToPng(doc: DiagramDoc, s: AppSettings, size: number): Promise<Uint8Array> {
  const out = renderDoc(doc, s, size, '#ffffff');
  return embedDoc(await svgToPng(out.svg, out.width, out.height), { ...doc, scheme: { ...s.hex } });
}
