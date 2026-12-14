import { describe, expect, it } from 'vitest';
import { baseFileName, defaultFileName, sanitizeFileName, uniqueFileNames } from '../src/core/fileName';

const created = new Date(2026, 10, 30, 22, 15); // 2026-11-30 22:15（ローカル時刻）

describe('defaultFileName', () => {
  it('作成日時_IDの先頭4文字になる', () => {
    expect(defaultFileName(created, 'c04e9a1b-0000-4000-8000-000000000000')).toBe('2026-11-30_2215_c04e');
  });
});

describe('sanitizeFileName', () => {
  it('使えない文字を - に置き換える', () => {
    expect(sanitizeFileName('S2L/ペア:分離*?')).toBe('S2L-ペア-分離--');
  });
  it('前後の空白と末尾のピリオドを取り除く', () => {
    expect(sanitizeFileName('  OLL 1.  ')).toBe('OLL 1');
  });
});

describe('baseFileName', () => {
  const src = { id: 'c04e9a1b', createdAt: created, view: 'top' as const };
  it('空欄なら既定の名前', () => {
    expect(baseFileName({ ...src, fileName: '' })).toBe('2026-11-30_2215_c04e');
    expect(baseFileName({ ...src, fileName: '   ' })).toBe('2026-11-30_2215_c04e');
  });
  it('入力された名前を使い、.png は二重に付けない', () => {
    expect(baseFileName({ ...src, fileName: 'S2L-12.png' })).toBe('S2L-12');
  });
  it('付け方のルール', () => {
    expect(baseFileName({ ...src, fileName: 'S2L-12' }, 'withView')).toBe('S2L-12_overhead');
    expect(baseFileName({ ...src, fileName: 'S2L-12', view: 'persp' }, 'withView')).toBe('S2L-12_front');
    expect(baseFileName({ ...src, fileName: 'S2L-12' }, 'withDate', new Date(2026, 11, 2))).toBe('2026-12-02_S2L-12');
  });
});

describe('uniqueFileNames', () => {
  it('重複に _2, _3 を付け、.png を付ける', () => {
    expect(uniqueFileNames(['a', 'b', 'a', 'A', 'a_2'])).toEqual(['a.png', 'b.png', 'a_2.png', 'A_3.png', 'a_2_2.png']);
  });
});
