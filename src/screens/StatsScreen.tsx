import { useState } from 'react';
import { Target } from '../components/Target';
import { InfoTitle, InfoToggle } from '../components/ui';
import { PeriodPicker, periodBounds, type Period } from '../components/PeriodPicker';
import {
  MIN_ENDS_FOR_RANKING, byRange, byWeather, byWindDir, weatherLean, monthlyStats, byBowAndRing, byGear, hitDistribution, missBreakdown, shotPositionRates, shotsAt, summarize, trendSeries, zoneCounts,
  type GroupRow, type TrendPoint, type TrendUnit, type WeatherLeanRow,
} from '../domain/stats';
import { DIR8_VEC, MISS_DIRS8, SHOTS_PER_END, type End, type Hand, type MissDir8 } from '../domain/types';
import { BAND, TH, TW, TX, TY, VIEW_H, VIEW_W, VIEW_X, VIEW_Y } from '../domain/target';
import { useStore } from '../state/store';
import { formatDuration, totalMinutes } from '../domain/session';


const UNITS: [TrendUnit, string][] = [['day', '날짜별'], ['week', '주별'], ['month', '월별']];
type Metric = 'perEnd' | 'perfect' | 'ends';
const METRICS: [Metric, string][] = [['perEnd', '순당 평균'], ['perfect', '몰기'], ['ends', '순 수']];
/** 글자 크기 단계별 배율. styles.css의 --fs와 같은 값 */
const TEXT_SCALE = { 1: 1, 2: 1.25, 3: 1.5 } as const;
const UNIT_WORD: Record<TrendUnit, string> = { day: '날', week: '주', month: '달' };
const WEEKDAY = '일월화수목금토';

function pointLabel(key: string, unit: TrendUnit, short = false): string {
  const [y, m, d] = key.split('-').map(Number);
  if (unit === 'month') return short ? `${m}월` : `${String(y).slice(2)}년 ${m}월`;
  if (short) return `${m}/${d}`;
  if (unit === 'week') return `${m}/${d} 주`;
  return `${m}/${d} (${WEEKDAY[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]})`;
}

/** 위 4칸 아래 정도로 짧게 보는 값 축 눈금 (0 포함, 4~5칸) */
function niceTicks(max: number): number[] {
  const step = [1, 2, 5, 10, 20, 50, 100, 200, 500].find((s) => max / s <= 4) ?? 1000;
  const top = Math.max(step, Math.ceil(max / step) * step);
  return Array.from({ length: top / step + 1 }, (_, i) => i * step);
}

