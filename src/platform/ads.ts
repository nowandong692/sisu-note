import { buildInfo } from './buildInfo';
import { isNativeApp } from './native';

/**
 * 구글 애드몹 배너 (안드로이드 앱에서만). 배너는 웹 화면 위에 따로 떠 있는 기기 화면이라,
 * 아래 탭 바로 위에 붙이고(margin), 그 높이만큼 웹 화면 아래 여백(--ad-h)을 늘려 내용이 가리지 않게 한다.
 *
 * 광고 단위 ID는 .env.app의 VITE_ADMOB_BANNER_ID. 비어 있거나 시험용(debug) APK면 구글 시험 광고를 띄운다
 * (시험 광고는 수익이 없지만, 직접 써 보다 실제 광고를 누르면 무효 클릭으로 애드몹 계정이 막힐 수 있다).
 * 앱 ID는 android/app/src/main/res/values/strings.xml의 admob_app_id.
 */
const TEST_BANNER = 'ca-app-pub-3940256099942544/9214589741';
const BANNER_ID = import.meta.env.VITE_ADMOB_BANNER_ID?.trim() || '';

/** 실제 광고를 띄울 광고 단위. null이면 시험 광고. 빌드 종류를 못 알아내면 시험 광고로 둔다 */
async function realBannerId(): Promise<string | null> {
  if (!BANNER_ID) return null;
  const info = await buildInfo();
  return info && !info.debuggable ? BANNER_ID : null;
}

type Lib = typeof import('@capacitor-community/admob');
let bannerId: string | null = null;
let ready: Promise<Lib | null> | null = null;
let state: 'none' | 'shown' | 'hidden' = 'none';
let margin = -1;
let queue: Promise<unknown> = Promise.resolve();
/** 동의 정보를 못 받아 동의 없이 켰으면 맞춤 광고를 쓰지 않는다 */
let npa = false;

/** 시험용 빌드의 설정 탭에 보여 줄 광고 상태 (광고가 안 뜰 때 어디서 막혔는지 보려고) */
let status = '아직 띄우지 않음';
const statusListeners = new Set<() => void>();
function setStatus(s: string) {
  status = s;
  statusListeners.forEach((l) => l());
}
export const getAdStatus = () => status;
export function subscribeAdStatus(l: () => void) {
  statusListeners.add(l);
  return () => { statusListeners.delete(l); };
}
const errText = (e: unknown) => (e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e));

function setAdHeight(h: number) {
  document.documentElement.style.setProperty('--ad-h', `${Math.max(0, Math.round(h))}px`);
}

/** 개인정보 동의(필요한 나라만)를 받고 광고 SDK를 켠다. 처음 배너를 띄울 때 한 번 */
async function init(): Promise<Lib | null> {
  const lib = await import('@capacitor-community/admob');
  const { AdMob, AdmobConsentStatus, BannerAdPluginEvents } = lib;
  setStatus('광고 동의 확인 중');
  try {
    let consent = await AdMob.requestConsentInfo();
    if (consent.isConsentFormAvailable && consent.status === AdmobConsentStatus.REQUIRED) consent = await AdMob.showConsentForm();
    if (!consent.canRequestAds) { setStatus('광고 동의를 받지 못함'); return null; }
  } catch (e) {
    // 애드몹에 개인정보 동의 메시지(유럽용)를 만들지 않았으면 동의 정보 요청이 실패한다.
    // 동의가 필요 없는 나라(한국)에서는 그대로 광고를 켜되, 맞춤 광고는 쓰지 않는다
    console.warn('광고 동의 정보를 못 받음', e);
    npa = true;
  }
  setStatus('광고 SDK 켜는 중');
  await AdMob.initialize();
  bannerId = await realBannerId();
  await AdMob.addListener(BannerAdPluginEvents.SizeChanged, (s) => {
    setAdHeight(state === 'shown' ? s.height : 0);
    if (s.height > 0) setStatus(`배너 뜸 (${bannerId ? '실제' : '시험'} 광고, 높이 ${Math.round(s.height)})`);
  });
  await AdMob.addListener(BannerAdPluginEvents.FailedToLoad, (e) => {
    console.warn('광고를 못 불러옴', e.code, e.message);
    setStatus(`배너를 못 불러옴: ${e.code} ${e.message}`);
    setAdHeight(0);
  });
  return lib;
}

async function apply(visible: boolean, bottom: number) {
  if (!visible) {
    if (state !== 'shown') return;
    const lib = await ready;
    if (!lib) return;
    await lib.AdMob.hideBanner();
    state = 'hidden';
    setAdHeight(0);
    return;
  }
  ready ??= init().catch((e) => { console.warn('광고 준비 실패', e); setStatus(`광고 준비 실패: ${errText(e)}`); return null; });
  const lib = await ready;
  // 실패했으면 다음에 이 화면에 올 때 다시 해 본다
  if (!lib) { ready = null; return; }
  const { AdMob, BannerAdPosition, BannerAdSize } = lib;
  if (state === 'hidden') await AdMob.resumeBanner();
  if (state === 'none' || bottom !== margin) {
    if (state === 'none') setStatus('배너 요청함');
    await AdMob.showBanner({
      adId: bannerId ?? TEST_BANNER,
      isTesting: !bannerId,
      adSize: BannerAdSize.ADAPTIVE_BANNER,
      position: BannerAdPosition.BOTTOM_CENTER,
      margin: bottom,
      npa,
    });
  }
  state = 'shown';
  margin = bottom;
  setAdHeight((await AdMob.getBannerSize()).height);
}

/** 배너를 보이거나 숨긴다. bottom은 아래 탭 바 높이(기기 내비게이션 바 제외, dp) */
export function setBanner(visible: boolean, bottom: number) {
  if (!isNativeApp()) return;
  queue = queue.then(() => apply(visible, bottom)).catch((e) => { console.warn('광고 배너 오류', e); setStatus(`배너 오류: ${errText(e)}`); });
}

/** 광고 제거 구독을 하면 배너를 아예 없앤다 */
export function removeBanner() {
  if (!isNativeApp()) return;
  queue = queue.then(async () => {
    const lib = await ready;
    if (lib && state !== 'none') await lib.AdMob.removeBanner();
    state = 'none';
    setAdHeight(0);
  }).catch((e) => console.warn('광고 배너 오류', e));
}
