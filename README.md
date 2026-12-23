# 국궁록

국궁 시수를 순(5시) 단위로 기록하고, 활·깍지별로 분석하는 웹앱(PWA)입니다.
웹으로 먼저 쓰고, 같은 코드를 Capacitor로 감싸 Android 앱으로 냅니다 (iOS는 나중에).

## 지금 되는 것 (1단계: 개인 기록)

- **습사**: 과녁 그림을 눌러 시수 입력. 과녁 판 = 관중, 바깥 두 겹 띠 = 불(안쪽 조금, 바깥 많이).
  우궁은 오른쪽이 앞남, 좌궁은 왼쪽이 앞남. 9등분을 켜면 관중한 칸 번호도 남깁니다. 몰기 버튼, 메모 태그, 순 메모.
- **기록**: 날짜별 습사 기록, 순별 결과와 메모, 순 삭제.
- **통계**: 기간·활 필터, 순당 평균·중률·몰기, 날짜·주·월별 추이 그래프(순당 평균·몰기·순 수), 중 수 분포, 시 위치별 중률,
  탄착 분포, 불 방향(조금·많이), 활별·깍지별·조합별 비교(10순 미만은 "기록 더 필요").
- **장비**: 활·깍지·화살을 별명으로 등록, 보관, CSV 내보내기, 예시 기록 불러오기.
- 오프라인에서도 동작하고, 휴대폰 홈 화면에 설치할 수 있습니다.

## 개발

```bash
npm install
npm run dev      # 개발 서버
npm test         # 단위 테스트 (vitest)
npm run lint
npm run build    # dist/ 에 PWA 빌드
```

## 구조

| 경로 | 내용 |
| --- | --- |
| `src/domain/` | 화면과 무관한 규칙: 과녁 판정(`target.ts`), 통계(`stats.ts`), CSV, 예시 데이터 |
| `src/storage/` | 저장소. `Repository` 인터페이스 하나로만 읽고 쓴다. 웹은 IndexedDB(Dexie), 안드로이드 앱은 SQLite 구현 |
| `android/` | 안드로이드 앱 프로젝트 (Capacitor) |
| `src/platform/` | 파일 저장처럼 기기마다 다른 기능을 감싼 함수 |
| `src/state/` | 화면이 쓰는 데이터와 동작 (React context) |
| `src/screens/`, `src/components/` | 화면 |

## 안드로이드 앱 (Capacitor)

같은 화면 코드를 Capacitor로 감싸 `android/` 프로젝트로 냅니다. 패키지 이름은 `kr.gukgungrok.app`
(`capacitor.config.ts`, 플레이에 처음 올린 뒤에는 못 바꿉니다).

```bash
npm run build:app      # 앱용 화면 빌드 (서비스 워커 없음, .env.app의 VITE_WEB_URL을 씀)
npm run android:sync   # 위 빌드 + android/ 에 복사
npm run android        # 위 두 단계 + Android Studio 열기
```

웹 배포용 빌드(`npm run build`)는 그대로입니다. 앱 빌드가 웹과 다른 점:

