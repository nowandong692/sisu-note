/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 카카오맵 JavaScript 키 (등록한 도메인에서만 동작). 없으면 활터 찾기는 OpenStreetMap만 쓴다. */
  readonly VITE_KAKAO_JS_KEY?: string;
  /** 온라인 랭킹 서버(Supabase) 주소와 공개용(publishable/anon) 키. 없으면 랭킹 탭은 준비 중으로 보인다. */
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_KEY?: string;
  /** 웹 사이트 주소 (예: https://<사용자>.github.io/sisu-note/). 안드로이드 앱이 최신 활터 목록·대회 일정·문서를 여기서 읽는다. */
  readonly VITE_WEB_URL?: string;
  /** 안드로이드 앱 광고 배너의 애드몹 광고 단위 ID (ca-app-pub-…/…). 없으면 구글 시험 광고를 띄운다. */
  readonly VITE_ADMOB_BANNER_ID?: string;
}
