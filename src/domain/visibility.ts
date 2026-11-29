/**
 * 공개 범위: 다른 궁사가 랭킹이나 활쏜얘기에서 내 기록을 볼 때 무엇을 보일지.
 * 닉네임과 기간 합계(순, 관중, 15시 평균)는 늘 보인다. 숨김은 서버가 한다 (021_visibility.sql).
 */
export type VisLevel = 'all' | 'club' | 'none';
export type VisKey = 'range' | 'dan' | 'grade' | 'ends' | 'time';
export type Visibility = Record<VisKey, VisLevel>;

export const VIS_LEVELS: [VisLevel, string][] = [['all', '전체'], ['club', '우리 활터'], ['none', '나만']];

export const VIS_ITEMS: { key: VisKey; label: string; desc: string }[] = [
  { key: 'range', label: '소속 활터', desc: '랭킹, 기록 창, 활쏜얘기' },
  { key: 'dan', label: '단', desc: '단 표시와 무궁화' },
  { key: 'grade', label: '등급·칭호', desc: '등급 과녁과 대표 칭호' },
  { key: 'ends', label: '순별 기록', desc: '날짜별 순과 관중' },
  { key: 'time', label: '습사 시각', desc: '언제 쐈는지와 습사 시간' },
];

export const DEFAULT_VISIBILITY: Visibility = { range: 'all', dan: 'all', grade: 'all', ends: 'all', time: 'all' };

const isLevel = (v: unknown): v is VisLevel => v === 'all' || v === 'club' || v === 'none';

/** 저장된 값에서 공개 범위를 읽는다. 없거나 모르는 값은 전체 공개 */
export function visibilityOf(v: Partial<Record<string, unknown>> | null | undefined): Visibility {
  const out = { ...DEFAULT_VISIBILITY };
  for (const { key } of VIS_ITEMS) if (isLevel(v?.[key])) out[key] = v[key] as VisLevel;
  return out;
}

export const sameVisibility = (a: Visibility | null | undefined, b: Visibility | null | undefined) =>
  !!a && !!b && VIS_ITEMS.every(({ key }) => a[key] === b[key]);

/** 하나라도 전체 공개가 아닌지 */
export const restricted = (v: Visibility) => VIS_ITEMS.some(({ key }) => v[key] !== 'all');

/** set_visibility에 보낼 값 */
export const visibilityArgs = (key: string, v: Visibility) =>
  ({ p_key: key, p_range: v.range, p_dan: v.dan, p_grade: v.grade, p_ends: v.ends, p_time: v.time });

/** 소속 활터가 없으면 '우리 활터'는 나만과 같다 */
export function visNote(v: Visibility, club: string | null | undefined): string | null {
  if (club) return null;
  return VIS_ITEMS.some(({ key }) => v[key] === 'club') ? '소속 활터를 정하지 않아 "우리 활터"로 둔 항목은 나만 봅니다.' : null;
}
