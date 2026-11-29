import { describe, expect, it } from 'vitest';
import { DEFAULT_VISIBILITY, restricted, sameVisibility, visibilityArgs, visibilityOf, visNote } from './visibility';

describe('공개 범위', () => {
  it('없으면 모두 전체 공개', () => {
    expect(visibilityOf(undefined)).toEqual(DEFAULT_VISIBILITY);
    expect(restricted(visibilityOf(null))).toBe(false);
  });
  it('모르는 값은 전체로, 아는 값은 그대로', () => {
    const v = visibilityOf({ range: 'club', dan: 'secret', time: 'none' });
    expect(v).toEqual({ range: 'club', dan: 'all', grade: 'all', ends: 'all', time: 'none' });
    expect(restricted(v)).toBe(true);
  });
  it('같은지 견준다', () => {
    expect(sameVisibility(DEFAULT_VISIBILITY, { ...DEFAULT_VISIBILITY })).toBe(true);
    expect(sameVisibility(DEFAULT_VISIBILITY, { ...DEFAULT_VISIBILITY, ends: 'none' })).toBe(false);
    expect(sameVisibility(undefined, DEFAULT_VISIBILITY)).toBe(false);
  });
  it('서버에 보낼 값', () => {
    expect(visibilityArgs('k', { ...DEFAULT_VISIBILITY, time: 'none' }))
      .toEqual({ p_key: 'k', p_range: 'all', p_dan: 'all', p_grade: 'all', p_ends: 'all', p_time: 'none' });
  });
  it('소속이 없을 때 우리 활터 안내', () => {
    const v = { ...DEFAULT_VISIBILITY, ends: 'club' as const };
    expect(visNote(v, null)).toContain('나만');
    expect(visNote(v, '송림정')).toBeNull();
    expect(visNote(DEFAULT_VISIBILITY, null)).toBeNull();
  });
});
