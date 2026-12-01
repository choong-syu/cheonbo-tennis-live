import type { Match, Settings, Tournament } from './types';

export interface Row {
  key: string; // 선수 id 또는 팀 key
  ids: string[];
  played: number;
  w: number;
  d: number;
  l: number;
  gf: number;
  ga: number;
  pts: number;
}

/** 경기 결과 판정: 6게임 선취 승, 5:5 즉시 무승부 */
export function judge(a: number, b: number, s: Settings): 'A' | 'B' | 'D' | null {
  if (a === s.drawAt && b === s.drawAt) return 'D';
  if (a >= s.winGames && a > b) return 'A';
  if (b >= s.winGames && b > a) return 'B';
  return null;
}

/** 제한시간 종료 시 판정 */
export function judgeTimeout(a: number, b: number): 'A' | 'B' | 'D' {
  return a > b ? 'A' : b > a ? 'B' : 'D';
}

export function standings(
  t: Tournament,
  matches: Match[],
  mode: 'individual' | 'unit',
): Row[] {
  const s = t.settings;
  const rows = new Map<string, Row>();
  const h2h = new Map<string, number>(); // "a>b" 승리 수
  const get = (ids: string[]) => {
    const k = ids.join('+');
    if (!rows.has(k)) rows.set(k, { key: k, ids, played: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 });
    return rows.get(k)!;
  };
  for (const m of matches) {
    if (m.status !== 'done' || !m.winner || !m.teamA.length || !m.teamB.length) continue;
    if (m.label?.includes('부전승')) continue;
    const unitsA = mode === 'individual' ? m.teamA.map((x) => [x]) : [m.teamA];
    const unitsB = mode === 'individual' ? m.teamB.map((x) => [x]) : [m.teamB];
    const apply = (units: string[][], gf: number, ga: number, res: 'w' | 'd' | 'l') =>
      units.forEach((u) => {
        const r = get(u);
        r.played++;
        r.gf += gf;
        r.ga += ga;
        r[res]++;
        r.pts += res === 'w' ? s.pointsWin : res === 'd' ? s.pointsDraw : s.pointsLoss;
      });
    const rA = m.winner === 'A' ? 'w' : m.winner === 'D' ? 'd' : 'l';
    const rB = m.winner === 'B' ? 'w' : m.winner === 'D' ? 'd' : 'l';
    apply(unitsA, m.scoreA, m.scoreB, rA);
    apply(unitsB, m.scoreB, m.scoreA, rB);
    if (m.winner !== 'D') {
      const [W, L] = m.winner === 'A' ? [unitsA, unitsB] : [unitsB, unitsA];
      for (const w of W) for (const l of L) h2h.set(`${w.join('+')}>${l.join('+')}`, (h2h.get(`${w.join('+')}>${l.join('+')}`) ?? 0) + 1);
    }
  }
  const list = [...rows.values()];
  list.sort((x, y) => {
    for (const tb of s.tiebreak) {
      let d = 0;
      if (tb === 'points') d = y.pts - x.pts;
      else if (tb === 'gameDiff') d = y.gf - y.ga - (x.gf - x.ga);
      else if (tb === 'gamesWon') d = y.gf - x.gf;
      else if (tb === 'h2h') d = (h2h.get(`${y.key}>${x.key}`) ?? 0) - (h2h.get(`${x.key}>${y.key}`) ?? 0);
      if (d) return d;
    }
    return 0;
  });
  return list;
}

export function teamScore(t: Tournament) {
  let blue = 0;
  let white = 0;
  let bw = 0;
  let ww = 0;
  let dr = 0;
  const s = t.settings;
  for (const m of t.matches) {
    if (m.stage !== 'team' || m.status !== 'done') continue;
    if (m.winner === 'A') {
      blue += s.pointsWin;
      white += s.pointsLoss;
      bw++;
    } else if (m.winner === 'B') {
      white += s.pointsWin;
      blue += s.pointsLoss;
      ww++;
    } else {
      blue += s.pointsDraw;
      white += s.pointsDraw;
      dr++;
    }
  }
  return { blue, white, bw, ww, dr };
}

export const TIEBREAK_LABEL: Record<string, string> = {
  points: '승점',
  gameDiff: '게임 득실차',
  gamesWon: '총 획득 게임 수',
  h2h: '승자승(상대 전적)',
};
