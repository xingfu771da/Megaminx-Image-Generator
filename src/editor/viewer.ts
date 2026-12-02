/**
 * M1：メガミンクスの図を表示する。プリセット視点の切り替えと、見本の配色の表示切り替え。
 * 塗る操作（M2）と自由回転（M3）は次の段階で追加する。
 */
import { buildMegaminx } from '../core/geometry';
import { VIEW_PRESETS, type PresetName } from '../core/camera';
import { renderSvg } from '../core/render';
import { SAMPLE_COLORS } from './samples';

const model = buildMegaminx();

export function mountViewer(root: HTMLElement): void {
  let preset: PresetName = 'top';
  let showSample = true;

  const figure = document.createElement('div');
  figure.className = 'viewer-figure';
  figure.setAttribute('role', 'img');
  figure.setAttribute('aria-label', 'メガミンクスの図');

  const bar = document.createElement('div');
  bar.className = 'viewer-bar';
  const buttons = (['top', 'persp'] as PresetName[]).map((name) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = name === 'top' ? '上面図' : '斜視図';
    b.addEventListener('click', () => { preset = name; draw(); });
    return b;
  });
  const sample = document.createElement('label');
  sample.className = 'viewer-sample';
  const cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.checked = showSample;
  cb.addEventListener('change', () => { showSample = cb.checked; draw(); });
  sample.append(cb, document.createTextNode('見本の色を表示'));
  bar.append(...buttons, sample);

  root.append(figure, bar);

  function draw(): void {
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String((i === 0 ? 'top' : 'persp') === preset)));
    figure.innerHTML = renderSvg(model, {
      view: VIEW_PRESETS[preset],
      colors: showSample ? SAMPLE_COLORS[preset] : {},
    });
  }
  draw();
}
