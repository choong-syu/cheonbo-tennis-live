import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { DB, Member, Role, Settings, Tournament, TournamentType, Grade } from './types';

const KEY = 'cheonbo-tennis-live:v1';

export const uid = () =>
  (typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36)
  ).slice(0, 12);

export const DEFAULT_SETTINGS: Settings = {
  start: '08:30',
  end: '11:00',
  courts: 3,
  rounds: 6,
  draftNormal: 3,
  draftFinal: 5,
  matchLimit: 20,
  startScore: 1,
  winGames: 6,
  drawAt: 5,
  gradeVisible: false,
  pointsWin: 2,
  pointsDraw: 1,
  pointsLoss: 0,
  tiebreak: ['points', 'gameDiff', 'gamesWon', 'h2h'],
  targetGames: 4,
};

export const TYPE_META: Record<TournamentType, { title: string; desc: string; detail: string; icon: string }> = {
  chungbaek: {
    title: '청백전',
    desc: '양 팀 주장 중심의 전략적 선수 배정',
    detail: '주장별 선수 배정 · 비밀 대진 제출 · 팀별 승점 집계',
    icon: '⚔️',
  },
  group: {
    title: '조별 리그전',
    desc: 'A조·B조 등 수준별 리그 운영',
    detail: '조 편성 · 조별 풀리그/복식 리그 · 조별 순위',
    icon: '🗂️',
  },
  indiv_doubles: {
    title: '개인 복식 리그전',
    desc: '파트너를 변경하며 개인별 승점 집계',
    detail: '파트너 순환 · 개인 성적 누적 · 자동 대진',
    icon: '🔄',
  },
  fixed_doubles: {
    title: '고정 복식 리그전',
    desc: '고정된 복식 파트너로 순위 경쟁',
    detail: '파트너 고정 · 팀 풀리그 · 팀 순위',
    icon: '🤝',
  },
  tournament: {
    title: '토너먼트',
    desc: '단식 또는 복식 승자 진출 방식',
    detail: '시드 배정 · 부전승 처리 · 승자 자동 진출',
    icon: '🏆',
  },
  league_tournament: {
    title: '리그전 + 토너먼트',
    desc: '예선 리그 후 상위 선수 본선 진출',
    detail: '조별 예선 · 상위 진출 · 본선 토너먼트',
    icon: '🎾',
  },
};

export const ROLE_META: Record<Role, { label: string; short: string }> = {
  super: { label: '최고관리자', short: '최고관리자' },
  officer: { label: '임원(운영진)', short: '임원' },
  captain_blue: { label: '청팀 주장', short: '청 주장' },
  captain_white: { label: '백팀 주장', short: '백 주장' },
  member: { label: '일반 회원', short: '회원' },
};

export const GROUP_NAME_PRESETS: Record<string, string[]> = {
  alpha: ['A조', 'B조', 'C조', 'D조'],
  beast: ['청룡리그', '백호리그', '주작리그', '현무리그'],
  number: ['1조', '2조', '3조', '4조'],
};

const NAMES = [
  '김도윤', '이서준', '박하준', '최민준', '정우진', '강지호', '조현우', '윤시우',
  '장준서', '임건우', '한유준', '오승민', '서지환', '신동현', '권태윤', '황재원',
  '안성호', '송민재', '전태호', '홍기현', '유승훈', '고영진', '문정우', '배성민',
];
const GRADES: Grade[] = ['A', 'B', 'C', 'B', 'A', 'C', 'B', 'C', 'A', 'B', 'C', 'B', 'A', 'C', 'B', 'B', 'A', 'C', 'B', 'C', 'A', 'B', 'C', 'B'];
const AGES = ['40대', '50대', '60대', '50대', '40대', '60대'];