/** 추이 그래프. 단위(날짜·주·달)와 볼 값(순당 평균·몰기·순 수)을 고른다. 점을 누르면 그때 기록을 보여 준다 */
function TrendCard({ ends }: { ends: End[] }) {
  const { settings } = useStore();
  const [unit, setUnit] = useState<TrendUnit>('week');
  const [metric, setMetric] = useState<Metric>('perEnd');
  const [sel, setSel] = useState<number | null>(null);
  const data = trendSeries(ends, unit);
  const pick = <T,>(set: (v: T) => void) => (v: T) => { set(v); setSel(null); };

  const head = (
    <>
      <div className="row between">
        <h2>추이</h2>
        <div className="seg" role="group" aria-label="추이 단위">
          {UNITS.map(([u, l]) => <button key={u} className={unit === u ? 'on' : ''} aria-pressed={unit === u} onClick={() => pick(setUnit)(u)}>{l}</button>)}
        </div>
      </div>
      <div className="chips">
        {METRICS.map(([k, l]) => <button key={k} className={`chip ${metric === k ? 'on' : ''}`} onClick={() => pick(setMetric)(k)}>{l}</button>)}
      </div>
    </>
  );
  if (data.length < 2) {
    return <section className="card">{head}<div className="empty small">{UNIT_WORD[unit]}별 추이는 습사한 {UNIT_WORD[unit]}이 둘 이상이면 보입니다.{unit !== 'day' && ' 위에서 기간을 늘려 보세요.'}</div></section>;
  }

  // 글자 크기 설정(보통·크게·아주 크게)에 맞춰 축 글자를 키우고, 늘어난 글자가 들어가게 왼쪽·아래 여백과 높이도 늘린다
  const fs = TEXT_SCALE[settings.appearance?.text ?? 1];
  const f = 10 * fs;
  const n = data.length;
  const line = metric === 'perEnd';
  const value = (p: TrendPoint) => (metric === 'perEnd' ? p.perEnd : metric === 'perfect' ? p.perfect : p.ends);
  const ticks = line ? [0, 1, 2, 3, 4, 5] : niceTicks(Math.max(...data.map(value), 1));
  const digits = Math.max(2, String(ticks[ticks.length - 1]).length);
  const W = 320, H = Math.round(160 + 40 * (fs - 1)), R = 12, T = 14;
  const L = Math.round(Math.max(28, 10 + digits * f * 0.62)), B = Math.round(14 + f);
  const slot = (W - L - R) / n;
  // 선은 처음과 끝 점을 양 끝에, 막대는 칸 가운데에 둔다
  const x = (i: number) => (line ? L + ((W - L - R) * i) / (n - 1) : L + slot * (i + 0.5));
  const top = ticks[ticks.length - 1];
  const y = (v: number) => T + (H - T - B) * (1 - v / top);
  const at = sel ?? n - 1;
  const cur = data[at];
  // 아래 날짜 이름은 보통 5개, 글자를 키우면 겹치지 않게 4개까지
  const step = Math.max(1, Math.ceil(n / (fs > 1 ? 4 : 5)));
  const dotted = unit === 'day';
  const smooth = data.map((p, i) => `${x(i)},${y(p.smooth)}`).join(' ');
  const raw = data.map((p, i) => `${x(i)},${y(p.perEnd)}`).join(' ');

  return (
    <section className="card">
      {head}
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`${UNIT_WORD[unit]}별 ${METRICS.find(([k]) => k === metric)![1]} 추이`} style={{ touchAction: 'pan-y' }}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} style={{ stroke: 'var(--line)' }} />
            <text x={L - 6} y={y(v) + f * 0.38} textAnchor="end" fontSize={f} style={{ fill: 'var(--muted)' }}>{v}</text>
          </g>
        ))}
        <line x1={x(at)} x2={x(at)} y1={T} y2={H - B} style={{ stroke: 'var(--muted)' }} strokeDasharray="2 3" />
        {line ? (
          <>
            {dotted ? (
              <>
                {data.map((p, i) => <circle key={p.key} cx={x(i)} cy={y(p.perEnd)} r={2.2} style={{ fill: 'var(--hong)' }} fillOpacity={0.3} />)}
                <polyline points={smooth} fill="none" style={{ stroke: 'var(--hong)' }} strokeWidth={2} strokeLinejoin="round" />
              </>
            ) : (
              <>
                <path d={`M${x(0)} ${y(0)} L${raw.replace(/ /g, ' L')} L${x(n - 1)} ${y(0)}Z`} style={{ fill: 'var(--hong)' }} fillOpacity={0.08} />
                <polyline points={raw} fill="none" style={{ stroke: 'var(--hong)' }} strokeWidth={2} strokeLinejoin="round" />
                {data.map((p, i) => <circle key={p.key} cx={x(i)} cy={y(p.perEnd)} r={2.5} style={{ fill: 'var(--surface)', stroke: 'var(--hong)' }} strokeWidth={1.5} />)}
              </>
            )}
            <circle cx={x(at)} cy={y(dotted ? cur.smooth : cur.perEnd)} r={4.5} style={{ fill: 'var(--hong)', stroke: 'var(--surface)' }} strokeWidth={1.5} />
          </>
        ) : (
          data.map((p, i) => {
            const w = Math.max(1.5, Math.min(18, slot * 0.7));
            return <rect key={p.key} x={x(i) - w / 2} y={y(value(p))} width={w} height={y(0) - y(value(p))} rx={Math.min(2, w / 3)}
              style={{ fill: i === at ? 'var(--hong)' : 'var(--ink)' }} fillOpacity={i === at ? 1 : 0.35} />;
          })
        )}
        {data.map((p, i) => {
          if (i % step && i !== n - 1) return null;
          if (i !== n - 1 && n - 1 - i < step / 2) return null; // 마지막 이름과 겹치지 않게
          return <text key={p.key} x={x(i)} y={H - 7} textAnchor={line && i === 0 ? 'start' : line && i === n - 1 ? 'end' : 'middle'} fontSize={f} style={{ fill: 'var(--muted)' }}>{pointLabel(p.key, unit, true)}</text>;
        })}
        {data.map((p, i) => (
          <rect key={p.key} x={x(i) - slot / 2} y={0} width={slot} height={H} fill="transparent" onClick={() => setSel(i)} style={{ cursor: 'pointer' }} />
        ))}
      </svg>
      <div className="trend-pick">
        <b>{pointLabel(cur.key, unit)}</b>
        <span>{cur.ends}순{unit !== 'day' && ` · ${cur.days}일`} · 순당 {cur.perEnd.toFixed(1)} · 중률 {Math.round(cur.rate * 100)}% · 몰기 {cur.perfect}</span>
      </div>
      <InfoToggle label="추이 설명">
        {line && dotted ? '흐린 점은 날마다의 순당 평균, 선은 최근 5번 습사한 날을 묶은 흐름입니다. ' : ''}
        점이나 막대를 누르면 그때 기록을 봅니다. 위의 기간·활·활터 선택을 따릅니다.
      </InfoToggle>
    </section>
  );
}

