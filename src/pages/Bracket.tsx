import { useMemo, useState } from 'react';
import { canRun, isCaptainRole, gradeValue, groupLabel, useCurrent, useStore } from '../lib/store';
import { autoLineup, blankMatch, generateBracket, generateLeague, makeFixedPairs } from '../lib/schedule';
import { standings } from '../lib/standings';
import { Empty, PageTitle, Player, Section, Team } from '../components/ui';
import { DropZone, Draggable, type DragItem } from '../lib/dnd';
import type { Match, Tournament } from '../lib/types';

export default function Bracket() {
  const { t } = useCurrent();
  if (!t) return <Empty title="개설된 월례회가 없습니다" action={<a className="btn primary" href="#/create">대회 개설</a>} />;
  return (
    <>
      <PageTitle kicker="대진표" title={t.type === 'chungbaek' ? '라운드별 비밀 대진' : '경기 자동 배정'}>
        {t.type === 'chungbaek'
          ? '양 팀 주장이 라운드마다 코트별 출전 조를 비밀 제출합니다. 두 팀 모두 제출하면 동시에 공개됩니다.'
          : '출전 횟수 균등화 · 파트너/상대 다양화 · 연속 경기 최소화 · 코트 자동 배정'}
      </PageTitle>
      {t.type === 'chungbaek' ? <ChungBaekRounds t={t} /> : t.type === 'tournament' ? <Knockout t={t} /> : <League t={t} />}
    </>
  );
}

function ChungBaekRounds({ t }: { t: Tournament }) {
  const { db } = useStore();
  const { updateT } = useCurrent();
  const admin = canRun(db);
  const ready = t.teams.blue.memberIds.length > 0 && t.teams.white.memberIds.length > 0;
  if (!ready) return <Empty title="선수 배정이 먼저 필요합니다" action={<a className="btn primary" href="#/teams">팀 편성으로</a>} />;

  const rounds = Array.from({ length: t.settings.rounds }, (_, i) => i + 1);
  const revealRound = (r: number) =>
    updateT((x) => {
      const b = x.lineups.find((l) => l.round === r && l.side === 'blue');
      const w = x.lineups.find((l) => l.round === r && l.side === 'white');
      if (!b || !w) return;
      x.matches = x.matches.filter((m) => !(m.stage === 'team' && m.round === r));
      const n = Math.min(b.pairs.length, w.pairs.length, x.settings.courts);
      for (let c = 0; c < n; c++) x.matches.push(blankMatch('team', r, c + 1, b.pairs[c], w.pairs[c]));
    });

  return (
    <div className="rounds">
      {rounds.map((r) => (
        <RoundCard key={r} t={t} r={r} admin={admin} onReveal={() => revealRound(r)} />
      ))}
    </div>
  );
}

