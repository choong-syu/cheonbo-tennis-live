import { Redis } from '@upstash/redis';
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

/** 저장소: Vercel에 연결된 Upstash Redis. 로컬 개발 시에만 메모리 사용 */
interface KV {
  get<T>(k: string): Promise<T | null>;
  set(k: string, v: unknown): Promise<unknown>;
  /** revKey 값이 expected 일 때만 두 키를 함께 저장 (원자적) */
  cas(revKey: string, expected: number, newRev: number, key: string, value: unknown): Promise<boolean>;
}

const mem = new Map<string, unknown>();
const memKV: KV = {
  async get<T>(k: string) {
    return (mem.has(k) ? structuredClone(mem.get(k)) : null) as T | null;
  },
  async set(k: string, v: unknown) {
    mem.set(k, structuredClone(v));
    return 'OK';
  },
  async cas(revKey, expected, newRev, key, value) {
    if (Number(mem.get(revKey) ?? 0) !== expected) return false;
    mem.set(revKey, newRev);
    mem.set(key, structuredClone(value));
    return true;
  },
};

const CAS_LUA = `
local cur = redis.call('GET', KEYS[1])
if (cur or '0') ~= ARGV[1] then return 0 end
redis.call('SET', KEYS[1], ARGV[2])
redis.call('SET', KEYS[2], ARGV[3])
return 1`;

let cached: KV | null = null;
export function kv(): KV {
  if (cached) return cached;
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) {
    const r = new Redis({ url, token });
    cached = {
      get: (k) => r.get(k),
      set: (k, v) => r.set(k, v),
      cas: async (revKey, expected, newRev, key, value) =>
        (await r.eval(CAS_LUA, [revKey, key], [String(expected), String(newRev), JSON.stringify(value)])) === 1,
    };
  } else if (!process.env.VERCEL) {
    cached = memKV;
  } else {
    throw new DbMissing();
  }
  return cached;
}
export class DbMissing extends Error {
  constructor() {
    super('DB가 연결되지 않았습니다. Vercel Storage에서 Redis(Upstash)를 이 프로젝트에 연결하세요.');
  }
}

export const K = {
  state: 'cbt:state',
  rev: 'cbt:rev',
  grades: 'cbt:grades',
  auth: 'cbt:auth',
};

export type Role = 'super' | 'officer';
export interface Auth {
  secret: string;
  superHash?: string;
  officerHash?: string;
}

export async function getAuth(): Promise<Auth> {
  let a = await kv().get<Auth>(K.auth);
  if (!a) {
    a = { secret: randomBytes(32).toString('hex') };
    await kv().set(K.auth, a);
  }
  return a;
}

export function hashPin(pin: string) {
  const salt = randomBytes(16).toString('hex');
  const h = scryptSync(pin, salt, 32).toString('hex');
  return `${salt}:${h}`;
}
export function checkPin(pin: string, stored?: string) {
  if (!stored) return false;
  const [salt, h] = stored.split(':');
  const a = Buffer.from(h, 'hex');
  const b = scryptSync(pin, salt, 32);
  return a.length === b.length && timingSafeEqual(a, b);
}

const DAY = 86400000;
export function sign(secret: string, role: Role, days = 30) {
  const body = Buffer.from(JSON.stringify({ role, exp: Date.now() + days * DAY })).toString('base64url');
  const sig = createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export async function roleOf(req: Request): Promise<Role | null> {
  const h = req.headers.get('authorization') || '';
  const tok = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!tok.includes('.')) return null;
  const [body, sig] = tok.split('.');
  const { secret } = await getAuth();
  const good = createHmac('sha256', secret).update(body).digest('base64url');
  if (good.length !== sig.length || !timingSafeEqual(Buffer.from(good), Buffer.from(sig))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (p.exp < Date.now()) return null;
    return p.role === 'super' || p.role === 'officer' ? p.role : null;
  } catch {
    return null;
  }
}

export function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export function fail(e: unknown) {
  if (e instanceof DbMissing) return json({ error: e.message, code: 'NO_DB' }, 503);
  console.error(e);
  return json({ error: '서버 오류가 발생했습니다.' }, 500);
}
