/**
 * 카카오·구글 로그인 (014_login.sql).
 * 로그인 회사 화면으로 보냈다가 인가 코드를 들고 이 앱 주소로 돌아오면, 그 코드를 서버(RPC)에 넘긴다.
 * 서버가 회사와 코드를 바꿔 회원 번호를 받고, 그 해시로 복구 코드를 연결하거나 되찾는다.
 * 이메일·이름 같은 개인정보는 요청하지 않는다 (카카오: 동의 항목 없음, 구글: openid 범위만).
 */
import { rpc } from './online';
import { isNativeApp } from './native';
import { buildInfo } from './buildInfo';

export type LoginProvider = 'kakao' | 'google';
/** link: 지금 복구 코드에 계정 연결, login: 계정으로 복구 코드 되찾기 */
export type LoginPurpose = 'link' | 'login';

export const PROVIDER_NAME: Record<LoginProvider, string> = { kakao: '카카오', google: '구글' };

const PENDING = 'sisu-login-pending';
/** 연결을 바꾸면 알리는 창 이벤트 (설정의 로그인 연결 칸이 다시 읽는다) */
export const LOGINS_CHANGED = 'sisu-logins-changed';
/** 로그인으로 기록을 되찾으면 알리는 창 이벤트 (열려 있는 복구 코드 입력 칸을 닫는다) */
export const LOGIN_RESTORED = 'sisu-login-restored';
const TTL = 15 * 60 * 1000;

interface Pending { state: string; provider: LoginProvider; purpose: LoginPurpose; verifier?: string; hash: string; at: number }

/**
 * 로그인 회사에 등록하는 돌아올 주소: 앱 첫 화면 주소 그대로 (예: https://<사용자>.github.io/sisu-note/).
 * 안드로이드 앱도 같은 웹 주소로 돌아온다. 그 웹 화면이 결과를 앱으로 넘겨준다 (appReturnUrl)
 */
export function redirectUri(): string {
  const web = import.meta.env.VITE_WEB_URL;
  if (isNativeApp() && web) return new URL(web).href;
  return new URL(import.meta.env.BASE_URL || '/', location.origin).href;
}

/** 안드로이드 앱의 패키지 이름이자 로그인 결과를 받는 주소 이름 (capacitor.config.ts, AndroidManifest.xml과 같다) */
export const APP_ID = 'kr.gukgungrok.app';
/** 안드로이드 앱에서 시작한 로그인은 state가 이것으로 시작한다. 웹 화면은 이걸 보고 결과를 앱으로 넘긴다 */
const APP_STATE = 'app.';

/**
 * 안드로이드 앱에서 시작한 로그인이 웹 주소로 돌아왔으면, 결과를 앱으로 넘길 주소 (없으면 null).
 * package를 적은 intent 주소라 이 앱이 아닌 다른 앱은 받을 수 없다.
 */
export function appReturnUrl(search: string): string | null {
  const q = new URLSearchParams(search);
  const state = q.get('state');
  if (!state?.startsWith(APP_STATE) || (!q.get('code') && !q.get('error'))) return null;
  const keep = new URLSearchParams();
  for (const k of ['code', 'state', 'error']) { const v = q.get(k); if (v) keep.set(k, v); }
  return `intent://login?${keep}#Intent;scheme=${APP_ID};package=${APP_ID};end`;
}

let providersCache: Promise<{ provider: LoginProvider; client_id: string }[]> | null = null;
/** 서버에 키를 넣어 둔 로그인 회사. 서버에 014가 없거나 연결이 안 되면 빈 목록 */
export function loginProviders(): Promise<{ provider: LoginProvider; client_id: string }[]> {
  // 안드로이드 앱은 웹 주소(VITE_WEB_URL)를 거쳐 돌아오므로, 그 주소를 모르면 버튼을 숨긴다
  if (isNativeApp() && !import.meta.env.VITE_WEB_URL) return Promise.resolve([]);
  // 광고 시험용 APK(kr.gukgungrok.app.adtest)는 웹 화면이 로그인 결과를 kr.gukgungrok.app으로만 넘겨 받을 수 없으므로 버튼을 숨긴다
  providersCache ??= buildInfo()
    .then(async (info) => {
      if (info && info.appId !== APP_ID) return [];
      const rows = await rpc<{ provider: LoginProvider; client_id: string }[]>('login_providers', {});
      return (rows ?? []).filter((r) => r.provider === 'kakao' || r.provider === 'google');
    })
    .catch(() => { providersCache = null; return []; });
  return providersCache;
}

function randomText(bytes: number): string {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return base64url(b);
}

