import type { Visibility } from './visibility';
import type { Dans } from './dan';
/** 장비 종류: 활, 깍지, 화살, 현, 기타 (궁대, 시복처럼 사용자가 종류를 직접 적는 것) */
export type GearCategory = 'bow' | 'ring' | 'arrow' | 'string' | 'etc';
/** 순마다 기록에 붙는 장비 종류 (기타는 목록으로만 관리한다) */
export type TrackedCategory = Exclude<GearCategory, 'etc'>;

export interface Gear {
  id: string;
  category: GearCategory;
  /** 사용자가 붙인 별명. 목록과 통계에 이 이름으로 표시된다. */
  nickname: string;
  /** 활만: 개량궁 / 각궁 / 기타 */
  bowType?: string;
  /** 현만: 심고현 / 기계현 / 명주현 / 기타 */
  stringType?: string;
  /** 현만: 현 굵기 (예: 18합, 2.0mm). 쓰는 단위가 사람마다 달라 글자로 둔다. */
  thickness?: string;
  /** 기타만: 사용자가 적은 종류 (예: 궁대, 시복, 팔찌) */
  kind?: string;
  /** 브랜드·모델, 호수, 재질, 무게 같은 자유 입력 */
  detail?: string;
  startedOn: string; // YYYY-MM-DD
  archived: boolean;
  updatedAt: number;
}

/** 우궁: 오른쪽으로 빠지면 앞남. 좌궁: 왼쪽으로 빠지면 앞남. */
export type Hand = 'right' | 'left';

/** 과녁을 기준으로 빠진 쪽 (화면에서 본 방향) */
export type MissSide = 'left' | 'right' | 'over' | 'short';

export type MissDirection = '앞남' | '뒤남' | '넘음' | '짧음';

/**
 * 통계·기록에 쓰는 8방향 불. 앞·뒤·넘·짧 네 방향에 그 사이 대각선 네 방향을 더한다.
 * 저장은 네 방향(direction)과 누른 위치(x, y)로 하고, 8방향은 위치로 계산한다.
 */
export type MissDir8 = '앞남' | '뒤남' | '넘음' | '짧음' | '앞넘음' | '앞짧음' | '뒤넘음' | '뒤짧음';

/** 1 = 조금, 2 = 많이 */
export type MissLevel = 1 | 2;

export interface Shot {
  hit: boolean;
  /** 과녁 그림 좌표 (위치를 기록하지 않았으면 null) */
  x: number | null;
  y: number | null;
  /** 9등분 칸 번호 1~9 (관중이고 9등분을 켰을 때만) */
  zone: number | null;
  side: MissSide | null;
  level: MissLevel | null;
  /** 저장할 때 우궁·좌궁 기준으로 판정한 방향 */
  direction: MissDirection | null;
}

export type Sky = '맑음' | '구름' | '흐림' | '비' | '눈';
export type WindLevel = '없음' | '약함' | '보통' | '강함';
export type WindDir = '맞바람' | '뒷바람' | '왼쪽에서' | '오른쪽에서';

/** 날씨는 모두 선택 입력. 모르는 칸은 null. */
export interface Weather {
  sky: Sky | null;
  /** 섭씨 */
  temp: number | null;
  wind: WindLevel | null;
  windDir: WindDir | null;
  /** 날씨 서비스에서 불러온 풍속 (m/s). 직접 입력했으면 없음. */
  windSpeed?: number | null;
  /** 날씨 서비스에서 불러온 바람이 불어오는 방위 (도). 사대 방향을 나중에 정해도 다시 계산할 수 있게 둔다. */
  windFrom?: number | null;
}

/** 한 순 = 5시 */
export interface End {
  id: string;
  date: string; // YYYY-MM-DD, 습사한 날
  recordedAt: number;
  bowId: string | null;
  ringId: string | null;
  arrowId: string | null;
  /** 현 (현을 기록하기 전 순은 없음) */
  stringId?: string | null;
  shots: Shot[];
  tags: string[];
  memo: string;
  /** 이 순을 쏜 활터 (모르면 없음) */
  rangeId?: string | null;
  /** 이 순을 쏠 때의 날씨 (입력하지 않았으면 없음) */
  weather?: Weather | null;
  /** 메모를 다른 궁사에게 공개 (없으면 나만 본다) */
  share?: MemoShare | null;
  updatedAt: number;
}

