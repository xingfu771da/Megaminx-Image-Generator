/**
 * 整理して書き出し（B-20〜B-24）。ここは計算だけ（画面やファイルの保存は ui.ts）。
 */
import type { DiagramDoc } from '../core/document';
import { baseFileName, sanitizeFileName, uniqueFileNames, type NamingRule } from '../core/fileName';
import { renderDoc, viewKind } from '../editor/docRender';
import type { AppSettings } from '../editor/store';
import { docTags } from '../dev/tags';
import { entryName, type LibEntry } from './store';
import type { TreeNode } from './relations';

/** 公開用（B-24）：図の再編集に必要な情報だけを残し、タグ・親・メモなど仲間内の情報を取り除く */
export function publicDoc(doc: DiagramDoc): DiagramDoc {
  const keep = ['formatVersion', 'id', 'fileName', 'stickers', 'centerMode', 'manualCenters', 'markers', 'centerColors', 'view', 'texts', 'scheme', 'createdAt', 'updatedAt'];
  const out: Record<string, unknown> = {};
  for (const k of keep) if (doc[k] !== undefined) out[k] = doc[k];
  return out as DiagramDoc;
}

export const UNTAGGED_FOLDER = 'タグなし';

export interface ExportPlanOptions {
  rule: NamingRule;
  /** タグごとのフォルダに分ける（B-20）。タグが複数ある図は、すべてのタグのフォルダに複製する */
  byTag: boolean;
  /** 公開用（B-24） */
  public: boolean;
  today?: Date;
}

export interface PlannedFile { path: string; doc: DiagramDoc }

/** タグをフォルダの道筋にする（「/」の階層はそのままフォルダの階層に） */
export function tagFolder(tag: string): string {
  return tag.split('/').map((p) => sanitizeFileName(p) || '-').join('/');
}

/** 書き出すファイルの道筋を決める（B-20, B-21）。同じ道筋は _2, _3 を付けて分ける */
export function planExport(entries: LibEntry[], o: ExportPlanOptions): PlannedFile[] {
  const rows: { base: string; doc: DiagramDoc }[] = [];
  for (const e of entries) {
    const name = baseFileName({ fileName: entryName(e), id: e.doc.id, createdAt: new Date(e.doc.createdAt), view: viewKind(e.doc) }, o.rule, o.today ?? new Date());
    const tags = docTags(e.doc);
    const folders = o.byTag ? (tags.length ? tags.map(tagFolder) : [UNTAGGED_FOLDER]) : [''];
    const doc = o.public ? publicDoc(e.doc) : e.doc;
    for (const f of [...new Set(folders)]) rows.push({ base: f ? `${f}/${name}` : name, doc });
  }
  const paths = uniqueFileNames(rows.map((r) => r.base));
  return rows.map((r, i) => ({ path: paths[i], doc: r.doc }));
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

/** 描いた図（SVG）を、大きな SVG の中の決めた枠に置く */
function placeSvg(svg: string, x: number, y: number, w: number, h: number): string {
  return svg.replace(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="([^"]+)" width="[^"]+" height="[^"]+">/, `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="$1">`);
}

export interface OverviewOptions {
  title: string;
  /** タグとメモも載せる（仲間内向け）。公開する目次では載せない */
  details: boolean;
  settings: AppSettings;
}

export interface OverviewPage { svg: string; width: number; height: number }

const FONT = `font-family="'Noto Sans JP','Hiragino Sans','Yu Gothic',sans-serif"`;
const LIST_PER_PAGE = 40;
const TREE_PER_PAGE = 60;

function header(title: string, page: number, pages: number, width: number): string {
  const p = pages > 1 ? `（${page}／${pages}）` : '';
  return `<text x="40" y="58" font-size="30" font-weight="700" fill="#1c1917">${esc(title + p)}</text><line x1="40" y1="78" x2="${width - 40}" y2="78" stroke="#d6d3d1" stroke-width="2"/>`;
}

