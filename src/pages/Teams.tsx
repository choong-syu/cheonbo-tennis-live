import { useEffect, useState } from 'react';
import { canRun, canSeeGrade, gradeValue, groupLabel, isCaptainRole, useCurrent, useStore } from '../lib/store';
import { Empty, PageTitle, Player, Section } from '../components/ui';
import { DropZone, Draggable, type DragItem } from '../lib/dnd';
import AssignShow from '../components/AssignShow';
import { useSwapTeams } from '../lib/swap';

/** 애니메이션 체크 상태 (기기별 기억) */
function useAnimPref() {
  const [on, setOn] = useState(() => {
    try {
      return localStorage.getItem('cbt:anim') !== '0';
    } catch {
      return true;
    }
  });
  const set = (v: boolean) => {
    setOn(v);
    try {
      localStorage.setItem('cbt:anim', v ? '1' : '0');
    } catch {
      /* ignore */
    }
  };
  return [on, set] as const;
}

function AnimCheck({ on, set }: { on: boolean; set: (v: boolean) => void }) {
  return (
    <label className="anim-check" title="배정 과정을 추첨 애니메이션으로 보여줍니다">
      <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} />
      애니메이션
    </label>
  );
}
import { makeFixedPairs } from '../lib/schedule';
import type { Tournament } from '../lib/types';

export default function Teams() {
  const { t } = useCurrent();
  if (!t) return <Empty title="개설된 월례회가 없습니다" action={<a className="btn primary" href="#/create">대회 개설</a>} />;
  const isGroup = t.type === 'group' || t.type === 'league_tournament';
  const needsPairs = t.type === 'fixed_doubles' || (t.type === 'tournament' && t.knockoutUnit === 'doubles') || (isGroup && t.groupFormat === 'fixed');
  return (
    <>
      <PageTitle kicker="팀·조 편성" title={t.type === 'chungbaek' ? '청백 선수 배정' : isGroup ? '조 편성' : '참가자 편성'}>
        {t.type === 'chungbaek'
          ? '주장이 번갈아 선수를 지명합니다. 지명 시간이 지나면 자동 배정됩니다.'
          : '랜덤 편성 버튼으로 조와 짝을 자동으로 나눌 수 있고, 끌어서 직접 바꿀 수도 있습니다.'}
      </PageTitle>
      {t.type === 'chungbaek' && <ChungBaek t={t} />}
      {isGroup && <Groups t={t} />}
      {needsPairs && <Pairs t={t} />}
      {t.type === 'indiv_doubles' && (
        <Section title="파트너 순환 복식" sub="고정 조 없이 매 라운드 파트너가 바뀝니다. 대진표에서 자동 생성하세요.">
          <div className="chips">
            {t.participantIds.map((id) => (
              <Player key={id} id={id} />
            ))}
          </div>
          <a className="btn primary mt" href="#/bracket">
            대진표 자동 생성 →
          </a>
        </Section>
      )}
    </>
  );
}

function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const i = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(i);
  }, [ms]);
  return now;
}

/** 드래프트 지명 (여러 기기에서 동시에 눌러도 같은 차례가 두 번 처리되지 않도록 차례 번호 확인) */
function applyPick(x: Tournament, id: string, expected?: number) {
  const d = x.draft;
  if (!d || d.done) return;
  if (expected !== undefined && d.pick !== expected) return;
  const taken = new Set([...x.teams.blue.memberIds, ...x.teams.white.memberIds, x.teams.blue.captainId, x.teams.white.captainId]);
  if (taken.has(id) || !x.participantIds.includes(id)) return;
  const side = d.order[d.pick];
  x.teams[side].memberIds.push(id);
  d.pick++;
  const left = d.order.length - d.pick;
  if (left <= 0) {
    d.done = true;
    d.deadline = null;
  } else {
    const mins = left <= 2 ? x.settings.draftFinal : x.settings.draftNormal;
    d.deadline = Date.now() + mins * 60000;
  }
}

