// ⚠️ 자동 생성 파일: src/lib 에서 복사됨 (npm run sync-api). 직접 수정하지 마세요.
export type Grade = 'A' | 'B' | 'C';

export interface Member {
  id: string;
  name: string;
  grade?: Grade; // 내부 실력 등급 (비공개 · 서버에서 관리자에게만 전달)
  ageGroup: string;
  phone?: string;
  active: boolean;
}

export type Role = 'super' | 'officer' | 'captain_blue' | 'captain_white' | 'member';

export type TournamentType =
  | 'chungbaek'
  | 'group'
  | 'indiv_doubles'
  | 'fixed_doubles'
  | 'tournament'
  | 'league_tournament';

export type GroupFormat = 'singles' | 'fixed' | 'rotate';
export type GroupNaming = 'alpha' | 'beast' | 'number' | 'custom';
export type Tiebreak = 'points' | 'gameDiff' | 'gamesWon' | 'h2h';

export interface Settings {
  start: string;
  end: string;
  courts: number;
  rounds: number;
  draftNormal: number; // 분
  draftFinal: number; // 분
  matchLimit: number; // 분
  startScore: number; // 1 → 1:1 시작
  winGames: number; // 6게임 선취 승
  drawAt: number; // 5 → 5:5 즉시 무승부
  gradeVisible: boolean;
  pointsWin: number;
  pointsDraw: number;
  pointsLoss: number;
  tiebreak: Tiebreak[];
  targetGames: number; // 선수별 출전 목표
}

export interface Group {
  id: string;
  name: string;
  memberIds: string[];
  courts: number[]; // 전용 코트 (빈 배열 = 자동)
}

export interface Match {
  id: string;
  stage: 'league' | 'knockout' | 'team';
  round: number;
  court: number;
  groupId?: string;
  teamA: string[];
  teamB: string[];
  scoreA: number;
  scoreB: number;
  status: 'scheduled' | 'live' | 'done';
  startedAt?: number;
  winner?: 'A' | 'B' | 'D';
  // 토너먼트 진출 연결
  nextId?: string;
  nextSlot?: 'A' | 'B';
  label?: string;
}

export interface Lineup {
  round: number;
  side: 'blue' | 'white';
  pairs: string[][]; // 코트별 복식 조
  submittedAt: number;
  hidden?: boolean; // 서버가 가린 비밀 대진 (제출 여부만 표시)
}

export interface Draft {
  order: ('blue' | 'white')[];
  pick: number;
  deadline: number | null;
  done: boolean;
}

export interface Tournament {
  id: string;
  name: string;
  date: string;
  type: TournamentType;
  groupFormat: GroupFormat;
  knockoutUnit: 'singles' | 'doubles';
  advancePerGroup: number;
  naming: GroupNaming;
  customNames: string[];
  settings: Settings;
  participantIds: string[];
  groups: Group[];
  fixedPairs: string[][];
  teams: {
    blue: { name: string; captainId: string | null; memberIds: string[] };
    white: { name: string; captainId: string | null; memberIds: string[] };
  };
  draft: Draft | null;
  lineups: Lineup[];
  matches: Match[];
  status: 'setup' | 'running' | 'finished';
  createdAt: number;
}

export interface Permissions {
  officerSeesGrade: boolean;
  officerEditsGrade: boolean;
  captainSeesGrade: boolean;
  officerRunsEvent: boolean;
}

export interface DB {
  version: number;
  members: Member[];
  tournaments: Tournament[];
  currentId: string | null;
  role: Role;
  perms: Permissions;
  defaults: Settings;
}
