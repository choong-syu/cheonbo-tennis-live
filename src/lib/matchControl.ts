import { useEffect, useState } from 'react';
import { useCurrent } from './store';
import { advance } from './schedule';
import { judge, judgeTimeout } from './standings';
import type { Match, Tournament } from './types';

export function useNow(ms = 1000) {
  const [n, setN] = useState(Date.now());
  useEffect(() => {
    const i = setInterval(() => setN(Date.now()), ms);
    return () => clearInterval(i);
  }, [ms]);
  return n;
}

/** 한 경기의 점수 조작과 시간 판정 (실시간 경기·태블릿 모드 공용) */
export function useMatchControl(t: Tournament, m: Match) {
  const { updateT } = useCurrent();
  const now = useNow();
  const s = t.settings;
  const limit = s.matchLimit * 60000;
  const elapsed = m.startedAt ? now - m.startedAt : 0;
  const remain = Math.max(0, limit - elapsed);
  const over = m.status === 'live' && remain === 0;
  const knockout = m.stage === 'knockout';
  const tiedForKO = knockout && m.status === 'live' && m.scoreA === s.drawAt && m.scoreB === s.drawAt;

  const mut = (fn: (x: Match, all: Match[]) => void) =>
    updateT((x) => {
      const mm = x.matches.find((y) => y.id === m.id);
      if (mm) fn(mm, x.matches);
    });

  const finish = (x: Match, all: Match[], w: 'A' | 'B' | 'D') => {
    x.status = 'done';
    x.winner = w;
    if (x.stage === 'knockout') advance(all, x);
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate?.(60);
  };

  const start = () =>
    mut((x) => {
      if (x.status !== 'scheduled') return;
      x.status = 'live';
      x.scoreA = s.startScore;
      x.scoreB = s.startScore;
      x.startedAt = Date.now();
      x.winner = undefined;
    });

  const add = (side: 'A' | 'B', d: number) =>
    mut((x, all) => {
      if (x.status !== 'live') return;
      if (side === 'A') x.scoreA = Math.max(0, Math.min(s.winGames, x.scoreA + d));
      else x.scoreB = Math.max(0, Math.min(s.winGames, x.scoreB + d));
      const r = judge(x.scoreA, x.scoreB, s);
      if (r && !(r === 'D' && x.stage === 'knockout')) finish(x, all, r);
    });

  const timeout = () =>
    mut((x, all) => {
      if (x.status !== 'live') return;
      const r = judgeTimeout(x.scoreA, x.scoreB);
      if (r === 'D' && x.stage === 'knockout') return;
      finish(x, all, r);
    });

  const pickWinner = (w: 'A' | 'B') =>
    mut((x, all) => {
      if (x.status === 'live') finish(x, all, w);
    });

  const reopen = () =>
    mut((x, all) => {
      if (x.stage === 'knockout' && x.nextId) {
        const nx = all.find((y) => y.id === x.nextId);
        if (nx && nx.status !== 'scheduled') {
          alert('다음 라운드 경기가 이미 시작되어 수정할 수 없습니다.');
          return;
        }
        if (nx) {
          if (x.nextSlot === 'A') nx.teamA = [];
          else nx.teamB = [];
        }
      }
      x.status = 'live';
      x.winner = undefined;
    });

  return { start, add, timeout, reopen, pickWinner, remain, over, knockout, tiedForKO, elapsed, limit, mut, finish };
}
