import { K, fail, json, kv, roleOf } from './_lib.js';

interface Stored {
  rev: number;
  updatedAt: number;
  data: Record<string, any>;
}

type Grades = Record<string, 'A' | 'B' | 'C'>;

/** 일반 회원에게는 공개 전 비밀 대진을 숨긴다 */
function publicView(data: Record<string, any>) {
  const d = structuredClone(data);
  for (const t of d.tournaments ?? []) {
    const revealed = new Set((t.matches ?? []).filter((m: any) => m.stage === 'team').map((m: any) => m.round));
    t.lineups = (t.lineups ?? []).filter((l: any) => revealed.has(l.round));
  }
  return d;
}

export async function GET(req: Request) {
  try {
    const role = await roleOf(req);
    const s = await kv().get<Stored>(K.state);
    if (!s) return json({ rev: 0, data: null, role, grades: null });
    const perms = s.data.perms ?? {};
    const seeGrades = role === 'super' || (role === 'officer' && perms.officerSeesGrade);
    const grades = seeGrades ? ((await kv().get<Grades>(K.grades)) ?? {}) : null;
    return json({ rev: s.rev, updatedAt: s.updatedAt, data: role ? s.data : publicView(s.data), role, grades });
  } catch (e) {
    return fail(e);
  }
}

export async function PUT(req: Request) {
  try {
    const role = await roleOf(req);
    if (!role) return json({ error: '관리자 로그인이 필요합니다.' }, 401);
    const body = (await req.json()) as { data: Record<string, any>; grades?: Grades; baseRev?: number };
    if (!body?.data || !Array.isArray(body.data.members)) return json({ error: '잘못된 데이터' }, 400);

    const cur = await kv().get<Stored>(K.state);
    const prevPerms = cur?.data?.perms ?? {};
    // 낙관적 동시성 제어: 다른 기기가 먼저 저장했다면 최신본을 돌려주고 다시 적용하게 함
    if (typeof body.baseRev === 'number' && cur && cur.rev !== body.baseRev) {
      const seeGrades = role === 'super' || (role === 'officer' && prevPerms.officerSeesGrade);
      const grades = seeGrades ? ((await kv().get<Grades>(K.grades)) ?? {}) : null;
      return json({ error: 'conflict', rev: cur.rev, updatedAt: cur.updatedAt, data: cur.data, grades }, 409);
    }
    if (role === 'officer' && prevPerms.officerRunsEvent === false) return json({ error: '대회 운영 권한이 없습니다.' }, 403);

    const data = structuredClone(body.data);
    // 등급은 상태 데이터에 절대 저장하지 않는다
    for (const m of data.members) delete m.grade;
    delete data.role;
    // 권한 설정은 최고관리자만 변경
    if (role !== 'super' && cur) data.perms = prevPerms;

    const curRev = cur?.rev ?? 0;
    // 기존 데이터의 rev 키 보정 (최초 1회)
    if (cur && (await kv().get<number>(K.rev)) === null) await kv().set(K.rev, curRev);
    const next: Stored = { rev: curRev + 1, updatedAt: Date.now(), data };
    const saved = await kv().cas(K.rev, curRev, next.rev, K.state, next);
    if (!saved) {
      const latest = await kv().get<Stored>(K.state);
      const seeGrades = role === 'super' || (role === 'officer' && prevPerms.officerSeesGrade);
      const g = seeGrades ? ((await kv().get<Grades>(K.grades)) ?? {}) : null;
      return json({ error: 'conflict', rev: latest?.rev ?? 0, updatedAt: latest?.updatedAt, data: latest?.data ?? null, grades: g }, 409);
    }
    const canEditGrades = role === 'super' || (role === 'officer' && prevPerms.officerEditsGrade);
    if (body.grades && canEditGrades) {
      const ids = new Set(data.members.map((m: any) => m.id));
      const clean: Grades = {};
      for (const [id, g] of Object.entries(body.grades)) if (ids.has(id) && ['A', 'B', 'C'].includes(g)) clean[id] = g;
      await kv().set(K.grades, clean);
    }

    return json({ rev: next.rev, updatedAt: next.updatedAt });
  } catch (e) {
    return fail(e);
  }
}