function RoundCard({ t, r, admin, onReveal }: { t: Tournament; r: number; admin: boolean; onReveal: () => void }) {
  const { db, auth, call, online } = useStore();
  const [err, setErr] = useState('');
  const { updateT } = useCurrent();
  const b = t.lineups.find((l) => l.round === r && l.side === 'blue');
  const w = t.lineups.find((l) => l.round === r && l.side === 'white');
  const matches = t.matches.filter((m) => m.stage === 'team' && m.round === r);
  const revealed = matches.length > 0;
  const mySide = db.role === 'captain_blue' ? 'blue' : db.role === 'captain_white' ? 'white' : null;
  const [editing, setEditing] = useState<'blue' | 'white' | null>(null);
  const played = matches.filter((m) => m.status !== 'scheduled').length;

  /** 라운드 리셋: 이 라운드의 제출 대진과 경기(결과 포함)를 지우고 다시 제출받음 */
  const resetRound = () => {
    const msg = played
      ? `R${r}을(를) 리셋할까요?\n이 라운드에서 진행·입력된 ${played}경기의 점수와 결과도 함께 지워지고, 양 팀이 대진을 다시 제출해야 합니다.`
      : `R${r}을(를) 리셋할까요?\n제출된 대진이 지워지고 양 팀이 다시 제출해야 합니다.`;
    if (!confirm(msg)) return;
    setEditing(null);
    updateT((x) => {
      x.lineups = x.lineups.filter((l) => l.round !== r);
      x.matches = x.matches.filter((m) => !(m.stage === 'team' && m.round === r));
    });
  };

  const submit = async (side: 'blue' | 'white', pairs: string[][]) => {
    if (online || isCaptainRole(auth.role)) {
      // 서버가 팀 선수인지 확인 후 비밀 저장 → 두 팀 모두 제출되면 그때 모두에게 공개
      const res = await call('/api/captain', { action: 'lineup', round: r, pairs, side });
      setErr(res.ok ? '' : res.data?.error ?? '제출하지 못했습니다.');
      if (res.ok) setEditing(null);
      return;
    }
    updateT((x) => {
      x.lineups = x.lineups.filter((l) => !(l.round === r && l.side === side));
      x.lineups.push({ round: r, side, pairs, submittedAt: Date.now() });
      const other = x.lineups.find((l) => l.round === r && l.side !== side);
      if (other) {
        const bl = side === 'blue' ? pairs : other.pairs;
        const wl = side === 'white' ? pairs : other.pairs;
        x.matches = x.matches.filter((m) => !(m.stage === 'team' && m.round === r));
        const n = Math.min(bl.length, wl.length, x.settings.courts);
        for (let c = 0; c < n; c++) x.matches.push(blankMatch('team', r, c + 1, bl[c], wl[c]));
      }
    });
    setEditing(null);
  };

  const prevPairs = (side: 'blue' | 'white') => t.lineups.filter((l) => l.side === side && l.round < r).map((l) => l.pairs);
  const autoSubmit = (side: 'blue' | 'white') => {
    const team = t.teams[side];
    const ids = [team.captainId, ...team.memberIds].filter(Boolean) as string[];
    submit(side, autoLineup(ids, t.settings.courts, prevPairs(side)));
  };

  const status = (side: 'blue' | 'white', l: typeof b) => (
    <div className={'lineup-status ' + side}>
      <b>{t.teams[side].name}</b>
      {l ? <span className="ok">제출 완료 {revealed || mySide === side ? '' : '🔒'}</span> : <span className="wait">대기 중</span>}
      {!revealed && (mySide === side || (admin && !l)) && (
        <span className="inline">
          <button className="btn tiny ghost" onClick={() => setEditing(editing === side ? null : side)}>
            {l ? '수정' : '대진 제출'}
          </button>
          {admin && mySide !== side && !l && (
            <button className="btn tiny ghost" onClick={() => autoSubmit(side)} title="주장 부재 시 운영진 자동 제출">
              자동
            </button>
          )}
        </span>
      )}
    </div>
  );

  return (
    <div className={'round-card' + (revealed ? ' revealed' : '')}>
      <div className="round-head">
        <span className="round-no">R{r}</span>
        <div className="round-status">
          {status('blue', b)}
          <span className="vs">VS</span>
          {status('white', w)}
        </div>
        {admin && (b || w || revealed) && (
          <button className="btn tiny danger" onClick={resetRound} title="이 라운드의 대진과 결과를 지우고 다시 제출받기">
            ↺ 라운드 리셋
          </button>
        )}
      </div>
      {err && <div className="warn-box">{err}</div>}
      {editing && (
        <LineupForm
          t={t}
          side={editing}
          initial={(editing === 'blue' ? b : w)?.pairs}
          prev={prevPairs(editing)}
          onSubmit={(p) => submit(editing, p)}
          onCancel={() => setEditing(null)}
        />
      )}
      {mySide && !revealed && (mySide === 'blue' ? b : w) && !editing && (
        <div className="my-lineup">
          <span className="kicker-sm">내가 제출한 대진 (상대에게 비공개)</span>
          {(mySide === 'blue' ? b : w)!.pairs.map((p, i) => (
            <div key={i} className="lu-row">
              <span className="court-no">코트 {i + 1}</span>
              <Team ids={p} tone={mySide} />
            </div>
          ))}
        </div>
      )}
      {revealed ? (
        <div className="match-list">
          {matches.map((m) => (
            <div key={m.id} className={'match-row ' + m.status}>
              <span className="court-no">코트 {m.court}</span>
              <Team ids={m.teamA} tone="blue" />
              <span className="score-mini">{m.status === 'scheduled' ? 'vs' : `${m.scoreA} : ${m.scoreB}`}</span>
              <Team ids={m.teamB} tone="white" />
            </div>
          ))}
        </div>
      ) : (
        b && w && admin && !online && <button className="btn small primary" onClick={onReveal}>대진 공개</button>
      )}
    </div>
  );
}

