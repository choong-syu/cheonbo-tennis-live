import { K, fail, getAuth, isAdmin, json, kv, roleOf, saveState, type Stored } from './_lib.js';

/** 청팀 ↔ 백팀 맞바꾸기: 선수 구성은 그대로, 어느 쪽이 청/백인지만 뒤집음 (점수·대진·주장 PIN 포함) */
export function swapSides(t: any) {
  const b = t.teams.blue;
  const w = t.teams.white;
  t.teams.blue = { ...w, name: b.name };
  t.teams.white = { ...b, name: w.name };
  t.lineups = (t.lineups ?? []).map((l: any) => ({ ...l, side: l.side === 'blue' ? 'white' : 'blue' }));
  t.matches = (t.matches ?? []).map((m: any) =>
    m.stage === 'team'
      ? { ...m, teamA: m.teamB, teamB: m.teamA, scoreA: m.scoreB, scoreB: m.scoreA, winner: m.winner === 'A' ? 'B' : m.winner === 'B' ? 'A' : m.winner }
      : m,
  );
  if (t.draft) t.draft.order = t.draft.order.map((s: string) => (s === 'blue' ? 'white' : 'blue'));
}

export async function POST(req: Request) {
  try {
    const role = await roleOf(req);
    if (!isAdmin(role)) return json({ error: '운영진 로그인이 필요합니다.' }, 401);
    for (let attempt = 0; attempt < 4; attempt++) {
      const cur = await kv().get<Stored>(K.state);
      if (!cur) return json({ error: '진행 중인 대회가 없습니다.' }, 400);
      const data = structuredClone(cur.data);
      const t = (data.tournaments ?? []).find((x: any) => x.id === data.currentId);
      if (!t || t.type !== 'chungbaek') return json({ error: '청백전이 아닙니다.' }, 400);
      swapSides(t);
      const next = await saveState(cur.rev, data, true);
      if (next) {
        // 주장 PIN도 함께 맞바꿔, 각 주장이 계속 자기 팀을 맡도록
        const a = await getAuth();
        const bh = a.captain_blueHash;
        a.captain_blueHash = a.captain_whiteHash;
        a.captain_whiteHash = bh;
        if (!a.captain_blueHash) delete a.captain_blueHash;
        if (!a.captain_whiteHash) delete a.captain_whiteHash;
        a.captainVersion = (a.captainVersion ?? 0) + 1; // 주장 기기는 다시 로그인
        await kv().set(K.auth, a);
        return json({ ok: true, rev: next.rev });
      }
    }
    return json({ error: '다른 기기 저장과 겹쳤습니다. 다시 눌러 주세요.' }, 409);
  } catch (e) {
    return fail(e);
  }
}