/** 지명 시간 초과 시 자동 배정 — 운영진 기기에서 어느 화면에 있든 동작 */
export function DraftAutoPick() {
  const { db } = useStore();
  const { t, updateT } = useCurrent();
  const now = useNow();
  const admin = canRun(db);
  const draft = t?.type === 'chungbaek' ? t.draft : null;
  useEffect(() => {
    if (!t || !admin || !draft || draft.done || !draft.deadline || now <= draft.deadline + 1500) return;
    const taken = new Set([...t.teams.blue.memberIds, ...t.teams.white.memberIds, t.teams.blue.captainId, t.teams.white.captainId]);
    const pool = t.participantIds.filter((id) => !taken.has(id));
    if (!pool.length) return;
    const id = pool[Math.floor(Math.random() * pool.length)];
    updateT((x) => applyPick(x, id, draft.pick));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now]);
  return null;
}

function ChungBaek({ t }: { t: Tournament }) {
  const { db, auth, call, online } = useStore();
  const { updateT } = useCurrent();
  const now = useNow();
  const admin = canRun(db);
  const asCaptain = isCaptainRole(auth.role);
  const caps = [t.teams.blue.captainId, t.teams.white.captainId];
  const assigned = new Set([...t.teams.blue.memberIds, ...t.teams.white.memberIds, ...caps.filter(Boolean)] as string[]);
  const pool = t.participantIds.filter((id) => !assigned.has(id));
  const draft = t.draft;
  const turn = draft && !draft.done ? draft.order[draft.pick] : null;
  const canPick = (side: 'blue' | 'white') => admin || db.role === `captain_${side}`;
  const remain = draft?.deadline ? Math.max(0, draft.deadline - now) : 0;
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [anim, setAnim] = useAnimPref();
  const [show, setShow] = useState<{ blue: string[]; white: string[] } | null>(null);
  const { swap, busy: swapping } = useSwapTeams();

  const pick = async (id: string) => {
    if (asCaptain) {
      // 주장 기기: 서버에서 차례·선수 확인 후 지명
      setBusy(true);
      const r = await call('/api/captain', { action: 'pick', id, expected: draft?.pick });
      setBusy(false);
      setMsg(r.ok ? '' : r.data?.error ?? '지명하지 못했습니다.');
      return;
    }
    updateT((x) => applyPick(x, id, draft?.pick));
  };

  const startDraft = () => {
    if (!t.teams.blue.captainId || !t.teams.white.captainId) {
      alert('대회 개설 메뉴에서 양 팀 주장을 먼저 지정하세요.');
      return;
    }
    updateT((x) => {
      x.teams.blue.memberIds = [];
      x.teams.white.memberIds = [];
      const capSet = new Set([x.teams.blue.captainId, x.teams.white.captainId]);
      const n = x.participantIds.filter((id) => !capSet.has(id)).length;
      // 교대 지명 (청 먼저)
      const order = Array.from({ length: n }, (_, i) => (i % 2 === 0 ? 'blue' : 'white') as 'blue' | 'white');
      x.draft = { order, pick: 0, deadline: Date.now() + x.settings.draftNormal * 60000, done: n === 0 };
      x.matches = x.matches.filter((m) => m.stage !== 'team');
      x.lineups = [];
    });
  };

  const randomPickNow = () => {
    if (!draft || draft.done || !pool.length) return;
    pick(pool[Math.floor(Math.random() * pool.length)]);
  };

  /** 🎲 랜덤 배정 — 서버가 비공개 정보를 이용해 고르게 나눔 (기기에는 결과만 전달) */
  const randomAssign = async () => {
    if ((assignedCount || turn) && !confirm('현재 배정을 지우고 청·백팀을 랜덤으로 다시 나눌까요? (주장 지정은 유지)')) return;
    const capSet = new Set([t.teams.blue.captainId, t.teams.white.captainId]);
    const ids = t.participantIds.filter((id) => !capSet.has(id));
    let blue: string[] | null = null;
    let white: string[] | null = null;
    if (online) {
      setBusy(true);
      const r = await call<{ blue: string[]; white: string[] }>('/api/balance', { op: 'teams', ids, captains: [t.teams.blue.captainId, t.teams.white.captainId] }, false);
      setBusy(false);
      if (!r.ok) return setMsg(r.data?.error ?? '배정하지 못했습니다.');
      ({ blue, white } = r.data);
    } else {
      const g = (id: string) => gradeValue(db.members.find((m) => m.id === id)?.grade);
      const rest = [...ids].sort((a, b) => g(b) - g(a) || Math.random() - 0.5);
      blue = [];
      white = [];
      let sb = 0;
      let sw = 0;
      for (const id of rest) {
        if (blue.length < white.length || (blue.length === white.length && sb <= sw)) {
          blue.push(id);
          sb += g(id);
        } else {
          white.push(id);
          sw += g(id);
        }
      }
    }
    setMsg('');
    if (anim) setShow({ blue: blue!, white: white! });
    else applyTeams(blue!, white!);
  };
  const applyTeams = (blue: string[], white: string[]) =>
    updateT((x) => {
      x.teams.blue.memberIds = blue;
      x.teams.white.memberIds = white;
      x.draft = { order: [], pick: 0, deadline: null, done: true };
      x.lineups = [];
      x.matches = x.matches.filter((m) => m.stage !== 'team');
    });

  const hasTeamResults = t.matches.some((m) => m.stage === 'team' && m.status !== 'scheduled');
  const assignedCount = t.teams.blue.memberIds.length + t.teams.white.memberIds.length;
  const clearAll = () => {
    const warn = hasTeamResults
      ? '청백 선수 배정을 모두 취소할까요?\n이미 입력된 청백전 경기 결과와 제출된 대진도 함께 삭제됩니다. (주장 지정은 유지)'
      : '청백 선수 배정을 모두 취소할까요?\n드래프트와 제출된 대진도 초기화됩니다. (주장 지정은 유지)';
    if (!confirm(warn)) return;
    updateT((x) => {
      x.teams.blue.memberIds = [];
      x.teams.white.memberIds = [];
      x.draft = null;
      x.lineups = [];
      x.matches = x.matches.filter((m) => m.stage !== 'team');
    });
  };

  type Spot = 'pool' | 'blue' | 'white';
  const canDropCB = (it: DragItem, target: Spot) => {
    if (it.type !== 'cb' || it.from === target) return false;
    if (turn) return it.from === 'pool' && target === turn && canPick(turn);
    return admin;
  };
  const dropCB = (it: DragItem, target: Spot) => {
    if (turn) return pick(it.id);
    updateT((x) => {
      x.teams.blue.memberIds = x.teams.blue.memberIds.filter((m) => m !== it.id);
      x.teams.white.memberIds = x.teams.white.memberIds.filter((m) => m !== it.id);
      if (target !== 'pool') x.teams[target].memberIds.push(it.id);
    });
  };

  const unassign = (side: 'blue' | 'white', id: string) => {
    if (!admin) return;
    updateT((x) => void (x.teams[side].memberIds = x.teams[side].memberIds.filter((m) => m !== id)));
  };
  const manualAdd = (side: 'blue' | 'white', id: string) => updateT((x) => void x.teams[side].memberIds.push(id));

  const mm = String(Math.floor(remain / 60000)).padStart(1, '0');
  const ss = String(Math.floor((remain % 60000) / 1000)).padStart(2, '0');
  const lastPicks = draft && draft.order.length - draft.pick <= 2;

  return (
    <>
      {show && (
        <AssignShow
          title={`${t.teams.blue.name} vs ${t.teams.white.name} 랜덤 배정`}
          teams={[
            { name: t.teams.blue.name, tone: 'blue', captainId: t.teams.blue.captainId, ids: show.blue },
            { name: t.teams.white.name, tone: 'white', captainId: t.teams.white.captainId, ids: show.white },
          ]}
          onDone={() => {
            applyTeams(show.blue, show.white);
            setShow(null);
          }}
        />
      )}
      <Section
        title="드래프트"
        sub={`일반 지명 ${t.settings.draftNormal}분 · 최종 지명 ${t.settings.draftFinal}분`}
        right={
          admin && (
            <div className="inline">
              <button className="btn small primary" onClick={startDraft}>
                {draft ? '드래프트 다시 시작' : '드래프트 시작'}
              </button>
              <span className="inline nogap">
                <button className="btn small ghost" onClick={randomAssign} disabled={busy}>
                  🎲 랜덤 배정
                </button>
                <AnimCheck on={anim} set={setAnim} />
              </span>
              <button className="btn small danger" onClick={clearAll} disabled={!assignedCount && !draft}>
                ↺ 배정 전체 취소
              </button>
            </div>
          )
        }
      >
        {turn ? (
          <div className={'draft-turn ' + turn}>
            <div className="turn-ball" />
            <div>
              <span className="kicker-sm">
                {draft!.pick + 1} / {draft!.order.length} 지명 {lastPicks && '· 최종 배정'}
              </span>
              <b>{t.teams[turn].name} 주장 지명 차례</b>
            </div>
            <div className={'countdown' + (remain < 30000 ? ' warn' : '')}>
              {mm}:{ss}
            </div>
            {canPick(turn) && pool.length > 0 && (
              <button className="btn small ball turn-random" onClick={randomPickNow} disabled={busy}>
                🎲 이번 차례 랜덤 지명
              </button>
            )}
          </div>
        ) : draft?.done ? (
          <div className="draft-turn done">✅ 선수 배정이 완료되었습니다. 대진표에서 라운드별 비밀 대진을 제출하세요.</div>
        ) : (
          <p className="muted">드래프트를 시작하면 청팀부터 교대로 선수를 지명합니다.</p>
        )}

        {msg && <div className="warn-box">{msg}</div>}
        {asCaptain && turn && !canPick(turn) && <p className="muted small">상대 팀 주장이 지명 중입니다. 내 차례가 되면 선수를 눌러 지명하세요.</p>}
        <DropZone id="cb-pool" className="pool drop-area" accept={(it) => canDropCB(it, 'pool')} onDrop={(it) => dropCB(it, 'pool')}>
          <span className="kicker-sm">미배정 선수 {pool.length}명 {(admin || (turn && canPick(turn))) && <em className="dnd-hint">· 끌어서 팀으로 옮기기 (휴대폰은 길게 누른 뒤)</em>}</span>
          <div className="chips">
            {pool.map((id) => (
              <span key={id} className="pool-item">
                <Draggable item={{ type: 'cb', id, from: 'pool' }} enabled={admin || (!!turn && canPick(turn))}>
                  <Player id={id} onClick={turn && canPick(turn) ? () => pick(id) : undefined} />
                </Draggable>
                {!turn && admin && (
                  <span className="mini-actions">
                    <button onClick={() => manualAdd('blue', id)}>청</button>
                    <button onClick={() => manualAdd('white', id)}>백</button>
                  </span>
                )}
              </span>
            ))}
            {!pool.length && <span className="muted small">모든 선수가 배정되었습니다.</span>}
          </div>
        </DropZone>
      </Section>

      {admin && (
        <div className="swap-bar">
          <button className="btn small primary" onClick={swap} disabled={swapping}>
            ⇄ {t.teams.blue.name} · {t.teams.white.name} 바꾸기
          </button>
          <span className="muted small">선수 구성은 그대로 두고 청/백 표시만 맞바꿉니다 (점수·대진·주장 PIN 포함).</span>
          <span className="rename">
            <input aria-label="청팀 이름" value={t.teams.blue.name} onChange={(e) => updateT((x) => void (x.teams.blue.name = e.target.value))} />
            <input aria-label="백팀 이름" value={t.teams.white.name} onChange={(e) => updateT((x) => void (x.teams.white.name = e.target.value))} />
          </span>
        </div>
      )}
      <div className="vs-board">
        {(['blue', 'white'] as const).map((side) => (
          <DropZone key={side} id={'cb-' + side} className={'team-col drop-area ' + side + (turn === side ? ' turn' : '')} accept={(it) => canDropCB(it, side)} onDrop={(it) => dropCB(it, side)}>
            <div className="team-col-head">
              <b>{t.teams[side].name}</b>
              <span>{t.teams[side].memberIds.length + (t.teams[side].captainId ? 1 : 0)}명</span>
            </div>
            {t.teams[side].captainId && (
              <div className="captain">
                <span className="c-tag">주장</span>
                <Player id={t.teams[side].captainId!} tone={side} />
              </div>
            )}
            <div className="chips">
              {t.teams[side].memberIds.map((id) => (
                <Draggable key={id} item={{ type: 'cb', id, from: side }} enabled={admin && !turn}>
                  <Player id={id} tone={side} onClick={admin ? () => unassign(side, id) : undefined} />
                </Draggable>
              ))}
              {admin && !turn && !t.teams[side].memberIds.length && <span className="muted small">여기로 선수를 끌어 놓으세요</span>}
            </div>
          </DropZone>
        ))}
      </div>
    </>
  );
}

