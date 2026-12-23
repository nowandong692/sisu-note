import { describe, expect, it } from 'vitest';
import { BAND, TH, TW, TX, TY, classifyTap, directionFor, missDir8, missOctant, shotLabel } from './target';

const cx = TX + TW / 2;
const cy = TY + TH / 2;

describe('과녁 판정', () => {
  it('과녁 판 안은 관중이고 9등분이면 칸 번호를 남긴다', () => {
    expect(classifyTap(cx, cy, 'right', true)).toMatchObject({ hit: true, zone: 5 });
    expect(classifyTap(TX + 1, TY + 1, 'right', true)).toMatchObject({ hit: true, zone: 1 });
    expect(classifyTap(TX + TW - 1, TY + TH - 1, 'right', true)).toMatchObject({ hit: true, zone: 9 });
  });

  it('9등분을 끄면 관중 위치를 남기지 않는다', () => {
    expect(classifyTap(cx, cy, 'right', false)).toEqual({ hit: true, x: null, y: null, zone: null, side: null, level: null, direction: null });
  });

  it('우궁은 오른쪽이 앞남, 왼쪽이 뒤남', () => {
    expect(classifyTap(TX + TW + 10, cy, 'right', true)).toMatchObject({ hit: false, side: 'right', direction: '앞남', level: 1 });
    expect(classifyTap(TX - 10, cy, 'right', true)).toMatchObject({ hit: false, side: 'left', direction: '뒤남' });
  });

  it('좌궁은 반대', () => {
    expect(classifyTap(TX + TW + 10, cy, 'left', true)).toMatchObject({ direction: '뒤남' });
    expect(classifyTap(TX - 10, cy, 'left', true)).toMatchObject({ direction: '앞남' });
    expect(directionFor('over', 'left')).toBe('넘음');
  });

  it('위·아래와 빠진 정도(조금·많이)', () => {
    expect(classifyTap(cx, TY - 10, 'right', true)).toMatchObject({ side: 'over', direction: '넘음', level: 1 });
    expect(classifyTap(cx, TY + TH + BAND + 10, 'right', true)).toMatchObject({ side: 'short', direction: '짧음', level: 2 });
  });

  it('모서리는 더 많이 벗어난 쪽으로 판정한다', () => {
    expect(classifyTap(TX + TW + 30, TY - 5, 'right', true)).toMatchObject({ side: 'right' });
    expect(classifyTap(TX + TW + 5, TY - 30, 'right', true)).toMatchObject({ side: 'over' });
  });

  it('표시 이름', () => {
    expect(shotLabel(classifyTap(cx, cy, 'right', true), true)).toBe('관중 5');
    expect(shotLabel(classifyTap(cx, cy, 'right', true), false)).toBe('관중');
    expect(shotLabel(classifyTap(TX - BAND - 10, cy, 'right', true), true)).toBe('뒤남 많이');
  });

  it('불은 과녁 중심 기준 8방향으로 나눈다 (0 = 위, 시계 방향)', () => {
    const at = (x: number, y: number) => missOctant(classifyTap(x, y, 'right', true));
    expect(at(cx, TY - 10)).toBe(0);
    expect(at(TX + TW + 30, TY - 30)).toBe(1);
    expect(at(TX + TW + 10, cy)).toBe(2);
    expect(at(TX + TW + 30, TY + TH + 30)).toBe(3);
    expect(at(cx, TY + TH + 10)).toBe(4);
    expect(at(TX - 30, TY + TH + 30)).toBe(5);
    expect(at(TX - 10, cy)).toBe(6);
    expect(at(TX - 30, TY - 30)).toBe(7);
    expect(missOctant(classifyTap(cx, cy, 'right', true))).toBeNull();
  });

  it('과녁과 같은 높이로 빠지면 옆, 같은 폭으로 빠지면 위아래 (대각선 아님)', () => {
    const at = (x: number, y: number) => missOctant(classifyTap(x, y, 'right', true));
    // 과녁 높이 안: 아래 끝 가까이 왼쪽·오른쪽으로 빠져도 옆
    expect(at(TX - 8, TY + TH - 5)).toBe(6);
    expect(at(TX + TW + 8, TY + 5)).toBe(2);
    expect(at(TX - BAND - 20, TY + TH)).toBe(6);
    // 과녁 폭 안: 왼쪽 끝 가까이 아래·위로 빠져도 위아래
    expect(at(TX + 5, TY + TH + 30)).toBe(4);
    expect(at(TX + TW - 5, TY - BAND - 20)).toBe(0);
    // 둘 다 벗어나면 대각선
    expect(at(TX - 5, TY + TH + 5)).toBe(5);
    const r = (x: number, y: number) => missDir8(classifyTap(x, y, 'right', true), 'right');
    expect(r(TX - 8, TY + TH - 5)).toBe('뒤남');
    expect(r(TX + 5, TY + TH + 30)).toBe('짧음');
  });

  it('불 이름은 사수 기준 8방향 (대각선은 앞넘음·앞짧음·뒤넘음·뒤짧음)', () => {
    const cy = TY + TH / 2;
    const r = (x: number, y: number) => missDir8(classifyTap(x, y, 'right', true), 'right');
    expect(r(TX + TW + 30, TY - 30)).toBe('앞넘음');
    expect(r(TX + TW + 30, TY + TH + 30)).toBe('앞짧음');
    expect(r(TX - 30, TY + TH + 30)).toBe('뒤짧음');
    expect(r(TX - 30, TY - 30)).toBe('뒤넘음');
    expect(r(TX + TW + 10, cy)).toBe('앞남');
    // 좌궁은 왼쪽이 앞
    expect(missDir8(classifyTap(TX - 30, TY - 30, 'left', true), 'left')).toBe('앞넘음');
    // 넘음으로 저장된 불은 지금 설정(hand)으로 앞·뒤를 정한다
    const over = classifyTap(TX + TW + 30, TY - 40, 'left', true);
    expect(over.direction).toBe('넘음');
    expect(missDir8(over, 'left')).toBe('뒤넘음');
    expect(missDir8(over)).toBe('넘음');
    expect(shotLabel(classifyTap(TX + TW + 30, TY - 30, 'right', true), true, 'right')).toBe('앞넘음 조금');
    expect(shotLabel(classifyTap(TX + TW + BAND + 20, TY - BAND - 20, 'right', true), true, 'right')).toBe('앞넘음 많이');
  });
});
