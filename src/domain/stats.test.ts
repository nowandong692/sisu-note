import { describe, expect, it } from 'vitest';
import { endSets, setAfter, missLean, weatherLean, byWeather, byWindDir, tempBand, monthlyStats, byBowAndRing, byGear, hitDistribution, missBreakdown, shotPositionRates, shotsAt, zoneCounts, summarize, weekStart, weeklyTrend, trendSeries } from './stats';
import { endsToCsv } from './csv';
import { sampleData } from './sample';
import { TH, TW, TX, TY, classifyTap } from './target';
import type { End, Shot } from './types';

const H: Shot = { hit: true, x: null, y: null, zone: null, side: null, level: null, direction: null };
// 위치 없이 네 방향만 남긴 불 (우궁 기준 쪽)
const SIDE = { 앞남: 'right', 뒤남: 'left', 넘음: 'over', 짧음: 'short' } as const;
const M = (direction: NonNullable<Shot['direction']>, level: 1 | 2 = 1): Shot => ({ hit: false, x: null, y: null, zone: null, side: SIDE[direction], level, direction });
/** 과녁 그림에서 누른 위치로 만든 불 */
const P = (x: number, y: number, hand: 'right' | 'left' = 'right'): Shot => classifyTap(x, y, hand, true);

function end(date: string, shots: Shot[], bowId = 'b1', ringId = 'r1'): End {
  return { id: Math.random().toString(), date, recordedAt: 0, bowId, ringId, arrowId: null, shots, tags: [], memo: '', updatedAt: 0 };
}