function LineupForm({ t, side, initial, prev, onSubmit, onCancel }: { t: Tournament; side: 'blue' | 'white'; initial?: string[][]; prev: string[][][]; onSubmit: (p: string[][]) => void; onCancel: () => void }) {
  const team = t.teams[side];
  const ids = [team.captainId, ...team.memberIds].filter(Boolean) as string[];
  const courts = Math.min(t.settings.courts, Math.floor(ids.length / 2));
  const [pairs, setPairs] = useState<string[][]>(() => initial ?? Array.from({ length: courts }, () => ['', '']));
  const { db } = useStore();
  const name = (id: string) => db.members.find((m) => m.id === id)?.name ?? '';
  const used = new Set(pairs.flat().filter(Boolean));
  const games = new Map<string, number>();
  prev.flat(2).forEach((id) => games.set(id, (games.get(id) ?? 0) + 1));
  const valid = pairs.every((p) => p[0] && p[1] && p[0] !== p[1]);

  return (
    <div className={'lineup-form ' + side}>
      <div className="lf-head">
        <b>{team.name} 대진 작성</b>
        <button className="btn tiny ghost" onClick={() => setPairs(autoLineup(ids, courts, prev))}>
          🎲 자동 추천
        </button>
      </div>
      {pairs.map((p, i) => (
        <div key={i} className="lf-row">
          <span className="court-no">코트 {i + 1}</span>
          {[0, 1].map((k) => (
            <select
              key={k}
              value={p[k]}
              onChange={(e) =>
                setPairs((old) => {
                  const n = old.map((x) => [...x]);
                  n[i][k] = e.target.value;
                  return n;
                })
              }
            >
              <option value="">선수 선택</option>
              {ids.map((id) => (
                <option key={id} value={id} disabled={used.has(id) && p[k] !== id}>
                  {name(id)} ({games.get(id) ?? 0}경기)
                </option>
              ))}
            </select>
          ))}
        </div>
      ))}
      <div className="inline">
        <button className="btn small primary" disabled={!valid} onClick={() => onSubmit(pairs)}>
          🔒 비밀 제출
        </button>
        <button className="btn small ghost" onClick={onCancel}>
          취소
        </button>
      </div>
    </div>
  );
}

