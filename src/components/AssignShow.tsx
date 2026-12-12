import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import TennisCanvas from './TennisCanvas';
import { useMemberMap } from '../lib/store';

export interface ShowTeam {
  name: string;
  tone: 'blue' | 'white' | 'g0' | 'g1' | 'g2' | 'g3';
  captainId?: string | null;
  ids: string[]; // 이 팀에 배정될 선수 (순서 무관)
}

interface Props {
  title: string;
  teams: ShowTeam[];
  onDone: () => void; // 마지막 '확인' 또는 건너뛰기 후 확인 시 호출 (여기서 실제 저장)
}

type Step = { id: string; team: number };

const shuffle = <T,>(a: T[]) => {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * 랜덤 배정 쇼: 가운데 추첨기에서 이름이 돌다가 한 명씩 뽑혀 팀 자리로 날아간다.
 * 배정 결과는 미리 정해져 있고(서버 계산), 공개 순서만 무작위로 연출한다.
 */
export default function AssignShow({ title, teams, onDone }: Props) {
  const get = useMemberMap();
  const name = (id: string) => get(id)?.name ?? '?';

  // 공개 순서: 팀별 인원 비율을 유지하며 섞기 (한 팀만 몰아서 나오지 않도록)
  const steps = useMemo<Step[]>(() => {
    const queues = teams.map((t, i) => shuffle(t.ids).map((id) => ({ id, team: i })));
    const out: Step[] = [];
    while (queues.some((q) => q.length)) {
      const order = shuffle(queues.map((_, i) => i).filter((i) => queues[i].length));
      for (const i of order) out.push(queues[i].shift()!);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [pool, setPool] = useState<string[]>(() => shuffle(steps.map((s) => s.id)));
  const [placed, setPlaced] = useState<string[][]>(() => teams.map(() => []));
  const [hi, setHi] = useState<string | null>(null);
  const [current, setCurrent] = useState<Step | null>(null);
  const [phase, setPhase] = useState<'ready' | 'run' | 'done'>('ready');
  const [fast, setFast] = useState(false);
  const [bursts, setBursts] = useState<{ key: number; x: number; y: number; tone: string }[]>([]);
  const fastRef = useRef(false);
  fastRef.current = fast;
  const skipRef = useRef(false);
  const chipRefs = useRef(new Map<string, HTMLElement>());
  const slotRefs = useRef(new Map<string, HTMLElement>());
  const layer = useRef<HTMLDivElement>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    document.body.classList.add('show-open');
    return () => {
      alive.current = false;
      document.body.classList.remove('show-open');
    };
  }, []);

  const finish = () => {
    setPool([]);
    setPlaced(teams.map((t, i) => steps.filter((s) => s.team === i).map((s) => s.id)));
    setHi(null);
    setCurrent(null);
    setPhase('done');
    for (let i = 0; i < 8; i++) setTimeout(() => window.dispatchEvent(new Event('tennis:serve')), i * 160);
  };

  const run = async () => {
    setPhase('run');
    await sleep(500);
    let remaining = [...pool];
    const counts = teams.map(() => 0);
    for (let k = 0; k < steps.length; k++) {
      if (!alive.current) return;
      if (skipRef.current) return finish();
      const step = steps[k];
      const f = fastRef.current;
      // 1) 룰렛: 남은 이름 사이를 빠르게 돌다 점점 느려지며 멈춤
      const spins = f ? 6 : 14 + Math.floor(Math.random() * 6);
      for (let i = 0; i < spins; i++) {
        if (skipRef.current) return finish();
        const last = i === spins - 1;
        setHi(last ? step.id : remaining[Math.floor(Math.random() * remaining.length)]);
        await sleep((f ? 28 : 45) + (i / spins) ** 3 * (f ? 120 : 320));
      }
      setHi(step.id);
      setCurrent(step);
      await sleep(f ? 120 : 420);
      // 2) 비행: 뽑힌 칩이 팀 자리로 날아감
      const from = chipRefs.current.get(step.id)?.getBoundingClientRect();
      const slotKey = `${step.team}-${counts[step.team]}`;
      const to = slotRefs.current.get(slotKey)?.getBoundingClientRect();
      remaining = remaining.filter((x) => x !== step.id);
      setPool(remaining);
      if (from && to && layer.current) {
        const el = document.createElement('div');
        el.className = 'show-flyer tone-' + teams[step.team].tone;
        el.innerHTML = `<i class="fly-ball"></i><span>${escapeHtml(name(step.id))}</span>`;
        el.style.left = from.left + 'px';
        el.style.top = from.top + 'px';
        el.style.width = from.width + 'px';
        layer.current.appendChild(el);
        const dx = to.left + to.width / 2 - (from.left + from.width / 2);
        const dy = to.top + to.height / 2 - (from.top + from.height / 2);
        const lift = -Math.min(160, Math.abs(dx) * 0.35 + 60);
        const dur = f ? 420 : 820;
        const anim = el.animate(
          [
            { transform: 'translate(0,0) scale(1.25) rotate(0deg)', offset: 0 },
            { transform: `translate(${dx * 0.5}px, ${dy * 0.5 + lift}px) scale(1.45) rotate(${dx > 0 ? 8 : -8}deg)`, offset: 0.45 },
            { transform: `translate(${dx}px, ${dy}px) scale(1) rotate(0deg)`, offset: 1 },
          ],
          { duration: dur, easing: 'cubic-bezier(.45,.05,.3,1)', fill: 'forwards' },
        );
        await anim.finished.catch(() => {});
        el.remove();
        setBursts((b) => [...b.slice(-6), { key: Date.now() + Math.random(), x: to.left + to.width / 2, y: to.top + to.height / 2, tone: teams[step.team].tone }]);
      }
      counts[step.team]++;
      setPlaced((p) => p.map((arr, i) => (i === step.team ? [...arr, step.id] : arr)));
      setCurrent(null);
      setHi(null);
      navigator.vibrate?.(20);
      await sleep(f ? 120 : 380);
    }
    if (alive.current) finish();
  };

  // 가운데 추첨기: 이름 칩을 원형으로 배치
  const ring = useRef<HTMLDivElement>(null);
  const [radius, setRadius] = useState(150);
  useLayoutEffect(() => {
    const el = ring.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setRadius(Math.max(70, Math.min(el.clientWidth, el.clientHeight) / 2 - 36)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const total = steps.length;
  const done = placed.reduce((s, a) => s + a.length, 0);
  const many = teams.length > 2;

  return createPortal(
    <div className={'show' + (many ? ' many' : '') + (phase === 'done' ? ' finished' : '')}>
      <TennisCanvas className="show-canvas" initial={0} max={24} />
      <div className="show-head">
        <span className="show-kicker">🎾 천보회 TENNIS LIVE</span>
        <h2>{title}</h2>
        <div className="show-progress">
          <i style={{ width: (done / Math.max(1, total)) * 100 + '%' }} />
        </div>
        <span className="show-count">
          {done} / {total}
        </span>
      </div>

      <div className="show-stage">
        {teams.map((t, ti) => (
          <TeamBox
            key={ti}
            team={t}
            ti={ti}
            placed={placed[ti]}
            name={name}
            slotRefs={slotRefs.current}
            active={current?.team === ti}
            order={many ? ti : ti === 0 ? 0 : 2}
          />
        ))}
        <div className="show-drum" style={{ order: many ? -1 : 1 }}>
          <div className="drum-ring" ref={ring}>
            <div className={'drum-orbit' + (phase === 'run' ? ' on' : '')} />
            <div className="drum-orbit o2" />
            <div className={'drum-spin' + (phase === 'run' ? ' on' : '')}>
              {pool.map((id, i) => {
                // 인원이 많으면 바깥·안쪽 두 줄로 엇갈려 배치
                const two = pool.length > 10;
                const outer = !two || i % 2 === 0;
                const n = two ? Math.ceil(pool.length / 2) : pool.length;
                const k = two ? Math.floor(i / 2) : i;
                const a = ((k + (outer ? 0 : 0.5)) / Math.max(1, n)) * Math.PI * 2;
                const rr = outer ? radius : radius * 0.66;
                return (
                  <span
                    key={id}
                    ref={(el) => {
                      if (el) chipRefs.current.set(id, el);
                      else chipRefs.current.delete(id);
                    }}
                    className={'drum-chip' + (pool.length > 14 ? ' sm' : '') + (hi === id ? ' hi' : '') + (current?.id === id ? ' picked' : '')}
                    style={{ left: `calc(50% + ${Math.cos(a - Math.PI / 2) * rr}px)`, top: `calc(50% + ${Math.sin(a - Math.PI / 2) * rr}px)`, animationDelay: `${(i % 7) * -0.4}s` }}
                  >
                    {name(id)}
                  </span>
                );
              })}
            </div>
            <div className="drum-core">
              {phase === 'ready' && (
                <button className="btn primary show-start" onClick={run}>
                  ▶ 추첨 시작
                </button>
              )}
              {phase === 'run' && (
                <div className="core-now">
                  <span className="core-ball" />
                  <b>{hi ? name(hi) : '…'}</b>
                  {current && <em className={'core-team tone-' + teams[current.team].tone}>→ {teams[current.team].name}</em>}
                </div>
              )}
              {phase === 'done' && (
                <div className="core-done">
                  <b>팀 완성!</b>
                  <span>🎉</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="show-actions">
        {phase === 'run' && (
          <>
            <button className={'btn small ghost' + (fast ? ' on' : '')} onClick={() => setFast((v) => !v)}>
              {fast ? '🐢 보통 속도' : '⏩ 빠르게'}
            </button>
            <button className="btn small ghost" onClick={() => (skipRef.current = true)}>
              ⏭ 결과 바로 보기
            </button>
          </>
        )}
        {phase === 'ready' && (
          <button className="btn small ghost" onClick={finish}>
            ⏭ 애니메이션 없이 결과 보기
          </button>
        )}
        {phase === 'done' && (
          <button className="btn primary" onClick={onDone}>
            ✓ 이대로 확정
          </button>
        )}
      </div>

      <div className="show-layer" ref={layer} />
      {bursts.map((b) => (
        <span key={b.key} className={'show-burst tone-' + b.tone} style={{ left: b.x, top: b.y }}>
          {Array.from({ length: 10 }, (_, i) => (
            <i key={i} style={{ '--a': `${i * 36}deg` } as React.CSSProperties} />
          ))}
        </span>
      ))}
    </div>,
    document.body,
  );
}

function TeamBox({
  team,
  ti,
  placed,
  name,
  slotRefs,
  active,
  order,
}: {
  team: ShowTeam;
  ti: number;
  placed: string[];
  name: (id: string) => string;
  slotRefs: Map<string, HTMLElement>;
  active: boolean;
  order: number;
}) {
  return (
    <div className={'show-team tone-' + team.tone + (active ? ' active' : '')} style={{ order }}>
      <div className="st-head">
        <b>{team.name}</b>
        <span key={placed.length} className="st-count bump">
          {placed.length + (team.captainId ? 1 : 0)}명
        </span>
      </div>
      {team.captainId && (
        <div className="st-captain">
          <span className="c-tag">주장</span>
          <span className="st-name">{name(team.captainId)}</span>
        </div>
      )}
      <div className="st-slots">
        {team.ids.map((_, i) => {
          const id = placed[i];
          return (
            <span
              key={i}
              ref={(el) => {
                if (el) slotRefs.set(`${ti}-${i}`, el);
              }}
              className={'st-slot' + (id ? ' filled' : '')}
            >
              {id ? <span className="st-name">{name(id)}</span> : <span className="st-q">?</span>}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
