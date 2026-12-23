import { useSyncExternalStore } from 'react';
import { isNativeApp } from './native';

/**
 * 광고 제거 월 구독 (구글 플레이 정기 결제). 안드로이드 앱에서만 쓴다.
 * 플레이 콘솔 → 수익 창출 → 정기 결제에 이 상품 ID로 월 2,000원짜리 기본 요금제를 하나 만들어 둔다.
 * 결제 확인은 기기에서 구글 플레이가 돌려준 구매 내역만 본다 (따로 검증 서버 없음).
 */
export const AD_FREE_PRODUCT = 'remove_ads_monthly';
/** 스토어에서 가격을 못 받아 왔을 때 보여 줄 값 */
export const AD_FREE_PRICE = '월 2,000원';

const CACHE_KEY = 'gukgungrok.adFree';
/** 앱을 열고 구독 확인을 이만큼(ms)까지만 기다린다 */
const READY_TIMEOUT = 5000;

export type BillingState = {
  /** 스토어 확인을 마쳤는지. 마치기 전에는 지난번에 본 구독 여부(adFree)를 그대로 믿는다 */
  ready: boolean;
  /** 광고 제거 구독 중 */
  adFree: boolean;
  /** 스토어가 알려 준 가격 (예: ₩2,000) */
  price: string | null;
  /** 지금 구독할 수 있는지 (스토어 연결과 상품 등록이 끝났는지) */
  canBuy: boolean;
  /** 결제 창을 열었거나 구매 복원 중 */
  busy: boolean;
};

function readCache(): boolean {
  try { return localStorage.getItem(CACHE_KEY) === '1'; } catch { return false; }
}

let state: BillingState = { ready: !isNativeApp(), adFree: isNativeApp() && readCache(), price: null, canBuy: false, busy: false };
const listeners = new Set<() => void>();

function set(patch: Partial<BillingState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => { listeners.delete(l); };
}

export const getBillingState = (): BillingState => state;
export const subscribeBilling = subscribe;

export function useBilling(): BillingState {
  return useSyncExternalStore(subscribe, getBillingState, getBillingState);
}

type Lib = typeof import('capacitor-plugin-cdv-purchase');
let started: Promise<{ lib: Lib; store: Lib['store'] } | null> | null = null;

/** 앱을 열 때 한 번: 스토어에 연결해 구독 여부를 확인하고, 바뀌면 알린다. 웹에서는 아무것도 하지 않는다 */
export function startBilling() {
  if (!isNativeApp() || started) return;
  started = load().catch((e) => {
    console.warn('결제 연결 실패', e);
    set({ ready: true });
    return null;
  });
}

async function load() {
  // 웹 화면 묶음에 결제 코드가 들어가지 않도록 앱에서만 불러온다
  const lib = await import('capacitor-plugin-cdv-purchase');
  const { store, ProductType, Platform, LogLevel } = lib;
  store.verbosity = LogLevel.WARNING;
  store.register([{ id: AD_FREE_PRODUCT, type: ProductType.PAID_SUBSCRIPTION, platform: Platform.GOOGLE_PLAY }]);

  let receiptsReady = false;
  const refresh = () => {
    const product = store.get(AD_FREE_PRODUCT, Platform.GOOGLE_PLAY);
    const patch: Partial<BillingState> = { price: product?.pricing?.price ?? null, canBuy: !!product?.canPurchase };
    // 구매 내역을 다 받기 전에는 "구독 안 함"으로 보일 수 있어서, 받은 뒤에만 구독 여부를 바꾼다
    if (receiptsReady) {
      const owned = store.owned({ id: AD_FREE_PRODUCT, platform: Platform.GOOGLE_PLAY });
      patch.adFree = owned;
      try { localStorage.setItem(CACHE_KEY, owned ? '1' : '0'); } catch { /* 저장 못 해도 다음에 다시 확인한다 */ }
    }
    set(patch);
  };

  store.when()
    .productUpdated(refresh)
    // 결제가 승인되면 확인(acknowledge)까지 마쳐야 한다. 안 하면 구글이 3일 뒤 환불한다
    .approved((t) => { void t.verify(); })
    .verified((r) => { void r.finish(); })
    .finished(refresh)
    .receiptUpdated(refresh)
    .receiptsReady(() => { receiptsReady = true; refresh(); });
  store.error((e) => console.warn('결제 오류', e.code, e.message));

  // 구글 플레이 연결이 늦거나 멈추면 광고가 영영 안 뜨므로, 기다리는 시간을 정해 둔다.
  // 그때까지 확인이 안 되면 지난번에 본 구독 여부(adFree)를 그대로 쓰고, 확인되면 그때 바꾼다
  const slow = setTimeout(() => { if (!getBillingState().ready) { console.warn('결제 확인이 늦음'); set({ ready: true }); } }, READY_TIMEOUT);
  await store.initialize([Platform.GOOGLE_PLAY]);
  clearTimeout(slow);
  receiptsReady = true;
  refresh();
  set({ ready: true });
  return { lib, store };
}

export type BuyResult = 'ok' | 'cancelled' | 'unavailable' | 'error';

/** 구글 플레이 결제 창을 연다. 결제가 끝나면 구독 상태는 따로 알림으로 바뀐다 */
export async function buyAdFree(): Promise<BuyResult> {
  const s = await started;
  if (!s) return 'unavailable';
  const offer = s.store.get(AD_FREE_PRODUCT, s.lib.Platform.GOOGLE_PLAY)?.getOffer();
  if (!offer) return 'unavailable';
  set({ busy: true });
  try {
    const err = await offer.order();
    if (!err) return 'ok';
    return err.code === s.lib.ErrorCode.PAYMENT_CANCELLED ? 'cancelled' : 'error';
  } finally {
    set({ busy: false });
  }
}

/** 다른 폰에서 구독했거나 앱을 다시 깔았을 때 구독을 다시 찾는다 */
export async function restoreAdFree(): Promise<boolean> {
  const s = await started;
  if (!s) return false;
  set({ busy: true });
  try {
    await s.store.restorePurchases();
    return getBillingState().adFree;
  } finally {
    set({ busy: false });
  }
}

/** 구글 플레이의 구독 관리 화면 (해지·결제 수단 바꾸기) */
export async function manageAdFree() {
  const s = await started;
  if (s) await s.store.manageSubscriptions(s.lib.Platform.GOOGLE_PLAY);
}
