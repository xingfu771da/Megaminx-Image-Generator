import { describe, expect, it } from 'vitest';
import { buildMegaminx } from '../src/core/geometry';
import { DEFAULT_HEX, faceColors } from '../src/core/scheme';
import { History, clearAll, emptyState, resolveColors, setCenterMode, tapSticker } from '../src/editor/state';

const model = buildMegaminx();
const fc = faceColors(model);
const red = { kind: 'color', color: 'red' } as const;

describe('塗る', () => {
  it('タップで塗り、同じ色なら変化なし、消しゴムで消す', () => {
    const s1 = tapSticker(emptyState(), '3:e2', red)!;
    expect(s1.stickers['3:e2']).toBe('red');
    expect(tapSticker(s1, '3:e2', red)).toBeNull();
    const s2 = tapSticker(s1, '3:e2', { kind: 'eraser' })!;
    expect(s2.stickers).toEqual({});
  });
  it('センターは手動モードのときだけタップで切り替わる', () => {
    expect(tapSticker(emptyState(), '4:center', red)).toBeNull();
    const manual = setCenterMode(emptyState(), 'manual')!;
    const on = tapSticker(manual, '4:center', red)!;
    expect(on.manualCenters).toEqual([4]);
    expect(tapSticker(on, '4:center', red)!.manualCenters).toEqual([]);
  });
});

describe('センターの色（A-10, A-11）', () => {
  it('自動：12 個すべて配色どおり', () => {
    const c = resolveColors(emptyState(), model, fc, DEFAULT_HEX);
    expect(Object.keys(c).filter((k) => k.endsWith(':center'))).toHaveLength(12);
    expect(c['0:center']).toBe(DEFAULT_HEX.white);
  });
  it('なし：センターは塗らない', () => {
    const c = resolveColors(setCenterMode(emptyState(), 'none')!, model, fc, DEFAULT_HEX);
    expect(Object.keys(c)).toHaveLength(0);
  });
  it('配色を変えるとセンターも変わる', () => {
    const c = resolveColors(emptyState(), model, fc, { ...DEFAULT_HEX, white: '#eeeeee' });
    expect(c['0:center']).toBe('#eeeeee');
  });
});

describe('元に戻す／やり直し', () => {
  it('履歴をたどれる', () => {
    const h = new History(emptyState());
    h.push(tapSticker(h.value, '1:c0', red)!);
    h.push(clearAll(h.value)!);
    expect(h.value.stickers).toEqual({});
    h.undo();
    expect(h.value.stickers['1:c0']).toBe('red');
    h.redo();
    expect(h.value.stickers).toEqual({});
    expect(h.canRedo).toBe(false);
  });
});