/** 리그 단계 (조별/개인 복식/고정 복식/리그+토너먼트) */
function League({ t }: { t: Tournament }) {
  const { db, call, online } = useStore();
  const [busy, setBusy] = useState(false);
  const { updateT } = useCurrent();
  const admin = canRun(db);
  const [sel, setSel] = useState<{ mid: string; side: 'A' | 'B'; idx: number } | null>(null);
  const league = t.matches.filter((m) => m.stage === 'league');
  const ko = t.matches.filter((m) => m.stage === 'knockout');
  const isGroup = t.type === 'group' || t.type === 'league_tournament';
  const needPairs = t.type === 'fixed_doubles' || (isGroup && t.groupFormat === 'fixed');

  const gen = async () => {
    if (league.some((m) => m.status !== 'scheduled') && !confirm('이미 입력된 결과가 있습니다. 대진을 다시 생성하면 결과가 지워집니다. 계속할까요?')) return;
    if (online) {
      // 서버에서 고르게 대진 생성 (기기에는 결과만 전달)
      setBusy(true);
      const r = await call<{ matches: Match[]; fixedPairs: string[][] }>('/api/balance', { op: 'league', tournament: { ...t, matches: [] } }, false);
      setBusy(false);
      if (!r.ok) return alert(r.data?.error ?? '대진을 만들지 못했습니다.');
      updateT((x) => {
        x.matches = r.data.matches;
        if (!x.fixedPairs.length && r.data.fixedPairs?.length) x.fixedPairs = r.data.fixedPairs;
        x.status = 'running';
      });
      return;
    }
    updateT((x, d) => {
      const g = (id: string) => gradeValue(d.members.find((m) => m.id === id)?.grade ?? 'B');
      x.matches = generateLeague(x, g);
      x.status = 'running';
    });
  };

  const swap = (mid: string, side: 'A' | 'B', idx: number) => {
    if (!admin) return;
    if (!sel) return setSel({ mid, side, idx });
    if (sel.mid === mid && sel.side === side && sel.idx === idx) return setSel(null);
    updateT((x) => {
      const m1 = x.matches.find((m) => m.id === sel.mid)!;
      const m2 = x.matches.find((m) => m.id === mid)!;
      if (m1.round !== m2.round || m1.status !== 'scheduled' || m2.status !== 'scheduled') return;
      const t1 = sel.side === 'A' ? m1.teamA : m1.teamB;
      const t2 = side === 'A' ? m2.teamA : m2.teamB;
      [t1[sel.idx], t2[idx]] = [t2[idx], t1[sel.idx]];
    });
    setSel(null);
  };

  // 끌어 놓기: 같은 라운드 안에서 자리 교체, 휴식 선수 투입/교체
  const groupOk = (mid: string, pid: string) => {
    const m = t.matches.find((x) => x.id === mid);
    if (!m?.groupId) return true;
    return !!t.groups.find((g) => g.id === m.groupId)?.memberIds.includes(pid);
  };
  const acceptSwap = (it: DragItem, round: number, mid: string | null, side?: 'A' | 'B', idx?: number) => {
    if (!admin || it.type !== 'swap' || it.round !== round) return false;
    if (mid === null) return false;
    const m = t.matches.find((x) => x.id === mid);
    if (!m || m.status !== 'scheduled') return false;
    if (it.mid === mid && it.side === side && it.idx === idx) return false;
    if (it.mid === null) return groupOk(mid, it.pid as string);
    const src = t.matches.find((x) => x.id === it.mid);
    return !!src && src.status === 'scheduled';
  };
  const dropSwap = (it: DragItem, mid: string | null, side?: 'A' | 'B', idx?: number, restPid?: string) =>
    updateT((x) => {
      const slot = (m: Match, sd: 'A' | 'B') => (sd === 'A' ? m.teamA : m.teamB);
      if (mid && side !== undefined && idx !== undefined) {
        const tm = x.matches.find((y) => y.id === mid)!;
        if (it.mid === null) {
          slot(tm, side)[idx] = it.pid as string; // 휴식 선수 투입
        } else {
          const sm = x.matches.find((y) => y.id === it.mid)!;
          const a = slot(sm, it.side as 'A' | 'B');
          const b = slot(tm, side);
          [a[it.idx as number], b[idx]] = [b[idx], a[it.idx as number]];
        }
      } else if (restPid && it.mid) {
        const sm = x.matches.find((y) => y.id === it.mid)!;
        slot(sm, it.side as 'A' | 'B')[it.idx as number] = restPid; // 출전 선수 ↔ 휴식 선수
      }
    });

  const fairness = useMemo(() => {
    const games = new Map<string, number>();
    t.participantIds.forEach((id) => games.set(id, 0));
    const partner = new Map<string, number>();
    for (const m of league) {
      [...m.teamA, ...m.teamB].forEach((id) => games.set(id, (games.get(id) ?? 0) + 1));
      for (const tm of [m.teamA, m.teamB])
        if (tm.length === 2) {
          const k = [...tm].sort().join('|');
          partner.set(k, (partner.get(k) ?? 0) + 1);
        }
    }
    const v = [...games.values()];
    const rep = [...partner.values()].filter((x) => x > 1).length;
    return { min: Math.min(...v), max: Math.max(...v), rep };
  }, [league, t.participantIds]);

  const makeFinals = async () => {
    const lg = t.matches.filter((m) => m.stage === 'league');
    const unitMode = t.groupFormat === 'fixed' ? 'unit' : 'individual';
    const lists = t.groups.map((gr) => standings(t, lg.filter((m) => m.groupId === gr.id), unitMode).slice(0, t.advancePerGroup));
    // 교차 시드: 1위들 먼저, 그 다음 2위들…
    const qualified: string[][] = [];
    for (let k = 0; k < t.advancePerGroup; k++) lists.forEach((l) => l[k] && qualified.push(l[k].ids));
    let units = qualified;
    if (t.groupFormat === 'rotate' && t.knockoutUnit === 'doubles') {
      const ids = qualified.flat();
      if (online) {
        const r = await call<{ pairs: string[][] }>('/api/balance', { op: 'pairs', lists: [ids] }, false);
        if (!r.ok) return alert(r.data?.error ?? '본선 짝을 만들지 못했습니다.');
        units = r.data.pairs;
      } else {
        const g = (id: string) => gradeValue(db.members.find((m) => m.id === id)?.grade);
        units = makeFixedPairs(ids, g);
      }
    }
    const startRound = Math.max(0, ...lg.map((m) => m.round)) + 1;
    const ko = generateBracket(units, t.settings.courts, startRound);
    updateT((x) => {
      x.matches = [...x.matches.filter((m) => m.stage === 'league'), ...ko];
    });
  };

  const rounds = [...new Set(league.map((m) => m.round))].sort((a, b) => a - b);
  const leagueDone = league.length > 0 && league.every((m) => m.status === 'done');
  const ready = !needPairs || t.fixedPairs.length >= 2;

  return (
    <>
      <Section
        title="리그 대진"
        sub={`코트 ${t.settings.courts}개 · 라운드 ${t.settings.rounds}회`}
        right={
          admin && (
            <button className="btn small primary" onClick={gen} disabled={!ready || busy}>
              {league.length ? '🔄 다시 생성' : '⚡ 자동 대진 생성'}
            </button>
          )
        }
      >
        {!ready && (
          <div className="warn-box">
            고정 파트너 편성이 필요합니다. <a href="#/teams">파트너 편성 →</a>
          </div>
        )}
        {league.length > 0 && (
          <div className="fair">
            <span>
              선수별 출전 <b>{fairness.min}~{fairness.max}경기</b>
            </span>
            <span>
              반복 파트너 <b>{fairness.rep}쌍</b>
            </span>
            {admin && <span className="muted small">선수를 다른 선수 위로 끌어 놓으면 자리가 바뀌고, 휴식 선수를 끌어 놓으면 교체 투입됩니다(휴대폰은 길게 누른 뒤). 두 명을 차례로 눌러도 됩니다.</span>}
          </div>
        )}
        {!league.length ? (
          <Empty title="아직 대진이 없습니다">편성을 마친 뒤 자동 대진 생성을 누르세요.</Empty>
        ) : (
          <div className="rounds">
            {rounds.map((r) => {
              const ms = league.filter((m) => m.round === r).sort((a, b) => a.court - b.court);
              const playing = new Set(ms.flatMap((m) => [...m.teamA, ...m.teamB]));
              const resting = t.participantIds.filter((id) => !playing.has(id));
              return (
                <div key={r} className="round-card">
                  <div className="round-head">
                    <span className="round-no">R{r}</span>
                    <span className="muted small">휴식 {resting.length}명</span>
                  </div>
                  <div className="match-list">
                    {ms.map((m) => (
                      <MatchLine key={m.id} t={t} m={m} sel={sel} onPick={swap} dnd={admin ? { accept: (it, sd, i) => acceptSwap(it, r, m.id, sd, i), drop: (it, sd, i) => dropSwap(it, m.id, sd, i) } : undefined} />
                    ))}
                  </div>
                  {resting.length > 0 && (
                    <div className="resting">
                      <span>휴식</span>
                      {resting.map((id) => (
                        <DropZone
                          as="span"
                          key={id}
                          id={`rest-${r}-${id}`}
                          className="pair-slot"
                          accept={(it) => admin && it.type === 'swap' && it.round === r && it.mid !== null && groupOk(it.mid as string, id) && t.matches.find((x) => x.id === it.mid)?.status === 'scheduled'}
                          onDrop={(it) => dropSwap(it, null, undefined, undefined, id)}
                        >
                          <Draggable item={{ type: 'swap', id: `rest-${r}-${id}`, pid: id, mid: null, round: r }} enabled={admin}>
                            <Player id={id} hideGrade />
                          </Draggable>
                        </DropZone>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Section>
      {t.type === 'league_tournament' && (
        <Section
          title="본선 토너먼트"
          sub={`조별 상위 ${t.advancePerGroup}명(팀) 진출`}
          right={
            admin && (
              <button className="btn small primary" disabled={!leagueDone} onClick={makeFinals} title={leagueDone ? '' : '예선 리그가 모두 끝나야 생성됩니다'}>
                🏆 본선 대진 생성
              </button>
            )
          }
        >
          {ko.length ? <BracketView matches={ko} /> : <p className="muted">예선 리그가 모두 끝나면 본선 대진을 생성할 수 있습니다.</p>}
        </Section>
      )}
    </>
  );
}

function MatchLine({
  t,
  m,
  sel,
  onPick,
  dnd,
}: {
  t: Tournament;
  m: Match;
  sel: { mid: string; side: 'A' | 'B'; idx: number } | null;
  onPick: (mid: string, side: 'A' | 'B', idx: number) => void;
  dnd?: { accept: (it: DragItem, side: 'A' | 'B', idx: number) => boolean; drop: (it: DragItem, side: 'A' | 'B', idx: number) => void };
}) {
  const gi = t.groups.findIndex((g) => g.id === m.groupId);
  const open = m.status === 'scheduled';
  const side = (s: 'A' | 'B', ids: string[]) => (
    <span className="team">
      {ids.map((id, i) => {
        const chip = <Player id={id} active={sel?.mid === m.id && sel.side === s && sel.idx === i} onClick={open ? () => onPick(m.id, s, i) : undefined} />;
        return dnd && open ? (
          <DropZone as="span" key={id + i} id={`slot-${m.id}-${s}-${i}`} className="pair-slot" accept={(it) => dnd.accept(it, s, i)} onDrop={(it) => dnd.drop(it, s, i)}>
            <Draggable item={{ type: 'swap', id: `${m.id}-${s}-${i}`, pid: id, mid: m.id, side: s, idx: i, round: m.round }}>{chip}</Draggable>
          </DropZone>
        ) : (
          <span key={id + i}>{chip}</span>
        );
      })}
    </span>
  );
  return (
    <div className={'match-row ' + m.status}>
      <span className="court-no">
        코트 {m.court}
        {gi >= 0 && <em>{groupLabel(t, gi)}</em>}
      </span>
      {side('A', m.teamA)}
      <span className="score-mini">{m.status === 'scheduled' ? 'vs' : `${m.scoreA} : ${m.scoreB}`}</span>
      {side('B', m.teamB)}
    </div>
  );
}

function Knockout({ t }: { t: Tournament }) {
  const { db, call, online } = useStore();
  const { updateT } = useCurrent();
  const admin = canRun(db);
  const units = t.knockoutUnit === 'doubles' ? t.fixedPairs : t.participantIds.map((x) => [x]);
  const gen = async () => {
    if (t.matches.some((m) => m.status === 'done' && !m.label?.includes('부전승')) && !confirm('기존 결과가 지워집니다. 다시 생성할까요?')) return;
    if (online) {
      const r = await call<{ matches: Match[] }>('/api/balance', { op: 'bracket', units, n: t.settings.courts }, false);
      if (!r.ok) return alert(r.data?.error ?? '대진을 만들지 못했습니다.');
      updateT((x) => {
        x.matches = r.data.matches;
        x.status = 'running';
      });
      return;
    }
    updateT((x, d) => {
      const g = (id: string) => gradeValue(d.members.find((m) => m.id === id)?.grade ?? 'B');
      const seeded = [...units].sort((a, b) => b.reduce((s, id) => s + g(id), 0) - a.reduce((s, id) => s + g(id), 0) || Math.random() - 0.5);
      x.matches = generateBracket(seeded, x.settings.courts);
      x.status = 'running';
    });
  };
  return (
    <Section
      title="토너먼트 대진"
      sub={`${units.length}${t.knockoutUnit === 'doubles' ? '팀' : '명'} 참가 · 랜덤 시드 배정`}
      right={
        admin && (
          <button className="btn small primary" onClick={gen} disabled={units.length < 2}>
            {t.matches.length ? '🔄 다시 생성' : '⚡ 대진 생성'}
          </button>
        )
      }
    >
      {units.length < 2 && (
        <div className="warn-box">
          {t.knockoutUnit === 'doubles' ? '복식 파트너 편성이 필요합니다.' : '참가자가 2명 이상 필요합니다.'} <a href={t.knockoutUnit === 'doubles' ? '#/teams' : '#/members'}>편성하기 →</a>
        </div>
      )}
      {t.matches.length ? <BracketView matches={t.matches} /> : <Empty title="아직 대진이 없습니다" />}
    </Section>
  );
}

export function BracketView({ matches }: { matches: Match[] }) {
  const cols = [...new Set(matches.map((m) => m.round))].sort((a, b) => a - b);
  return (
    <div className="bracket">
      {cols.map((r) => {
        const ms = matches.filter((m) => m.round === r);
        return (
          <div key={r} className="bracket-col">
            <span className="kicker-sm">{ms[0]?.label?.replace(' · 부전승', '')}</span>
            {ms.map((m) => (
              <div key={m.id} className={'bracket-match ' + m.status}>
                <div className={'bm-side' + (m.winner === 'A' ? ' win' : '')}>
                  <Team ids={m.teamA} />
                  <b>{m.status !== 'scheduled' && m.teamB.length ? m.scoreA : ''}</b>
                </div>
                <div className={'bm-side' + (m.winner === 'B' ? ' win' : '')}>
                  <Team ids={m.teamB} />
                  <b>{m.status !== 'scheduled' && m.teamA.length ? m.scoreB : ''}</b>
                </div>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