export function newTournament(type: TournamentType, defaults: Settings, participantIds: string[]): Tournament {
  const d = new Date();
  return {
    id: uid(),
    name: `${d.getMonth() + 1}월 월례회`,
    date: d.toISOString().slice(0, 10),
    type,
    groupFormat: 'rotate',
    knockoutUnit: 'doubles',
    advancePerGroup: 2,
    naming: 'alpha',
    customNames: ['', '', '', ''],
    settings: { ...defaults, tiebreak: [...defaults.tiebreak] },
    participantIds,
    groups: [],
    fixedPairs: [],
    teams: {
      blue: { name: '청팀', captainId: null, memberIds: [] },
      white: { name: '백팀', captainId: null, memberIds: [] },
    },
    draft: null,
    lineups: [],
    matches: [],
    status: 'setup',
    createdAt: Date.now(),
  };
}

function seed(): DB {
  const members: Member[] = NAMES.map((name, i) => ({
    id: `m${i + 1}`,
    name,
    grade: GRADES[i],
    ageGroup: AGES[i % AGES.length],
    active: true,
  }));
  const participants = members.slice(0, 22).map((m) => m.id);
  const t = newTournament('chungbaek', DEFAULT_SETTINGS, participants);
  t.name = '12월 월례회';
  t.teams.blue.captainId = 'm1';
  t.teams.white.captainId = 'm5';
  return {
    version: 1,
    members,
    tournaments: [t],
    currentId: t.id,
    role: 'super',
    perms: {
      officerSeesGrade: true,
      officerEditsGrade: false,
      captainSeesGrade: false,
      officerRunsEvent: true,
    },
    defaults: DEFAULT_SETTINGS,
  };
}

function load(): DB {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const db = JSON.parse(raw) as DB;
      if (db.version === 1) return db;
    }
  } catch {
    /* ignore */
  }
  return seed();
}

interface Ctx {
  db: DB;
  update: (fn: (draft: DB) => void) => void;
  reset: () => void;
  replace: (db: DB) => void;
}

const StoreCtx = createContext<Ctx | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [db, setDb] = useState<DB>(load);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(db));
    } catch {
      /* storage may be unavailable */
    }
  }, [db]);

  // 다른 탭(예: 코트 옆 태블릿)과 동기화
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY && e.newValue) {
        try {
          setDb(JSON.parse(e.newValue));
        } catch {
          /* ignore */
        }
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const update = useCallback((fn: (draft: DB) => void) => {
    setDb((prev) => {
      const next = structuredClone(prev);
      fn(next);
      return next;
    });
  }, []);

  const reset = useCallback(() => setDb(seed()), []);
  const replace = useCallback((d: DB) => setDb(d), []);

  return <StoreCtx.Provider value={{ db, update, reset, replace }}>{children}</StoreCtx.Provider>;
}

export function useStore() {
  const c = useContext(StoreCtx);
  if (!c) throw new Error('StoreProvider missing');
  return c;
}

export function useCurrent() {
  const { db, update } = useStore();
  const t = db.tournaments.find((x) => x.id === db.currentId) ?? null;
  const updateT = useCallback(
    (fn: (t: Tournament, db: DB) => void) =>
      update((d) => {
        const cur = d.tournaments.find((x) => x.id === d.currentId);
        if (cur) fn(cur, d);
      }),
    [update],
  );
  return { t, updateT };
}

export function useMemberMap() {
  const { db } = useStore();
  const map = new Map(db.members.map((m) => [m.id, m]));
  return (id: string) => map.get(id);
}

/** 현재 역할로 내부 실력 등급을 볼 수 있는가 */
export function canSeeGrade(db: DB) {
  if (db.role === 'super') return true;
  if (db.role === 'officer') return db.perms.officerSeesGrade;
  if (db.role === 'captain_blue' || db.role === 'captain_white') return db.perms.captainSeesGrade;
  return false;
}
export function canEditGrade(db: DB) {
  return db.role === 'super' || (db.role === 'officer' && db.perms.officerEditsGrade);
}
export function canRun(db: DB) {
  return db.role === 'super' || (db.role === 'officer' && db.perms.officerRunsEvent);
}

export function groupLabel(t: Tournament, i: number) {
  if (t.naming === 'custom') return t.customNames[i]?.trim() || `${i + 1}조`;
  return GROUP_NAME_PRESETS[t.naming][i] ?? `${i + 1}조`;
}

export const gradeValue = (g: Grade) => (g === 'A' ? 3 : g === 'B' ? 2 : 1);