function base64url(b: Uint8Array): string {
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** 로그인 회사로 보낼 주소 */
export function authorizeUrl(provider: LoginProvider, clientId: string, state: string, redirect: string, challenge?: string): string {
  if (provider === 'kakao') {
    // scope를 주지 않는다: 동의 항목 없이 회원 번호만
    const q = new URLSearchParams({ client_id: clientId, redirect_uri: redirect, response_type: 'code', state });
    return `https://kauth.kakao.com/oauth/authorize?${q}`;
  }
  const q = new URLSearchParams({
    client_id: clientId, redirect_uri: redirect, response_type: 'code', scope: 'openid', state,
    prompt: 'select_account', ...(challenge ? { code_challenge: challenge, code_challenge_method: 'S256' } : {}),
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

/** 로그인 회사 화면으로 간다. 돌아오면 takeLoginReturn()이 이어 받는다 */
export async function startLogin(provider: LoginProvider, clientId: string, purpose: LoginPurpose): Promise<void> {
  const native = isNativeApp();
  const state = (native ? APP_STATE : '') + randomText(16);
  let verifier: string | undefined;
  let challenge: string | undefined;
  if (provider === 'google') {
    verifier = randomText(32);
    challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  }
  const p: Pending = { state, provider, purpose, verifier, hash: location.hash, at: Date.now() };
  // 앱을 떠났다 돌아오므로 localStorage에 둔다 (sessionStorage는 휴대폰에서 새 탭으로 열리면 사라진다)
  try { localStorage.setItem(PENDING, JSON.stringify(p)); } catch { /* 저장 못 하면 돌아와서 다시 하라고 알린다 */ }
  const url = authorizeUrl(provider, clientId, state, redirectUri(), challenge);
  if (native) {
    // 앱 안 화면이 아니라 크롬 탭으로 연다 (구글은 앱 안 화면에서의 로그인을 막는다). 결과는 listenAppLoginReturn이 받는다
    const { Browser } = await import('@capacitor/browser');
    await Browser.open({ url });
    return;
  }
  location.assign(url);
}

/** 앱으로 넘어온 로그인 결과 주소(kr.gukgungrok.app://login?...)를 읽는다. 이 앱의 로그인 주소가 아니면 null */
export function readAppReturn(url: string, pendingRaw: string | null, now: number, redirect: string): LoginReturn | null {
  const prefix = `${APP_ID}://login`;
  if (!url.startsWith(prefix)) return null;
  const search = url.slice(prefix.length).replace(/^\/?/, '');
  return parseLoginReturn(search, pendingRaw, now, redirect);
}

/**
 * 안드로이드 앱: 크롬 탭에서 로그인하고 앱으로 돌아오면 결과를 onReturn으로 넘긴다.
 * 로그인하는 사이 앱이 꺼졌다 다시 켜진 경우도 받는다. 그만 들으려면 돌려준 함수를 부른다.
 */
export function listenAppLoginReturn(onReturn: (r: LoginReturn) => void): () => void {
  if (!isNativeApp()) return () => {};
  let stopped = false;
  let remove: (() => void) | null = null;
  const take = (url: string | undefined) => {
    if (!url || stopped) return;
    let raw: string | null = null;
    try { raw = localStorage.getItem(PENDING); } catch { /* 없음 */ }
    // 이미 받아 처리한 결과(앱을 켤 때 받은 주소는 앱이 켜져 있는 동안 남아 있다)는 다시 보지 않는다
    if (!raw) return;
    const r = readAppReturn(url, raw, Date.now(), redirectUri());
    if (!r) return;
    try { localStorage.removeItem(PENDING); } catch { /* 그대로 */ }
    void import('@capacitor/browser').then(({ Browser }) => Browser.close()).catch(() => { /* 이미 닫힘 */ });
    onReturn(r);
  };
  void import('@capacitor/app').then(async ({ App }) => {
    const h = await App.addListener('appUrlOpen', (e) => take(e.url));
    if (stopped) { void h.remove(); return; }
    remove = () => { void h.remove(); };
    take((await App.getLaunchUrl())?.url);
  });
  return () => { stopped = true; remove?.(); };
}

export type LoginReturn =
  | { ok: true; provider: LoginProvider; purpose: LoginPurpose; code: string; verifier?: string; redirect: string }
  | { ok: false; provider?: LoginProvider; purpose?: LoginPurpose; message: string };

/** 주소에서 돌아온 로그인 결과만 읽어 낸다 (화면과 무관, 테스트용으로 따로 둔다) */
export function parseLoginReturn(search: string, pendingRaw: string | null, now: number, redirect: string): LoginReturn | null {
  const q = new URLSearchParams(search);
  const state = q.get('state');
  const code = q.get('code');
  const error = q.get('error');
  if (!state || (!code && !error)) return null;
  let p: Pending | null = null;
  try { p = pendingRaw ? JSON.parse(pendingRaw) as Pending : null; } catch { p = null; }
  if (!p || p.state !== state || now - p.at > TTL) {
    return { ok: false, message: '로그인 확인 시간이 지났거나 다른 창에서 시작했습니다. 한 번 더 눌러 주세요.' };
  }
  if (error || !code) {
    const cancelled = error === 'access_denied' || error === 'consent_required';
    return { ok: false, provider: p.provider, purpose: p.purpose, message: cancelled ? '로그인을 취소했습니다.' : `${PROVIDER_NAME[p.provider]} 로그인이 되지 않았습니다.` };
  }
  return { ok: true, provider: p.provider, purpose: p.purpose, code, verifier: p.verifier, redirect };
}

const STASH = 'sisu-login-return';

/**
 * 앱이 열릴 때 한 번: 로그인 회사에서 돌아왔으면 그 결과를 꺼내고 주소를 원래대로 돌려놓는다.
 * 홈 화면에 설치한 앱(삼성 인터넷 등)은 로그인 창에서 돌아오면 화면이 70%쯤으로 작게 그려지고, 새로 고치면 바로잡힌다.
 * 그래서 돌아오면 결과를 이 탭(sessionStorage)에 잠깐 맡겨 두고 한 번 새로 고친 뒤, 새로 고친 화면에서 결과를 이어 받는다.
 */
export function takeLoginReturn(): LoginReturn | null {
  try {
    const stashed = sessionStorage.getItem(STASH);
    if (stashed) {
      sessionStorage.removeItem(STASH);
      return JSON.parse(stashed) as LoginReturn;
    }
  } catch { /* 맡겨 둔 것 없음 */ }
  const r = readLoginReturn();
  if (!r) return null;
  try {
    sessionStorage.setItem(STASH, JSON.stringify(r));
    location.reload();
    return null;
  } catch {
    return r; // 맡겨 둘 수 없으면 새로 고치지 않고 그대로 이어 한다
  }
}

function readLoginReturn(): LoginReturn | null {
  let raw: string | null = null;
  try { raw = localStorage.getItem(PENDING); } catch { /* 없음 */ }
  const r = parseLoginReturn(location.search, raw, Date.now(), redirectUri());
  if (!r) return null;
  let hash = '';
  try { hash = raw ? (JSON.parse(raw) as Pending).hash ?? '' : ''; } catch { /* 그대로 */ }
  try { localStorage.removeItem(PENDING); } catch { /* 그대로 */ }
  history.replaceState(null, '', location.pathname + (hash || location.hash));
  return r;
}

/** 지금 복구 코드에 연결된 로그인 */
export interface LinkedLogin { provider: LoginProvider; since: string | null }

/** 지금 복구 코드에 연결된 로그인과 연결한 날 (예전에 다른 기기에서 연결한 것도 들어 있다) */
export async function myLoginRows(key: string): Promise<LinkedLogin[]> {
  const rows = await rpc<{ provider: LoginProvider; created_at?: string | null }[]>('my_logins', { p_key: key });
  return (rows ?? []).map((r) => ({ provider: r.provider, since: r.created_at ?? null }));
}

const LAST = 'sisu-login-last';
/** 이 기기에서 마지막으로 로그인(되찾기·연결)에 쓴 회사를 적어 둔다 */
export function rememberLastLogin(p: LoginProvider): void {
  try { localStorage.setItem(LAST, p); } catch { /* 못 적어도 된다 */ }
}
export function lastLogin(): LoginProvider | null {
  try { const v = localStorage.getItem(LAST); return v === 'kakao' || v === 'google' ? v : null; } catch { return null; }
}

export async function myLogins(key: string): Promise<LoginProvider[]> {
  const rows = await rpc<{ provider: LoginProvider }[]>('my_logins', { p_key: key });
  return (rows ?? []).map((r) => r.provider);
}

export async function linkLogin(key: string, r: Extract<LoginReturn, { ok: true }>): Promise<void> {
  await rpc('link_login', { p_key: key, p_provider: r.provider, p_code: r.code, p_redirect: r.redirect, p_verifier: r.verifier ?? null }, 20000);
}

/** 로그인으로 복구 코드를 되찾는다 */
export async function loginForKey(r: Extract<LoginReturn, { ok: true }>): Promise<string> {
  return rpc<string>('login_with', { p_provider: r.provider, p_code: r.code, p_redirect: r.redirect, p_verifier: r.verifier ?? null }, 20000);
}

export async function unlinkLogin(key: string, provider: LoginProvider): Promise<void> {
  await rpc('unlink_login', { p_key: key, p_provider: provider });
}
