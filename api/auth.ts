import { K, checkPin, fail, getAuth, hashPin, json, kv, roleOf, sign } from './_lib.js';

const valid = (pin: unknown): pin is string => typeof pin === 'string' && /^\d{4,12}$/.test(pin);

/** 무차별 대입 완화: 실패 시 지연 */
const slow = () => new Promise((r) => setTimeout(r, 700));

export async function GET() {
  try {
    const a = await getAuth();
    return json({ hasPin: !!a.superHash, hasOfficerPin: !!a.officerHash });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as { action?: string; pin?: string };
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
      if (checkPin(body.pin, a.superHash)) return json({ token: sign(a.secret, 'super'), role: 'super' });
      if (checkPin(body.pin, a.officerHash)) return json({ token: sign(a.secret, 'officer'), role: 'officer' });
      await slow();
      return json({ error: 'PIN이 올바르지 않습니다.' }, 401);
    }

    if (body.action === 'setOfficerPin' || body.action === 'changeSuperPin' || body.action === 'clearOfficerPin') {
      const role = await roleOf(req);
      if (role !== 'super') return json({ error: '최고관리자만 변경할 수 있습니다.' }, 403);
      if (body.action === 'clearOfficerPin') delete a.officerHash;
      else {
        if (!valid(body.pin)) return json({ error: 'PIN은 숫자 4~12자리로 정해 주세요.' }, 400);
        if (body.action === 'setOfficerPin') a.officerHash = hashPin(body.pin);
        else a.superHash = hashPin(body.pin);
      }
      await kv().set(K.auth, a);
      return json({ ok: true });
    }

    return json({ error: 'unknown action' }, 400);
  } catch (e) {
    return fail(e);
  }
}
