import { registerPlugin } from '@capacitor/core';
import { isNativeApp } from './native';

/** 앱 안에 둔 플러그인 (android/…/BuildInfoPlugin.java) */
const BuildInfo = registerPlugin<{ get(): Promise<BuildInfo> }>('BuildInfo');

export type BuildInfo = {
  /** 시험용 빌드(debug, 광고 시험용)인지 */
  debuggable: boolean;
  /** 패키지 이름 (kr.gukgungrok.app, 광고 시험용은 kr.gukgungrok.app.adtest) */
  appId: string;
};

let cached: Promise<BuildInfo | null> | null = null;

/** 안드로이드 앱의 빌드 정보. 웹이거나 알아내지 못하면 null */
export function buildInfo(): Promise<BuildInfo | null> {
  if (!isNativeApp()) return Promise.resolve(null);
  cached ??= BuildInfo.get().catch(() => null);
  return cached;
}