/** 一覧の目次（B-22）：4 列に並べた画像。多いときは 40 枚ずつのページに分ける */
export function overviewList(entries: LibEntry[], o: OverviewOptions): OverviewPage[] {
  const cols = 4, cell = 290, gap = 20, top = 100, side = 40;
  const textH = o.details ? 92 : 44;
  const width = side * 2 + cols * cell + (cols - 1) * gap;
  const pages: OverviewPage[] = [];
  const total = Math.max(1, Math.ceil(entries.length / LIST_PER_PAGE));
  for (let p = 0; p < total; p++) {
    const chunk = entries.slice(p * LIST_PER_PAGE, (p + 1) * LIST_PER_PAGE);
    const rows = Math.max(1, Math.ceil(chunk.length / cols));
    const height = top + rows * (cell + textH + gap) + 20;
    const parts = chunk.map((e, i) => {
      const x = side + (i % cols) * (cell + gap);
      const y = top + Math.floor(i / cols) * (cell + textH + gap);
      const out = [placeSvg(renderDoc(e.doc, o.settings, 400).svg, x, y, cell, cell),
        `<text x="${x + cell / 2}" y="${y + cell + 30}" font-size="22" font-weight="700" text-anchor="middle" fill="#1c1917">${esc(entryName(e))}</text>`];
      if (o.details) {
        const tags = docTags(e.doc).join('　');
        const memo = typeof e.doc.memo === 'string' ? e.doc.memo.split('\n')[0] : '';
        if (tags) out.push(`<text x="${x + cell / 2}" y="${y + cell + 58}" font-size="16" text-anchor="middle" fill="#3730a3">${esc(tags)}</text>`);
        if (memo) out.push(`<text x="${x + cell / 2}" y="${y + cell + 82}" font-size="15" text-anchor="middle" fill="#57534e">${esc(memo.length > 24 ? `${memo.slice(0, 24)}…` : memo)}</text>`);
      }
      return out.join('');
    });
    pages.push({ width, height, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" ${FONT}><rect width="100%" height="100%" fill="#fff"/>${header(o.title, p + 1, total, width)}${parts.join('')}</svg>` });
  }
  return pages;
}

/** 樹形図を、深さつきの 1 列に並べる */
export function flattenTree(nodes: TreeNode[], depth = 0): { id: string; depth: number; node: TreeNode }[] {
  return nodes.flatMap((n) => [{ id: n.id, depth, node: n }, ...flattenTree(n.children, depth + 1)]);
}

/** 樹形図の目次（B-22）：枝を線でつないだ 1 列。多いときは 60 行ずつのページに分ける */
export function overviewTree(nodes: TreeNode[], get: (id: string) => LibEntry, o: OverviewOptions): OverviewPage[] {
  const rows = flattenTree(nodes);
  const rowH = 130, thumb = 116, indent = 80, top = 100, side = 40;
  const maxDepth = rows.reduce((m, r) => Math.max(m, r.depth), 0);
  const width = Math.max(1000, side * 2 + maxDepth * indent + thumb + 520);
  const pages: OverviewPage[] = [];
  const total = Math.max(1, Math.ceil(rows.length / TREE_PER_PAGE));
  for (let p = 0; p < total; p++) {
    const chunk = rows.slice(p * TREE_PER_PAGE, (p + 1) * TREE_PER_PAGE);
    const height = top + chunk.length * rowH + 20;
    const parts = chunk.map((r, i) => {
      const e = get(r.id);
      const x = side + r.depth * indent;
      const y = top + i * rowH;
      const out: string[] = [];
      // 親（1 つ左の段）の図の真下から、この図の左までを線でつなぐ
      if (r.depth > 0) out.push(`<path d="M${x - indent + thumb / 2} ${y - rowH + thumb + 4} V${y + thumb / 2} H${x - 4}" fill="none" stroke="#a8a29e" stroke-width="2"/>`);
      out.push(placeSvg(renderDoc(e.doc, o.settings, 300).svg, x, y, thumb, thumb));
      out.push(`<text x="${x + thumb + 16}" y="${y + 44}" font-size="22" font-weight="700" fill="#1c1917">${esc(entryName(e))}</text>`);
      const marks = [r.node.otherParents ? 'ほかにも親あり' : '', r.node.unknownParent ? '不明な親あり' : ''].filter(Boolean).join('・');
      if (marks) out.push(`<text x="${x + thumb + 16}" y="${y + 70}" font-size="15" fill="#57534e">${esc(marks)}</text>`);
      if (o.details) {
        const tags = docTags(e.doc).join('　');
        if (tags) out.push(`<text x="${x + thumb + 16}" y="${y + 94}" font-size="15" fill="#3730a3">${esc(tags)}</text>`);
      }
      return out.join('');
    });
    pages.push({ width, height, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" ${FONT}><rect width="100%" height="100%" fill="#fff"/>${header(o.title, p + 1, total, width)}${parts.join('')}</svg>` });
  }
  return pages;
}

/** 印刷用ページ（B-22。ブラウザの印刷から PDF に保存できる） */
export function printPage(entries: LibEntry[], o: OverviewOptions): string {
  const cards = entries.map((e) => {
    const tags = o.details ? docTags(e.doc).map((t) => `<span class="tag">${esc(t)}</span>`).join('') : '';
    const memo = o.details && typeof e.doc.memo === 'string' && e.doc.memo.trim() ? `<p class="memo">${esc(e.doc.memo)}</p>` : '';
    return `<figure>${renderDoc(e.doc, o.settings, 400).svg}<figcaption><b>${esc(entryName(e))}</b>${tags ? `<div>${tags}</div>` : ''}${memo}</figcaption></figure>`;
  }).join('');
  return `<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>${esc(o.title)}</title><style>
body{font-family:'Noto Sans JP','Hiragino Sans','Yu Gothic',sans-serif;margin:16mm;color:#1c1917}
h1{font-size:18pt;margin:0 0 4mm;border-bottom:1px solid #d6d3d1;padding-bottom:2mm}
.hint{font-size:10pt;color:#57534e}
main{display:grid;grid-template-columns:repeat(4,1fr);gap:6mm}
figure{margin:0;break-inside:avoid;text-align:center}
svg{width:100%;height:auto}
figcaption{font-size:10pt}
.tag{display:inline-block;font-size:8pt;color:#3730a3;background:#e0e7ff;border-radius:3px;padding:0 4px;margin:1px}
.memo{font-size:8pt;color:#57534e;margin:2px 0 0;white-space:pre-wrap;text-align:left}
@media print{.hint{display:none}body{margin:0}@page{margin:12mm}}
</style></head><body><h1>${esc(o.title)}</h1><p class="hint">ブラウザの「印刷」から「PDF に保存」を選ぶと PDF にできます。</p><main>${cards}</main></body></html>`;
}
