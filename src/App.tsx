import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { newsText } from './domain/sharedMemo';
import { sampleEndIds } from './domain/sample';
import { ConfirmButton, Sheet, ToastHost, toast } from './components/ui';
import { formatDate, today } from './domain/util';
import { RankingScreen } from './screens/RankingScreen';
import { ShootScreen, openGearManager } from './screens/ShootScreen';
import { RecordsScreen } from './screens/RecordsScreen';
import { useStore } from './state/store';
import { useAutoWeather } from './state/weatherSync';
import { applyAppearance } from './platform/theme';
import { SettingsScreen } from './screens/SettingsScreen';
import { SharedMemosView } from './screens/SharedMemosView';
import { ShareNotice } from './components/SharePicker';
import { TextSizeWelcome } from './components/TextSizeWelcome';
import { SHARE_LABEL } from './domain/sharedMemo';
import { useGoogleAutoLogin, useLoginReturn } from './state/loginReturn';
import { APP_ID, listenAppLoginReturn, type LoginReturn } from './platform/login';
import { AdBanner } from './components/AdBanner';
import { buildInfo } from './platform/buildInfo';

type Tab = 'shoot' | 'log' | 'rank' | 'talk' | 'settings';
const TABS: [Tab, string, string][] = [
  ['shoot', '습사', '오늘 습사'],
  ['log', '기록과 통계', '기록과 통계'],
  ['rank', '겨루기', '겨루기'],
  ['talk', '활쏜얘기', '활쏜얘기'],
  ['settings', '설정', '설정'],
];

const ICONS: Record<Tab, React.ReactNode> = {
  shoot: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="5" y="3" width="14" height="18" rx="1" /><rect x="8" y="5.5" width="8" height="2.5" /><circle cx="12" cy="15" r="3" /></svg>,
  log: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M8 9h8M8 13h8M8 17h5" /></svg>,
  rank: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M8 4h8v5a4 4 0 0 1-8 0V4z" /><path d="M8 6H5v1a3 3 0 0 0 3 3M16 6h3v1a3 3 0 0 1-3 3M12 13v4M8 20h8M10 17h4" /></svg>,
  talk: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M4 5h16v11H10l-4 4v-4H4z" /><path d="M8 9h8M8 12h5" /></svg>,
  settings: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></svg>,
};

/** 탭은 주소 끝(#log 같은)에 남겨서 새로 고쳐도, 앱 뒤로가기를 눌러도 자연스럽게 움직이게 한다. */
function readTab(): Tab {
  // 통계는 기록 탭 안으로 옮겼다 (#stats는 기록 탭의 통계 보기)
  // 장비는 습사 화면의 "오늘 장비" 안으로 옮겼다 (#gear는 습사로)
  const raw = location.hash.slice(1);
  const h = raw === 'stats' || raw === 'achieve' ? 'log' : raw === 'gear' ? 'shoot' : raw;
  return (TABS.some(([t]) => t === h) ? h : 'shoot') as Tab;
}