function Groups({ t }: { t: Tournament }) {
  const { db, call, online } = useStore();
  const { updateT } = useCurrent();
  const admin = canRun(db);
  const [sel, setSel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [anim, setAnim] = useAnimPref();
  const [show, setShow] = useState<string[][] | null>(null);
  const inGroups = new Set(t.groups.flatMap((g) => g.memberIds));
  const loose = t.participantIds.filter((id) => !inGroups.has(id));

  const applyGroups = (lists: string[][]) =>
    updateT((x) => {
      x.groups.forEach((gr, i) => (gr.memberIds = (lists[i] ?? []).filter((id) => x.participantIds.includes(id))));
      x.matches = [];
    });

  /** 🎲 랜덤 편성 — 서버가 고르게 나눔 (기기에는 결과만 전달) */
  const randomGroups = async () => {
    const n = t.groups.length || 2;
    if (online) {
      setBusy(true);
      const r = await call<{ groups: string[][] }>('/api/balance', { op: 'groups', ids: t.participantIds, n }, false);
      setBusy(false);
      if (r.ok) (anim ? setShow(r.data.groups) : applyGroups(r.data.groups));
      else alert(r.data?.error ?? '편성하지 못했습니다.');
      return;
    }
    const g = (id: string) => gradeValue(db.members.find((m) => m.id === id)?.grade);
    const ids = [...t.participantIds].sort(() => Math.random() - 0.5).sort((a, b) => g(b) - g(a));
    const lists: string[][] = Array.from({ length: n }, () => []);
    ids.forEach((id, i) => lists[Math.floor(i / n) % 2 === 0 ? i % n : n - 1 - (i % n)].push(id));
    if (anim) setShow(lists);
    else applyGroups(lists);
  };

  /** 수준별 편성 (최고관리자 전용) */
  const tiered = () => {
    const n = t.groups.length || 2;
    const g = (id: string) => gradeValue(db.members.find((m) => m.id === id)?.grade);
    const ids = [...t.participantIds].sort(() => Math.random() - 0.5).sort((a, b) => g(b) - g(a));
    const size = Math.ceil(ids.length / n);
    const lists: string[][] = Array.from({ length: n }, () => []);
    ids.forEach((id, i) => lists[Math.min(n - 1, Math.floor(i / size))].push(id));
    applyGroups(lists);
  };

  const moveTo = (gid: string, who: string | null = sel) => {
    if (!who) return;
    updateT((x) => {
      x.groups.forEach((g) => (g.memberIds = g.memberIds.filter((m) => m !== who)));
      x.groups.find((g) => g.id === gid)!.memberIds.push(who);
      x.matches = x.matches.filter((m) => m.stage !== 'league');
    });
    setSel(null);
  };

  const toggleCourt = (gid: string, c: number) =>
    updateT((x) => {
      const g = x.groups.find((y) => y.id === gid)!;
      g.courts = g.courts.includes(c) ? g.courts.filter((y) => y !== c) : [...g.courts, c].sort();
      x.groups.forEach((o) => o.id !== gid && (o.courts = o.courts.filter((y) => y !== c)));
    });

  if (!t.groups.length) return <Empty title="조가 아직 없습니다" action={<a className="btn primary" href="#/create">조 개수 설정</a>} />;

  return (
    <>
    {show && (
      <AssignShow
        title="조 랜덤 편성"
        teams={t.groups.map((g, i) => ({ name: groupLabel(t, i), tone: (['g0', 'g1', 'g2', 'g3'] as const)[i % 4], ids: show[i] ?? [] }))}
        onDone={() => {
          applyGroups(show);
          setShow(null);
        }}
      />
    )}
    <Section
      title="조별 소속 선수"
      sub={sel ? '이동할 조의 “여기로 이동”을 누르세요.' : '선수를 다른 조로 끌어 놓거나(휴대폰은 길게 누른 뒤), 눌러서 선택한 뒤 옮길 수 있습니다.'}
      right={
        admin && (
          <div className="inline wrap">
            {canSeeGrade(db) && (
              <button className="btn small ghost" onClick={tiered} title="최고관리자 전용">
                수준별 편성
              </button>
            )}
            <button className="btn small primary" onClick={randomGroups} disabled={busy}>
              🎲 랜덤 편성
            </button>
            <AnimCheck on={anim} set={setAnim} />
          </div>
        )
      }
    >
      {loose.length > 0 && (
        <div className="warn-box">
          미배정 {loose.length}명:{' '}
          {loose.map((id) => (
            <Draggable key={id} item={{ type: 'grp', id, from: '' }} enabled={admin}>
              <Player id={id} active={sel === id} onClick={admin ? () => setSel(sel === id ? null : id) : undefined} />
            </Draggable>
          ))}
        </div>
      )}
      <div className="group-cols">
        {t.groups.map((g, i) => (
          <DropZone key={g.id} id={'grp-' + g.id} className="group-col drop-area" accept={(it) => admin && it.type === 'grp' && it.from !== g.id} onDrop={(it) => moveTo(g.id, it.id)}>
            <div className="group-col-head">
              <b>{groupLabel(t, i)}</b>
              <span>{g.memberIds.length}명</span>
              {sel && !g.memberIds.includes(sel) && (
                <button className="btn tiny primary" onClick={() => moveTo(g.id)}>
                  여기로 이동
                </button>
              )}
            </div>
            <div className="chips">
              {g.memberIds.map((id) => (
                <Draggable key={id} item={{ type: 'grp', id, from: g.id }} enabled={admin}>
                  <Player id={id} active={sel === id} onClick={admin ? () => setSel(sel === id ? null : id) : undefined} />
                </Draggable>
              ))}
            </div>
            <div className="court-pick">
              <span className="small muted">전용 코트</span>
              {Array.from({ length: t.settings.courts }, (_, c) => c + 1).map((c) => (
                <button key={c} disabled={!admin} className={'court-chip' + (g.courts.includes(c) ? ' on' : '')} onClick={() => toggleCourt(g.id, c)}>
                  {c}
                </button>
              ))}
              {!g.courts.length && <span className="small muted">자동</span>}
            </div>
          </DropZone>
        ))}
      </div>
      <a className="btn primary mt" href="#/bracket">
        대진표 자동 생성 →
      </a>
    </Section>
    </>
  );
}

function Pairs({ t }: { t: Tournament }) {
  const { db, call, online } = useStore();
  const { updateT } = useCurrent();
  const admin = canRun(db);
  const [sel, setSel] = useState<string | null>(null);
  const paired = new Set(t.fixedPairs.flat());
  const single = t.participantIds.filter((id) => !paired.has(id));

  const [busy, setBusy] = useState(false);
  /** 🎲 랜덤 짝짓기 — 서버가 고르게 짝지음 */
  const auto = async () => {
    const lists = t.type === 'group' || t.type === 'league_tournament' ? t.groups.map((gr) => gr.memberIds) : [t.participantIds];
    let pairs: string[][];
    if (online) {
      setBusy(true);
      const r = await call<{ pairs: string[][] }>('/api/balance', { op: 'pairs', lists }, false);
      setBusy(false);
      if (!r.ok) return alert(r.data?.error ?? '짝짓지 못했습니다.');
      pairs = r.data.pairs;
    } else {
      const g = (id: string) => gradeValue(db.members.find((m) => m.id === id)?.grade);
      pairs = lists.flatMap((l) => makeFixedPairs(l, g));
    }
    updateT((x) => {
      x.fixedPairs = pairs;
      x.matches = [];
    });
  };

  const tap = (id: string) => {
    if (!admin) return;
    if (!sel) return setSel(id);
    if (sel === id) return setSel(null);
    updateT((x) => {
      x.fixedPairs.push([sel, id]);
      x.matches = [];
    });
    setSel(null);
  };

  // 끌어 놓기: from = 'single' 또는 'pair:i:k'
  const locate = (x: Tournament, id: string): [number, number] | null => {
    for (let i = 0; i < x.fixedPairs.length; i++) {
      const k = x.fixedPairs[i].indexOf(id);
      if (k >= 0) return [i, k];
    }
    return null;
  };
  const dropOnSlot = (it: DragItem, pi: number, k: number) =>
    updateT((x) => {
      const target = x.fixedPairs[pi][k];
      const src = locate(x, it.id);
      if (src) x.fixedPairs[src[0]][src[1]] = target; // 두 짝 사이 맞바꾸기
      x.fixedPairs[pi][k] = it.id; // 짝 없는 선수였다면 기존 선수는 짝 없음으로
      x.matches = [];
    });
  const dropOnSingle = (it: DragItem, target: string) =>
    updateT((x) => {
      const src = locate(x, it.id);
      if (src) x.fixedPairs[src[0]][src[1]] = target;
      else x.fixedPairs.push([it.id, target]);
      x.matches = [];
    });
  const dropToPool = (it: DragItem) =>
    updateT((x) => {
      const src = locate(x, it.id);
      if (src) x.fixedPairs.splice(src[0], 1);
      x.matches = [];
    });
  const acceptPr = (it: DragItem, self: string) => admin && it.type === 'pr' && it.id !== self;

  return (
    <Section
      title="고정 파트너 편성"
      sub="선수를 다른 선수 위로 끌어 놓으면 짝이 되거나 자리가 바뀝니다(휴대폰은 길게 누른 뒤). 눌러서 두 명을 차례로 골라도 됩니다."
      right={
        admin && (
          <button className="btn small primary" onClick={auto} disabled={busy}>
            🎲 랜덤 짝짓기
          </button>
        )
      }
    >
      <div className="pairs">
        {t.fixedPairs.map((p, i) => (
          <div key={i} className="pair">
            <span className="pair-no">{i + 1}</span>
            {[0, 1].map((k) => (
              <span key={k} className="pair-slot-wrap">
                {k === 1 && <span className="amp">&</span>}
                <DropZone as="span" id={`pr-slot-${i}-${k}`} className="pair-slot" accept={(it) => acceptPr(it, p[k])} onDrop={(it) => dropOnSlot(it, i, k)}>
                  <Draggable item={{ type: 'pr', id: p[k] }} enabled={admin}>
                    <Player id={p[k]} />
                  </Draggable>
                </DropZone>
              </span>
            ))}
            {admin && (
              <button className="pair-x" title="짝 해제" onClick={() => updateT((x) => void ((x.fixedPairs = x.fixedPairs.filter((_, j) => j !== i)), (x.matches = [])))}>
                ✕
              </button>
            )}
          </div>
        ))}
      </div>
      <DropZone id="pr-pool" className="pool drop-area" accept={(it) => admin && it.type === 'pr' && paired.has(it.id)} onDrop={dropToPool}>
        <span className="kicker-sm">짝 없는 선수 {single.length}명 {admin && <em className="dnd-hint">· 짝에서 빼려면 여기로 끌어 놓기</em>}</span>
        <div className="chips">
          {single.map((id) => (
            <DropZone as="span" key={id} id={`pr-single-${id}`} className="pair-slot" accept={(it) => acceptPr(it, id)} onDrop={(it) => dropOnSingle(it, id)}>
              <Draggable item={{ type: 'pr', id }} enabled={admin}>
                <Player id={id} active={sel === id} onClick={admin ? () => tap(id) : undefined} />
              </Draggable>
            </DropZone>
          ))}
          {!single.length && <span className="muted small">모든 선수가 짝을 이루었습니다.</span>}
        </div>
      </DropZone>
    </Section>
  );
}