- 서비스 워커(오프라인 캐시)를 넣지 않습니다. 화면 파일은 앱 안에 있고 업데이트는 스토어로 받습니다.
- 배포 때마다 새로 받는 활터 목록·대회 일정·중계 영상, 개인정보처리방침·이용약관은 웹 사이트(`VITE_WEB_URL`)에서 읽습니다. 도메인을 옮기면 `.env.app`만 바꿉니다.
- CSV 내보내기는 다운로드 대신 안드로이드 공유 창으로 보냅니다 (`src/platform/files.ts`).
- 카카오·구글 로그인은 크롬 탭으로 엽니다 (구글은 앱 안 화면에서의 로그인을 막습니다). 돌아오는 주소는 웹과 같은 `VITE_WEB_URL`이라 콘솔에 새로 등록할 것이 없고, 그 웹 화면이 `state`가 `app.`으로 시작하면 결과를 `kr.gukgungrok.app://login`으로 앱에 넘깁니다. 그래서 웹 사이트가 이 코드로 배포돼 있어야 앱 로그인이 됩니다. 구글 원탭 자동 로그인은 앱에서 쓰지 않습니다.
- 기록(장비·순·하루 메모·설정)은 앱 안 SQLite 파일(`databases/gukgungrokSQLite.db`)에 둡니다 (`@capacitor-community/sqlite`, 암호화 끔). 웹은 그대로 IndexedDB입니다.
- 예전 앱(WebView IndexedDB에 기록하던 시험판)에서 올리면, 처음 열 때 기록을 SQLite로 한 번 옮기고 옮겼다고 적어 둡니다. 예전 저장소는 지우지 않고 사본으로 남깁니다. 옮기기가 끊기면 다음 실행 때 다시 합니다.
- 카카오맵은 카카오 개발자 콘솔의 JavaScript SDK 도메인에 `https://localhost`를 더해야 앱에서 뜹니다.

PR과 `main`에서는 GitHub Actions(Android)가 시험용 APK를 만들어 둡니다: Actions → 실행 → Artifacts → `국궁록-<버전>-빌드<번호>`.
시험용 APK는 저장소의 `android/app/debug.keystore`로 늘 같은 키로 서명되므로, 새 APK를 받아 그대로 깔면 기존 앱 위에 덮어 설치되고 기록도 남습니다.
(이 키를 쓰기 전에 받은 APK가 깔려 있다면 한 번만 지우고 다시 깔아야 합니다.)

### 플레이 스토어용 빌드

1. 업로드 키를 한 번 만들어 안전한 곳에 백업합니다 (잃으면 구글에 재설정 요청을 해야 합니다).
   `keytool -genkey -v -keystore android/upload-key.jks -keyalg RSA -keysize 2048 -validity 10000 -alias upload`
2. `android/keystore.properties.example`을 `android/keystore.properties`로 복사해 비밀번호를 채웁니다. 두 파일 모두 저장소에 올라가지 않습니다.
3. `npm run android:sync` 후 `cd android && ./gradlew bundleRelease` → `android/app/build/outputs/bundle/release/gukgungrok-<버전>-release.aab`를 플레이 콘솔에 올립니다.
4. 새로 올릴 때마다 `android/app/build.gradle`의 `versionCode`를 1씩 올리고, `versionName`도 새 버전으로 바꿉니다. 설치 파일 이름(`gukgungrok-<versionName>-…`)에 이 버전이 들어갑니다.

### 광고와 광고 제거 구독

안드로이드 앱은 무료이고, **기록과 통계, 겨루기, 활쏜얘기** 탭에서 아래 탭 바 바로 위에 작은 애드몹 배너가 뜹니다. 습사(활터에서 빠르게 누르는 화면)와 설정(구독 버튼이 있는 곳)에는 넣지 않습니다. 웹(PWA)에는 광고가 없습니다.
설정 탭의 **광고 없이 쓰기**에서 구글 플레이 월 구독(2,000원)을 하면 배너가 사라집니다.

- 배너는 기기 화면이 웹 화면 위에 따로 그리는 것이라, 아래에서 올라오는 창이 열리거나 글을 쓰는 중이면 숨깁니다 (`src/components/AdBanner.tsx`, 규칙은 `src/domain/ads.ts`).
  배너가 떠 있는 동안 그 높이를 `--ad-h`로 넘겨 화면 아래 여백과 토스트 위치를 올립니다.
- 구독 확인은 `capacitor-plugin-cdv-purchase`(구글 플레이 결제 라이브러리 9)로 기기에서만 합니다 (`src/platform/billing.ts`). 앱을 열 때 구독 여부를 확인하기 전에는 광고를 띄우지 않고, 지난번 결과를 기억해 둡니다.
- 광고·결제 코드는 앱에서만 불러오며, 웹 서비스 워커는 이 파일(`assets/app-only-*`)을 미리 받지 않습니다.

남은 일:

