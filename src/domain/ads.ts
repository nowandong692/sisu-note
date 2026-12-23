/** 광고 배너를 지금 띄울지 정하는 규칙 (화면과 무관하게 시험할 수 있게 따로 둔다) */
export type BannerInput = {
  /** 안드로이드 앱 안인지 (웹·PWA에는 광고가 없다) */
  native: boolean;
  /** 구독 확인을 마쳤는지. 마치기 전에 띄우면 구독한 사람에게도 광고가 잠깐 보인다 */
  billingReady: boolean;
  /** 광고 제거 구독 중 */
  adFree: boolean;
  /** 광고를 넣는 화면(기록과 통계, 겨루기, 활쏜얘기)을 보고 있는지 */
  onAdScreen: boolean;
  /** 아래에서 올라오는 창이 열려 있는지. 배너가 창 아래쪽 버튼을 가린다 */
  sheetOpen: boolean;
  /** 글을 쓰는 중인지. 키보드 위로 배너가 올라와 입력 칸을 가린다 */
  typing: boolean;
};

export function bannerWanted(s: BannerInput): boolean {
  return s.native && s.billingReady && !s.adFree && s.onAdScreen && !s.sheetOpen && !s.typing;
}
