import { useEffect, useMemo, useState } from 'react';
import { canRun, groupLabel, TYPE_META, useCurrent, useMemberMap, useStore } from '../lib/store';
import { teamScore } from '../lib/standings';
import { useMatchControl, useNow } from '../lib/matchControl';
import Standings from './Standings';
import { useSwapTeams } from '../lib/swap';
import type { Match, Tournament } from '../lib/types';

/** 글씨 크기 (기기별 기억) */
const SCALES = [0.85, 1, 1.2, 1.4, 1.65];
function useScale() {
  const [i, setI] = useState(() => {
    try {
      const raw = localStorage.getItem('cbt:tablet-scale');
      const v = raw === null ? NaN : Number(raw);
      return Number.isInteger(v) && v >= 0 && v < SCALES.length ? v : 2; // 기본: 한 단계 크게
    } catch {
      return 1;
    }
  });
  const set = (n: number) => {
    const v = Math.max(0, Math.min(SCALES.length - 1, n));
    setI(v);
    try {
      localStorage.setItem('cbt:tablet-scale', String(v));
    } catch {
      /* ignore */
    }
  };
  return [i, set] as const;
}

/** 화면 꺼짐 방지 */
function useWakeLock() {
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const req = async () => {
      try {
        lock = await (navigator as any).wakeLock?.request('screen');
      } catch {
        /* 지원하지 않거나 거부 */
      }
    };
    req();
    const onVis = () => document.visibilityState === 'visible' && req();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      lock?.release().catch(() => {});
    };
  }, []);
}

export function enterTablet() {
  try {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
  } catch {
    /* ignore */
  }
  location.hash = '#/tablet';
}

type View = 'courts' | 'rank' | 'next';

