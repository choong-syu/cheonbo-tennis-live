import { K, fail, isAdmin, json, kv, restoreHidden, roleOf, saveState, viewFor, type Stored } from './_lib.js';

type Grades = Record<string, 'A' | 'B' | 'C'>;

export async function GET(req: Request) {
  try {
    const role = await roleOf(req);
    const s = await kv().get<Stored>(K.state);
    if (!s) return json({ rev: 0, data: null, role, grades: null });
    // 내부 실력 등급은 최고관리자에게만
    const grades = role === 'super' ? ((await kv().get<Grades>(K.grades)) ?? {}) : null;
    return json({ rev: s.rev, updatedAt: s.updatedAt, data: viewFor(role, s.data), role, grades });
  } catch (e) {
    return fail(e);
  }
}

export async function PUT(req: Request) {
  try {
    const role = await roleOf(req);
    if (!isAdmin(role)) return json({ error: role ? '주장은 지명·대진 제출만 할 수 있습니다.' : '관리자 로그인이 필요합니다.' }, role ? 403 : 401);
    const body = (await req.json()) as { data: Record<string, any>; grades?: Grades; baseRev?: number };
    if (!body?.data || !Array.isArray(body.data.members)) return json({ error: '잘못된 데이터' }, 400);

    const cur = await kv().get<Stored>(K.state);
    const prevPerms = cur?.data?.perms ?? {};
    const conflict = async () => {
      const latest = await kv().get<Stored>(K.state);
      const g = role === 'super' ? ((await kv().get<Grades>(K.grades)) ?? {}) : null;
      return json({ error: 'conflict', rev: latest?.rev ?? 0, updatedAt: latest?.updatedAt, data: latest ? viewFor(role, latest.data) : null, grades: g }, 409);
    };
    // 낙관적 동시성 제어: 다른 기기가 먼저 저장했다면 최신본을 돌려주고 다시 적용하게 함
    if (typeof body.baseRev === 'number' && cur && cur.rev !== body.baseRev) return conflict();
    if (role === 'officer' && prevPerms.officerRunsEvent === false) return json({ error: '대회 운영 권한이 없습니다.' }, 403);

    const data = structuredClone(body.data);
    // 등급은 상태 데이터에 절대 저장하지 않는다
    for (const m of data.members) delete m.grade;
    delete data.role;
    // 가려진 비밀 대진 복원
    restoreHidden(data, cur?.data);
    // 권한 설정은 최고관리자만 변경
    if (role !== 'super' && cur) data.perms = prevPerms;

    const next = await saveState(cur?.rev ?? 0, data, !!cur);
    if (!next) return conflict();

    if (body.grades && role === 'super') {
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