/** 하루 메모: 순과 따로 그날 전체를 돌아보는 글 (이 기기에만, 나만 본다) */
export interface DayNote {
  date: string; // YYYY-MM-DD
  memo: string;
  /** 다른 궁사에게 공개 (없으면 나만 본다) */
  share?: MemoShare | null;
  /** 공개 중인 하루 메모를 고쳤지만 아직 공개를 확인하지 않은 글 (이 기기에만, 서버에 올리지 않는다) */
  draft?: string;
  updatedAt: number;
}

/** 메모 공개 범위: 전체, 같은 활터(소속이 같은 궁사)만 */
export type MemoShare = 'all' | 'club';

export interface Place {
  name: string;
  lat: number;
  lon: number;
}

/** 활터. 위치를 남겨 두면 GPS로 가까운 활터를 알아서 고른다. */
export interface Range {
  id: string;
  name: string;
  lat: number;
  lon: number;
  /** 사대에서 과녁을 바라보는 방위 (0 = 북, 90 = 동). 바람 방향 계산에 쓴다. */
  bearing: number | null;
}

/** 온라인 랭킹 참여 정보. 열쇠(복구 코드)는 이 기기에만 있고 서버에는 해시만 있다. */
export interface OnlineProfile {
  key: string;
  nickname: string;
  /** 랭킹에 함께 보일 활터 이름 (보이지 않으려면 null) */
  rangeName: string | null;
  /** 참여한 시각. 이후에 저장한 오늘 순만 올린다. */
  joinedAt: number;
  /** 아직 서버에 올리지 못한 일 (인터넷이 없을 때 모아 둔다) */
  queue: { op: 'put' | 'del'; id: string }[];
  /** 공개 상태를 서버에 아직 알리지 못한 순 id (공개, 고침, 내림) */
  memoQueue?: string[];
  /** 서버 백업(013)에 아직 알리지 못한 순·하루 메모 id (이 기기에 있으면 올리고, 없으면 지운다) */
  recordQueue?: string[];
  /** 이 기기의 기록을 모두 백업 대기열에 넣었는지 (참여하거나 복구한 뒤 한 번) */
  recordsSeeded?: boolean;
  /** 서버에 마지막으로 올린 등급(1~5)과 대표 칭호 업적 id. 바뀌었을 때만 다시 올린다 */
  badge?: { grade: number | null; title: string | null };
  /** 서버에 마지막으로 올린(또는 받아 온) 공개 범위. 바뀌었을 때만 다시 올린다 */
  vis?: Visibility;
}

export type ThemeMode = 'system' | 'light' | 'dark';
export type Palette = 'hong' | 'meok' | 'cheongja' | 'dancheong';
/** 글자 크기 단계. 1이 기본, 2·3은 더 크게 */
export type TextSize = 1 | 2 | 3;
export const PALETTES: { id: Palette; name: string; desc: string }[] = [
  { id: 'hong', name: '홍심', desc: '붉은 홍심색' },
  { id: 'meok', name: '먹', desc: '먹과 한지' },
  { id: 'cheongja', name: '청자', desc: '옥빛 초록' },
  { id: 'dancheong', name: '단청', desc: '청색에 주홍' },
];

/** 내 소속 활터(정). 협회 활터현황에서 골랐으면 hwalterId가 있다 */
export interface Club { name: string; region?: string; address?: string; hwalterId?: string }

