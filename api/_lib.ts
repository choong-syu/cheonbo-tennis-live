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

export type Role = 'super' | 'officer' | 'captain_blue' | 'captain_white';
export const ROLES: Role[] = ['super', 'officer', 'captain_blue', 'captain_white'];
export const isAdmin = (r: Role | null): r is 'super' | 'officer' => r === 'super' || r === 'officer';
export interface Auth {
  secret: string;
  superHash?: string;
  officerHash?: string;
  captain_blueHash?: string;
  captain_whiteHash?: string;
  captainVersion?: number; // 바뀌면 기존 주장 로그인 무효
}
export const hashKey = (r: Role) => (r === 'super' ? 'superHash' : r === 'officer' ? 'officerHash' : `${r}Hash`) as keyof Auth;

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
export function sign(secret: string, role: Role, days = 30, cv = 0) {
  const body = Buffer.from(JSON.stringify({ role, exp: Date.now() + days * DAY, cv })).toString('base64url');
  const sig = createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export async function roleOf(req: Request): Promise<Role | null> {
  const h = req.headers.get('authorization') || '';
  const tok = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!tok.includes('.')) return null;
  const [body, sig] = tok.split('.');
  const a = await getAuth();
  const { secret } = a;
  const good = createHmac('sha256', secret).update(body).digest('base64url');
  if (good.length !== sig.length || !timingSafeEqual(Buffer.from(good), Buffer.from(sig))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (p.exp < Date.now()) return null;
    if ((p.role === 'captain_blue' || p.role === 'captain_white') && (p.cv ?? 0) !== (a.captainVersion ?? 0)) return null;
    return ROLES.includes(p.role) ? p.role : null;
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

export interface Stored {
  rev: number;
  updatedAt: number;
  data: Record<string, any>;
}

/** 원자적 저장: 다른 기기가 먼저 저장했다면 false */
export async function saveState(curRev: number, data: Record<string, any>, hadState: boolean): Promise<Stored | null> {
  if (hadState && (await kv().get<number>(K.rev)) === null) await kv().set(K.rev, curRev);
  const next: Stored = { rev: curRev + 1, updatedAt: Date.now(), data };
  return (await kv().cas(K.rev, curRev, next.rev, K.state, next)) ? next : null;
}

/**
 * 역할별로 볼 수 있는 데이터
 * 비밀 대진: 양 팀이 모두 제출해 공개되기 전에는 누구에게도(운영진 포함) 조 구성을 보내지 않음.
 * 제출 여부만 알 수 있도록 pairs 를 비운 표시만 남긴다. 주장은 자기 팀 대진만 볼 수 있다.
 */
export function viewFor(role: Role | null, data: Record<string, any>) {
  const d = structuredClone(data);
  const mySide = role === 'captain_blue' ? 'blue' : role === 'captain_white' ? 'white' : null;
  for (const t of d.tournaments ?? []) {
    const revealed = new Set((t.matches ?? []).filter((m: any) => m.stage === 'team').map((m: any) => m.round));
    t.lineups = (t.lineups ?? []).map((l: any) => (revealed.has(l.round) || (mySide && l.side === mySide) ? l : { ...l, pairs: [], hidden: true }));
  }
  return d;
}

/** 운영진 저장 시: 가려서 보냈던 비밀 대진은 서버 값으로 복원 (삭제는 그대로 반영) */
export function restoreHidden(incoming: Record<string, any>, current: Record<string, any> | undefined) {
  if (!current) return;
  for (const t of incoming.tournaments ?? []) {
    const ct = (current.tournaments ?? []).find((x: any) => x.id === t.id);
    t.lineups = (t.lineups ?? []).map((l: any) => {
      if (!l.hidden) return l;
      const real = ct?.lineups?.find((x: any) => x.round === l.round && x.side === l.side);
      return real ?? null;
    }).filter(Boolean);
  }
}

export const rid = () => randomBytes(6).toString('hex');
