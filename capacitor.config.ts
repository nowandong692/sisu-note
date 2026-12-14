import type { CapacitorConfig } from '@capacitor/cli';

/**
 * 안드로이드 앱(Capacitor) 설정.
 * appId는 구글 플레이에 처음 올린 뒤에는 바꿀 수 없다. 카카오·구글 콘솔에도 이 이름으로 앱을 등록한다.
 * 앱 화면은 `npm run build:app`으로 만든 dist/를 그대로 담는다 (웹 배포용 빌드와 다르다: README의 "안드로이드 앱" 참고).
 */
const config: CapacitorConfig = {
  appId: 'kr.gukgungrok.app',
  appName: '국궁록',
  webDir: 'dist',
  android: {
    // 앱 안 화면 주소는 https://localhost. 카카오맵 키에 이 주소를 사이트 도메인으로 등록해야 지도가 뜬다
    allowMixedContent: false,
  },
  plugins: {
    // 기록 저장소(SQLite). 암호화는 쓰지 않는다: 켜 두면 암호 키를 기기 키 저장소에 두는데,
    // 안드로이드 백업으로 새 폰에 앱 데이터만 복원되면 그 키가 없어 앱이 열리지 않는 일이 생긴다
    CapacitorSQLite: {
      androidIsEncryption: false,
    },
  },
};

export default config;
