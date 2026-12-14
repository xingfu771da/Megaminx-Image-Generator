// Release 版のビルド（dist/ のうち Dev 用フォルダ以外）に Dev 版だけのコードが混ざっていないか確認する。
// 要件定義書 1.4「Release を公開する前に確認する点」に対応。
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const config = readFileSync('vite.config.ts', 'utf8');
const devPath = config.match(/DEV_PATH = '([^']+)'/)?.[1];
const marker = readFileSync('src/dev/index.ts', 'utf8').match(/DEV_ONLY_MARKER = '([^']+)'/)?.[1];
if (!devPath || !marker) throw new Error('DEV_PATH または DEV_ONLY_MARKER が見つかりません');
// ライブラリ（第2段階）は Dev 試作版にだけ入れる。仲間が使う Dev 版と Release 版には入れない
const libMarker = readFileSync('src/library/index.ts', 'utf8').match(/LIBRARY_ONLY_MARKER = '([^']+)'/)?.[1];
if (!libMarker) throw new Error('LIBRARY_ONLY_MARKER が見つかりません');
const nextPath = `${devPath}/next`;

/** Release 版に出てはいけない語句（Dev 版の画面の名残） */
const DEV_WORDS = ['badge-dev', 'dev-info', 'tag-chip', 'tag-filter', 'filter-chip', 'gallery-tag', 'タグで絞り込み', 'よく使うタグ', 'ライブラリ'];

const dist = 'dist';
if (!existsSync(join(dist, 'index.html'))) throw new Error('dist/index.html がありません。先に npm run build を実行してください');

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const releaseFiles = walk(dist).filter((p) => !relative(dist, p).startsWith(devPath));
const problems = [];
for (const file of releaseFiles) {
  const text = readFileSync(file, 'latin1');
  if (text.includes(marker)) problems.push(`${file}: Dev 版だけのコードが含まれています`);
  if (text.includes(libMarker)) problems.push(`${file}: ライブラリ（試作版だけ）のコードが含まれています`);
  if (text.includes(devPath)) problems.push(`${file}: Dev 版の場所が書かれています`);
  // Dev 版だけの画面（タグ欄・絞り込み・Dev の表示）の名残がないか
  for (const word of DEV_WORDS) {
    if (text.includes(word)) problems.push(`${file}: Dev 版だけの表示「${word}」が含まれています`);
  }
}

const devFiles = existsSync(join(dist, devPath)) ? walk(join(dist, devPath)) : [];
if (!devFiles.some((f) => readFileSync(f, 'latin1').includes(marker))) {
  problems.push(`dist/${devPath}: Dev 版のビルドが見つからないか、目印がありません`);
}

// Dev 版（試作版を除く）にライブラリが入っていないか
const devOnly = devFiles.filter((f) => !relative(dist, f).startsWith(nextPath));
for (const file of devOnly) {
  if (readFileSync(file, 'latin1').includes(libMarker)) problems.push(`${file}: Dev 版にライブラリ（試作版だけ）のコードが含まれています`);
}
const nextFiles = existsSync(join(dist, nextPath)) ? walk(join(dist, nextPath)) : [];
if (!nextFiles.some((f) => readFileSync(f, 'latin1').includes(libMarker))) {
  problems.push(`dist/${nextPath}: Dev 試作版のビルドが見つからないか、目印がありません`);
}

if (problems.length) {
  console.error('Release 版の確認に失敗しました:\n' + problems.map((p) => '  - ' + p).join('\n'));
  process.exit(1);
}
console.log(`OK: Release 版 ${releaseFiles.length} ファイルに Dev 版のコードは含まれていません。Dev 版 ${devOnly.length} ファイルにライブラリのコードは含まれていません`);
