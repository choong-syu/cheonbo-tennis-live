import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { DB, Role, Settings, Tournament, TournamentType, Grade } from './types';

const KEY = 'cheonbo-tennis-live:v2';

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
  const t = newTournament('chungbaek', DEFAULT_SETTINGS, []);
  return {
    version: 1,
    members: [],
    tournaments: [t],
    currentId: t.id,
    role: 'member',
    perms: {
      officerSeesGrade: true,
      officerEditsGrade: false,
      captainSeesGrade: false,
      officerRunsEvent: true,
    },
    defaults: DEFAULT_SETTINGS,
  };
}

function stripGrades(db: DB): DB {
  const d = structuredClone(db);
  d.members.forEach((m) => delete m.grade);
  return d;
}

function loadLocal(): DB {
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

const TOKEN_KEY = 'cheonbo-tennis-live:token';
const ROLE_KEY = 'cheonbo-tennis-live:auth-role';
const readLS = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const writeLS = (k: string, v: string | null) => {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* ignore */
  }
};

export type AuthRole = 'super' | 'officer' | null;
export type SyncMode = 'connecting' | 'server' | 'local';

export async function api<T = any>(path: string, opts: RequestInit = {}, token?: string | null): Promise<{ ok: boolean; status: number; data: T }> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(path, { ...opts, headers: { ...headers, ...(opts.headers as Record<string, string>) } });
  let data: any = null;
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) data = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, data };
}

interface Ctx {
  db: DB;
  update: (fn: (draft: DB) => void) => void;
  reset: () => void;
  replace: (db: DB) => void;
  auth: { role: AuthRole; token: string | null };
  login: (token: string, role: Exclude<AuthRole, null>) => void;
  logout: () => void;
  sync: { mode: SyncMode; saving: boolean; error: string | null; updatedAt: number | null };
}

const StoreCtx = createContext<Ctx | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [raw, setRaw] = useState<DB>(loadLocal);
  const [token, setToken] = useState<string | null>(() => readLS(TOKEN_KEY));
  const [authRole, setAuthRole] = useState<AuthRole>(() => (readLS(ROLE_KEY) as AuthRole) || null);
  const [viewAs, setViewAs] = useState<Role | null>(null);
  const [mode, setMode] = useState<SyncMode>('connecting');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const rev = useRef(0);
  const dirty = useRef(false);
  const gradesLoaded = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef(raw);
  latest.current = raw;

  const effectiveRole: Role = !authRole ? 'member' : viewAs && !(authRole === 'officer' && viewAs === 'super') ? viewAs : authRole;
  const db = useMemo(() => ({ ...raw, role: effectiveRole }), [raw, effectiveRole]);

  // 로컬 캐시 (등급은 기기에 남기지 않음)
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(stripGrades(raw)));
    } catch {
      /* ignore */
    }
  }, [raw]);

  const logout = useCallback(() => {
    writeLS(TOKEN_KEY, null);
    writeLS(ROLE_KEY, null);
    setToken(null);
    setAuthRole(null);
    setViewAs(null);
    gradesLoaded.current = false;
    setRaw((d) => stripGrades(d));
  }, []);

  const pull = useCallback(
    async (force = false) => {
      try {
        const r = await api<{ rev: number; data: DB | null; role: AuthRole; grades: Record<string, Grade> | null; updatedAt?: number }>('/api/state', {}, token);
        if (r.status === 404 || !r.data) throw new Error('no-api');
        if (!r.ok) {
          setMode('local');
          setError(r.data && (r.data as any).error ? (r.data as any).error : '서버에 연결할 수 없습니다.');
          return;
        }
        setMode('server');
        setError(null);
        if (token && !r.data.role) logout();
        if (!r.data.data) {
          // 서버가 비어 있음 → 관리자라면 현재 데이터로 초기화
          if (token && r.data.role && rev.current === 0) {
            dirty.current = true;
            push();
          }
          return;
        }
        if (dirty.current && !force) return;
        if (r.data.rev === rev.current && !force) return;
        rev.current = r.data.rev;
        setUpdatedAt(r.data.updatedAt ?? null);
        const next = r.data.data;
        next.version = 1;
        if (r.data.grades) {
          gradesLoaded.current = true;
          next.members.forEach((m) => (m.grade = r.data.grades![m.id]));
        } else gradesLoaded.current = false;
        setRaw(next);
      } catch {
        setMode('local');
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [token],
  );

  const push = useCallback(async () => {
    if (!token) {
      dirty.current = false;
      return;
    }
    setSaving(true);
    const d = latest.current;
    const grades: Record<string, Grade> = {};
    d.members.forEach((m) => m.grade && (grades[m.id] = m.grade));
    const body = { data: stripGrades(d), grades: gradesLoaded.current || Object.keys(grades).length ? grades : undefined };
    try {
      const r = await api<{ rev: number; updatedAt: number; error?: string }>('/api/state', { method: 'PUT', body: JSON.stringify(body) }, token);
      if (r.status === 401) {
        logout();
        setError('로그인이 만료되었습니다. 다시 로그인해 주세요.');
      } else if (!r.ok) setError(r.data?.error ?? '저장하지 못했습니다.');
      else {
        rev.current = r.data.rev;
        setUpdatedAt(r.data.updatedAt);
        setError(null);
        if (body.grades) gradesLoaded.current = true;
      }
    } catch {
      setError('네트워크 오류로 저장하지 못했습니다.');
    } finally {
      dirty.current = false;
      setSaving(false);
    }
  }, [token, logout]);

  // 최초 로드 + 실시간 동기화 (4초 간격)
  useEffect(() => {
    rev.current = 0;
    pull(true);
    const i = window.setInterval(() => {
      if (document.visibilityState === 'visible') pull();
    }, 4000);
    const onVis = () => document.visibilityState === 'visible' && pull();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(i);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [pull]);

  const commit = useCallback(
    (next: DB) => {
      setRaw(next);
      latest.current = next;
      if (mode === 'server' && token) {
        dirty.current = true;
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(push, 450);
      }
    },
    [mode, token, push],
  );

  const update = useCallback(
    (fn: (draft: DB) => void) => {
      const draft = structuredClone({ ...latest.current, role: effectiveRole });
      fn(draft);
      if (draft.role !== effectiveRole) setViewAs(draft.role);
      draft.role = 'member';
      commit(draft);
    },
    [commit, effectiveRole],
  );

  const login = useCallback((tok: string, role: Exclude<AuthRole, null>) => {
    writeLS(TOKEN_KEY, tok);
    writeLS(ROLE_KEY, role);
    setToken(tok);
    setAuthRole(role);
    setViewAs(null);
  }, []);

  const reset = useCallback(() => commit(seed()), [commit]);
  const replace = useCallback((d: DB) => commit(d), [commit]);

  return (
    <StoreCtx.Provider value={{ db, update, reset, replace, auth: { role: authRole, token }, login, logout, sync: { mode, saving, error, updatedAt } }}>
      {children}
    </StoreCtx.Provider>
  );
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

export const gradeValue = (g: Grade = 'B') => (g === 'A' ? 3 : g === 'B' ? 2 : 1);
