import { K, fail, isAdmin, json, kv, rid, roleOf, saveState, type Stored } from './_lib.js';

/** 주장 전용 동작: 자기 팀 드래프트 지명, 자기 팀 비밀 대진 제출 */
export async function POST(req: Request) {
  try {
    const role = await roleOf(req);
    const body = (await req.json().catch(() => ({}))) as { action?: string; id?: string; expected?: number; round?: number; pairs?: string[][]; side?: 'blue' | 'white' };
    // 주장은 자기 팀만, 운영진은 주장 부재 시 지정한 팀을 대신 처리
    let side: 'blue' | 'white';
    if (role === 'captain_blue' || role === 'captain_white') side = role === 'captain_blue' ? 'blue' : 'white';
    else if (isAdmin(role) && (body.side === 'blue' || body.side === 'white')) side = body.side;
    else return json({ error: '주장 로그인이 필요합니다.' }, 401);

    for (let attempt = 0; attempt < 4; attempt++) {
      const cur = await kv().get<Stored>(K.state);
      if (!cur) return json({ error: '진행 중인 대회가 없습니다.' }, 400);
      const data = structuredClone(cur.data);
      const t = (data.tournaments ?? []).find((x: any) => x.id === data.currentId);
      if (!t || t.type !== 'chungbaek') return json({ error: '청백전이 아닙니다.' }, 400);

      if (body.action === 'pick') {
        const d = t.draft;
        if (!d || d.done) return json({ error: '드래프트가 진행 중이 아닙니다.' }, 409);
        if (d.order[d.pick] !== side) return json({ error: '지금은 상대 팀 지명 차례입니다.' }, 409);
        if (typeof body.expected === 'number' && body.expected !== d.pick) return json({ error: '지명 차례가 이미 바뀌었습니다.' }, 409);
        const taken = new Set([...t.teams.blue.memberIds, ...t.teams.white.memberIds, t.teams.blue.captainId, t.teams.white.captainId]);
        if (!body.id || taken.has(body.id) || !t.participantIds.includes(body.id)) return json({ error: '지명할 수 없는 선수입니다.' }, 409);
        t.teams[side].memberIds.push(body.id);
        d.pick++;
        const left = d.order.length - d.pick;
        if (left <= 0) {
          d.done = true;
          d.deadline = null;
        } else {
          const mins = left <= 2 ? t.settings.draftFinal : t.settings.draftNormal;
          d.deadline = Date.now() + mins * 60000;
        }
      } else if (body.action === 'lineup') {
        const r = Number(body.round);
        if (!(r >= 1 && r <= t.settings.rounds)) return json({ error: '잘못된 라운드' }, 400);
        if ((t.matches ?? []).some((m: any) => m.stage === 'team' && m.round === r)) return json({ error: '이미 공개된 라운드입니다.' }, 409);
        const team = new Set([t.teams[side].captainId, ...t.teams[side].memberIds].filter(Boolean));
        const pairs = Array.isArray(body.pairs) ? body.pairs : [];
        const flat = pairs.flat();
        const okShape = pairs.length >= 1 && pairs.length <= t.settings.courts && pairs.every((p) => Array.isArray(p) && p.length === 2);
        if (!okShape || flat.some((id) => !team.has(id)) || new Set(flat).size !== flat.length) return json({ error: '대진이 올바르지 않습니다.' }, 400);
        t.lineups = (t.lineups ?? []).filter((l: any) => !(l.round === r && l.side === side));
        t.lineups.push({ round: r, side, pairs, submittedAt: Date.now() });
        const other = t.lineups.find((l: any) => l.round === r && l.side !== side);
        if (other) {
          // 양 팀 모두 제출 → 동시 공개
          const bl = side === 'blue' ? pairs : other.pairs;
          const wl = side === 'white' ? pairs : other.pairs;
          const n = Math.min(bl.length, wl.length, t.settings.courts);
          for (let c = 0; c < n; c++)
            t.matches.push({ id: rid(), stage: 'team', round: r, court: c + 1, teamA: bl[c], teamB: wl[c], scoreA: 0, scoreB: 0, status: 'scheduled' });
        }
      } else return json({ error: 'unknown action' }, 400);

      const next = await saveState(cur.rev, data, true);
      if (next) return json({ ok: true, rev: next.rev });
    }
    return json({ error: '동시에 저장하는 기기가 많습니다. 다시 시도해 주세요.' }, 409);
  } catch (e) {
    return fail(e);
  }
}