export default function App({ loginReturn: startReturn = null }: { loginReturn?: LoginReturn | null }) {
  const store = useStore();
  // 웹은 앱을 열 때 주소로 받은 결과, 안드로이드 앱은 크롬 탭에서 로그인하고 돌아올 때마다 받은 결과
  const [loginReturn, setLoginReturn] = useState(startReturn);
  useEffect(() => listenAppLoginReturn(setLoginReturn), []);
  useAutoWeather();
  const returnBusy = useLoginReturn(loginReturn);
  const autoBusy = useGoogleAutoLogin(!!loginReturn);
  const loginBusy = returnBusy ?? autoBusy;
  const [tab, setTab] = useState<Tab>(readTab);
  /** 광고 시험용 APK(kr.gukgungrok.app.adtest)면 아래 탭에 "시험용"을 작게 붙여 지금 쓰는 앱과 구분한다 */
  const [testBuild, setTestBuild] = useState(false);
  useEffect(() => { void buildInfo().then((i) => setTestBuild(!!i && i.appId !== APP_ID)); }, []);
  const tabRef = useRef(tab);
  const editingRef = useRef(!!store.editId);
  editingRef.current = !!store.editId;
  /** 탭마다 마지막 스크롤 위치. 돌아오면 그 자리에서 보여 준다. */
  const scrolls = useRef<Partial<Record<Tab, number>>>({});
  /** 고치는 중에 떠나려는 곳: 탭, 또는 뒤로 가기 */
  const [leaving, setLeaving] = useState<Tab | 'back' | null>(null);
  const skipGuardBack = useRef(false);
  const look = store.settings.appearance;
  useEffect(() => {
    if (store.loaded) applyAppearance(look?.mode, look?.palette, look?.text);
  }, [store.loaded, look?.mode, look?.palette, look?.text]);

  const show = (t: Tab) => {
    if (t === tabRef.current) return;
    scrolls.current[tabRef.current] = window.scrollY;
    tabRef.current = t;
    setTab(t);
  };

  // 화면은 모두 떠 있고 숨겨 둘 뿐이라, 스크롤 위치만 돌려놓으면 떠날 때 모습 그대로 보인다.
  // 다른 탭에서 순 고치기를 눌러 습사 탭으로 왔을 때는 맨 위(입력 칸)에서 시작한다.
  useLayoutEffect(() => {
    window.scrollTo(0, tab === 'shoot' && editingRef.current ? 0 : scrolls.current[tab] ?? 0);
  }, [tab]);

  useEffect(() => {
    const onHash = () => {
      const t = readTab();
      if (t === tabRef.current) return;
      if (tabRef.current === 'shoot' && editingRef.current) {
        // 고치는 중이면 습사 탭에 머물게 되돌리고 물어본다
        history.pushState(null, '', location.pathname + location.search);
        setLeaving(t);
        return;
      }
      show(t);
    };
    const onPop = () => {
      // 고치기를 시작할 때 넣어 둔 기록 한 칸 덕분에, 뒤로 가기를 누르면 앱을 떠나기 전에 여기서 먼저 잡힌다
      if (editingRef.current && tabRef.current === 'shoot' && readTab() === 'shoot' && !history.state?.editGuard) {
        history.pushState({ editGuard: true }, '');
        setLeaving('back');
      }
    };
    window.addEventListener('hashchange', onHash);
    window.addEventListener('popstate', onPop);
    return () => { window.removeEventListener('hashchange', onHash); window.removeEventListener('popstate', onPop); };
  }, []);

  // 고치기를 시작하면 뒤로 가기를 한 번 받아 낼 기록을 넣고, 끝나면 그 기록을 치운다
  useEffect(() => {
    if (store.editId && readTab() === 'shoot' && !history.state?.editGuard) history.pushState({ editGuard: true }, '');
    if (!store.editId && history.state?.editGuard && !skipGuardBack.current && readTab() === 'shoot') history.back();
    skipGuardBack.current = false;
  }, [store.editId]);

  // 고치는 중에 창을 닫거나 새로 고치면 브라우저가 한 번 확인한다
  useEffect(() => {
    if (!store.editId) return;
    const on = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', on);
    return () => window.removeEventListener('beforeunload', on);
  }, [store.editId]);

  const go = (t: Tab) => {
    if (t === tab) return;
    if (tab === 'shoot' && store.editId) { setLeaving(t); return; }
    location.hash = t === 'shoot' ? '' : t;
    show(t);
  };

  const leave = async (saveFirst: boolean) => {
    const target = leaving;
    setLeaving(null);
    if (!target) return;
    if (saveFirst) await store.editSaver.current?.save();
    skipGuardBack.current = true;
    store.setEditId(null);
    editingRef.current = false;
    if (target === 'back') { history.go(-2); return; }
    location.hash = target === 'shoot' ? '' : target;
    show(target);
  };
  const editingEnd = store.editId ? store.ends.find((e) => e.id === store.editId) ?? null : null;
  const editingNo = editingEnd ? store.ends.filter((e) => e.date === editingEnd.date && e.recordedAt <= editingEnd.recordedAt).length : 0;
  const canSave = !!store.editSaver.current?.canSave;
  /** 저장하면 같은 활터·전체에 새로 공개되는 경우 (한 번 확인받는다) */
  const leaveShare = store.editSaver.current?.share ?? null;

  /** 활쏜얘기 탭에 숫자로 보이는 새 알림 수 (새 댓글 + 새 반응) */
  const newsCount = store.commentNews.unread + store.reactionNews.unread;

  const firstRun = store.loaded && !store.ends.length && !store.gear.length;
  /** 처음 온 사람(기록·장비·랭킹 참여가 없고 글자 크기를 정한 적 없음)에게 한 번만 글자 크기를 묻는다. 앱이 뜰 때 한 번만 정한다 */
  const [askText, setAskText] = useState<boolean | null>(null);
  if (askText === null && store.loaded) setAskText(firstRun && store.settings.appearance?.text == null && !store.settings.online && !loginReturn);
  const sampleCount = useMemo(() => sampleEndIds(store.ends).size, [store.ends]);

  return (
    <>
      <div className="app">
        {/* 습사 화면은 과녁이 한 화면에 들어오도록 제목 줄을 빼고, 날짜는 순 제목 옆에 둔다 */}
        {tab !== 'shoot' && (
          <header className="top">
            <h1>{TABS.find(([t]) => t === tab)![2]}</h1>
            <span className="date">{formatDate(today())}</span>
          </header>
        )}
        {store.error && <div className="error" role="alert">{store.error}</div>}
        {loginBusy && <div className="banner" role="status"><span>{loginBusy}</span></div>}
        {store.loaded && sampleCount > 0 && tab !== 'settings' && (
          <div className="banner" role="status">
            <span>예시 기록 {sampleCount}순이 들어 있습니다. 직접 쏜 기록과 따로 뺄 수 있습니다.</span>
            <span className="row nowrap"><button onClick={() => go('settings')}>예시 빼러 가기</button></span>
          </div>
        )}
        {store.loaded && store.rangeOffer && (
          <div className="banner range-offer" role="status">
            <span>근처에 <b>{'range' in store.rangeOffer ? store.rangeOffer.range.name : store.rangeOffer.place.name}</b>이(가) 있습니다. 지금 활터{store.currentRange ? `(${store.currentRange.name})` : ''}를 바꿀까요?{'place' in store.rangeOffer && <span className="muted"> (새로 등록됩니다)</span>}</span>
            <span className="row nowrap">
              <button onClick={() => store.acceptOffer().then(() => toast('활터를 바꿨습니다'))}>바꾸기</button>
              <button className="quiet" onClick={store.dismissOffer}>그대로</button>
            </span>
          </div>
        )}
        {!store.loaded ? <div className="loading">불러오는 중…</div> : (
          <>
            {/* 탭을 옮겨도 화면을 지우지 않고 숨겨 둔다. 펼친 날짜, 검색어, 스크롤 위치가 그대로 남는다. */}
            <div className="screen" hidden={tab !== 'shoot'}><ShootScreen /></div>
            <div className="screen" hidden={tab !== 'log'}><RecordsScreen /></div>
            <div className="screen" hidden={tab !== 'rank'}><RankingScreen active={tab === 'rank'} /></div>
            <div className="screen" hidden={tab !== 'talk'}><SharedMemosView active={tab === 'talk'} /></div>
            <div className="screen" hidden={tab !== 'settings'}><SettingsScreen /></div>
            {firstRun && tab !== 'rank' && tab !== 'talk' && tab !== 'settings' && (
              <section className="card setup">
                <h2>처음 오셨나요?</h2>
                <div className="small muted">습사 화면의 "오늘 장비"에서 활·깍지·화살·현을 별명으로 등록하면 장비별로 시수를 비교할 수 있습니다. 먼저 둘러보려면 두 달치 예시 기록을 넣어 보세요. 나중에 설정 탭의 "모든 데이터 지우기"로 지울 수 있습니다.</div>
                <div className="row">
                  <button className="btn ghost small" onClick={() => { go('shoot'); setTimeout(openGearManager, 0); }}>장비 등록하기</button>
                  <ConfirmButton className="btn ghost small" label="예시 기록 넣기" confirmLabel="예시 기록 넣기 (확인)" onConfirm={() => store.loadSample().then(() => toast('예시 기록을 불러왔습니다'))} />
                </div>
              </section>
            )}
          </>
        )}
      </div>
      <nav className="tabs" aria-label="화면 이동">
        {testBuild && <span className="test-build">시험용</span>}
        <div className="in">
          {TABS.map(([t, label]) => (
            <button key={t} className={tab === t ? 'on' : ''} aria-current={tab === t ? 'page' : undefined} onClick={() => go(t)}>
              <span className="tab-icon">{ICONS[t]}{t === 'talk' && newsCount > 0 && <i className="badge" aria-label={newsText(store.commentNews.unread, store.reactionNews.unread)}>{newsCount > 99 ? '99+' : newsCount}</i>}</span>{label}
            </button>
          ))}
        </div>
      </nav>
      {/* 광고는 기록과 통계, 겨루기, 활쏜얘기 탭에만. 습사(빠르게 누르는 화면)와 설정(구독 버튼)에는 넣지 않는다 */}
      <AdBanner active={(tab === 'log' || tab === 'rank' || tab === 'talk') && store.loaded} />
      {leaving && editingEnd && (
        <Sheet title="고치는 중입니다" onClose={() => setLeaving(null)} backCloses={false}>
          <div className="small"><b>{formatDate(editingEnd.date)} {editingNo}순</b>을 고치고 있습니다. 고친 내용을 저장하고 이동할까요?</div>
          {canSave && leaveShare && <ShareNotice scope={leaveShare.scope} what="시수, 태그, 메모가" memo={leaveShare.memo} tags={leaveShare.tags} />}
          <button className="btn" disabled={!canSave} onClick={() => leave(true)}>{canSave && leaveShare ? `${SHARE_LABEL[leaveShare.scope]}하고 저장 후 이동` : '저장하고 이동'}</button>
          {!canSave && <div className="small muted">5시를 모두 입력해야 저장할 수 있습니다.</div>}
          <button className="btn ghost" onClick={() => leave(false)}>저장하지 않고 이동</button>
          <button className="btn ghost small" onClick={() => setLeaving(null)}>계속 고치기</button>
        </Sheet>
      )}
      {askText && <TextSizeWelcome onDone={() => setAskText(false)} />}
      <ToastHost />
    </>
  );
}
