import { useState } from 'react';
import { useCurrent, useStore } from './store';
import type { Tournament } from './types';

/** 청팀 ↔ 백팀 맞바꾸기 (선수 구성은 그대로, 청/백 표시·점수·대진만 뒤집음) */
export function swapSides(t: Tournament) {
  const b = t.teams.blue;
  const w = t.teams.white;
  t.teams.blue = { ...w, name: b.name };
  t.teams.white = { ...b, name: w.name };
  t.lineups = t.lineups.map((l) => ({ ...l, side: l.side === 'blue' ? 'white' : 'blue' }));
  t.matches = t.matches.map((m) =>
    m.stage === 'team'
      ? { ...m, teamA: m.teamB, teamB: m.teamA, scoreA: m.scoreB, scoreB: m.scoreA, winner: m.winner === 'A' ? 'B' : m.winner === 'B' ? 'A' : m.winner }
      : m,
  );
  if (t.draft) t.draft.order = t.draft.order.map((s) => (s === 'blue' ? 'white' : 'blue'));
}

export function useSwapTeams() {
  const { call, online } = useStore();
  const { t, updateT } = useCurrent();
  const [busy, setBusy] = useState(false);
  const swap = async () => {
    if (!t || t.type !== 'chungbaek') return;
    const b = t.teams.blue.name;
    const w = t.teams.white.name;
    if (!confirm(`지금 '${b}'인 선수들을 '${w}'로, '${w}'인 선수들을 '${b}'로 바꿀까요?\n선수 구성·점수·대진은 그대로이고 팀 표시만 서로 바뀝니다.`)) return;
    if (online) {
      setBusy(true);
      const r = await call('/api/swap', {});
      setBusy(false);
      if (!r.ok) alert(r.data?.error ?? '바꾸지 못했습니다.');
      return;
    }
    updateT((x) => swapSides(x));
  };
  return { swap, busy };
}
