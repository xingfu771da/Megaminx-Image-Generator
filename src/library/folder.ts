/**
 * 共有フォルダとの連携（B-02。Q2：PC の同期フォルダを直接読み書き）。
 * Google ドライブや Dropbox などの PC アプリで同期しているフォルダを、Chrome / Edge から開いて読み書きする。
 * スマホや、この機能のないブラウザでは使えない（これまでどおり PNG を選んで読み込む）。
 */

/* ブラウザの File System Access API（型はここで最小限だけ書く） */
export interface DirHandle {
  kind: 'directory';
  name: string;
  values(): AsyncIterable<DirHandle | FileHandle>;
  getDirectoryHandle(name: string, o?: { create?: boolean }): Promise<DirHandle>;
  getFileHandle(name: string, o?: { create?: boolean }): Promise<FileHandle>;
  queryPermission?(o: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission?(o: { mode: 'readwrite' }): Promise<PermissionState>;
}
export interface FileHandle {
  kind: 'file';
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<{ write(d: BlobPart): Promise<void>; close(): Promise<void> }>;
}
type Picker = (o?: { mode?: 'readwrite'; id?: string }) => Promise<DirHandle>;

export const EXPORT_FOLDER_PREFIX = '書き出し_';

export function folderSupported(): boolean {
  return typeof window !== 'undefined' && typeof (window as unknown as { showDirectoryPicker?: Picker }).showDirectoryPicker === 'function';
}

export async function pickFolder(): Promise<DirHandle> {
  return (window as unknown as { showDirectoryPicker: Picker }).showDirectoryPicker({ mode: 'readwrite', id: 'megaminx-shared' });
}

/** 読み書きの許可があるか。gesture が true（ボタンを押したとき）なら、無ければ許可を求める */
export async function ensurePermission(dir: DirHandle, gesture: boolean): Promise<boolean> {
  if (!dir.queryPermission) return true;
  if ((await dir.queryPermission({ mode: 'readwrite' })) === 'granted') return true;
  if (!gesture || !dir.requestPermission) return false;
  return (await dir.requestPermission({ mode: 'readwrite' })) === 'granted';
}

/** フォルダの中の PNG を、下のフォルダまでたどって集める（書き出し用のフォルダと隠しフォルダは飛ばす） */
export async function scanPngs(dir: DirHandle, base = ''): Promise<{ path: string; file: File }[]> {
  const out: { path: string; file: File }[] = [];
  for await (const h of dir.values()) {
    if (h.name.startsWith('.')) continue;
    const path = base ? `${base}/${h.name}` : h.name;
    if (h.kind === 'directory') {
      if (!base && h.name.startsWith(EXPORT_FOLDER_PREFIX)) continue;
      out.push(...await scanPngs(h, path));
    } else if (/\.png$/i.test(h.name)) {
      out.push({ path, file: await h.getFile() });
    }
  }
  return out;
}

async function parentDir(root: DirHandle, path: string, create: boolean): Promise<{ dir: DirHandle; name: string }> {
  const parts = path.split('/').filter(Boolean);
  const name = parts.pop()!;
  let dir = root;
  for (const p of parts) dir = await dir.getDirectoryHandle(p, { create });
  return { dir, name };
}

/** フォルダの中のファイルを読む。無ければ null */
export async function readFileAt(root: DirHandle, path: string): Promise<Uint8Array | null> {
  try {
    const { dir, name } = await parentDir(root, path, false);
    const f = await (await dir.getFileHandle(name)).getFile();
    return new Uint8Array(await f.arrayBuffer());
  } catch {
    return null;
  }
}

/** フォルダの中にファイルを書く（途中のフォルダも作る。同じ名前のファイルは上書き） */
export async function writeFileAt(root: DirHandle, path: string, bytes: Uint8Array): Promise<void> {
  const { dir, name } = await parentDir(root, path, true);
  const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
  await w.write(bytes as BlobPart);
  await w.close();
}

/** 同じ名前のファイルがあれば _2, _3 … を付けた空いている道筋にする */
export async function freePath(root: DirHandle, path: string): Promise<string> {
  const m = path.match(/^(.*?)(\.png)?$/i)!;
  let candidate = path;
  for (let n = 2; await readFileAt(root, candidate); n++) candidate = `${m[1]}_${n}.png`;
  return candidate;
}

/* 開いたフォルダを覚えておく（次に開いたときにつなぎ直せるように）。IndexedDB に保存する */
function db(name: string): Promise<IDBDatabase> {
  return new Promise((ok, ng) => {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('handles');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ng(r.error);
  });
}

export async function rememberFolder(dbName: string, dir: DirHandle | null): Promise<void> {
  try {
    const d = await db(dbName);
    await new Promise<void>((ok, ng) => {
      const t = d.transaction('handles', 'readwrite');
      if (dir) t.objectStore('handles').put(dir, 'shared'); else t.objectStore('handles').delete('shared');
      t.oncomplete = () => ok();
      t.onerror = () => ng(t.error);
    });
    d.close();
  } catch { /* 覚えられなくても、今回は使える */ }
}

export async function recallFolder(dbName: string): Promise<DirHandle | null> {
  try {
    const d = await db(dbName);
    const v = await new Promise<DirHandle | null>((ok) => {
      const r = d.transaction('handles').objectStore('handles').get('shared');
      r.onsuccess = () => ok((r.result as DirHandle | undefined) ?? null);
      r.onerror = () => ok(null);
    });
    d.close();
    return v;
  } catch {
    return null;
  }
}
