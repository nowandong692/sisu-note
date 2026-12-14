import { Capacitor } from '@capacitor/core';

/** 안드로이드 앱(Capacitor) 안에서 돌고 있으면 true. 웹·홈 화면 설치(PWA)에서는 false */
export const isNativeApp = (): boolean => Capacitor.isNativePlatform();

/**
 * 배포 때마다 새로 받는 파일(활터 목록·대회 일정·중계 영상)과 개인정보처리방침 같은 문서의 주소.
 * 웹에서는 이 앱 주소 아래 파일을 그대로 읽는다.
 * 앱에는 설치할 때의 파일만 들어 있으므로, 웹 사이트(VITE_WEB_URL)에 올라가 있는 최신 파일을 읽는다.
 */
export function siteFile(name: string): string {
  const web = import.meta.env.VITE_WEB_URL?.replace(/\/+$/, '');
  if (isNativeApp() && web) return `${web}/${name}`;
  return `${import.meta.env.BASE_URL}${name}`;
}
