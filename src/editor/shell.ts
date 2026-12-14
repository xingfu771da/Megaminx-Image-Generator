/**
 * 画面の外枠。作成・一覧・設定を画面下のタブで切り替える。
 */
import type { DiagramDoc } from '../core/document';
import { mountEditor, type EditorExtHost, type EditorExtension } from './editor';
import { mountGallery, type GalleryExtHost, type GalleryExtension } from './gallery';
import { mountSettings } from './settings';
import { Gallery, browserStorage, loadSettings, saveSettings, type AppSettings } from './store';
import { createToast, el } from './ui';

/** 外枠に足すタブ（試作版のライブラリなど） */
export interface ExtraTabHost {
  settings: AppSettings;
  /** 図を作成画面で開く */
  openInEditor(doc: DiagramDoc): void;
  toast(msg: string, action?: { label: string; run: () => void }): void;
}
export interface ExtraTab {
  id: string;
  label: string;
  icon: string;
  /** タブの中身。外枠が画面に入れる */
  node: HTMLElement;
  /** タブを開いたとき */
  onShow?(): void;
  /** 作成画面で図が変わったとき（一覧に保管するのと同じ時） */
  onDocChange?(doc: DiagramDoc): void;
}

export interface ShellOptions {
  /** 見出しの横に添える表示（Dev 版の「Dev」など）。Release 版では渡さない */
  badge?: HTMLElement;
  /** 端末内に保管するときの名前の頭。省略時は Release 版用の 'mig.release.'（Dev 版は 'mig.'） */
  storagePrefix?: string;
  /** Dev 版だけで表示する追加情報（設定画面のいちばん下） */
  extra?: HTMLElement;
  /** Dev 版だけの部品（Release 版では渡さない） */
  extensions?: {
    editor?: (host: EditorExtHost, allDocs: () => DiagramDoc[]) => EditorExtension;
    gallery?: (host: GalleryExtHost) => GalleryExtension;
    /** 「一覧」と「設定」の間に足すタブ */
    tabs?: (host: ExtraTabHost) => ExtraTab[];
  };
}

type Tab = string;

export function mountShell(root: HTMLElement, opts: ShellOptions): void {
  root.innerHTML = '';
  const storage = browserStorage();
  const prefix = opts.storagePrefix ?? 'mig.release.';
  const settings = loadSettings(storage, prefix);
  const gallery = new Gallery(storage, prefix);
  const toast = createToast();
  let warnedFull = false;

  const header = el('header', { className: 'app-header' }, el('h1', { textContent: 'Megaminx Image Generator' }));
  if (opts.badge) header.append(opts.badge);

  const views: Record<string, HTMLElement> = {
    editor: el('main', { className: 'app-main view' }),
    gallery: el('main', { className: 'app-main view' }),
    settings: el('main', { className: 'app-main view settings-view' }),
  };

  let extraTabs: ExtraTab[] = [];
  const putDoc = (doc: DiagramDoc) => {
    extraTabs.forEach((t) => t.onDocChange?.(doc));
    if (!gallery.put(doc) && !warnedFull) {
      warnedFull = true;
      toast.show('端末の保存領域がいっぱいで、一覧に保管できませんでした。不要な図を削除するか PNG で保存してください');
    }
  };

  const editor = mountEditor(views.editor, {
    settings,
    saveSettings: () => { saveSettings(storage, settings, prefix); settingsView.refresh(); },
    onChange: putDoc,
    onImport: (docs) => docs.forEach(putDoc),
    toast: toast.show,
    ...(opts.extensions?.editor ? { extension: (host: EditorExtHost) => opts.extensions!.editor!(host, () => gallery.list()) } : {}),
  });

  const galleryView = mountGallery(views.gallery, {
    gallery,
    settings,
    currentId: () => editor.currentId(),
    open: (doc) => { editor.flush(); editor.open(doc); show('editor'); },
    removedCurrent: () => editor.newDiagram({ quiet: true }),
    importPng: () => { show('editor'); views.editor.querySelector<HTMLInputElement>('input[type=file]')?.click(); },
    newDiagram: () => { editor.newDiagram(); show('editor'); },
    toast: toast.show,
    ...(opts.extensions?.gallery ? { extension: opts.extensions.gallery } : {}),
  });

  const settingsView = mountSettings(views.settings, {
    settings,
    changed: () => { saveSettings(storage, settings, prefix); editor.refresh(); },
  }, opts.extra);

  extraTabs = opts.extensions?.tabs?.({
    settings,
    openInEditor: (doc) => { editor.flush(); editor.open(doc); show('editor'); },
    toast: toast.show,
  }) ?? [];
  for (const t of extraTabs) {
    views[t.id] = el('main', { className: `app-main view ${t.id}-view` }, t.node);
  }

  const tabs: [Tab, string, string][] = [['editor', '作成', '✎'], ['gallery', '一覧', '▦'], ...extraTabs.map((t): [Tab, string, string] => [t.id, t.label, t.icon]), ['settings', '設定', '⚙']];
  const tabButtons = tabs.map(([tab, label, icon]) => {
    const b = el('button', { type: 'button', className: 'tab', onclick: () => show(tab) },
      el('span', { className: 'tab-icon', textContent: icon }), el('span', { textContent: label }));
    b.dataset.tab = tab;
    return b;
  });
  const nav = el('nav', { className: 'tabbar' }, ...tabButtons);
  nav.setAttribute('aria-label', '画面の切り替え');

  function show(tab: Tab): void {
    if (tab !== 'editor') editor.flush();
    Object.keys(views).forEach((k) => { views[k].hidden = k !== tab; });
    tabButtons.forEach((b) => b.setAttribute('aria-current', String(b.dataset.tab === tab)));
    if (tab === 'gallery') galleryView.refresh();
    extraTabs.find((t) => t.id === tab)?.onShow?.();
    window.scrollTo(0, 0);
  }

  root.append(header, ...tabs.map(([t]) => views[t]), nav, toast.node);

  // 前回の続きから開く（いちばん最近の図）
  const last = gallery.list()[0];
  if (last) editor.open(last);
  show('editor');

  // ページを閉じる前に保管する
  addEventListener('pagehide', () => editor.flush());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') editor.flush(); });
}
