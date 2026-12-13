import { K, ROLES, checkPin, fail, getAuth, hashKey, hashPin, json, kv, roleOf, sign, type Role } from './_lib.js';

const valid = (pin: unknown): pin is string => typeof pin === 'string' && /^\d{4,12}$/.test(pin);

/** 무차별 대입 완화: 실패 시 지연 */
const slow = () => new Promise((r) => setTimeout(r, 700));

export async function GET() {
  try {
    const a = await getAuth();
    return json({
      hasPin: !!a.superHash,
      hasOfficerPin: !!a.officerHash,
      hasBluePin: !!a.captain_blueHash,
      hasWhitePin: !!a.captain_whiteHash,
    });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as { action?: string; pin?: string; slot?: Role };
    const a = await getAuth();

    if (body.action === 'setup') {
      if (a.superHash) return json({ error: '이미 관리자 PIN이 설정되어 있습니다.' }, 409);
      if (!valid(body.pin)) return json({ error: 'PIN은 숫자 4~12자리로 정해 주세요.' }, 400);
      a.superHash = hashPin(body.pin);
      await kv().set(K.auth, a);
      return json({ token: sign(a.secret, 'super'), role: 'super' });
    }

    if (body.action === 'login') {
      if (!valid(body.pin)) return json({ error: 'PIN을 확인해 주세요.' }, 400);
      for (const r of ROLES) {
        if (checkPin(body.pin, a[hashKey(r)] as string | undefined)) {
          // 주장 로그인은 대회 당일 정도면 충분 — 3일
          return json({ token: sign(a.secret, r, r.startsWith('captain') ? 3 : 30, r.startsWith('captain') ? (a.captainVersion ?? 0) : 0), role: r });
        }
      }
      await slow();
      return json({ error: 'PIN이 올바르지 않습니다.' }, 401);
    }

    // 하위 호환
    if (body.action === 'setOfficerPin') body.slot = 'officer';
    if (body.action === 'changeSuperPin') body.slot = 'super';
    if (body.action === 'clearOfficerPin') {
      body.action = 'clearPin';
      body.slot = 'officer';
    }

    if (body.action === 'setOfficerPin' || body.action === 'changeSuperPin' || body.action === 'setPin' || body.action === 'clearPin') {
      const role = await roleOf(req);
      if (role !== 'super') return json({ error: '최고관리자만 변경할 수 있습니다.' }, 403);
      const slot = body.slot;
      if (!slot || !ROLES.includes(slot)) return json({ error: '잘못된 대상' }, 400);
      if (body.action === 'clearPin') {
        if (slot === 'super') return json({ error: '최고관리자 PIN은 해제할 수 없습니다.' }, 400);
        delete a[hashKey(slot)];
      } else {
        if (!valid(body.pin)) return json({ error: 'PIN은 숫자 4~12자리로 정해 주세요.' }, 400);
        // 다른 역할과 같은 PIN 금지 (로그인 시 역할 구분 불가)
        for (const r of ROLES) if (r !== slot && checkPin(body.pin, a[hashKey(r)] as string | undefined)) return json({ error: '다른 역할에서 이미 쓰는 PIN입니다. 다른 숫자로 정해 주세요.' }, 409);
        (a as unknown as Record<string, string>)[hashKey(slot)] = hashPin(body.pin);
      }
      await kv().set(K.auth, a);
      return json({ ok: true });
    }

    return json({ error: 'unknown action' }, 400);
  } catch (e) {
    return fail(e);
  }
}