export interface Settings {
  /** 내 소속 활터 */
  club?: Club | null;
  /** 기관마다 받은 단 (대한궁도협회, 궁도스포츠클럽) */
  dans?: Dans;
  /** 대표 칭호로 단 업적 id (이룬 업적만 보인다) */
  title?: string | null;
  /** 끝난 랭킹 기간마다 내 결과 (업적에 쓴다). 키는 `week:2026-11-02` 꼴 */
  rankHistory?: Record<string, { place: 0 | 1 | 2 | 3 | null; volume: number | null }>;
  /** 내 메모 댓글을 어디까지 봤는지 (가장 최근에 본 댓글 id). 이보다 뒤의 남의 댓글이 "새 댓글" */
  commentSeen?: number;
  /** 내 메모 반응을 어디까지 봤는지 (가장 최근에 본 반응 번호). 이보다 뒤의 반응이 "새 반응" */
  reactionSeen?: number;
  /** 마지막으로 고른 메모 공개 범위. 새 순에 그대로 쓴다 (없으면 나만 보기) */
  lastShare?: MemoShare | null;
  /** 다른 궁사에게 보일 항목의 공개 범위 (없으면 서버에서 받아 온다. 서버에도 없으면 모두 전체 공개) */
  visibility?: Visibility;
  /** 내 메모 태그 목록 (없으면 기본 태그 MEMO_TAGS) */
  memoTags?: string[];
  /** 화면 밝기, 색 테마, 글자 크기 (없으면 기기 설정 따라, 홍심, 1단계) */
  appearance?: { mode: ThemeMode; palette: Palette; text?: TextSize };
  hand: Hand;
  grid: boolean;
  current: { bow: string | null; ring: string | null; arrow: string | null; string?: string | null };
  /** 등록한 활터들 */
  ranges?: Range[];
  /** 지금 있는 활터. 다음에 저장하는 순에 들어간다. */
  currentRange?: string | null;
  /** 사용자가 직접 고른 활터면 true. GPS로 다른 등록 활터 근처가 아니면 그대로 둔다. */
  currentRangeManual?: boolean;
  /** @deprecated 예전 버전의 활터 하나 (불러올 때 ranges로 옮긴다) */
  rangeBearing?: number | null;
  /** @deprecated */
  rangePlace?: Place | null;
  /** 오늘 입력한 날씨. 날짜가 바뀌면 쓰지 않는다. */
  online?: OnlineProfile | null;
  /**
   * '모든 데이터 지우기'로 이 기기에서만 지운 장비. 서버 장비 백업에는 계속 넣어 두어
   * 복구 코드·로그인으로 다시 불러올 수 있게 한다 (백업은 통째로 덮어쓰므로 빼면 서버에서도 사라진다).
   */
  heldGear?: Gear[];
  weather?: (Weather & {
    date: string;
    /** 날씨 서비스에서 마지막으로 불러온 시각 (ms) */
    fetchedAt?: number | null;
    /** 불러온 서비스 이름 */
    source?: string | null;
    /** 사용자가 직접 고쳤으면 true. 이때는 자동으로 새로 불러와 덮어쓰지 않는다. */
    manual?: boolean;
  }) | null;
}

export const DEFAULT_SETTINGS: Settings = {
  hand: 'right',
  grid: true,
  current: { bow: null, ring: null, arrow: null },
};

export const MISS_DIRECTIONS: MissDirection[] = ['앞남', '뒤남', '넘음', '짧음'];
/** 8방향 불을 보여 주는 순서: 넘는 쪽 줄(뒤→앞), 옆(뒤→앞), 짧은 쪽 줄(뒤→앞) */
export const MISS_DIRS8: MissDir8[] = ['뒤넘음', '넘음', '앞넘음', '뒤남', '앞남', '뒤짧음', '짧음', '앞짧음'];
/** 8방향을 사수 기준 평면에 놓은 단위 벡터. front = 앞남 쪽, over = 넘음 쪽 */
export const DIR8_VEC: Record<MissDir8, { front: number; over: number }> = {
  앞남: { front: 1, over: 0 }, 뒤남: { front: -1, over: 0 }, 넘음: { front: 0, over: 1 }, 짧음: { front: 0, over: -1 },
  앞넘음: { front: Math.SQRT1_2, over: Math.SQRT1_2 }, 앞짧음: { front: Math.SQRT1_2, over: -Math.SQRT1_2 },
  뒤넘음: { front: -Math.SQRT1_2, over: Math.SQRT1_2 }, 뒤짧음: { front: -Math.SQRT1_2, over: -Math.SQRT1_2 },
};
export const LEVEL_LABEL: Record<MissLevel, string> = { 1: '조금', 2: '많이' };
/** 기본 메모 태그. 사용자가 설정에서 바꾸기 전까지 쓴다 */
export const MEMO_TAGS = ['줌손', '깍지손', '만작', '호흡', '시선', '바람'];
export const SHOTS_PER_END = 5;
