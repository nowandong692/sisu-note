# 안드로이드 앱 빌드(npm run build:app)에만 쓰는 값. 공개해도 되는 값만 둔다.
# 앱이 최신 활터 목록·대회 일정·중계 영상·개인정보처리방침을 읽어 오는 웹 사이트 주소 (도메인을 옮기면 여기만 바꾼다)
VITE_WEB_URL=https://nowandong692.github.io/sisu-note/
# 기록과 통계·겨루기·활쏜얘기 화면 아래 광고 배너의 애드몹 광고 단위 ID (ca-app-pub-…/…). 시험용(debug) APK와 이 값이 빈 빌드에는 구글 시험 광고가 뜬다 (src/platform/ads.ts)
# 애드몹 앱 ID는 android/app/src/main/res/values/strings.xml의 admob_app_id에 넣는다
VITE_ADMOB_BANNER_ID=ca-app-pub-1489318839375085/9349575975