export default function Tablet() {
  const { db } = useStore();
  const { t } = useCurrent();
  const [scaleI, setScale] = useScale();
  const [view, setView] = useState<View>('courts');
  const [pinned, setPinned] = useState<{ round: number; at: number } | null>(null);
  const [fs, setFs] = useState(!!document.fullscreenElement);
  const [hideFsTip, setHideFsTip] = useState(false);
  const standalone = typeof window !== 'undefined' && window.matchMedia?.('(display-mode: standalone), (display-mode: fullscreen)').matches;
  const now = useNow(1000);
  useWakeLock();

  useEffect(() => {
    const on = () => setFs(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', on);
    document.body.classList.add('tablet-mode');
    // 이 화면에서 '홈 화면에 추가'하면 태블릿 모드가 전체화면 앱으로 열리도록
    const link = document.querySelector('link[rel="manifest"]') as HTMLLinkElement | null;
    const prev = link?.href;
    if (link) link.href = '/tablet.webmanifest';
    return () => {
      document.removeEventListener('fullscreenchange', on);
      document.body.classList.remove('tablet-mode');
      if (link && prev) link.href = prev;
    };
  }, []);

  const editable = canRun(db);
  const playable = (t?.matches ?? []).filter((m) => m.teamA.length && m.teamB.length);
  const rounds = useMemo(() => [...new Set(playable.map((m) => m.round))].sort((a, b) => a - b), [playable]);
  // 자동으로 진행 중인 라운드를 따라감 (직접 고른 라운드는 2분간 유지)
  const autoRound = rounds.find((r) => playable.some((m) => m.round === r && m.status !== 'done')) ?? rounds[rounds.length - 1];
  const round = pinned && now - pinned.at < 120000 && rounds.includes(pinned.round) ? pinned.round : autoRound;
  const ms = playable.filter((m) => m.round === round).sort((a, b) => a.court - b.court);

  const exit = () => {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    location.hash = '#/live';
  };
  const toggleFs = () => {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };

  const clock = new Date(now);
  const hh = String(clock.getHours()).padStart(2, '0');
  const mi = String(clock.getMinutes()).padStart(2, '0');

  return (
    <div className="tablet" style={{ '--ts': SCALES[scaleI] } as React.CSSProperties}>
      <header className="tb-top">
        <div className="tb-title">
          <span className="mini-ball spin" style={{ width: 'calc(30px * var(--ts))', height: 'calc(30px * var(--ts))' }}>
            <i />
          </span>
          <div>
            <b>{t?.name ?? '천보회 TENNIS LIVE'}</b>
            {t && <small>{TYPE_META[t.type].title}</small>}
          </div>
        </div>
        <div className="tb-clock">
          {hh}:{mi}
        </div>
        <div className="tb-tools">
          <div className="tb-size" role="group" aria-label="글씨 크기">
            <button onClick={() => setScale(scaleI - 1)} disabled={scaleI === 0} aria-label="글씨 작게">
              <span className="a-small">가</span>
            </button>
            <span className="tb-size-label">글씨</span>
            <button onClick={() => setScale(scaleI + 1)} disabled={scaleI === SCALES.length - 1} aria-label="글씨 크게">
              <span className="a-big">가</span>
            </button>
          </div>
          <button className="tb-tool" onClick={toggleFs}>
            {fs ? '창 모드' : '전체화면'}
          </button>
          <button className="tb-tool" onClick={exit}>
            나가기
          </button>
        </div>
      </header>

      {!fs && !standalone && !hideFsTip && (
        <div className="tb-fs-tip">
          <span>📺 경기장에 세워 둘 때는 전체화면으로 보세요</span>
          <button onClick={toggleFs}>전체화면으로 보기</button>
          <button className="x" onClick={() => setHideFsTip(true)} aria-label="닫기">
            ✕
          </button>
        </div>
      )}

      {t?.type === 'chungbaek' && <TeamScore t={t} />}

      <nav className="tb-views">
        <button className={view === 'courts' ? 'on' : ''} onClick={() => setView('courts')}>
          🎾 경기
        </button>
        <button className={view === 'next' ? 'on' : ''} onClick={() => setView('next')}>
          ⏭ 다음 경기
        </button>
        <button className={view === 'rank' ? 'on' : ''} onClick={() => setView('rank')}>
          📊 순위
        </button>
      </nav>

      {!t ? (
        <div className="tb-empty">
          <span className="core-ball" />
          <b>개설된 월례회가 없습니다</b>
        </div>
      ) : view === 'courts' && !playable.length ? (
        <PreGame t={t} />
      ) : view === 'courts' ? (
        <>
          <div className="tb-rounds">
            {rounds.map((r) => {
              const all = playable.filter((m) => m.round === r);
              const done = all.every((m) => m.status === 'done');
              const live = all.some((m) => m.status === 'live');
              return (
                <button key={r} className={(r === round ? 'on ' : '') + (done ? 'done' : live ? 'live' : '')} onClick={() => setPinned({ round: r, at: Date.now() })}>
                  {all[0]?.label?.replace(' · 부전승', '') ?? `${r}R`}
                  {done && <i>✓</i>}
                </button>
              );
            })}
          </div>
          <div className="tb-courts" style={{ '--n': Math.max(1, Math.min(ms.length, 3)), '--n2': Math.max(1, Math.min(ms.length, 2)) } as React.CSSProperties}>
            {ms.map((m) => (
              <TabletCourt key={m.id} t={t} m={m} editable={editable} />
            ))}
          </div>
          {!editable && <p className="tb-note">점수 입력은 운영진 로그인 후 가능합니다.</p>}
        </>
      ) : view === 'next' ? (
        <NextMatches t={t} current={round} />
      ) : (
        <div className="tb-rank" style={{ zoom: String(1.3 * SCALES[scaleI]) } as React.CSSProperties}>
          <Standings />
        </div>
      )}
    </div>
  );
}

function TeamScore({ t }: { t: Tournament }) {
  const { db } = useStore();
  const { swap, busy } = useSwapTeams();
  const s = teamScore(t);
  const total = s.blue + s.white;
  const sum = total || 1;
  const bluePct = total ? (s.blue / sum) * 100 : 50;
  return (
    <div className="tb-team">
      <div className={'tb-team-side blue' + (s.blue > s.white ? ' lead' : '')}>
        <span>{t.teams.blue.name}</span>
        <b key={'b' + s.blue} className="bump">
          {s.blue}
        </b>
      </div>
      <div className="tb-team-mid">
        <div className="tb-tug">
          <i className="blue" style={{ width: bluePct + '%' }} />
          <i className="white" style={{ width: 100 - bluePct + '%' }} />
          <span className="tug-ball" style={{ left: bluePct + '%' }} />
        </div>
        <small>
          {s.bw}승 · 무 {s.dr} · {s.ww}승
        </small>
        {canRun(db) && (
          <button className="tb-swap" onClick={swap} disabled={busy}>
            ⇄ 청·백 바꾸기
          </button>
        )}
      </div>
      <div className={'tb-team-side white' + (s.white > s.blue ? ' lead' : '')}>
        <b key={'w' + s.white} className="bump">
          {s.white}
        </b>
        <span>{t.teams.white.name}</span>
      </div>
    </div>
  );
}

function Names({ ids }: { ids: string[] }) {
  const get = useMemberMap();
  if (!ids.length) return <span className="tb-names tbd">미정</span>;
  return (
    <span className="tb-names">
      {ids.map((id) => (
        <span key={id}>{get(id)?.name ?? '?'}</span>
      ))}
    </span>
  );
}

function TabletCourt({ t, m, editable }: { t: Tournament; m: Match; editable: boolean }) {
  const s = t.settings;
  const c = useMatchControl(t, m);
  const gi = t.groups.findIndex((g) => g.id === m.groupId);
  const team = m.stage === 'team';
  const mm = Math.floor(c.remain / 60000);
  const ss = String(Math.floor((c.remain % 60000) / 1000)).padStart(2, '0');
  const pct = m.status === 'live' ? Math.min(100, (c.elapsed / c.limit) * 100) : m.status === 'done' ? 100 : 0;
  const tie = m.status === 'live' && (c.tiedForKO || (c.over && c.knockout && m.scoreA === m.scoreB));

  const row = (side: 'A' | 'B') => {
    const ids = side === 'A' ? m.teamA : m.teamB;
    const score = side === 'A' ? m.scoreA : m.scoreB;
    const win = m.winner === side;
    const tone = team ? (side === 'A' ? 'blue' : 'white') : '';
    return (
      <div className={'tbc-row ' + tone + (win ? ' win' : '')}>
        {team && <span className="tbc-tag">{side === 'A' ? t.teams.blue.name.replace('팀', '') : t.teams.white.name.replace('팀', '')}</span>}
        <Names ids={ids} />
        <b key={score + m.status} className="tbc-score bump">
          {m.status === 'scheduled' ? '–' : score}
        </b>
        {editable && m.status === 'live' && (
          <span className="tbc-btns">
            <button className="plus" onClick={() => c.add(side, 1)} aria-label="1점 추가">
              +
            </button>
            <button className="minus" onClick={() => c.add(side, -1)} aria-label="1점 빼기">
              −
            </button>
          </span>
        )}
        {win && <span className="tbc-win">승</span>}
      </div>
    );
  };

  return (
    <div className={'tbc ' + m.status}>
      <div className="tbc-head">
        <span className="tbc-court">
          {m.court}코트
          {gi >= 0 && <em>{groupLabel(t, gi)}</em>}
        </span>
        <span className={'tbc-state ' + m.status + (c.over ? ' over' : '')}>
          {m.status === 'scheduled' ? '대기' : m.status === 'live' ? (c.over ? '시간 종료' : `${mm}:${ss}`) : m.winner === 'D' ? '무승부' : '종료'}
        </span>
      </div>
      <div className="tbc-bar">
        <i style={{ width: pct + '%' }} className={c.over ? 'over' : ''} />
      </div>
      {row('A')}
      <div className="tbc-vs">VS</div>
      {row('B')}
      {editable && (
        <div className="tbc-actions">
          {m.status === 'scheduled' && (
            <button className="tbc-main" onClick={c.start}>
              ▶ 경기 시작 ({s.startScore}:{s.startScore})
            </button>
          )}
          {tie && (
            <>
              <button className="tbc-main" onClick={() => c.pickWinner('A')}>
                위 팀 승
              </button>
              <button className="tbc-main" onClick={() => c.pickWinner('B')}>
                아래 팀 승
              </button>
            </>
          )}
          {m.status === 'live' && !tie && (
            <button className={'tbc-sub' + (c.over ? ' urgent' : '')} onClick={c.timeout}>
              {c.over ? '⏱ 시간 종료 판정' : '현재 점수로 종료'}
            </button>
          )}
          {m.status === 'done' && (
            <button className="tbc-sub" onClick={c.reopen}>
              결과 수정
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function NextMatches({ t, current }: { t: Tournament; current: number }) {
  const playable = t.matches.filter((m) => m.teamA.length && m.teamB.length);
  const later = [...new Set(playable.filter((m) => m.round > current && m.status === 'scheduled').map((m) => m.round))].sort((a, b) => a - b).slice(0, 2);
  // 청백전: 아직 공개되지 않은 다음 라운드 안내
  const pendingTeamRound =
    t.type === 'chungbaek' && !later.length && current < t.settings.rounds ? current + 1 : null;
  return (
    <div className="tb-next">
      {later.map((r) => {
        const ms = playable.filter((m) => m.round === r).sort((a, b) => a.court - b.court);
        return (
          <section key={r}>
            <h3>{ms[0]?.label?.replace(' · 부전승', '') ?? `${r}R`} 대기</h3>
            <div className="tb-next-list">
              {ms.map((m) => (
                <div key={m.id} className="tb-next-item">
                  <span className="tbc-court">{m.court}코트</span>
                  <Names ids={m.teamA} />
                  <span className="tb-next-vs">vs</span>
                  <Names ids={m.teamB} />
                </div>
              ))}
            </div>
          </section>
        );
      })}
      {pendingTeamRound && (
        <div className="tb-empty">
          <span className="core-ball" />
          <b>{pendingTeamRound}R 대진 제출 대기</b>
          <small>양 팀 주장이 모두 제출하면 여기에 표시됩니다.</small>
        </div>
      )}
      {!later.length && !pendingTeamRound && (
        <div className="tb-empty">
          <b>남은 경기가 없습니다</b>
        </div>
      )}
    </div>
  );
}

/** 경기 시작 전: 팀 명단·참가자와 준비 상태를 크게 보여줌 */
function PreGame({ t }: { t: Tournament }) {
  if (t.type === 'chungbaek') {
    const assigned = t.teams.blue.memberIds.length + t.teams.white.memberIds.length;
    const d = t.draft;
    const b1 = t.lineups.some((l) => l.round === 1 && l.side === 'blue');
    const w1 = t.lineups.some((l) => l.round === 1 && l.side === 'white');
    const status = !assigned && !(d && !d.done)
      ? '선수 배정 전입니다'
      : d && !d.done
        ? `드래프트 진행 중 · ${d.pick + 1}번째 지명 (${d.order[d.pick] === 'blue' ? t.teams.blue.name : t.teams.white.name} 차례)`
        : '1R 대진 제출을 기다리는 중';
    return (
      <div className="tb-pre">
        <div className="tb-pre-status">
          <span className="core-ball" />
          <b>{status}</b>
          {assigned > 0 && !(d && !d.done) && (
            <span className="tb-pre-subs">
              <em className={b1 ? 'ok' : ''}>{t.teams.blue.name} {b1 ? '제출 완료' : '대기'}</em>
              <em className={w1 ? 'ok' : ''}>{t.teams.white.name} {w1 ? '제출 완료' : '대기'}</em>
            </span>
          )}
        </div>
        <div className="tb-roster">
          {(['blue', 'white'] as const).map((side) => (
            <div key={side} className={'tb-roster-team ' + side}>
              <div className="tb-roster-head">
                <b>{t.teams[side].name}</b>
                <span>{t.teams[side].memberIds.length + (t.teams[side].captainId ? 1 : 0)}명</span>
              </div>
              <RosterNames captain={t.teams[side].captainId} ids={t.teams[side].memberIds} />
            </div>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="tb-pre">
      <div className="tb-pre-status">
        <span className="core-ball" />
        <b>대진표 준비 중입니다</b>
        <small>참가 {t.participantIds.length}명</small>
      </div>
      {t.groups.length > 0 && (t.type === 'group' || t.type === 'league_tournament') ? (
        <div className="tb-roster">
          {t.groups.map((g, i) => (
            <div key={g.id} className="tb-roster-team">
              <div className="tb-roster-head">
                <b>{groupLabel(t, i)}</b>
                <span>{g.memberIds.length}명</span>
              </div>
              <RosterNames ids={g.memberIds} />
            </div>
          ))}
        </div>
      ) : (
        <div className="tb-roster">
          <div className="tb-roster-team wide">
            <RosterNames ids={t.participantIds} />
          </div>
        </div>
      )}
    </div>
  );
}

function RosterNames({ ids, captain }: { ids: string[]; captain?: string | null }) {
  const get = useMemberMap();
  if (!ids.length && !captain) return <p className="tb-roster-empty">아직 배정된 선수가 없습니다</p>;
  return (
    <div className="tb-roster-names">
      {captain && (
        <span className="cap">
          <em>주장</em>
          {get(captain)?.name}
        </span>
      )}
      {ids.map((id) => (
        <span key={id}>{get(id)?.name ?? '?'}</span>
      ))}
    </div>
  );
}
