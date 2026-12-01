import { topDan, type Dans } from '../domain/dan';
import { grade as gradeReport, type GradeReport } from '../domain/grade';
import { achievements, titleName as achievementTitle } from '../domain/achievements';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Club, DayNote, End, MemoShare, Gear, GearCategory, OnlineProfile, Range, Settings, Weather } from '../domain/types';
import { dayClientId, dayShareArgs, isDayClientId, shareArgs, shareTouched } from '../domain/sharedMemo';
import { OnlineError, newRecoveryCode, normalizeRecoveryCode, onlineAvailable, rpc } from '../platform/online';
import { RANGE_RADIUS_M, migrateRanges, nearestRange, pickOffer, type LatLon, type RangeOffer } from '../domain/range';
import { kakaoNearbyRanges } from '../platform/kakaoPlaces';
import { DEFAULT_SETTINGS } from '../domain/types';
import { sameVisibility, visibilityArgs, visibilityOf } from '../domain/visibility';
import { SAMPLE_PREFIX, sampleData, withoutSample } from '../domain/sample';
import { hasWeather } from '../domain/weather';
import { newId, today } from '../domain/util';
import { pastBase } from '../domain/backfill';
import { sameGear, type EndGear } from '../domain/endGear';
import { cleanNickname } from '../domain/nickname';
import { asBackup, holdGear, makeBackup, mergeBackup, seenNumber } from '../domain/backup';
import { RECORD_BATCH, changedRecordIds, mergeRecords, recordIdsOf, splitRecordQueue, type RankedEnd } from '../domain/recordBackup';
import type { Repository } from '../storage/repository';

interface Data {
  loaded: boolean;
  error: string | null;
  gear: Gear[];
  ends: End[];
  /** 하루 메모 (메모를 쓴 날만) */
  days: DayNote[];
  settings: Settings;
}

export interface Store extends Data {
  gearOf(c: GearCategory, includeArchived?: boolean): Gear[];
  gearName(id: string | null): string;
  /** 순 저장. date를 주면(오늘 이전) 그날 기록으로 넣는다 (backfill.ts의 pastBase) */
  saveEnd(e: Omit<End, 'id' | 'date' | 'recordedAt' | 'updatedAt' | 'bowId' | 'ringId' | 'arrowId' | 'stringId' | 'weather' | 'rangeId'>, date?: string): Promise<End>;
  /** 습사 화면이 지난 날짜에 순을 넣는 중이면 그 날짜 (오늘이면 null) */
  pastDate: string | null;
  setPastDate(date: string | null): void;
  /** 등록한 활터 */
  ranges: Range[];
  rangeName(id: string | null | undefined): string;
  /** 지금 활터 (없으면 null) */
  currentRange: Range | null;
  addRange(r: Omit<Range, 'id'>): Promise<Range>;
  updateRange(r: Range): Promise<void>;
  deleteRange(id: string): Promise<void>;
  /** 직접 활터 고르기 (null이면 활터 없이) */
  chooseRange(id: string | null): Promise<void>;
  /** 마지막 GPS 위치가 등록된 활터 근처가 아니면 그 위치 (새 활터 등록 제안용) */
  unknownSpot: LatLon | null;
  setUnknownSpot(p: LatLon | null): void;
  /** 휴대폰 위치를 알게 됐을 때: 근처에 지금 활터와 다른 국궁장이 있으면 바꿀지 묻는다 */
  noticePosition(p: LatLon): void;
  /** 바꾸자고 물어보는 중인 활터 */
  rangeOffer: RangeOffer | null;
  /** 물어본 활터로 바꾸기 (등록하지 않은 곳이면 등록하고 바꾼다) */
  acceptOffer(): Promise<void>;
  /** 그대로 두기. 같은 곳은 다시 묻지 않는다. */
  dismissOffer(): void;
  /** 오늘 날씨 (다른 날 입력한 것이면 null) */
  todayWeather: Weather | null;
  /** 이미 저장한 순 고치기 (시, 태그, 메모) */
  updateEnd(e: End): Promise<void>;
  /** 그날 저장한 순 모두의 장비를 바꾼다 (습사 뒤에 장비를 잘못 고른 걸 알았을 때). 바꾼 순 수를 돌려준다 */
  setDayGear(date: string, gear: EndGear): Promise<number>;
  deleteEnd(id: string): Promise<void>;
  /** 그날 하루 메모 (없으면 빈 글) */
  dayMemo(date: string): string;
  /** 공개 중인 하루 메모를 고쳤지만 공개를 아직 확인하지 않은 글 (없으면 null) */
  dayDraft(date: string): string | null;
  /** 공개 확인 전 초안을 기기에만 남긴다 (null이면 지운다). 서버에는 올리지 않는다 */
  setDayDraft(date: string, draft: string | null): Promise<void>;
  /** 그날 하루 메모의 공개 범위 (없으면 나만 보기) */
  dayShare(date: string): MemoShare | null;
  /** 하루 메모 저장 (초안은 지운다). 비우면 지운다. share를 주면 공개 범위도 바꾼다 */
  setDayMemo(date: string, memo: string, share?: MemoShare | null): Promise<void>;
  /** 습사 화면에 불러와 고치는 중인 순 */
  editId: string | null;
  setEditId(id: string | null): void;
  /** 습사 화면이 고치는 중인 순을 저장하는 방법 (다른 탭으로 갈 때 "저장하고 이동"에 쓴다) */
  editSaver: { current: { canSave: boolean; share?: { scope: MemoShare; memo: string; tags: string[] } | null; save(): Promise<void> } | null };
  addGear(g: Pick<Gear, 'category' | 'nickname' | 'bowType' | 'stringType' | 'thickness' | 'detail'>): Promise<Gear>;
  setArchived(id: string, archived: boolean): Promise<void>;
  /** 별명, 구분, 상세 고치기 */
  updateGear(g: Gear): Promise<void>;
  /** 장비 삭제. 그 장비를 쓴 기록은 남고 장비만 "미지정"이 된다. */
  deleteGear(id: string): Promise<void>;
  updateSettings(patch: Partial<Settings>): Promise<void>;
  /** 온라인 랭킹 참여 정보 (참여하지 않았으면 null) */
  online: OnlineProfile | null;
  /** 서버에 올리지 못한 일이 있으면 그 수 */
  onlinePending: number;
  /** 공개 상태를 서버에 아직 알리지 못한 메모 수 */
  memoPending: number;
  /** 내 메모에 남이 단 새 댓글 (활쏜얘기 탭 빨간 점). latest: 가장 최근 댓글 id */
  commentNews: { unread: number; latest: number };
  /** 서버에 새 댓글을 다시 물어본다 */
  refreshCommentNews(): Promise<void>;
  /** 내 메모 댓글을 여기까지 봤다고 적어 둔다 */
  markCommentsSeen(latest: number): Promise<void>;
  /** 내 메모에 남이 남긴 새 반응 (빨간 점에 함께 센다). latest: 가장 최근 반응 번호 */
  reactionNews: { unread: number; latest: number };
  /** 내 메모 반응을 여기까지 봤다고 적어 둔다 */
  markReactionsSeen(latest: number): Promise<void>;
  /** 새로 참여: 복구 코드를 만들고 닉네임을 등록한다 */
  joinOnline(nickname: string, rangeName: string | null): Promise<void>;
  /** 다른 기기에서 쓰던 복구 코드로 이어 하기. 서버의 장비·설정 백업과 순 기록 백업(없으면 랭킹에 올린 순)을 함께 되살린다 */
  restoreOnline(code: string): Promise<RestoreResult>;
  /** 서버 백업에 아직 올리지 못한 순·하루 메모 수 */
  recordPending: number;
  setOnlineProfile(nickname: string, rangeName: string | null): Promise<void>;
  /** 내 소속을 바꾼다. 랭킹에 참여 중이면 서버 프로필의 활터도 소속으로 바꾼다 */
  setClub(club: Club | null): Promise<void>;
  /** 내 단을 바꾼다. 랭킹에 참여 중이면 가장 높은 단을 서버에도 올린다 */
  setDans(dans: Dans): Promise<void>;
  /** 내 실력 등급 (최근 30순 기준, 기록에서 다시 계산) */
  grade: GradeReport;
  /** 대표 칭호 이름 (고른 업적을 이뤘을 때만) */
  title: string | null;
  /** 대표 칭호를 고른다 (null이면 뗀다). 랭킹에 참여 중이면 서버에도 올린다 */
  setTitle(id: string | null): Promise<void>;
  /** 참여 그만두기: 서버의 내 기록을 모두 지운다 */
  leaveOnline(): Promise<void>;
  loadSample(): Promise<void>;
  /** 예시 기록과 (직접 쓰지 않은) 예시 장비·활터만 뺀다. 직접 쓴 기록은 남긴다 */
  removeSample(): Promise<{ ends: number; gear: number; ranges: number }>;
  clearAll(): Promise<void>;
  /** 이 기기의 순 기록과 하루 메모를 모두 지운다. 장비와 설정은 남긴다. 지운 순 수를 돌려준다 */
  clearEnds(): Promise<number>;
  /** 오늘 저장한 순을 모두 지운다 (랭킹에 올린 오늘 순도 지운다). 지운 순 수를 돌려준다. */
  clearToday(): Promise<number>;
}

