import { describe, expect, it } from 'vitest';
import { addTag, filterOptions, matchesTag, normalizeTag, removeTag, usedTags } from '../src/dev/tags';

describe('タグ', () => {
  it('空白や全角の区切りを整える', () => {
    expect(normalizeTag('  S2L ／ ペア分離 ')).toBe('S2L/ペア分離');
    expect(normalizeTag('a//b/')).toBe('a/b');
    expect(normalizeTag(' / ')).toBe('');
  });
  it('追加は重複しない・削除できる', () => {
    let t = addTag([], 'OLL');
    t = addTag(t, ' OLL ');
    t = addTag(t, 'S2L/ペア分離');
    expect(t).toEqual(['OLL', 'S2L/ペア分離']);
    expect(removeTag(t, 'OLL')).toEqual(['S2L/ペア分離']);
  });
  it('よく使う順に候補を出す', () => {
    expect(usedTags([{ tags: ['b', 'a'] }, { tags: ['a'] }, {}])).toEqual(['a', 'b']);
  });
  it('親のタグで子のタグの図も絞り込める', () => {
    expect(matchesTag(['S2L/ペア分離'], 'S2L')).toBe(true);
    expect(matchesTag(['S2L2'], 'S2L')).toBe(false);
    expect(matchesTag(['S2L'], 'S2L/ペア分離')).toBe(false);
  });
  it('絞り込みの選択肢は親も含めて階層順', () => {
    const opts = filterOptions([{ tags: ['S2L/ペア分離'] }, { tags: ['S2L/基本', 'OLL'] }, { tags: ['S2L'] }]);
    expect(opts.map((o) => [o.tag, o.depth, o.count])).toEqual([
      ['OLL', 0, 1], ['S2L', 0, 3], ['S2L/ペア分離', 1, 1], ['S2L/基本', 1, 1],
    ]);
  });
});