- 애드몹 **앱 ID**는 `android/app/src/main/res/values/strings.xml`의 `admob_app_id`, **배너 광고 단위**는 `.env.app`의 `VITE_ADMOB_BANNER_ID`에 넣어 두었습니다.
  실제 광고는 release 빌드(플레이 스토어용 AAB)에만 뜨고, 시험용(debug) APK에는 구글 시험 광고가 뜹니다. 직접 써 보다 실제 광고를 누르면 무효 클릭으로 계정이 막힐 수 있어서입니다 (`BuildInfoPlugin.java`가 빌드 종류를 알려 줍니다).

1. 플레이 콘솔 → 수익 창출 → 제품 → 정기 결제에서 상품 ID `remove_ads_monthly`로 정기 결제를 만들고, 매월 자동 갱신되는 기본 요금제(2,000원)를 하나 넣어 활성화합니다.
   구독 결제 시험은 플레이 콘솔의 라이선스 테스터 계정으로, 플레이에서 설치한 앱(내부 테스트 트랙)에서만 됩니다.
2. 웹 사이트 루트 도메인에 `app-ads.txt`를 올립니다 (애드몹이 알려 주는 한 줄). 플레이 스토어 등록정보의 웹사이트 주소와 도메인이 같아야 합니다.

아이콘 원본은 `assets/icon-mark.svg` 하나입니다. 바꾼 뒤 `node scripts/app-icons.mjs`로 웹 아이콘, 안드로이드 런처 아이콘, 시작 화면 원본(`assets/splash*.png`)을 다시 만듭니다 (Playwright 크로미엄 필요). 시작 화면은 이어서 `npx @capacitor/assets generate --android --iconBackgroundColor '#1A2130' --splashBackgroundColor '#1A2130' --splashBackgroundColorDark '#1A2130'`로 만들고, 이 명령이 런처 아이콘을 작게 덮어쓰므로 `node scripts/app-icons.mjs`를 한 번 더 돌립니다.

## 배포

`main`에 합쳐지면 GitHub Actions가 GitHub Pages로 배포합니다.
처음 한 번은 저장소 **Settings → Pages → Source**를 **GitHub Actions**로 바꿔 주세요.
주소: `https://<사용자>.github.io/sisu-note/`

## 카카오·구글 로그인 (선택)

복구 코드를 잃어도 카카오·구글 계정으로 기록을 되찾게 하는 기능입니다. 이메일·이름은 받지 않고, 계정 번호의
한 방향 해시만 서버에 둡니다. Supabase Auth는 쓰지 않습니다 (이메일을 저장하기 때문).

1. 카카오: 앱의 카카오 로그인을 켜고, 리다이렉트 URI에 앱 주소(`https://<사용자>.github.io/sisu-note/`)를 넣습니다. 동의 항목은 켜지 않습니다.
2. 구글: 웹 애플리케이션 OAuth 클라이언트를 만들고 같은 주소를 승인된 리디렉션 URI에 넣은 뒤 앱을 게시합니다.
3. Supabase SQL Editor에서 `supabase/migrations/014_login.sql`, 그다음 키를 채운 `supabase/login_keys.sql`을 실행합니다. Client Secret과 해시용 pepper는 테이블이 아니라 Supabase Vault에 암호화해 둡니다.

키를 넣기 전에는 앱에 로그인 버튼이 보이지 않습니다.

### 구글 자동 로그인 (016)

기록이 하나도 없고 랭킹에도 참여하지 않은 상태(처음 깔았거나 기록이 지워진 상태)로 앱을 열면, 구글 원탭으로
이 브라우저에 로그인된 구글 계정을 받아 연결해 둔 계정이면 바로 기록을 되살립니다.

1. 구글 클라우드 콘솔의 같은 OAuth 클라이언트에 **승인된 자바스크립트 원본**으로 `https://<사용자>.github.io`를 넣습니다.
2. Supabase SQL Editor에서 `supabase/migrations/016_google_auto_login.sql`을 실행합니다.
