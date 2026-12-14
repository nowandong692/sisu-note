import { useEffect, useRef, useState } from 'react';
import { toast } from '../components/ui';
import { restoreMessage } from '../domain/recordBackup';
import { LOGINS_CHANGED as CHANGED, LOGIN_RESTORED, PROVIDER_NAME, linkLogin, loginForKey, loginProviders, rememberLastLogin, type LoginReturn } from '../platform/login';
import { loadGoogle, loginWithGoogleToken, promptGoogleAuto } from '../platform/googleAuto';
import { OnlineError, onlineAvailable } from '../platform/online';
import { isNativeApp } from '../platform/native';
import { useStore } from './store';

function errText(e: unknown) {
  return e instanceof Error ? e.message : '알 수 없는 오류가 났습니다.';
}

/** 로그인 회사에서 돌아왔을 때: 연결하거나, 복구 코드를 되찾아 기록을 되살린다 */
export function useLoginReturn(ret: LoginReturn | null): string | null {
  const store = useStore();
  // 마지막으로 처리한 결과. 앱에서는 로그인할 때마다 새 결과가 온다
  const done = useRef<LoginReturn | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    if (!ret || !store.loaded || done.current === ret) return;
    done.current = ret;
    if (!ret.ok) { toast(ret.message); return; }
    const name = PROVIDER_NAME[ret.provider];
    void (async () => {
      try {
        if (ret.purpose === 'link') {
          const key = store.online?.key;
          if (!key) { toast('먼저 닉네임을 정해 랭킹에 참여한 뒤 연결해 주세요.'); return; }
          setBusy(`${name} 계정을 연결하는 중…`);
          await linkLogin(key, ret);
          rememberLastLogin(ret.provider);
          toast(`${name} 계정을 연결했습니다. 다음부터는 ${name} 로그인으로 기록을 되찾을 수 있습니다`);
          window.dispatchEvent(new Event(CHANGED));
        } else {
          setBusy(`${name} 로그인으로 기록을 불러오는 중…`);
          const key = await loginForKey(ret);
          const r = await store.restoreOnline(key);
          rememberLastLogin(ret.provider);
          toast(restoreMessage(r));
          window.dispatchEvent(new Event(LOGIN_RESTORED));
        }
      } catch (e) {
        toast(errText(e));
      } finally {
        setBusy(null);
      }
    })();
  }, [ret, store, store.loaded]);
  return busy;
}

const AUTO_TRIED = 'sisu-google-auto-tried';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * 구글 클라이언트 번호. 기록을 지운 직후 첫 접속은 서버 응답이 늦거나 한 번 끊기기 쉬워서,
 * 한 번 실패했다고 자동 로그인을 통째로 건너뛰지 않도록 몇 번 더 물어본다.
 */
async function googleClientId(): Promise<string | null> {
  for (const wait of [0, 1500, 4000]) {
    if (wait) await sleep(wait);
    const google = (await loginProviders()).find((p) => p.provider === 'google');
    if (google) return google.client_id;
  }
  return null;
}
/** 앱을 연 뒤 한 번만 (개발 모드에서 효과가 두 번 돌아도 한 번) */
let autoStarted = false;
let autoCancel: (() => void) | null = null;

/**
 * 기록이 하나도 없고 랭킹에도 참여하지 않은 기기(처음 깔았거나 기록이 지워진 기기)에서 앱을 열면 한 번:
 * 구글 원탭으로 이 브라우저의 구글 계정을 받아, 연결해 둔 계정이면 기록을 되살린다.
 * 같은 탭에서는 한 번만 묻는다. 창을 닫으면 구글이 알아서 한동안 다시 띄우지 않는다.
 */
export function useGoogleAutoLogin(skip: boolean): string | null {
  const store = useStore();
  const storeRef = useRef(store);
  storeRef.current = store;
  const [busy, setBusy] = useState<string | null>(null);
  const fresh = store.loaded && !store.online && store.ends.length === 0;
  useEffect(() => {
    // 그사이 순을 저장했거나 다른 방법으로 이어 쓰게 됐으면 구글 창을 거둔다
    if (!fresh) { autoCancel?.(); autoCancel = null; return; }
    // 안드로이드 앱 안 화면에서는 구글 원탭이 뜨지 않는다 (버튼으로 로그인한다)
    if (skip || autoStarted || isNativeApp() || !onlineAvailable() || !navigator.onLine) return;
    try { if (sessionStorage.getItem(AUTO_TRIED)) return; } catch { /* 그대로 한 번 해 본다 */ }
    autoStarted = true;
    void (async () => {
      // 구글 스크립트는 서버 응답을 기다리지 않고 같이 불러 둔다 (창이 늦게 떠서 놓치는 일을 줄인다)
      void loadGoogle().catch(() => { /* 아래에서 다시 부른다 */ });
      const clientId = await googleClientId();
      if (!clientId) { autoStarted = false; return; } // 서버에 못 닿았으면 이 탭에서 다음에 다시 해 본다
      try {
        autoCancel = await promptGoogleAuto(clientId, (credential) => {
          autoCancel = null;
          void (async () => {
            setBusy('구글 계정으로 기록을 찾는 중…');
            try {
              const key = await loginWithGoogleToken(credential);
              const r = await storeRef.current.restoreOnline(key);
              rememberLastLogin('google');
              toast(restoreMessage(r));
              window.dispatchEvent(new Event(LOGIN_RESTORED));
            } catch (e) {
              // 서버에 016이 아직 없으면 조용히 넘어간다. 연결 안 된 계정 등은 알려 준다
              if (!(e instanceof OnlineError && e.code === 'missing')) toast(errText(e));
            } finally {
              setBusy(null);
            }
          })();
        });
        // 구글 창을 실제로 띄운 뒤에만 "이 탭에서 해 봤다"로 적는다
        try { sessionStorage.setItem(AUTO_TRIED, '1'); } catch { /* 없어도 autoStarted로 한 번만 */ }
      } catch { autoStarted = false; /* 구글 스크립트를 못 불러오면 버튼으로 로그인하면 된다 */ }
    })();
  }, [skip, fresh]);
  return busy;
}
