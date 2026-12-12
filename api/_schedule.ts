// ⚠️ 자동 생성 파일: src/lib 에서 복사됨 (npm run sync-api). 직접 수정하지 마세요.
import type { Group, Match, Tournament } from './_types.js';
import { uid } from './_uid.js';

type GradeFn = (id: string) => number;

const shuffle = <T,>(a: T[]) => {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
};

const key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** 공통 통계: 출전 수, 파트너/상대 반복, 직전 라운드 출전 여부 */
class Stats {
  games = new Map<string, number>();
  partner = new Map<string, number>();
  opp = new Map<string, number>();
  lastRound = new Map<string, number>();
  g(id: string) {
    return this.games.get(id) ?? 0;
  }
  p(a: string, b: string) {
    return this.partner.get(key(a, b)) ?? 0;
  }
  o(a: string, b: string) {
    return this.opp.get(key(a, b)) ?? 0;
  }
  record(A: string[], B: string[], round: number) {
    for (const x of [...A, ...B]) {
      this.games.set(x, this.g(x) + 1);
      this.lastRound.set(x, round);
    }
    if (A.length === 2) this.partner.set(key(A[0], A[1]), this.p(A[0], A[1]) + 1);
    if (B.length === 2) this.partner.set(key(B[0], B[1]), this.p(B[0], B[1]) + 1);
    for (const a of A) for (const b of B) this.opp.set(key(a, b), this.o(a, b) + 1);
  }
}

interface Scheduler {
  next(courts: number, round: number): [string[], string[]][];
}

/** 파트너 순환 복식: 출전 균등 + 파트너/상대 다양화 + 연속 출전 최소화 + 실력 균형 */
function rotateScheduler(players: string[], grade: GradeFn): Scheduler {
  const s = new Stats();
  return {
    next(courts, round) {
      const k = Math.min(courts, Math.floor(players.length / 4));
      if (k <= 0) return [];
      const ranked = shuffle(players).sort((a, b) => {
        const d = s.g(a) - s.g(b);
        if (d) return d;
        const ra = s.lastRound.get(a) === round - 1 ? 1 : 0;
        const rb = s.lastRound.get(b) === round - 1 ? 1 : 0;
        return ra - rb;
      });
      const picked = ranked.slice(0, k * 4);
      let best: [string[], string[]][] = [];
      let bestCost = Infinity;
      for (let t = 0; t < 400; t++) {
        const sh = shuffle(picked);
        let cost = 0;
        const res: [string[], string[]][] = [];
        for (let q = 0; q < k; q++) {
          const [a, b, c, d] = sh.slice(q * 4, q * 4 + 4);
          const opts: [string[], string[]][] = [
            [[a, b], [c, d]],
            [[a, c], [b, d]],
            [[a, d], [b, c]],
          ];
          let bc = Infinity;
          let bo = opts[0];
          for (const [A, B] of opts) {
            let c2 = 10 * (s.p(A[0], A[1]) + s.p(B[0], B[1]));
            for (const x of A) for (const y of B) c2 += 3 * s.o(x, y);
            c2 += 1.5 * Math.abs(grade(A[0]) + grade(A[1]) - grade(B[0]) - grade(B[1]));
            if (c2 < bc) {
              bc = c2;
              bo = [A, B];
            }
          }
          cost += bc;
          res.push(bo);
        }
        if (cost < bestCost) {
          bestCost = cost;
          best = res;
          if (cost === 0) break;
        }
      }
      best.forEach(([A, B]) => s.record(A, B, round));
      return best;
    },
  };
}

