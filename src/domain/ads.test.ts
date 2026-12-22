import { describe, expect, it } from 'vitest';
import { bannerWanted, type BannerInput } from './ads';

const base: BannerInput = { native: true, billingReady: true, adFree: false, onAdScreen: true, sheetOpen: false, typing: false };

describe('bannerWanted', () => {
  it('앱에서 구독하지 않고 기록과 통계 화면을 보면 띄운다', () => {
    expect(bannerWanted(base)).toBe(true);
  });
  it('웹에서는 띄우지 않는다', () => {
    expect(bannerWanted({ ...base, native: false })).toBe(false);
  });
  it('광고 제거 구독 중이면 띄우지 않는다', () => {
    expect(bannerWanted({ ...base, adFree: true })).toBe(false);
  });
  it('구독 확인 전에는 띄우지 않는다', () => {
    expect(bannerWanted({ ...base, billingReady: false })).toBe(false);
  });
  it('다른 탭, 열린 창, 글쓰기 중에는 숨긴다', () => {
    expect(bannerWanted({ ...base, onAdScreen: false })).toBe(false);
    expect(bannerWanted({ ...base, sheetOpen: true })).toBe(false);
    expect(bannerWanted({ ...base, typing: true })).toBe(false);
  });
});
