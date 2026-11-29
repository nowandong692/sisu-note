import { useEffect, useState } from 'react';
import { Sheet } from './ui';
import { per15Of, periodLabel, periodStart, shiftPeriod, type RankPeriod } from '../domain/ranking';
import { formatDate, today } from '../domain/util';
import { formatDuration, spanLabel, spanOf, totalMinutes } from '../domain/session';
import { OnlineError, rpc } from '../platform/online';
import { useStore } from '../state/store';

interface ServerEnd { day: string; recorded_at: string; hits: boolean[] }
/** archer_record(021)가 돌려주는 값. 공개 범위로 숨긴 값은 null */
interface ServerRecord {
  range_name: string | null;
  ends: number; hits: number;
  ends_hidden: boolean; time_hidden: boolean;
  list: { day: string; at: string | null; hits: boolean[] | null }[];
}
interface Loaded {
  range?: string | null;
  ends: number; hits: number;
  endsHidden: boolean; timeHidden: boolean;
  items: { date: string; recordedAt: number | null; hits: boolean[] | null }[];
}

/** 서버에 021이 없으면 예전 archer_ends로 */
async function loadRecord(name: string, period: RankPeriod, start: string, key: string | null): Promise<Loaded> {
  try {
    const r = await rpc<ServerRecord | null>('archer_record', { p_nickname: name, p_period: period, p_date: start, p_key: key });
    if (!r) return { ends: 0, hits: 0, endsHidden: false, timeHidden: false, items: [] };
    return {
      range: r.range_name, ends: r.ends, hits: r.hits, endsHidden: r.ends_hidden, timeHidden: r.time_hidden,
      items: r.list.map((e) => ({ date: e.day, recordedAt: e.at ? Date.parse(e.at) : null, hits: e.hits })),
    };
  } catch (e) {
    if (!(e instanceof OnlineError) || e.code !== 'missing') throw e;
  }
  const list = await rpc<ServerEnd[]>('archer_ends', { p_nickname: name, p_period: period, p_date: start });
  return {
    ends: list.length, hits: list.reduce((a, e) => a + e.hits.filter(Boolean).length, 0), endsHidden: false, timeHidden: false,
    items: list.map((e) => ({ date: e.day, recordedAt: Date.parse(e.recorded_at), hits: e.hits })),
  };
}

const PERIODS: [RankPeriod, string][] = [['day', '일간'], ['week', '주간'], ['month', '월간']];
const fmt1 = (n: number) => (Math.round(n * 10) / 10).toFixed(1);
const errText = (e: unknown) => (e instanceof Error ? e.message : '알 수 없는 오류가 났습니다.');

/**
 * 궁사 한 명의 기록: 그 기간에 올린 순을 날짜별로.
 * 겨루기 랭킹에서 궁사를 누를 때와 활쏜얘기에서 닉네임을 누를 때 함께 쓴다.
 * browse를 주면 시트 안에서 기간(일간·주간·월간)과 이전·다음 기간을 고를 수 있다.
 * 궁사가 공개 범위(설정)로 숨긴 항목은 서버가 빼고 보낸다. stranger면 열쇠 없이, 소속이 다른 궁사처럼 불러온다 (내 공개 범위 미리보기).
 */
export function ArcherSheet({ name, range, period: p0, start: s0, totals, browse, stranger, onClose }: {
  name: string;
  range?: string | null;
  period: RankPeriod;
  start: string;
  /** 랭킹에서 이미 받은 그 기간 합계. 없으면 불러온 순으로 센다 */
  totals?: { ends: number; hits: number };
  browse?: boolean;
  stranger?: boolean;
  onClose: () => void;
}) {
  const myKey = useStore().settings.online?.key ?? null;
  const key = stranger ? null : myKey;
  const [period, setPeriod] = useState(p0);
  const [date, setDate] = useState(s0);
  const start = periodStart(date, period);
  const isCurrent = start === periodStart(today(), period);
  const [rec, setRec] = useState<Loaded | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    setRec(null);
    setErr('');
    loadRecord(name, period, start, key)
      .then((x) => { if (alive) setRec(x); }, (e) => { if (alive) setErr(errText(e)); });
    return () => { alive = false; };
  }, [name, period, start, key]);
  const items = rec?.items ?? [];
  const days = [...new Set(items.map((e) => e.date))].sort().reverse();
  const times = items.filter((e): e is typeof e & { recordedAt: number } => e.recordedAt !== null);
  const t = totalMinutes(times);
  const given = totals && !stranger && period === p0 && start === periodStart(s0, p0) ? totals : null;
  const sum = given ?? (rec ? { ends: rec.ends, hits: rec.hits } : null);
  const show = (v: string | number) => (sum ? v : '…');
  const shownRange = rec && rec.range !== undefined ? rec.range : stranger ? null : range;
  const minutes = !rec ? '…' : rec.timeHidden ? '비공개' : t.minutes ? formatDuration(t.minutes) : '-';
  return (
    <Sheet title={name} onClose={onClose}>
      <div className="small muted">{[shownRange, browse ? null : periodLabel(start, period)].filter(Boolean).join(' · ')}</div>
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
        <div className="tile"><b>{minutes}</b><span>습사 시간</span></div>
      </div>
      {err && <div className="small err-text" role="alert">{err}</div>}
      {!rec && !err && <div className="empty small">불러오는 중…</div>}
      {rec && rec.ends === 0 && browse && <div className="empty small">이 기간에 올라온 순이 없습니다.</div>}
      {rec && rec.ends > 0 && rec.endsHidden && <div className="empty small vis-hidden">이 궁사는 순별 기록을 공개하지 않았습니다.<br />기간 합계만 보입니다.</div>}
      {rec && !rec.endsHidden && <div className="archer-days">
        {days.map((d) => {
          const es = items.filter((e) => e.date === d).map((e) => ({ ...e, hits: e.hits ?? [] }));
          const h = es.reduce((a, e) => a + e.hits.filter(Boolean).length, 0);
          const span = rec.timeHidden ? null : spanOf(es.flatMap((e) => (e.recordedAt === null ? [] : [e.recordedAt])));
          return (
            <div key={d} className="archer-day">
              <div className="row between"><b>{formatDate(d)}</b><span className="small">{es.length}순 {h}중</span></div>
              <div className="small muted">{span ? `습사 시간 ${spanLabel(span)}` : '습사 시각 비공개'}</div>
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
      </div>}
      <button className="btn ghost small" onClick={onClose}>닫기</button>
    </Sheet>
  );
}
