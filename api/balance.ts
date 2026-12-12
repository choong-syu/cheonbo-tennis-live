import { K, fail, isAdmin, json, kv, roleOf, type Stored } from './_lib.js';
import { generateBracket, generateLeague, makeFixedPairs } from './_schedule.js';
import type { Tournament } from './_types.js';

type Grades = Record<string, 'A' | 'B' | 'C'>;

/**
 * 랜덤 배정 (내부적으로는 비공개 등급을 이용한 균형 배정)
 * 등급은 서버에서만 사용하고, 결과(배정)만 돌려준다.
 */
export async function POST(req: Request) {
  try {
    const role = await roleOf(req);
    if (!isAdmin(role)) return json({ error: '운영진 로그인이 필요합니다.' }, 401);
    const body = (await req.json().catch(() => ({}))) as { op?: string; ids?: string[]; captains?: (string | null)[]; n?: number; lists?: string[][]; units?: string[][]; tournament?: Tournament };
    const grades = (await kv().get<Grades>(K.grades)) ?? {};
    const g = (id: string) => (grades[id] === 'A' ? 3 : grades[id] === 'C' ? 1 : 2);
    const shuffle = <T,>(a: T[]) => {
      const r = [...a];
      for (let i = r.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [r[i], r[j]] = [r[j], r[i]];
      }
      return r;
    };

    if (body.op === 'teams') {
      // 청·백 균형 분배 (인원 수 맞추며 합계가 낮은 쪽에 배정)
      const [bc, wc] = body.captains ?? [];
      const rest = shuffle(body.ids ?? []).sort((a, b) => g(b) - g(a));
      const blue: string[] = [];
      const white: string[] = [];
      let sb = bc ? g(bc) : 0;
      let sw = wc ? g(wc) : 0;
      for (const id of rest) {
        const toBlue = blue.length < white.length || (blue.length === white.length && (sb < sw || (sb === sw && Math.random() < 0.5)));
        if (toBlue) {
          blue.push(id);
          sb += g(id);
        } else {
          white.push(id);
          sw += g(id);
        }
      }
      return json({ blue, white });
    }

    if (body.op === 'groups') {
      const n = Math.max(1, Math.min(8, Number(body.n) || 2));
      const ids = shuffle(body.ids ?? []).sort((a, b) => g(b) - g(a));
      const groups: string[][] = Array.from({ length: n }, () => []);
      ids.forEach((id, i) => {
        const r = Math.floor(i / n);
        groups[r % 2 === 0 ? i % n : n - 1 - (i % n)].push(id);
      });
      return json({ groups });
    }

    if (body.op === 'pairs') {
      return json({ pairs: (body.lists ?? []).flatMap((l) => makeFixedPairs(l, g)) });
    }

    if (body.op === 'league') {
      if (!body.tournament) return json({ error: '대회 정보 없음' }, 400);
      const t = structuredClone(body.tournament);
      const matches = generateLeague(t, g);
      return json({ matches, fixedPairs: t.fixedPairs });
    }

    if (body.op === 'bracket') {
      const units = body.units ?? [];
      const seeded = shuffle(units).sort((a, b) => b.reduce((s, id) => s + g(id), 0) - a.reduce((s, id) => s + g(id), 0));
      return json({ matches: generateBracket(seeded, Number(body.n) || 3, Number((body as any).startRound) || 1) });
    }

    return json({ error: 'unknown op' }, 400);
  } catch (e) {
    return fail(e);
  }
}