describe('통계', () => {
  const ends = [
    end('2026-11-02', [H, H, H, H, H]),
    end('2026-11-03', [H, M('앞남'), H, M('뒤남', 2), H]),
    end('2026-11-10', [M('넘음'), M('짧음'), H, H, M('앞남', 2)], 'b2', 'r2'),
  ];

  it('요약: 순, 중, 순당 평균, 중률, 몰기', () => {
    expect(summarize(ends)).toEqual({ ends: 3, hits: 10, perEnd: 10 / 3, rate: 10 / 15, perfect: 1 });
    expect(summarize([])).toMatchObject({ ends: 0, perEnd: 0, rate: 0 });
  });

  it('탄착 분포: 전체 또는 한 시만 모은다', () => {
    expect(shotsAt(ends)).toHaveLength(15);
    expect(shotsAt(ends, 0).map((s) => s.hit)).toEqual([true, true, false]);
    expect(shotsAt(ends, 4).map((s) => s.direction)).toEqual([null, null, '앞남']);
    const z = { ...H, zone: 5 };
    const zs = [end('2026-11-11', [z, H, z, H, H])];
    expect(zoneCounts(zs)[4]).toBe(2);
    expect(zoneCounts(zs, 0)[4]).toBe(1);
    expect(zoneCounts(zs, 1)[4]).toBe(0);
  });

  it('주 시작은 월요일', () => {
    expect(weekStart('2026-11-12')).toBe('2026-11-09');
    expect(weekStart('2026-11-09')).toBe('2026-11-09');
    expect(weekStart('2026-11-08')).toBe('2026-11-02');
    expect(weeklyTrend(ends).map((w) => w.week)).toEqual(['2026-11-02', '2026-11-09']);
  });

  it('추이: 날짜별·주별·월별로 묶고, 흐름선은 최근 점들의 순 가중 평균', () => {
    expect(trendSeries(ends, 'day').map((p) => [p.key, p.ends, p.hits])).toEqual([['2026-11-02', 1, 5], ['2026-11-03', 1, 3], ['2026-11-10', 1, 2]]);
    const w = trendSeries(ends, 'week');
    expect(w.map((p) => [p.key, p.days, p.ends, p.perfect])).toEqual([['2026-11-02', 2, 2, 1], ['2026-11-09', 1, 1, 0]]);
    expect(w[1].smooth).toBeCloseTo(10 / 3);
    expect(trendSeries(ends, 'day', 2).map((p) => p.smooth)).toEqual([5, 4, 2.5]);
    expect(trendSeries(ends, 'month').map((p) => p.key)).toEqual(['2026-11']);
  });

  it('월별 통계: 습사일 수와 순당 평균, 최근 달이 먼저', () => {
    const rows = monthlyStats([...ends, end('2026-10-30', [H, H, H, M('짧음'), M('짧음')])]);
    expect(rows.map((r) => r.month)).toEqual(['2026-11', '2026-10']);
    expect(rows[0]).toMatchObject({ days: 3, ends: 3, hits: 10, perfect: 1 });
    expect(rows[1]).toMatchObject({ days: 1, ends: 1, perEnd: 3 });
  });

  it('중 수 분포와 시 위치별 중률', () => {
    expect(hitDistribution(ends)).toEqual([0, 0, 1, 1, 0, 1]);
    expect(shotPositionRates(ends)).toEqual([2 / 3, 1 / 3, 1, 2 / 3, 2 / 3]);
  });

  it('불 방향은 조금·많이로 나눈다', () => {
    const m = missBreakdown(ends);
    expect(m.total).toBe(5);
    expect(m.byDir['앞남']).toEqual({ 1: 1, 2: 1 });
    expect(m.byDir['뒤남']).toEqual({ 1: 0, 2: 1 });
  });

  it('위치를 남긴 불은 대각선까지 8방향으로 센다', () => {
    const list = [end('2026-11-02', [P(TX + TW + 30, TY - 30), P(TX - 30, TY + TH + 30), P(TX + TW + 10, TY + TH / 2), P(TX + TW + 30, TY - 30, 'left'), H])];
    const m = missBreakdown(list, 'right');
    expect(m.total).toBe(4);
    expect(m.byDir['앞넘음'][1]).toBe(1);
    expect(m.byDir['뒤짧음'][1]).toBe(1);
    expect(m.byDir['앞남'][1]).toBe(1);
    expect(m.byDir['뒤넘음'][1]).toBe(1); // 좌궁으로 기록한 오른쪽 위는 뒤넘음
    const lean = missLean([end('2026-11-03', [P(TX + TW + 30, TY - 30), H, H, H, H])], 'right');
    expect(lean.front).toBeCloseTo(Math.SQRT1_2);
    expect(lean.over).toBeCloseTo(Math.SQRT1_2);
  });

  it('장비별 비교는 표본이 적으면 순위에서 뺀다', () => {
    const rows = byGear(ends, 'bow');
    expect(rows.every((r) => !r.enough)).toBe(true);
    expect(byBowAndRing(ends).map((r) => r.key)).toContain('b2|r2');
  });

  it('날씨별 비교는 그 항목을 남긴 순만 센다', () => {
    const w = (wind: '약함' | '강함', temp: number | null) => ({ sky: null, temp, wind, windDir: null });
    const list = [
      { ...end('2026-11-02', [H, H, H, H, H]), weather: w('약함', 12) },
      { ...end('2026-11-03', [H, M('앞남'), H, H, H]), weather: w('강함', -2) },
      end('2026-11-04', [H, H, M('짧음'), H, H]),
    ];
    expect(byWeather(list, 'wind').map((r) => [r.key, r.ends])).toEqual([['약함', 1], ['강함', 1]]);
    expect(byWeather(list, 'sky')).toEqual([]);
    expect(byWeather(list, 'temp').map((r) => r.key).sort()).toEqual(['10~19°', '영하']);
    expect(tempBand(null)).toBe('');
  });

  it('날씨별 불 치우침: 평균 방향과 비율', () => {
    const w = (sky: '맑음' | '비') => ({ sky, temp: null, wind: null, windDir: null });
    const list = [
      { ...end('2026-11-02', [M('앞남'), M('앞남'), M('넘음'), H, H]), weather: w('맑음') },
      { ...end('2026-11-03', [M('앞남'), M('뒤남'), H, H, H]), weather: w('맑음') },
      { ...end('2026-11-04', [M('짧음', 2), H, H, H, H]), weather: w('비') },
      end('2026-11-05', [M('짧음'), H, H, H, H]),
    ];
    const rows = weatherLean(list, 'sky');
    expect(rows.map((r) => [r.key, r.ends, r.total])).toEqual([['맑음', 2, 5], ['비', 1, 1]]);
    expect(rows[0].front).toBeCloseTo(2 / 5);
    expect(rows[0].over).toBeCloseTo(1 / 5);
    expect(rows[1]).toMatchObject({ front: 0, over: -1 });
    expect(missLean([end('2026-11-06', [H, H, H, H, H])])).toMatchObject({ total: 0, front: 0, over: 0 });
    expect(weatherLean(list, 'wind')).toEqual([]);
  });

  it('바람 방향별로 성적과 불 방향을 센다', () => {
    const w = (windDir: '맞바람' | '뒷바람', wind: '약함' | '없음' = '약함') => ({ sky: null, temp: null, wind, windDir });
    const list = [
      { ...end('2026-11-01', [H, M('짧음'), M('짧음'), M('앞남', 2), H]), weather: w('맞바람') },
      { ...end('2026-11-02', [H, H, H, M('넘음'), H]), weather: w('뒷바람') },
      { ...end('2026-11-03', [M('짧음'), H, H, H, H]), weather: w('맞바람', '없음') },
      end('2026-11-04', [H, H, H, H, H]),
    ];
    const rows = byWindDir(list);
    expect(rows.map((r) => [r.dir, r.ends, r.missTotal])).toEqual([['맞바람', 1, 3], ['뒷바람', 1, 1]]);
    expect(rows[0].miss).toEqual({ 앞남: 1, 뒤남: 0, 넘음: 0, 짧음: 2, 앞넘음: 0, 앞짧음: 0, 뒤넘음: 0, 뒤짧음: 0 });
  });

  it('예시 데이터는 매번 같은 기록을 만든다', () => {
    const now = new Date(2026, 10, 12);
    const a = sampleData(now), b = sampleData(now);
    expect(a.ends.length).toBe(b.ends.length);
    expect(a.ends.length).toBeGreaterThan(50);
    expect(a.ends.map((e) => e.shots.map((s) => s.hit))).toEqual(b.ends.map((e) => e.shots.map((s) => s.hit)));
  });

  it('CSV는 별명과 시별 결과를 담는다', () => {
    const csv = endsToCsv(ends, [{ id: 'b1', category: 'bow', nickname: '검은 활, 45호', startedOn: '', archived: false, updatedAt: 0 }]);
    const lines = csv.split('\n');
    expect(lines[0]).toBe('날짜,활터,활,깍지,화살,현,중,1시,2시,3시,4시,5시,날씨,기온,바람,태그,메모');
    expect(lines[1]).toContain('"검은 활, 45호"');
    expect(lines[2]).toContain('뒤남(많이)');
  });
});

describe('3순 묶음', () => {
  const e = (n: number) => end('2026-11-30', Array.from({ length: 5 }, (_, i) => (i < n ? H : M('앞남'))));
  it('3순씩 묶어 시수를 더하고, 마지막 묶음은 쏜 만큼만', () => {
    expect(endSets([e(3), e(5), e(2), e(4), e(1)])).toEqual([
      { from: 1, to: 3, ends: 3, hits: 10 },
      { from: 4, to: 5, ends: 2, hits: 5 },
    ]);
    expect(endSets([])).toEqual([]);
  });
  it('4순째부터 3순마다와 마지막 순 뒤에만 붙인다', () => {
    const five = endSets([e(1), e(1), e(1), e(1), e(1)]);
    expect([0, 1, 2, 3, 4].map((i) => setAfter(five, i, 5)?.to ?? null)).toEqual([null, null, 3, null, 5]);
    const three = endSets([e(1), e(1), e(1)]);
    expect(setAfter(three, 2, 3)).toBeNull();
  });
});
