import { useEffect, useState } from 'react';
import { Sheet } from './ui';
import { per15Of, periodLabel, periodStart, shiftPeriod, type RankPeriod } from '../domain/ranking';
import { formatDate, today } from '../domain/util';
import { formatDuration, spanLabel, spanOf, totalMinutes } from '../domain/session';
import { rpc } from '../platform/online';

interface ServerEnd { day: string; recorded_at: string; hits: boolean[] }

const PERIODS: [RankPeriod, string][] = [['day', '일간'], ['week', '주간'], ['month', '월간']];
const fmt1 = (n: number) => (Math.round(n * 10) / 10).toFixed(1);
const errText = (e: unknown) => (e instanceof Error ? e.message : '알 수 없는 오류가 났습니다.');

/**
 * 궁사 한 명의 기록: 그 기간에 올린 순을 날짜별로.
 * 겨루기 랭킹에서 궁사를 누를 때와 활쏜얘기에서 닉네임을 누를 때 함께 쓴다.
 * browse를 주면 시트 안에서 기간(일간·주간·월간)과 이전·다음 기간을 고를 수 있다.
 */
export function ArcherSheet({ name, range, period: p0, start: s0, totals, browse, onClose }: {
  name: string;
  range?: string | null;
  period: RankPeriod;
  start: string;
  /** 랭킹에서 이미 받은 그 기간 합계. 없으면 불러온 순으로 센다 */
  totals?: { ends: number; hits: number };
  browse?: boolean;
  onClose: () => void;
}) {
  const [period, setPeriod] = useState(p0);
  const [date, setDate] = useState(s0);
  const start = periodStart(date, period);
  const isCurrent = start === periodStart(today(), period);
  const [list, setList] = useState<ServerEnd[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    setList(null);
    setErr('');
    rpc<ServerEnd[]>('archer_ends', { p_nickname: name, p_period: period, p_date: start })
      .then((x) => { if (alive) setList(x); }, (e) => { if (alive) setErr(errText(e)); });
    return () => { alive = false; };
  }, [name, period, start]);
  const items = (list ?? []).map((e) => ({ date: e.day, recordedAt: Date.parse(e.recorded_at), hits: e.hits }));
  const days = [...new Set(items.map((e) => e.date))].sort().reverse();
  const t = totalMinutes(items);
  const given = totals && period === p0 && start === periodStart(s0, p0) ? totals : null;
  const sum = given ?? (list ? { ends: items.length, hits: items.reduce((a, e) => a + e.hits.filter(Boolean).length, 0) } : null);
  const show = (v: string | number) => (sum ? v : '…');
  return (
    <Sheet title={name} onClose={onClose}>
      <div className="small muted">{[range, browse ? null : periodLabel(start, period)].filter(Boolean).join(' · ')}</div>
      {browse && <>
        <div className="seg archer-period" role="group" aria-label="기간">
          {PERIODS.map(([k, l]) => <button key={k} className={period === k ? 'on' : ''} aria-pressed={period === k} onClick={() => setPeriod(k)}>{l}</button>)}
        </div>
        <div className="period-nav">
          <button className="act-btn" aria-label="이전 기간" onClick={() => setDate(shiftPeriod(date, period, -1))}>‹</button>
          <b>{periodLabel(date, period)}</b>
          <button className="act-btn" aria-label="다음 기간" disabled={isCurrent} onClick={() => setDate(shiftPeriod(date, period, 1))}>›</button>
        </div>
      </>}
      <div className="tiles archer-tiles">
        <div className="tile"><b>{show(sum?.ends ?? 0)}</b><span>순</span></div>
        <div className="tile"><b>{show(sum?.hits ?? 0)}</b><span>관중</span></div>
        <div className="tile"><b>{show(sum?.ends ? fmt1(per15Of(sum)) : '-')}</b><span>15시 평균</span></div>
        <div className="tile"><b>{list ? (t.minutes ? formatDuration(t.minutes) : '-') : '…'}</b><span>습사 시간</span></div>
      </div>
      {err && <div className="small err-text" role="alert">{err}</div>}
      {!list && !err && <div className="empty small">불러오는 중…</div>}
      {list && list.length === 0 && browse && <div className="empty small">이 기간에 올라온 순이 없습니다.</div>}
      <div className="archer-days">
        {days.map((d) => {
          const es = items.filter((e) => e.date === d);
          const h = es.reduce((a, e) => a + e.hits.filter(Boolean).length, 0);
          return (
            <div key={d} className="archer-day">
              <div className="row between"><b>{formatDate(d)}</b><span className="small">{es.length}순 {h}중</span></div>
              <div className="small muted">습사 시간 {spanLabel(spanOf(es.map((e) => e.recordedAt))!)}</div>
              <ol className="mini-ends">
                {es.map((e, i) => {
                  const n = e.hits.filter(Boolean).length;
                  return (
                    <li key={i}>
                      <span className="idx">{i + 1}순</span>
                      <span className="mini-dots" aria-label={e.hits.map((x, k) => `${k + 1}시 ${x ? '관중' : '불'}`).join(', ')}>
                        {e.hits.map((x, k) => <i key={k} className={x ? 'hit' : ''} />)}
                      </span>
                      <span className="cnt">{n}중{n === 5 && <span className="pill best">몰기</span>}</span>
                    </li>
                  );
                })}
              </ol>
            </div>
          );
        })}
      </div>
      <button className="btn ghost small" onClick={onClose}>닫기</button>
    </Sheet>
  );
}
