import { useEffect, useState } from 'react';
import { bannerWanted } from '../domain/ads';
import { removeBanner, setBanner } from '../platform/ads';
import { useBilling } from '../platform/billing';
import { isNativeApp } from '../platform/native';

/** 아래에서 올라오는 창(.scrim)이 하나라도 열려 있는지 */
function useSheetOpen(enabled: boolean): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const check = () => setOpen(!!document.querySelector('.scrim'));
    check();
    const mo = new MutationObserver(check);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, [enabled]);
  return open;
}

/** 글자 입력 칸에 커서가 있는지 (키보드가 올라와 있을 때) */
function useTyping(enabled: boolean): boolean {
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const isField = (el: Element | null) => !!el && (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !['button', 'checkbox', 'radio', 'range', 'submit'].includes(el.type)) || (el as HTMLElement).isContentEditable);
    const on = () => setTyping(isField(document.activeElement));
    // focusout 때는 아직 다음 칸으로 커서가 옮겨 가기 전이라 한 박자 뒤에 본다
    const off = () => setTimeout(on, 0);
    document.addEventListener('focusin', on);
    document.addEventListener('focusout', off);
    return () => { document.removeEventListener('focusin', on); document.removeEventListener('focusout', off); };
  }, [enabled]);
  return typing;
}

/** 아래 탭 바의 높이. 기기 내비게이션 바만큼의 아래 여백은 빼고 잰다 (배너가 그만큼은 알아서 띄운다) */
function useTabBarHeight(enabled: boolean): number {
  const [h, setH] = useState(0);
  useEffect(() => {
    const nav = enabled ? document.querySelector<HTMLElement>('nav.tabs') : null;
    if (!nav) return;
    const measure = () => setH(Math.round(nav.getBoundingClientRect().height - (parseFloat(getComputedStyle(nav).paddingBottom) || 0)));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(nav);
    return () => ro.disconnect();
  }, [enabled]);
  return h;
}

/** 기록과 통계·겨루기·활쏜얘기 화면 아래, 탭 바 바로 위에 작은 광고 배너. 광고 제거 구독 중이면 띄우지 않는다 (안드로이드 앱만) */
export function AdBanner({ active }: { active: boolean }) {
  const native = isNativeApp();
  const { ready, adFree } = useBilling();
  const on = native && !adFree;
  const sheetOpen = useSheetOpen(on);
  const typing = useTyping(on);
  const bottom = useTabBarHeight(on);
  const want = bannerWanted({ native, billingReady: ready, adFree, onAdScreen: active, sheetOpen, typing }) && bottom > 0;

  useEffect(() => {
    if (adFree) removeBanner();
  }, [adFree]);
  useEffect(() => {
    if (!adFree) setBanner(want, bottom);
  }, [want, bottom, adFree]);
  return null;
}
