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
    const body = (await req.json()) as { data: Record<string, any>; grades?: Grades };
    if (!body?.data || !Array.isArray(body.data.members)) return json({ error: '잘못된 데이터' }, 400);

    const cur = await kv().get<Stored>(K.state);
    const prevPerms = cur?.data?.perms ?? {};
    if (role === 'officer' && prevPerms.officerRunsEvent === false) return json({ error: '대회 운영 권한이 없습니다.' }, 403);

    const data = structuredClone(body.data);
    // 등급은 상태 데이터에 절대 저장하지 않는다
    for (const m of data.members) delete m.grade;
    delete data.role;
    // 권한 설정은 최고관리자만 변경
    if (role !== 'super' && cur) data.perms = prevPerms;

    const canEditGrades = role === 'super' || (role === 'officer' && prevPerms.officerEditsGrade);
    if (body.grades && canEditGrades) {
      const ids = new Set(data.members.map((m: any) => m.id));
      const clean: Grades = {};
      for (const [id, g] of Object.entries(body.grades)) if (ids.has(id) && ['A', 'B', 'C'].includes(g)) clean[id] = g;
      await kv().set(K.grades, clean);
    }

    const next: Stored = { rev: (cur?.rev ?? 0) + 1, updatedAt: Date.now(), data };
    await kv().set(K.state, next);
    return json({ rev: next.rev, updatedAt: next.updatedAt });
  } catch (e) {
    return fail(e);
  }
}