/** 단위(선수 또는 고정 팀) 풀리그 — 서클 방식으로 생성 후 라운드마다 충돌 없이 배치 */
function roundRobinScheduler(units: string[][]): Scheduler {
  const n = units.length;
  const idx = units.map((_, i) => i);
  if (n % 2) idx.push(-1);
  const m = idx.length;
  const queue: [number, number][] = [];
  const arr = [...idx];
  for (let r = 0; r < m - 1; r++) {
    for (let i = 0; i < m / 2; i++) {
      const a = arr[i];
      const b = arr[m - 1 - i];
      if (a >= 0 && b >= 0) queue.push([a, b]);
    }
    arr.splice(1, 0, arr.pop()!);
  }
  const played = new Map<number, number>();
  const last = new Map<number, number>();
  return {
    next(courts, round) {
      const used = new Set<number>();
      const out: [string[], string[]][] = [];
      // 덜 뛴 단위, 직전 라운드 휴식 단위 우선
      const order = queue
        .map((p, i) => ({ p, i }))
        .sort((x, y) => {
          const sx = (played.get(x.p[0]) ?? 0) + (played.get(x.p[1]) ?? 0);
          const sy = (played.get(y.p[0]) ?? 0) + (played.get(y.p[1]) ?? 0);
          const lx = (last.get(x.p[0]) === round - 1 ? 1 : 0) + (last.get(x.p[1]) === round - 1 ? 1 : 0);
          const ly = (last.get(y.p[0]) === round - 1 ? 1 : 0) + (last.get(y.p[1]) === round - 1 ? 1 : 0);
          return sx - sy || lx - ly || x.i - y.i;
        });
      const taken: number[] = [];
      for (const { p, i } of order) {
        if (out.length >= courts) break;
        if (used.has(p[0]) || used.has(p[1])) continue;
        used.add(p[0]);
        used.add(p[1]);
        taken.push(i);
        out.push([units[p[0]], units[p[1]]]);
        for (const u of p) {
          played.set(u, (played.get(u) ?? 0) + 1);
          last.set(u, round);
        }
      }
      taken.sort((a, b) => b - a).forEach((i) => queue.splice(i, 1));
      return out;
    },
  };
}

/** 실력 균형 고정 파트너: 상위 등급 + 하위 등급 짝 */
export function makeFixedPairs(ids: string[], grade: GradeFn): string[][] {
  const sorted = shuffle(ids).sort((a, b) => grade(b) - grade(a));
  const pairs: string[][] = [];
  while (sorted.length >= 2) pairs.push([sorted.shift()!, sorted.pop()!]);
  return pairs;
}

/** 조별 코트 매핑: 전용 코트가 있으면 사용, 없으면 라운드별로 공평하게 순환 */
function courtMap(groups: Group[], courts: number, round: number): Map<string, number[]> {
  const map = new Map<string, number[]>(groups.map((g) => [g.id, []]));
  const fixed = new Set<number>();
  for (const g of groups)
    for (const c of g.courts)
      if (c >= 1 && c <= courts) {
        map.get(g.id)!.push(c);
        fixed.add(c);
      }
  const auto = groups.filter((g) => g.courts.length === 0);
  const free = Array.from({ length: courts }, (_, i) => i + 1).filter((c) => !fixed.has(c));
  if (auto.length) {
    free.forEach((c, i) => {
      // 라운드마다 시작 조를 바꿔 코트가 조별로 고르게 돌아가도록 배분
      const gi = (i + (round - 1) * free.length) % auto.length;
      map.get(auto[gi].id)!.push(c);
    });
  }
  return map;
}

/** 리그 단계 경기 자동 생성 */
export function generateLeague(t: Tournament, grade: GradeFn): Match[] {
  const { courts, rounds } = t.settings;
  const groups: Group[] =
    t.type === 'indiv_doubles' || t.type === 'fixed_doubles' || t.groups.length === 0
      ? [{ id: 'all', name: '전체', memberIds: t.participantIds, courts: [] }]
      : t.groups;

  const format =
    t.type === 'indiv_doubles' ? 'rotate' : t.type === 'fixed_doubles' ? 'fixed' : t.groupFormat;

  const pairsUsed: string[][] = [];
  const schedulers = new Map<string, Scheduler>();
  for (const g of groups) {
    if (format === 'rotate') schedulers.set(g.id, rotateScheduler(g.memberIds, grade));
    else if (format === 'singles') schedulers.set(g.id, roundRobinScheduler(g.memberIds.map((x) => [x])));
    else {
      const existing = t.fixedPairs.filter((p) => p.every((x) => g.memberIds.includes(x)));
      const pairs = existing.length ? existing : makeFixedPairs(g.memberIds, grade);
      pairsUsed.push(...pairs);
      schedulers.set(g.id, roundRobinScheduler(pairs));
    }
  }
  if (format === 'fixed' && !t.fixedPairs.length) t.fixedPairs = pairsUsed;

  const matches: Match[] = [];
  for (let r = 1; r <= rounds; r++) {
    const cm = courtMap(groups, courts, r);
    for (const g of groups) {
      const cs = cm.get(g.id)!;
      const games = schedulers.get(g.id)!.next(cs.length, r);
      games.forEach(([A, B], i) =>
        matches.push(blankMatch('league', r, cs[i], A, B, g.id === 'all' ? undefined : g.id)),
      );
    }
  }
  return matches;
}