/** 복구 결과: 되살린 장비 수, 순 수 (그중 랭킹 기록에서만 되살려 관중 여부만 있는 순 수), 하루 메모 수 */
export interface RestoreResult { gear: number; ends: number; fromRanking: number; days: number; nickname: string }

const Ctx = createContext<Store | null>(null);

/** 랭킹에 보일 단(가장 높은 단)을 서버에 올린다. 서버에 004가 없거나 연결이 안 돼도 설정 저장은 그대로 둔다 */
async function syncDan(key: string, dans: Dans | null | undefined) {
  try { await rpc('set_dan', { p_key: key, p_dan: topDan(dans) }); } catch { /* 다음에 단을 바꿀 때 다시 올린다 */ }
}

const offerKey = (o: RangeOffer) => ('range' in o ? o.range.id : `${o.place.name}|${o.place.lat.toFixed(3)}|${o.place.lon.toFixed(3)}`);

export function StoreProvider({ repo, children }: { repo: Repository; children: ReactNode }) {
  const [data, setData] = useState<Data>({ loaded: false, error: null, gear: [], ends: [], days: [], settings: DEFAULT_SETTINGS });

  const settingsRef = useRef<Settings>(DEFAULT_SETTINGS);
  const [editId, setEditId] = useState<string | null>(null);
  const [pastDate, setPastDateRaw] = useState<string | null>(null);
  const setPastDate = useCallback((d: string | null) => setPastDateRaw(d && d < today() ? d : null), []);
  const editSaver = useRef<{ canSave: boolean; share?: { scope: MemoShare; memo: string; tags: string[] } | null; save(): Promise<void> } | null>(null);
  const [unknownSpot, setUnknownSpot] = useState<LatLon | null>(null);
  const [rangeOffer, setRangeOffer] = useState<RangeOffer | null>(null);
  const declined = useRef(new Set<string>());

  const noticePosition = useCallback(async (pos: LatLon) => {
    const s = settingsRef.current;
    const ranges = s.ranges ?? [];
    const near = nearestRange(ranges, pos);
    setUnknownSpot(near ? null : pos);
    // 등록한 활터 근처가 아니면 지도에서 300m 안의 국궁장을 찾아본다
    const found = near ? [] : ((await kakaoNearbyRanges(pos.lat, pos.lon, RANGE_RADIUS_M).catch(() => null)) ?? []);
    const offer = pickOffer(ranges, settingsRef.current.currentRange, pos, found);
    setRangeOffer(offer && !declined.current.has(offerKey(offer)) ? offer : null);
  }, []);

  useEffect(() => {
    repo.loadAll()
      .then((d) => { const settings = migrateRanges(d.settings); settingsRef.current = settings; setData({ loaded: true, error: null, ...d, settings }); })
      .catch(() => setData((p) => ({ ...p, loaded: true, error: '기기 저장소를 열 수 없습니다. 비공개 창이면 일반 창에서 열어 주세요.' })));
  }, [repo]);

  const updateSettings = useCallback(async (patch: Partial<Settings>) => {
    const next: Settings = { ...settingsRef.current, ...patch };
    settingsRef.current = next;
    setData((p) => ({ ...p, settings: next }));
    await repo.saveSettings(next);
  }, [repo]);

  const endsRef = useRef<End[]>([]);
  endsRef.current = data.ends;
  const daysRef = useRef<DayNote[]>([]);
  daysRef.current = data.days;
  const flushing = useRef(false);

  /** 모아 둔 일을 서버에 올린다. 인터넷이 없으면 그대로 두고 다음에 다시 한다. */
  const flushOnline = useCallback(async () => {
    if (flushing.current || !onlineAvailable()) return;
    flushing.current = true;
    try {
      for (;;) {
        const o = settingsRef.current.online;
        const job = o?.queue[0];
        if (!o || !job) return;
        try {
          if (job.op === 'del') await rpc('delete_end', { p_key: o.key, p_client_id: job.id });
          else {
            const e = endsRef.current.find((x) => x.id === job.id);
            if (e) {
              const args = { p_key: o.key, p_client_id: e.id, p_hits: e.shots.map((s) => s.hit) };
              // 저장 시각(습사 시간용)을 함께 보낸다. 서버를 아직 고치지 않았으면 시각 없이 다시 보낸다.
              await rpc('submit_end', { ...args, p_recorded_at: new Date(e.recordedAt).toISOString() })
                .catch((err) => { if (err instanceof OnlineError && err.code === 'server') return rpc('submit_end', args); throw err; });
            }
          }
        } catch (err) {
          if (err instanceof OnlineError && err.code === 'network') return;
          // 한도 초과, 서버가 거절한 일은 다시 해도 같으므로 버린다
        }
        const cur = settingsRef.current.online;
        if (cur) await updateSettings({ online: { ...cur, queue: cur.queue.filter((q) => q !== job) } });
      }
    } finally {
      flushing.current = false;
    }
  }, [updateSettings]);

  const [commentNews, setCommentNews] = useState({ unread: 0, latest: 0 });
  const [reactionNews, setReactionNews] = useState({ unread: 0, latest: 0 });
  /** 내 메모의 새 댓글 수. 서버에 009가 없거나 인터넷이 없으면 조용히 그대로 둔다 */
  const refreshCommentNews = useCallback(async () => {
    const o = settingsRef.current.online;
    if (!o || !onlineAvailable()) { setCommentNews({ unread: 0, latest: 0 }); setReactionNews({ unread: 0, latest: 0 }); return; }
    const ask = async (fn: string, after: number, set: (v: { unread: number; latest: number }) => void) => {
      try {
        const rows = await rpc<{ latest: number | null; unread: number }[]>(fn, { p_key: o.key, p_after: after });
        set({ unread: rows[0]?.unread ?? 0, latest: rows[0]?.latest ?? 0 });
      } catch { /* 다음에 다시 묻는다 (반응은 서버에 017이 없으면 조용히 넘어간다) */ }
    };
    await Promise.all([
      ask('comment_news', settingsRef.current.commentSeen ?? 0, setCommentNews),
      ask('reaction_news', settingsRef.current.reactionSeen ?? 0, setReactionNews),
    ]);
  }, []);
  const markCommentsSeen = useCallback(async (latest: number) => {
    if (latest <= (settingsRef.current.commentSeen ?? 0)) return;
    await updateSettings({ commentSeen: latest });
    setCommentNews((p) => ({ ...p, unread: 0 }));
  }, [updateSettings]);
  const markReactionsSeen = useCallback(async (latest: number) => {
    if (latest <= (settingsRef.current.reactionSeen ?? 0)) return;
    await updateSettings({ reactionSeen: latest });
    setReactionNews((p) => ({ ...p, unread: 0 }));
  }, [updateSettings]);

  const flushingMemos = useRef(false);
  /** 공개 메모를 서버에 맞춘다: 공개한 순은 올리고, 내렸거나 지운 순은 내린다. */
  const flushMemos = useCallback(async () => {
    if (flushingMemos.current || !onlineAvailable()) return;
    flushingMemos.current = true;
    try {
      for (;;) {
        const o = settingsRef.current.online;
        const id = o?.memoQueue?.[0];
        if (!o || !id) return;
        try {
          if (isDayClientId(id)) {
            // 하루 메모: 그날 순 수와 관중 수를 함께 올린다
            const args = dayShareArgs(daysRef.current.find((d) => dayClientId(d.date) === id), endsRef.current);
            if (args) { await rpc('share_day_memo', { p_key: o.key, ...args }); void refreshCommentNews(); }
            else await rpc('unshare_memo', { p_key: o.key, p_client_id: id });
          } else {
            const args = shareArgs(endsRef.current.find((x) => x.id === id), endsRef.current);
            if (args) { await rpc('share_memo', { p_key: o.key, ...args }); void refreshCommentNews(); }
            else await rpc('unshare_memo', { p_key: o.key, p_client_id: id });
          }
        } catch (err) {
          // 인터넷이 없거나 서버에 아직 기능이 없으면 모아 둔 채로 다음에 다시 한다
          if (err instanceof OnlineError && (err.code === 'network' || err.code === 'missing')) return;
        }
        const cur = settingsRef.current.online;
        if (cur) await updateSettings({ online: { ...cur, memoQueue: (cur.memoQueue ?? []).filter((q) => q !== id) } });
      }
    } finally {
      flushingMemos.current = false;
    }
  }, [updateSettings, refreshCommentNews]);

  /** 메모 공개 상태가 바뀐 순을 서버에 알린다 (참여하지 않았으면 할 일 없음) */
  const enqueueMemos = useCallback(async (ids: string[]) => {
    const o = settingsRef.current.online;
    if (!o || !ids.length) return;
    const q = o.memoQueue ?? [];
    await updateSettings({ online: { ...o, memoQueue: [...q.filter((x) => !ids.includes(x)), ...ids] } });
    void flushMemos();
  }, [updateSettings, flushMemos]);

  /** 이 날들의 공개 하루 메모는 순이 바뀌면 시수를 다시 올린다 */
  const sharedDayIds = useCallback((dates: string[]) =>
    daysRef.current.filter((d) => d.share && dates.includes(d.date)).map((d) => dayClientId(d.date)), []);

  /** 참여 뒤 오늘 저장·고치기·삭제한 순만 랭킹에 올린다. 지난 날짜 순은 서버가 받지 않는다. */
  const enqueue = useCallback(async (op: 'put' | 'del', e: Pick<End, 'id' | 'date' | 'recordedAt'>) => {
    const o = settingsRef.current.online;
    if (!o || e.date !== today() || e.recordedAt < o.joinedAt) return;
    await updateSettings({ online: { ...o, queue: [...o.queue.filter((q) => q.id !== e.id), { op, id: e.id }] } });
    void flushOnline();
  }, [updateSettings, flushOnline]);

  useEffect(() => {
    if (!data.loaded) return;
    void flushOnline();
    void flushMemos();
    const on = () => { void flushOnline(); void flushMemos(); };
    window.addEventListener('online', on);
    return () => window.removeEventListener('online', on);
  }, [data.loaded, flushOnline, flushMemos]);

  // 새 댓글: 앱을 열 때, 다시 볼 때, 5분마다 물어본다
  const onlineKey = data.settings.online?.key;
  useEffect(() => {
    if (!data.loaded) return;
    void refreshCommentNews();
    const vis = () => { if (document.visibilityState === 'visible') void refreshCommentNews(); };
    document.addEventListener('visibilitychange', vis);
    const t = setInterval(() => void refreshCommentNews(), 5 * 60 * 1000);
    return () => { document.removeEventListener('visibilitychange', vis); clearInterval(t); };
  }, [data.loaded, onlineKey, refreshCommentNews]);

  // 장비·설정 백업: 랭킹에 참여 중이면 바뀐 뒤 잠시 기다렸다가 서버에 올린다 (같은 내용이면 다시 올리지 않는다)
  const lastBackup = useRef<string | null>(null);
  useEffect(() => {
    if (!data.loaded || !onlineKey || !onlineAvailable()) return;
    const body = JSON.stringify(makeBackup(data.gear, data.settings));
    if (body === lastBackup.current) return;
    const t = setTimeout(() => {
      rpc('save_backup', { p_key: onlineKey, p_data: JSON.parse(body) })
        .then(() => { lastBackup.current = body; })
        .catch(() => { /* 다음에 바뀔 때나 앱을 다시 열 때 올린다 */ });
    }, 3000);
    return () => clearTimeout(t);
  }, [data.loaded, data.gear, data.settings, onlineKey]);

  // 순 기록·하루 메모 백업 (013): 바뀐 순과 하루 메모를 대기열에 넣고 서버에 올린다
  const flushingRecords = useRef(false);
  const flushRecords = useCallback(async () => {
    if (flushingRecords.current || !onlineAvailable()) return;
    flushingRecords.current = true;
    try {
      for (;;) {
        const o = settingsRef.current.online;
        const ids = (o?.recordQueue ?? []).slice(0, RECORD_BATCH);
        if (!o || !ids.length) return;
        const { put, del } = splitRecordQueue(ids, endsRef.current, daysRef.current);
        /** 대기열에서 뺄 id: 서버에 올렸거나, 서버가 그 줄만 받지 않아 다시 보내도 같은 것 */
        const sent = new Set(ids);
        try {
          if (put.length) {
            try {
              await rpc('save_records', { p_key: o.key, p_rows: put }, 20000);
            } catch (err) {
              // 묶음 중 한 줄만 규칙에 안 맞아도 묶음 전체가 거절되므로, 한 줄씩 다시 보내 그 줄만 뺀다
              if (!(err instanceof OnlineError && err.code === 'rejected') || put.length === 1) throw err;
              for (const row of put) {
                await rpc('save_records', { p_key: o.key, p_rows: [row] }, 20000).catch((e) => {
                  if (!(e instanceof OnlineError && e.code === 'rejected')) throw e;
                });
              }
            }
          }
          if (del.length) await rpc('delete_records', { p_key: o.key, p_ids: del });
        } catch (err) {
          // 서버가 그 내용을 받지 않는 경우에만 버린다. 인터넷이 끊기거나 서버가 잠깐 오류를 내면(시간 초과, 점검 등)
          // 예전에는 그 묶음(최대 100순)을 버려서 백업에서 빠졌다. 이제는 모아 둔 채로 다음에 다시 올린다
          if (!(err instanceof OnlineError && err.code === 'rejected')) return;
        }
        const cur = settingsRef.current.online;
        if (!cur || cur.key !== o.key) return;
        await updateSettings({ online: { ...cur, recordQueue: (cur.recordQueue ?? []).filter((q) => !sent.has(q)) } });
      }
    } finally {
      flushingRecords.current = false;
    }
  }, [updateSettings]);

  const enqueueRecords = useCallback(async (ids: string[]) => {
    const o = settingsRef.current.online;
    if (!o || !ids.length) return;
    const add = new Set(ids);
    await updateSettings({ online: { ...o, recordQueue: [...(o.recordQueue ?? []).filter((q) => !add.has(q)), ...add] } });
    void flushRecords();
  }, [updateSettings, flushRecords]);

  // 화면에 있는 기록이 바뀔 때마다 앞과 견줘 바뀐 것만 대기열에 넣는다.
  // 기기 기록을 한꺼번에 지우거나 바꾸는 일(기록만 지우기, 모두 지우기, 예시 넣기)은 서버 백업에 알리지 않는다 (bulkRecords)
  const lastRecords = useRef<{ ends: End[]; days: DayNote[] } | null>(null);
  const bulkRecords = useRef(false);
  useEffect(() => {
    if (!data.loaded) return;
    const prev = lastRecords.current;
    const next = { ends: data.ends, days: data.days };
    lastRecords.current = next;
    if (!prev || bulkRecords.current) { bulkRecords.current = false; return; }
    const ids = changedRecordIds(prev, next);
    if (ids.length) void enqueueRecords(ids);
  }, [data.loaded, data.ends, data.days, enqueueRecords]);

  /** 순 기록·하루 메모: 백업(013)을 모두 받고, 백업에 없는 순은 랭킹에 올린 기록에서 되살려 이 기기에 합친다 */
  const pullRecords = useCallback(async (key: string) => {
    const recordRows: { client_id: string; data: unknown }[] = [];
    try {
      for (let after: string | null = null; ;) {
        const page: { client_id: string; data: unknown }[] = await rpc('load_records', { p_key: key, p_after: after, p_limit: 500 }, 20000);
        recordRows.push(...(page ?? []));
        if (!page || page.length < 500) break;
        after = page[page.length - 1].client_id;
      }
    } catch (err) {
      if (err instanceof OnlineError && err.code === 'network') throw err;
      /* 서버에 013이 아직 없으면 랭킹 기록만 되살린다 */
    }
    const ranked = await rpc<RankedEnd[]>('my_ranked_ends', { p_key: key }, 20000).catch((err) => {
      if (err instanceof OnlineError && err.code === 'network') throw err;
      return [] as RankedEnd[];
    });
    const rec = mergeRecords({ ends: endsRef.current, days: daysRef.current }, recordRows, ranked ?? []);
    for (const e of rec.addedEnds) await repo.putEnd(e);
    for (const d of rec.addedDays) await repo.putDay(d);
    if (rec.addedEnds.length || rec.addedDays.length) {
      endsRef.current = rec.ends;
      daysRef.current = rec.days;
      setData((p) => ({ ...p, ends: rec.ends, days: rec.days }));
    }
    return rec;
  }, [repo]);

  // 참여하거나 복구한 뒤 한 번: 이 기기의 기록을 모두 올린다.
  // 이 기능이 생기기 전부터 참여 중이던 기기(recordsSeeded가 없음)는 먼저 서버의 기록을 한 번 받아 합치고, 서버 닉네임도 다시 맞춘다
  const recordsSeeded = data.settings.online?.recordsSeeded;
  const seeding = useRef(false);
  useEffect(() => {
    if (!data.loaded || !onlineKey || recordsSeeded || seeding.current || !onlineAvailable()) return;
    seeding.current = true;
    void (async () => {
      try {
        if (recordsSeeded === undefined) {
          const who = await rpc<{ nickname: string; range_name: string | null }[]>('whoami', { p_key: onlineKey });
          await pullRecords(onlineKey);
          const cur = settingsRef.current.online;
          if (cur && cur.key === onlineKey && who?.[0] && who[0].nickname !== cur.nickname) {
            await updateSettings({ online: { ...cur, nickname: who[0].nickname } });
          }
        }
        const o = settingsRef.current.online;
        if (!o || o.key !== onlineKey) return;
        const all = recordIdsOf(endsRef.current, daysRef.current);
        const have = new Set(o.recordQueue ?? []);
        await updateSettings({ online: { ...o, recordsSeeded: true, recordQueue: [...(o.recordQueue ?? []), ...all.filter((id) => !have.has(id))] } });
        void flushRecords();
      } catch { /* 인터넷이 없으면 다음에 앱을 열 때 다시 한다 */ } finally {
        seeding.current = false;
      }
    })();
  }, [data.loaded, onlineKey, recordsSeeded, updateSettings, flushRecords, pullRecords]);

  useEffect(() => {
    if (!data.loaded) return;
    void flushRecords();
    const on = () => { void flushRecords(); };
    window.addEventListener('online', on);
    return () => window.removeEventListener('online', on);
  }, [data.loaded, flushRecords]);

  const w = data.settings.weather;
  const todayWeather = useMemo<Weather | null>(
    () => (w && w.date === today() && hasWeather(w) ? { sky: w.sky, temp: w.temp, wind: w.wind, windDir: w.windDir, windSpeed: w.windSpeed ?? null, windFrom: w.windFrom ?? null } : null), [w]);

  const ranges = useMemo(() => data.settings.ranges ?? [], [data.settings.ranges]);

  // 등급과 대표 칭호: 기록에서 다시 계산한다
  const myGrade = useMemo(() => gradeReport(data.ends, today()), [data.ends]);
  const titleId = data.settings.title;
  const myTitle = useMemo(() => (titleId ? achievementTitle(achievements(data.ends, data.settings.rankHistory ?? {}, today(), data.gear).list, titleId) : null),
    [data.ends, data.gear, data.settings.rankHistory, titleId]);
  // 랭킹에 보일 등급·칭호: 바뀌었으면 서버에 올린다. 서버에 015가 없으면 이번 실행에서는 다시 묻지 않는다
  const badgeOff = useRef(false);
  const badgeBusy = useRef(false);
  useEffect(() => {
    const o = data.settings.online;
    if (!data.loaded || !o || badgeOff.current || badgeBusy.current || !onlineAvailable()) return;
    const want = { grade: myGrade.grade?.level ?? null, title: myTitle ? titleId ?? null : null };
    if (o.badge && o.badge.grade === want.grade && o.badge.title === want.title) return;
    badgeBusy.current = true;
    rpc('set_badge', { p_key: o.key, p_grade: want.grade, p_title: want.title })
      .then(() => { const cur = settingsRef.current.online; if (cur?.key === o.key) return updateSettings({ online: { ...cur, badge: want } }); })
      .catch((e: unknown) => { if (!(e instanceof OnlineError) || e.code !== 'network') badgeOff.current = true; })
      .finally(() => { badgeBusy.current = false; });
  }, [data.loaded, data.settings.online, myGrade, myTitle, titleId, updateSettings]);

  // 공개 범위: 이 기기에 없으면 서버에서 받아 오고, 바꿨으면 서버에 올린다. 서버에 021이 없으면 이번 실행에서는 다시 묻지 않는다
  const visOff = useRef(false);
  const visBusy = useRef(false);
  useEffect(() => {
    const o = data.settings.online;
    if (!data.loaded || !o || visOff.current || visBusy.current || !onlineAvailable()) return;
    const mine = data.settings.visibility;
    if (mine && sameVisibility(mine, o.vis)) return;
    visBusy.current = true;
    const job = mine
      ? rpc('set_visibility', visibilityArgs(o.key, mine)).then(() => {
          const cur = settingsRef.current.online;
          if (cur?.key === o.key) return updateSettings({ online: { ...cur, vis: mine } });
        })
      : rpc<Record<string, unknown> | null>('my_visibility', { p_key: o.key }).then((x) => {
          const cur = settingsRef.current.online;
          const v = visibilityOf(x);
          if (cur?.key === o.key && !settingsRef.current.visibility) return updateSettings({ visibility: v, online: { ...cur, vis: v } });
        });
    job.catch((e: unknown) => { if (!(e instanceof OnlineError) || e.code !== 'network') visOff.current = true; })
      .finally(() => { visBusy.current = false; });
  }, [data.loaded, data.settings.online, data.settings.visibility, updateSettings]);

  const store = useMemo<Store>(() => ({
    ...data,
    todayWeather,
    ranges,
    rangeName: (id) => (id ? ranges.find((r) => r.id === id)?.name ?? '지운 활터' : '활터 미지정'),
    currentRange: ranges.find((r) => r.id === data.settings.currentRange) ?? null,
    async addRange(input) {
      const r: Range = { ...input, id: newId() };
      await updateSettings({ ranges: [...ranges, r], currentRange: r.id, currentRangeManual: false });
      setUnknownSpot(null);
      return r;
    },
    async updateRange(r) {
      await updateSettings({ ranges: ranges.map((x) => (x.id === r.id ? r : x)) });
    },
    async deleteRange(id) {
      const cur = data.settings.currentRange;
      await updateSettings({ ranges: ranges.filter((x) => x.id !== id), ...(cur === id ? { currentRange: null, currentRangeManual: false } : {}) });
    },
    async chooseRange(id) {
      setRangeOffer(null);
      await updateSettings({ currentRange: id, currentRangeManual: true });
    },
    unknownSpot,
    setUnknownSpot,
    noticePosition: (p) => { void noticePosition(p); },
    rangeOffer,
    async acceptOffer() {
      const o = rangeOffer;
      if (!o) return;
      setRangeOffer(null);
      if ('range' in o) await updateSettings({ currentRange: o.range.id, currentRangeManual: false });
      else {
        const r: Range = { name: o.place.name, lat: o.place.lat, lon: o.place.lon, bearing: null, id: newId() };
        await updateSettings({ ranges: [...ranges, r], currentRange: r.id, currentRangeManual: false });
        setUnknownSpot(null);
      }
    },
    dismissOffer() {
      if (rangeOffer) declined.current.add(offerKey(rangeOffer));
      setRangeOffer(null);
    },
    gearOf: (c, includeArchived = false) => data.gear.filter((g) => g.category === c && (includeArchived || !g.archived)),
    gearName: (id) => data.gear.find((g) => g.id === id)?.nickname ?? '미지정',
    async saveEnd(input, date) {
      const now = Date.now();
      const cur = { bowId: data.settings.current.bow, ringId: data.settings.current.ring, arrowId: data.settings.current.arrow, stringId: data.settings.current.string ?? null,
        rangeId: data.settings.currentRange ?? null };
      const past = date && date < today() ? date : null;
      const e: End = past
        ? { ...input, id: newId(), date: past, updatedAt: now, ...pastBase(endsRef.current, past, cur) }
        : { ...input, id: newId(), date: today(), recordedAt: now, updatedAt: now, ...cur, weather: todayWeather };
      await repo.putEnd(e);
      setData((p) => ({ ...p, ends: [...p.ends, e] }));
      endsRef.current = [...endsRef.current, e];
      void enqueue('put', e);
      void enqueueMemos([...(shareTouched(undefined, e) ? [e.id] : []), ...sharedDayIds([e.date])]);
      return e;
    },
    async updateEnd(e) {
      const prev = endsRef.current.find((x) => x.id === e.id);
      const next = { ...e, updatedAt: Date.now() };
      await repo.putEnd(next);
      setData((p) => ({ ...p, ends: p.ends.map((x) => (x.id === e.id ? next : x)) }));
      endsRef.current = endsRef.current.map((x) => (x.id === e.id ? next : x));
      void enqueue('put', next);
      void enqueueMemos([...(shareTouched(prev, next) ? [next.id] : []), ...sharedDayIds([next.date])]);
    },
    async setDayGear(date, gear) {
      const now = Date.now();
      const changed = endsRef.current
        .filter((x) => x.date === date && !sameGear(x, gear))
        .map((x) => ({ ...x, ...gear, updatedAt: now }));
      if (!changed.length) return 0;
      for (const x of changed) await repo.putEnd(x);
      const byId = new Map(changed.map((x) => [x.id, x]));
      endsRef.current = endsRef.current.map((x) => byId.get(x.id) ?? x);
      setData((p) => ({ ...p, ends: p.ends.map((x) => byId.get(x.id) ?? x) }));
      // 장비는 랭킹·공개 메모로 올라가지 않으므로 서버에 다시 보낼 것이 없다
      return changed.length;
    },
    dayMemo: (date) => data.days.find((d) => d.date === date)?.memo ?? '',
    dayDraft: (date) => data.days.find((d) => d.date === date)?.draft ?? null,
    async setDayDraft(date, draft) {
      const prev = daysRef.current.find((d) => d.date === date);
      if ((prev?.draft ?? null) === draft) return;
      const { draft: _old, ...rest } = prev ?? { date, memo: '', updatedAt: 0 };
      void _old;
      const d: DayNote = { ...rest, ...(draft != null ? { draft } : {}), updatedAt: Date.now() };
      await repo.putDay(d);
      const keep = !!(d.memo.trim() || d.draft?.trim());
      const next = [...daysRef.current.filter((x) => x.date !== date), ...(keep ? [d] : [])];
      daysRef.current = next;
      setData((p) => ({ ...p, days: next }));
    },
    dayShare: (date) => data.days.find((d) => d.date === date)?.share ?? null,
    async setDayMemo(date, raw, shareArg) {
      const memo = raw.trim();
      const prev = daysRef.current.find((d) => d.date === date);
      const share = shareArg === undefined ? prev?.share ?? null : shareArg;
      if (memo === (prev?.memo ?? '') && (share ?? null) === (prev?.share ?? null) && prev?.draft == null) return;
      const d: DayNote = { date, memo, ...(share ? { share } : {}), updatedAt: Date.now() };
      await repo.putDay(d);
      const next = [...daysRef.current.filter((x) => x.date !== date), ...(memo ? [d] : [])];
      daysRef.current = next;
      setData((p) => ({ ...p, days: next }));
      if (prev?.share || (memo && share)) void enqueueMemos([dayClientId(date)]);
    },
    editId,
    setEditId,
    pastDate,
    setPastDate,
    editSaver,
    async deleteEnd(id) {
      if (id === editId) setEditId(null);
      const gone = data.ends.find((e) => e.id === id);
      await repo.deleteEnd(id);
      setData((p) => ({ ...p, ends: p.ends.filter((e) => e.id !== id) }));
      endsRef.current = endsRef.current.filter((e) => e.id !== id);
      if (gone) void enqueue('del', gone);
      if (gone) void enqueueMemos([...(gone.share ? [id] : []), ...sharedDayIds([gone.date])]);
    },
    async addGear(input) {
      const g: Gear = { ...input, id: newId(), startedOn: today(), archived: false, updatedAt: Date.now() };
      await repo.putGear(g);
      setData((p) => ({ ...p, gear: [...p.gear, g] }));
      const cur = data.settings.current;
      const key = input.category;
      if (key !== 'etc' && (!cur[key] || !data.gear.some((x) => x.id === cur[key] && !x.archived))) {
        await updateSettings({ current: { ...cur, [key]: g.id } });
      }
      return g;
    },
    async setArchived(id, archived) {
      const g = data.gear.find((x) => x.id === id);
      if (!g) return;
      const next = { ...g, archived, updatedAt: Date.now() };
      await repo.putGear(next);
      setData((p) => ({ ...p, gear: p.gear.map((x) => (x.id === id ? next : x)) }));
      const cur = data.settings.current;
      if (archived && g.category !== 'etc' && cur[g.category] === id) {
        const other = data.gear.find((x) => x.category === g.category && !x.archived && x.id !== id);
        await updateSettings({ current: { ...cur, [g.category]: other?.id ?? null } });
      }
    },
    async updateGear(g) {
      const next = { ...g, updatedAt: Date.now() };
      await repo.putGear(next);
      setData((p) => ({ ...p, gear: p.gear.map((x) => (x.id === g.id ? next : x)) }));
    },
    async deleteGear(id) {
      const g = data.gear.find((x) => x.id === id);
      if (!g) return;
      await repo.deleteGear(id);
      const clear = (v: string | null) => (v === id ? null : v);
      setData((p) => ({
        ...p,
        gear: p.gear.filter((x) => x.id !== id),
        ends: p.ends.map((e) => (e.bowId === id || e.ringId === id || e.arrowId === id || e.stringId === id
          ? { ...e, bowId: clear(e.bowId), ringId: clear(e.ringId), arrowId: clear(e.arrowId), stringId: clear(e.stringId ?? null) } : e)),
      }));
      const cur = data.settings.current;
      if (g.category !== 'etc' && cur[g.category] === id) {
        const other = data.gear.find((x) => x.category === g.category && !x.archived && x.id !== id);
        await updateSettings({ current: { ...cur, [g.category]: other?.id ?? null } });
      }
    },
    updateSettings,
    async removeSample() {
      const r = withoutSample(data.ends, data.gear, ranges);
      await repo.replaceAll({ gear: r.gear, ends: r.ends });
      setData((p) => ({ ...p, gear: r.gear, ends: r.ends }));
      if (editId && !r.ends.some((e) => e.id === editId)) setEditId(null);
      const cur = data.settings.current;
      const keep = (id: string | null | undefined) => (id && r.gear.some((g) => g.id === id) ? id : null);
      const curRange = data.settings.currentRange;
      await updateSettings({
        current: { bow: keep(cur.bow), ring: keep(cur.ring), arrow: keep(cur.arrow), string: keep(cur.string) },
        ranges: r.ranges,
        ...(curRange && !r.ranges.some((x) => x.id === curRange) ? { currentRange: null, currentRangeManual: false } : {}),
      });
      return r.removed;
    },
    async loadSample() {
      const { gear, ends, ranges: sampleRanges } = sampleData();
      await repo.replaceAll({ gear, ends });
      bulkRecords.current = true;
      setData((p) => ({ ...p, gear, ends }));
      await updateSettings({ hand: 'right', current: { bow: 'sample-b1', ring: 'sample-r1', arrow: 'sample-a1', string: 'sample-s1' }, ranges: [...ranges.filter((x) => !x.id.startsWith(SAMPLE_PREFIX)), ...sampleRanges],
        ...(data.settings.currentRange ? {} : { currentRange: 'sample-g1', currentRangeManual: true }) });
    },
    online: data.settings.online ?? null,
    onlinePending: data.settings.online?.queue.length ?? 0,
    memoPending: data.settings.online?.memoQueue?.length ?? 0,
    recordPending: data.settings.online?.recordQueue?.length ?? 0,
    commentNews,
    refreshCommentNews,
    markCommentsSeen,
    reactionNews,
    markReactionsSeen,
    async joinOnline(raw, rangeName) {
      const nickname = cleanNickname(raw);
      const key = newRecoveryCode();
      await rpc('register', { p_key: key, p_nickname: nickname.trim() });
      if (rangeName) await rpc('set_profile', { p_key: key, p_nickname: nickname.trim(), p_range_name: rangeName });
      await updateSettings({ online: { key, nickname: nickname.trim(), rangeName, joinedAt: Date.now(), queue: [], recordsSeeded: false }, rankHistory: {} });
      await syncDan(key, data.settings.dans);
    },
    async restoreOnline(code) {
      const key = normalizeRecoveryCode(code);
      const rows = await rpc<{ nickname: string; range_name: string | null }[]>('whoami', { p_key: key });
      if (!rows?.length) throw new OnlineError('복구 코드가 맞지 않습니다.', 'unknown-key');
      // 장비·설정 백업을 먼저 되살린다. 참여 정보를 먼저 저장하면 빈 장비가 백업을 덮어쓸 수 있다
      // 백업을 못 읽었는데 이어 쓰면, 빈 장비 목록이 몇 초 뒤 서버 백업을 덮어써 장비를 잃는다. 그러니 여기서 멈춘다
      const raw = await rpc<unknown>('load_backup', { p_key: key }).catch((e: unknown) => {
        if (e instanceof OnlineError && e.code === 'missing') return null;
        throw new OnlineError('장비 백업을 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 해 주세요.', 'network');
      });
      const backup = asBackup(raw);
      const merged = backup ? mergeBackup({ gear: data.gear, ends: endsRef.current, settings: settingsRef.current }, backup) : null;
      if (merged) {
        for (const g of merged.added) await repo.putGear(g);
        setData((p) => ({ ...p, gear: merged.gear }));
      }
      const rec = await pullRecords(key);
      const prevOnline = settingsRef.current.online;
      const patch = merged?.patch ?? {};
      const club = patch.club !== undefined ? patch.club : settingsRef.current.club;
      await updateSettings({
        ...patch,
        // recordsSeeded: false → 되살린 기록과 이 기기 기록을 모두 이 닉네임의 백업으로 올린다
        // 같은 복구 코드를 다시 넣었으면 아직 올리지 못한 일은 그대로 둔다
        online: { ...(prevOnline?.key === key ? prevOnline : { joinedAt: Date.now(), queue: [] }), key, nickname: rows[0].nickname, rangeName: rows[0].range_name, recordsSeeded: false },
        rankHistory: patch.rankHistory ?? {},
        // 남겨 둔 장비는 되살린 장비로 돌아왔다. 다른 복구 코드면 예전 닉네임의 장비이므로 이 백업에 섞지 않는다
        heldGear: prevOnline?.key === key ? (settingsRef.current.heldGear ?? []).filter((g) => !merged?.gear.some((x) => x.id === g.id)) : undefined,
        // 댓글·반응을 어디까지 봤는지도 닉네임마다 다르다. 다른 복구 코드면 이 기기 값 대신 백업 값을 쓴다
        ...(prevOnline?.key && prevOnline.key !== key ? { commentSeen: seenNumber(backup?.settings.commentSeen) || undefined, reactionSeen: seenNumber(backup?.settings.reactionSeen) || undefined } : {}),
        // 공개 범위는 서버에 둔 값을 따른다. 다른 복구 코드면 이 기기 값을 지우고 서버에서 받아 온다
        ...(prevOnline?.key === key ? {} : { visibility: undefined }),
        // 다른 기기에서 쓰던 소속을 이어받는다 (이 기기에 소속이 없을 때만)
        ...(!club && rows[0].range_name ? { club: { name: rows[0].range_name } } : {}),
      });
      await syncDan(key, settingsRef.current.dans);
      return { gear: merged?.added.length ?? 0, ends: rec.addedEnds.length, fromRanking: rec.fromRanking, days: rec.addedDays.length, nickname: rows[0].nickname };
    },
    async setOnlineProfile(raw, rangeName) {
      const nickname = cleanNickname(raw);
      const o = data.settings.online;
      if (!o) return;
      await rpc('set_profile', { p_key: o.key, p_nickname: nickname.trim(), p_range_name: rangeName ?? '' });
      await updateSettings({ online: { ...o, nickname: nickname.trim(), rangeName } });
    },
    async setClub(club) {
      await updateSettings({ club });
      const o = data.settings.online;
      if (!o || (o.rangeName ?? null) === (club?.name ?? null)) return;
      await rpc('set_profile', { p_key: o.key, p_nickname: o.nickname, p_range_name: club?.name ?? '' });
      await updateSettings({ online: { ...o, rangeName: club?.name ?? null } });
    },
    grade: myGrade,
    title: myTitle,
    async setTitle(id) {
      await updateSettings({ title: id });
    },
    async setDans(dans) {
      await updateSettings({ dans });
      const o = data.settings.online;
      if (o) await syncDan(o.key, dans);
    },
    async leaveOnline() {
      const o = data.settings.online;
      if (!o) return;
      await rpc('delete_me', { p_key: o.key });
      await updateSettings({ online: null, rankHistory: {}, heldGear: undefined });
    },
    async clearToday() {
      const gone = data.ends.filter((e) => e.date === today());
      if (editId && gone.some((e) => e.id === editId)) setEditId(null);
      for (const e of gone) await repo.deleteEnd(e.id);
      const ids = new Set(gone.map((e) => e.id));
      setData((p) => ({ ...p, ends: p.ends.filter((e) => !ids.has(e.id)) }));
      endsRef.current = endsRef.current.filter((e) => !ids.has(e.id));
      for (const e of gone) await enqueue('del', e);
      await enqueueMemos([...gone.filter((e) => e.share).map((e) => e.id), ...sharedDayIds([today()])]);
      return gone.length;
    },
    async clearEnds() {
      const n = data.ends.length;
      await repo.replaceAll({ gear: data.gear, ends: [], days: [] });
      bulkRecords.current = true;
      setData((p) => ({ ...p, ends: [], days: [] }));
      daysRef.current = [];
      endsRef.current = [];
      setEditId(null);
      await enqueueMemos([...data.ends.filter((e) => e.share).map((e) => e.id), ...data.days.filter((d) => d.share).map((d) => dayClientId(d.date))]);
      return n;
    },
    async clearAll() {
      // 순 기록 백업처럼 장비 백업도 서버에 남긴다. 장비 백업은 통째로 덮어쓰므로, 지운 장비를 따로 들고 있다가 백업에 넣는다
      const o = settingsRef.current.online;
      const heldGear = o ? holdGear(settingsRef.current.heldGear, data.gear) : undefined;
      await repo.replaceAll({ gear: [], ends: [], days: [] });
      bulkRecords.current = true;
      setData((p) => ({ ...p, gear: [], ends: [], days: [] }));
      daysRef.current = [];
      endsRef.current = [];
      await updateSettings({ current: { bow: null, ring: null, arrow: null }, heldGear });
      await enqueueMemos([...data.ends.filter((e) => e.share).map((e) => e.id), ...data.days.filter((d) => d.share).map((d) => dayClientId(d.date))]);
    },
  }), [data, repo, updateSettings, todayWeather, editId, pastDate, setPastDate, ranges, unknownSpot, rangeOffer, noticePosition, enqueue, enqueueMemos, sharedDayIds, commentNews, refreshCommentNews, markCommentsSeen, reactionNews, markReactionsSeen, pullRecords, myGrade, myTitle]);

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('StoreProvider missing');
  return s;
}