/** 월별 표. 위쪽 기간 선택과 상관없이 전체 기록으로 계산한다 (활 선택은 따른다). */
function MonthlyCard({ rows }: { rows: ReturnType<typeof monthlyStats> }) {
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, 12);
  const best = Math.max(...rows.filter((r) => r.ends >= 10).map((r) => r.perEnd), 0);
  return (
    <section className="card">
      <div className="row between"><h2>월별 통계</h2><span className="small muted">전체 기간</span></div>
      <div className="scroll-x">
        <table className="monthly">
          <thead><tr><th>월</th><th>습사일</th><th>순</th><th>순당</th><th>중률</th><th>몰기</th></tr></thead>
          <tbody>
            {shown.map((r) => {
              const [y, m] = r.month.split('-').map(Number);
              return (
                <tr key={r.month}>
                  <td>{String(y).slice(2)}년 {m}월{best > 0 && r.perEnd === best && <span className="pill best">최고</span>}</td>
                  <td>{r.days}일</td>
                  <td>{r.ends}</td>
                  <td>{r.perEnd.toFixed(2)}</td>
                  <td>{Math.round(r.rate * 100)}%</td>
                  <td>{r.perfect}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rows.length > 12 && <button className="btn ghost small" style={{ alignSelf: 'center' }} onClick={() => setAll(!all)}>{all ? '최근 12개월만' : `전체 ${rows.length}개월 보기`}</button>}
    </section>
  );
}

function GroupTable({ rows, label, name, compact }: { rows: GroupRow[]; label: string; name: (key: string) => string; compact?: boolean }) {
  const ranked = rows.filter((r) => r.enough);
  return (
    <div className="scroll-x">
      <table>
        <thead>
          <tr><th>{label}</th><th>순</th><th>순당</th>{!compact && <><th>중률</th><th>몰기</th></>}</tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className={r.enough ? '' : 'thin'}>
              <td>
                {name(r.key)}
                {!r.enough ? <span className="pill">기록 더 필요</span> : ranked.length > 1 && ranked[0].key === r.key && !compact ? <span className="pill best">최고</span> : null}
              </td>
              <td>{r.ends}</td>
              <td>{r.perEnd.toFixed(2)}</td>
              {!compact && <><td>{Math.round(r.rate * 100)}%</td><td>{r.perfect}</td></>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const LEAN_KEYS: ['sky' | 'temp' | 'wind', string][] = [['sky', '날씨'], ['temp', '기온'], ['wind', '바람']];
const SHORT: Record<MissDir8, string> = { 앞남: '앞', 뒤남: '뒤', 넘음: '넘', 짧음: '짧', 앞넘음: '앞넘', 앞짧음: '앞짧', 뒤넘음: '뒤넘', 뒤짧음: '뒤짧' };

/** 죽시(대나무 화살) 모양 화살표. (x, y)에 오늬를 두고 angle 쪽으로 length만큼 뻗는다 */
function Juksi({ length: L, x, y, angle }: { length: number; x: number; y: number; angle: number }) {
  const tip = 18; // 촉
  const fl = Math.min(28, L * 0.3); // 깃
  const shaftEnd = L - tip + 2;
  const nodes = L > 90 ? [0.45, 0.72] : L > 64 ? [0.58] : [];
  return (
    <g transform={`translate(${x} ${y}) rotate(${angle})`}>
      {/* 시위에 거는 오늬 */}
      <rect x={-3} y={-4.5} width={7} height={9} rx={2} style={{ fill: 'var(--ink)' }} />
      {/* 대나무 살대 */}
      <rect x={2} y={-3.5} width={shaftEnd - 2} height={7} rx={3} className="jj-shaft" />
      {nodes.map((f) => <rect key={f} x={2 + (shaftEnd - 2) * f - 1.5} y={-5} width={3} height={10} rx={1.2} className="jj-node" />)}
      {/* 깃 세 장 중 위아래 두 장 */}
      <path d={`M${5} -3 L${5 + fl} -3 L${fl - 1} -12 Q${fl * 0.45} -14 ${2} -11 Z`} style={{ fill: 'var(--hong)' }} />
      <path d={`M${5} 3 L${5 + fl} 3 L${fl - 1} 12 Q${fl * 0.45} 14 ${2} 11 Z`} style={{ fill: 'var(--hong)' }} />
      {/* 쇠 촉 */}
      <path d={`M${L - tip} -6.5 L${L} 0 L${L - tip} 6.5 Z`} className="jj-tip" />
    </g>
  );
}

/** 8방향 비율을 과녁 바깥 띠의 그 방향 자리에 쓴다: 위아래·양옆 가운데와 네 모서리 */
function dirSpot(d: MissDir8, hand: Hand) {
  const v = DIR8_VEC[d];
  const sx = Math.sign(v.front) * (hand === 'right' ? 1 : -1);
  const sy = -Math.sign(v.over);
  return { x: TX + TW / 2 + sx * (TW / 2 + BAND), y: TY + TH / 2 + sy * (TH / 2 + BAND) };
}

/** 작은 과녁 위에 불의 평균 방향을 화살표 하나로, 바깥 띠에 8방향 비율. 화살이 길수록 그쪽으로 많이 치우친 것 */
function LeanTarget({ row, hand }: { row: WeatherLeanRow; hand: Hand }) {
  const cx = TX + TW / 2, cy = TY + TH / 2;
  // 앞남은 줌손 쪽: 우궁이면 오른쪽, 좌궁이면 왼쪽
  const dx = row.front * (hand === 'right' ? 1 : -1);
  const dy = -row.over;
  const len = Math.hypot(dx, dy);
  const R = 150;
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const pct = (d: MissDir8) => Math.round((row.count[d] / (row.total || 1)) * 100);
  const most = Math.max(...MISS_DIRS8.map((d) => row.count[d]));
  return (
    <div className={`lean ${row.enough ? '' : 'thin'}`}>
      <div className="lean-name">{row.key}</div>
      <svg viewBox={`${VIEW_X} ${VIEW_Y} ${VIEW_W} ${VIEW_H}`} width="100%" role="img"
        aria-label={row.total ? `${row.key}: 불 ${row.total}시, ${MISS_DIRS8.map((d) => `${d} ${pct(d)}%`).join(', ')}` : `${row.key}: 방향을 남긴 불 없음`}>
        <rect x={TX - 2 * BAND} y={TY - 2 * BAND} width={TW + 4 * BAND} height={TH + 4 * BAND} rx={16} style={{ fill: 'var(--band2)' }} />
        <rect x={TX - BAND} y={TY - BAND} width={TW + 2 * BAND} height={TH + 2 * BAND} rx={10} style={{ fill: 'var(--band1)' }} />
        <rect x={TX} y={TY} width={TW} height={TH} style={{ fill: 'var(--surface)', stroke: 'var(--line)' }} strokeWidth={3} />
        {row.total > 0 && len >= 0.08 && <Juksi length={Math.min(118, Math.max(56, len * R))} x={cx} y={cy} angle={angle} />}
        {row.total > 0 && <circle cx={cx} cy={cy} r={6} style={{ fill: 'var(--muted)' }} />}
        {row.total > 0 && len < 0.08 && <text x={cx} y={cy + 42} textAnchor="middle" fontSize={26} fontWeight={700} style={{ fill: 'var(--muted)' }}>고름</text>}
        <g textAnchor="middle" className="lean-dirs">
          {MISS_DIRS8.map((d) => {
            const p = dirSpot(d, hand);
            const top = row.total > 0 && most > 0 && row.count[d] === most;
            const side = d.length === 2; // 앞남·뒤남·넘음·짧음은 글자도 쓴다
            return (
              <g key={d} className={top ? 'top' : ''}>
                {side && <text x={p.x} y={p.y - 6} fontSize={26} className="dir-name">{SHORT[d]}</text>}
                <text x={p.x} y={side ? p.y + 30 : p.y + 13} fontSize={side ? 34 : 32} className="dir-pct">{row.total > 0 ? pct(d) : ''}</text>
              </g>
            );
          })}
        </g>
      </svg>
      {row.total === 0 && <div className="lean-pct empty-pct">불 기록 없음</div>}
      <div className="lean-n">{row.ends}순 · 불 {row.total}시</div>
    </div>
  );
}

/** 날씨·기온·바람 세기마다 불이 어느 쪽으로 치우쳤는지 작은 과녁을 나란히 */
function WeatherLeanCard({ ends, hand }: { ends: End[]; hand: Hand }) {
  const options = LEAN_KEYS.map(([k, l]) => [k, l, weatherLean(ends, k, hand)] as const).filter(([, , rows]) => rows.length > 0);
  const [key, setKey] = useState<'sky' | 'temp' | 'wind'>('sky');
  if (!options.length) return null;
  const cur = options.find(([k]) => k === key) ?? options[0];
  const rows = cur[2];
  return (
    <section className="card">
      <div className="row between">
        <h2>날씨별 불 치우침</h2>
        {options.length > 1 && (
          <div className="seg" role="group" aria-label="날씨 항목">
            {options.map(([k, l]) => <button key={k} className={cur[0] === k ? 'on' : ''} aria-pressed={cur[0] === k} onClick={() => setKey(k)}>{l}</button>)}
          </div>
        )}
      </div>
      <div className="lean-grid">
        {rows.map((r) => <LeanTarget key={r.key} row={r} hand={hand} />)}
      </div>
      <InfoToggle label="날씨별 불 치우침 설명">화살은 불이 난 평균 방향을 가리킵니다. 길수록 그쪽으로 많이 치우쳤고, 화살 없이 가운데 점만 있으면 고르게 났습니다. 과녁 둘레의 숫자는 그 방향(앞·뒤·넘·짧과 네 모서리 대각선)으로 난 불의 비율(%)이고, 가장 많은 쪽을 빨갛게 표시합니다. {MIN_ENDS_FOR_RANKING}순 미만은 흐리게 표시합니다.</InfoToggle>
    </section>
  );
}

/** 탄착 분포. 전체 또는 1시~5시 가운데 한 시만 골라 본다 */
function SpreadCard({ ends, hand }: { ends: End[]; hand: Hand }) {
  const [at, setAt] = useState<number | null>(null);
  const shots = shotsAt(ends, at);
  const hits = shots.filter((x) => x.hit).length;
  const unplacedHits = shots.filter((x) => x.hit && x.x == null).length;
  const zones = zoneCounts(ends, at);
  const hasZones = zones.some((z) => z > 0);
  return (
    <section className="card">
      <div className="row between">
        <h2>탄착 분포</h2>
        {at != null && <span className="small muted">{shots.length}순 중 {hits}중 ({Math.round((hits / (shots.length || 1)) * 100)}%)</span>}
      </div>
      <div className="seg shot-seg" role="group" aria-label="탄착 분포 시 선택">
        {[null, ...Array.from({ length: SHOTS_PER_END }, (_, i) => i)].map((i) => (
          <button key={i ?? 'all'} className={at === i ? 'on' : ''} aria-pressed={at === i} onClick={() => setAt(i)}>{i == null ? '전체' : `${i + 1}시`}</button>
        ))}
      </div>
      <div className="target-wrap">
        <Target hand={hand} grid={hasZones} small marks={shots} zoneCounts={hasZones ? zones : null} />
      </div>
      <InfoToggle label="탄착 분포 설명"
        note={unplacedHits > 0 && `위치 없이 기록한 관중 ${unplacedHits}시는 점으로 표시하지 않습니다.`}>
        파란 점은 관중, 회색 점은 불입니다.{at != null && ` 각 순의 ${at + 1}번째 화살만 보여 줍니다.`}{hasZones && ' 과녁 칸의 숫자는 칸 위치를 남긴 관중 중 그 칸에 맞은 비율입니다.'}
      </InfoToggle>
    </section>
  );
}

export function StatsScreen() {
  const { ends: allEnds, gear, gearName, settings, rangeName, ranges } = useStore();
  const [period, setPeriod] = useState<Period>({ days: 30 });
  const [bow, setBow] = useState('all');
  /** 'all' 모든 활터, 'none' 활터를 남기지 않은 순, 그 밖에는 활터 id */
  const [range, setRange] = useState('all');

  const { from, to } = periodBounds(period);
  const pick = (e: (typeof allEnds)[number]) => (bow === 'all' || e.bowId === bow)
    && (range === 'all' || (range === 'none' ? !e.rangeId : e.rangeId === range));
  const ends = allEnds.filter((e) => e.date >= from && e.date <= to && pick(e));
  const usedRanges = ranges.filter((r) => allEnds.some((e) => e.rangeId === r.id));

  const head = (
    <>
      <PeriodPicker value={period} onChange={setPeriod} idPrefix="stats-period" />
      <div className="filters">
        <div className="field">
          <label htmlFor="bowFilter">활 선택</label>
          <select id="bowFilter" value={bow} onChange={(e) => setBow(e.target.value)}>
            <option value="all">모든 활</option>
            {gear.filter((g) => g.category === 'bow').map((g) => <option key={g.id} value={g.id}>{g.nickname}{g.archived ? ' (보관)' : ''}</option>)}
          </select>
        </div>
        {usedRanges.length > 0 && (
          <div className="field">
            <label htmlFor="rangeFilter">활터 선택</label>
            <select id="rangeFilter" value={range} onChange={(e) => setRange(e.target.value)}>
              <option value="all">모든 활터</option>
              {usedRanges.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              {allEnds.some((e) => !e.rangeId) && <option value="none">활터 미지정</option>}
            </select>
          </div>
        )}
      </div>
    </>
  );
  if (!ends.length) return <>{head}<section className="card"><div className="empty">이 기간에 기록이 없습니다.</div></section></>;

  const s = summarize(ends);
  const dist = hitDistribution(ends);
  const maxD = Math.max(...dist) || 1;
  const pos = shotPositionRates(ends);
  const weakest = pos.indexOf(Math.min(...pos));
  const miss = missBreakdown(ends, settings.hand);
  const name = (k: string) => gearName(k || null);
  const windRows = byWindDir(ends, settings.hand);
  const weatherGroups = ([['sky', '날씨'], ['temp', '기온'], ['wind', '바람']] as const)
    .map(([k, label]) => [label, byWeather(ends, k)] as const).filter(([, rows]) => rows.length > 0);

  return (
    <>
      {head}
      <section className="card">
        <div className="tiles">
          <div className="tile"><b>{s.ends}</b><span>순</span></div>
          <div className="tile"><b>{s.perEnd.toFixed(1)}</b><span>순당 평균</span></div>
          <div className="tile"><b>{Math.round(s.rate * 100)}%</b><span>중률</span></div>
          <div className="tile"><b>{s.perfect}</b><span>몰기</span></div>
        </div>
        {(() => {
          const t = totalMinutes(ends);
          return t.minutes > 0 && (
            <InfoToggle label="습사 시간 설명"
              note={`습사 ${t.days}일 · 습사 시간 ${formatDuration(t.minutes)} · 하루 평균 ${formatDuration(Math.round(t.minutes / t.timedDays))}`}>
              습사 시간은 그날 첫 순부터 마지막 순까지 걸린 시간입니다.
            </InfoToggle>
          );
        })()}
      </section>
      <TrendCard ends={ends} />
      <MonthlyCard rows={monthlyStats(allEnds.filter(pick))} />
      <section className="card">
        <h2>순별 중 수 분포</h2>
        <div className="cols">
          {dist.map((c, i) => (
            <div className="col" key={i}>
              <span className="n">{c}</span>
              <div className={`c ${i === 5 ? 'five' : ''}`} style={{ height: Math.round((c / maxD) * 70) }} />
              <span>{i}중</span>
            </div>
          ))}
        </div>
      </section>
      <section className="card">
        <div className="row between"><h2>시 위치별 중률</h2><span className="small muted">{weakest + 1}시가 가장 약함</span></div>
        <div className="bars">
          {pos.map((p, i) => (
            <div className="bar" key={i}>
              <span>{i + 1}시</span>
              <div className="track"><div className={`fill ${i === weakest ? '' : 'ink'}`} style={{ width: `${Math.round(p * 100)}%` }} /></div>
              <span className="v">{Math.round(p * 100)}%</span>
            </div>
          ))}
        </div>
      </section>
      <SpreadCard ends={ends} hand={settings.hand} />
      {miss.total > 0 && (
        <section className="card">
          <InfoTitle title="불 방향">불 {miss.total}시 기준. 앞·뒤·넘·짧 네 방향과 그 사이 대각선(앞넘음은 앞으로 넘은 것)까지 8방향으로 나눕니다. 연한 막대는 조금, 진한 막대는 많이 빠진 것입니다.</InfoTitle>
          <div className="bars">
            {MISS_DIRS8.map((d) => {
              const a = miss.byDir[d][1], b = miss.byDir[d][2], pct = Math.round(((a + b) / miss.total) * 100);
              return (
                <div key={d}>
                  <div className="bar">
                    <span>{d}</span>
                    <div className="track"><div className="split" style={{ width: `${pct}%` }}><div className="l1" style={{ flex: a }} /><div className="l2" style={{ flex: b }} /></div></div>
                    <span className="v">{pct}%</span>
                  </div>
                  <div className="small muted" style={{ paddingLeft: 56 }}>조금 {a} · 많이 {b}</div>
                </div>
              );
            })}
          </div>
        </section>
      )}
      {weatherGroups.length > 0 && (
        <section className="card">
          <InfoTitle title="날씨별 비교">날씨를 남긴 순만 셉니다. {MIN_ENDS_FOR_RANKING}순 미만은 흐리게 표시합니다.</InfoTitle>
          {weatherGroups.map(([label, rows]) => <GroupTable key={label} compact rows={rows} label={label} name={(k) => k} />)}
        </section>
      )}
      <WeatherLeanCard ends={ends} hand={settings.hand} />
      {windRows.length > 0 && (
        <section className="card">
          <InfoTitle title="바람 방향별 불 방향">사대에서 본 바람 방향입니다. 불 방향 칸은 그 바람에서 난 불 가운데 비율이고, 가장 많은 쪽을 굵게 표시합니다. 사대 방향을 정한 활터에서 바람을 남긴 순만 세고, {MIN_ENDS_FOR_RANKING}순 미만은 흐리게 표시합니다.</InfoTitle>
          <div className="scroll-x">
            <table className="wind-table">
              <thead>
                <tr><th>바람</th><th>순</th><th>순당</th>{MISS_DIRS8.map((d) => <th key={d}>{SHORT[d]}</th>)}</tr>
              </thead>
              <tbody>
                {windRows.map((r) => {
                  const top = Math.max(...MISS_DIRS8.map((d) => r.miss[d]));
                  return (
                    <tr key={r.dir} className={r.enough ? '' : 'thin'}>
                      <td>{r.dir === '왼쪽에서' ? '왼쪽' : r.dir === '오른쪽에서' ? '오른쪽' : r.dir}</td>
                      <td>{r.ends}</td>
                      <td>{r.perEnd.toFixed(1)}</td>
                      {MISS_DIRS8.map((d) => (
                        <td key={d} className={top > 0 && r.miss[d] === top ? 'top' : ''}>{r.missTotal ? `${Math.round((r.miss[d] / r.missTotal) * 100)}%` : '–'}</td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {range === 'all' && ends.some((e) => e.rangeId) && (
        <section className="card"><h2>활터별 비교</h2><GroupTable rows={byRange(ends)} label="활터" name={(k) => rangeName(k)} /></section>
      )}
      <section className="card"><h2>활별 비교</h2><GroupTable rows={byGear(ends, 'bow')} label="활" name={name} /></section>
      <section className="card"><h2>깍지별 비교</h2><GroupTable rows={byGear(ends, 'ring')} label="깍지" name={name} /></section>
      {ends.some((e) => e.stringId) && <section className="card"><h2>현별 비교</h2><GroupTable rows={byGear(ends.filter((e) => e.stringId), 'string')} label="현" name={name} /></section>}
      <section className="card">
        <InfoTitle title="활 × 깍지 조합">{MIN_ENDS_FOR_RANKING}순 미만은 순위에서 빼고 흐리게 표시합니다.</InfoTitle>
        <GroupTable compact rows={byBowAndRing(ends)} label="활 × 깍지" name={(k) => k.split('|').map((id) => gearName(id || null)).join(' × ')} />
      </section>
    </>
  );
}