export function blankMatch(
  stage: Match['stage'],
  round: number,
  court: number,
  A: string[],
  B: string[],
  groupId?: string,
): Match {
  return {
    id: uid(),
    stage,
    round,
    court,
    groupId,
    teamA: A,
    teamB: B,
    scoreA: 0,
    scoreB: 0,
    status: 'scheduled',
  };
}

/** 단일 토너먼트 브래킷 (시드 순서, 부전승 자동 진출) */
export function generateBracket(units: string[][], courts: number, startRound = 1): Match[] {
  let size = 1;
  while (size < units.length) size *= 2;
  if (size < 2) size = 2;
  const seedOrder = (n: number): number[] => {
    if (n === 1) return [0];
    const prev = seedOrder(n / 2);
    return prev.flatMap((s) => [s, n - 1 - s]);
  };
  const order = seedOrder(size);
  const slots = order.map((i) => units[i] ?? null);
  const totalRounds = Math.log2(size);
  const label = (r: number) => {
    const left = size / 2 ** (r - 1);
    return left === 2 ? '결승' : left === 4 ? '준결승' : `${left}강`;
  };
  const rounds: Match[][] = [];
  for (let r = 1; r <= totalRounds; r++) {
    const count = size / 2 ** r;
    rounds.push(
      Array.from({ length: count }, (_, i) => {
        const m = blankMatch('knockout', startRound + r - 1, (i % Math.max(1, courts)) + 1, [], []);
        m.label = label(r);
        return m;
      }),
    );
  }
  for (let r = 0; r < rounds.length - 1; r++)
    rounds[r].forEach((m, i) => {
      m.nextId = rounds[r + 1][Math.floor(i / 2)].id;
      m.nextSlot = i % 2 === 0 ? 'A' : 'B';
    });
  rounds[0].forEach((m, i) => {
    m.teamA = slots[i * 2] ?? [];
    m.teamB = slots[i * 2 + 1] ?? [];
  });
  const all = rounds.flat();
  // 부전승 처리
  rounds[0].forEach((m) => {
    if (m.teamA.length && !m.teamB.length) settleBye(all, m, 'A');
    else if (!m.teamA.length && m.teamB.length) settleBye(all, m, 'B');
  });
  return all;
}

function settleBye(all: Match[], m: Match, w: 'A' | 'B') {
  m.status = 'done';
  m.winner = w;
  m.label = (m.label ?? '') + ' · 부전승';
  advance(all, m);
}

export function advance(all: Match[], m: Match) {
  if (!m.nextId || !m.winner || m.winner === 'D') return;
  const nx = all.find((x) => x.id === m.nextId);
  if (!nx) return;
  const team = m.winner === 'A' ? m.teamA : m.teamB;
  if (m.nextSlot === 'A') nx.teamA = team;
  else nx.teamB = team;
}

/** 청백전 자동 라인업: 출전 적은 순, 직전 파트너 회피 */
export function autoLineup(memberIds: string[], courts: number, prev: string[][][]): string[][] {
  const games = new Map<string, number>();
  const partner = new Map<string, number>();
  prev.forEach((round) =>
    round.forEach((p) => {
      p.forEach((x) => games.set(x, (games.get(x) ?? 0) + 1));
      if (p.length === 2) partner.set(key(p[0], p[1]), (partner.get(key(p[0], p[1])) ?? 0) + 1);
    }),
  );
  const pool = shuffle(memberIds).sort((a, b) => (games.get(a) ?? 0) - (games.get(b) ?? 0));
  const picked = pool.slice(0, Math.min(courts * 2, pool.length - (pool.length % 2)));
  let best: string[][] = [];
  let bestC = Infinity;
  for (let t = 0; t < 200; t++) {
    const sh = shuffle(picked);
    const pairs: string[][] = [];
    let c = 0;
    for (let i = 0; i + 1 < sh.length; i += 2) {
      pairs.push([sh[i], sh[i + 1]]);
      c += partner.get(key(sh[i], sh[i + 1])) ?? 0;
    }
    if (c < bestC) {
      bestC = c;
      best = pairs;
    }
  }
  return best;
}

/** 운영 시간 기준 가능한 라운드 수 계산 */
export function roundsFromTime(start: string, end: string, matchLimit: number, buffer = 5) {
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  const total = eh * 60 + em - (sh * 60 + sm);
  return { total, rounds: Math.max(1, Math.floor(total / (matchLimit + buffer))) };
}
