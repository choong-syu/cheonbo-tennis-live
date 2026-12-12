import { useEffect, useState } from 'react';
import { canRun, groupLabel, useCurrent, useStore } from '../lib/store';
import { teamScore } from '../lib/standings';
import { useMatchControl } from '../lib/matchControl';
import { Empty, PageTitle, Team } from '../components/ui';
import type { Match, Tournament } from '../lib/types';

export default function Live() {
  const { db } = useStore();
  const { t } = useCurrent();
  const [round, setRound] = useState<number | null>(null);
  if (!t) return <Empty title="개설된 월례회가 없습니다" action={<a className="btn primary" href="#/create">대회 개설</a>} />;
  const playable = t.matches.filter((m) => m.teamA.length && m.teamB.length);
  if (!playable.length)
    return (
      <>
        <PageTitle kicker="실시간 경기" title="코트 현황" />
        <Empty title="아직 진행할 경기가 없습니다" action={<a className="btn primary" href="#/bracket">대진표 만들기</a>}>
          대진표에서 경기를 생성하거나 공개하면 여기에 코트별로 표시됩니다.
        </Empty>
      </>
    );
  const rounds = [...new Set(playable.map((m) => m.round))].sort((a, b) => a - b);
  const firstOpen = rounds.find((r) => playable.some((m) => m.round === r && m.status !== 'done')) ?? rounds[rounds.length - 1];
  const cur = round && rounds.includes(round) ? round : firstOpen;
  const ms = playable.filter((m) => m.round === cur).sort((a, b) => a.court - b.court);
  const editable = canRun(db); // 점수 입력은 운영진만

  return (
    <>
      <PageTitle kicker="실시간 경기" title="코트 현황">
        {t.settings.startScore}:{t.settings.startScore} 시작 · {t.settings.winGames}게임 선취 · {t.settings.drawAt}:{t.settings.drawAt} 즉시 무승부 · 제한 {t.settings.matchLimit}분
      </PageTitle>
      {t.type === 'chungbaek' && <TeamBoard t={t} />}
      <div className="round-tabs">
        {rounds.map((r) => {
          const all = playable.filter((m) => m.round === r);
          const done = all.every((m) => m.status === 'done');
          const live = all.some((m) => m.status === 'live');
          return (
            <button key={r} className={(r === cur ? 'on ' : '') + (done ? 'done' : live ? 'live' : '')} onClick={() => setRound(r)}>
              {all[0]?.label?.replace(' · 부전승', '') ?? `R${r}`}
              {live && <i className="pulse" />}
            </button>
          );
        })}
      </div>
      <div className="court-grid">
        {ms.map((m) => (
          <CourtCard key={m.id} t={t} m={m} editable={editable} />
        ))}
      </div>
    </>
  );
}

function TeamBoard({ t }: { t: Tournament }) {
  const s = teamScore(t);
  const lead = s.blue > s.white ? 'blue' : s.white > s.blue ? 'white' : null;
  return (
    <div className="team-board">
      <div className={'tb-side blue' + (lead === 'blue' ? ' lead' : '')}>
        <span>{t.teams.blue.name}</span>
        <b key={'b' + s.blue} className="bump">
          {s.blue}
        </b>
        <small>{s.bw}승</small>
      </div>
      <div className="tb-mid">
        <span className="tb-ball" />
        <small>무 {s.dr}</small>
      </div>
      <div className={'tb-side white' + (lead === 'white' ? ' lead' : '')}>
        <span>{t.teams.white.name}</span>
        <b key={'w' + s.white} className="bump">
          {s.white}
        </b>
        <small>{s.ww}승</small>
      </div>
    </div>
  );
}

function CourtCard({ t, m, editable }: { t: Tournament; m: Match; editable: boolean }) {
  const s = t.settings;
  const { start, add, timeout, reopen, pickWinner, remain, over, knockout, tiedForKO, elapsed, limit } = useMatchControl(t, m);
  const gi = t.groups.findIndex((g) => g.id === m.groupId);
  const toneA = m.stage === 'team' ? 'blue' : undefined;
  const toneB = m.stage === 'team' ? 'white' : undefined;

  const mm = Math.floor(remain / 60000);
  const ss = String(Math.floor((remain % 60000) / 1000)).padStart(2, '0');
  const pct = m.status === 'live' ? Math.min(100, (elapsed / limit) * 100) : m.status === 'done' ? 100 : 0;

  return (
    <div className={'court-card ' + m.status + (m.winner ? ' w-' + m.winner : '')}>
      <div className="cc-head">
        <span className="court-badge">
          COURT {m.court}
          {gi >= 0 && <em>{groupLabel(t, gi)}</em>}
          {m.label && <em>{m.label}</em>}
        </span>
        <span className={'cc-state ' + m.status}>
          {m.status === 'scheduled' ? '대기' : m.status === 'live' ? (over ? '시간 종료' : `● ${mm}:${ss}`) : m.winner === 'D' ? '무승부' : '종료'}
        </span>
      </div>
      <div className="cc-progress">
        <i style={{ width: pct + '%' }} className={over ? 'over' : ''} />
      </div>
      <div className="cc-body">
        <Side ids={m.teamA} tone={toneA} score={m.scoreA} win={m.winner === 'A'} show={m.status !== 'scheduled'} canEdit={editable && m.status === 'live'} onAdd={(d) => add('A', d)} />
        <div className="cc-vs">
          <span className="vs-ball" />
        </div>
        <Side ids={m.teamB} tone={toneB} score={m.scoreB} win={m.winner === 'B'} show={m.status !== 'scheduled'} canEdit={editable && m.status === 'live'} onAdd={(d) => add('B', d)} />
      </div>
      {editable && (
        <div className="cc-actions">
          {m.status === 'scheduled' && (
            <button className="btn primary block" onClick={start}>
              ▶ 경기 시작 ({s.startScore}:{s.startScore})
            </button>
          )}
          {m.status === 'live' && (tiedForKO || (over && knockout && m.scoreA === m.scoreB)) && (
            <div className="tiebreak">
              <span>토너먼트 동점 · 타이브레이크 승자</span>
              <button className="btn small" onClick={() => pickWinner('A')}>
                왼쪽 승
              </button>
              <button className="btn small" onClick={() => pickWinner('B')}>
                오른쪽 승
              </button>
            </div>
          )}
          {m.status === 'live' && over && !(knockout && m.scoreA === m.scoreB) && (
            <button className="btn primary block" onClick={timeout}>
              ⏱ 시간 종료 판정 ({m.scoreA > m.scoreB ? '왼쪽 승' : m.scoreB > m.scoreA ? '오른쪽 승' : '무승부'})
            </button>
          )}
          {m.status === 'live' && !over && (
            <button className="btn ghost small" onClick={timeout} disabled={knockout && m.scoreA === m.scoreB}>
              현재 스코어로 종료
            </button>
          )}
          {m.status === 'done' && (
            <button className="btn ghost small" onClick={reopen}>
              결과 수정
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Side({ ids, tone, score, win, show, canEdit, onAdd }: { ids: string[]; tone?: 'blue' | 'white'; score: number; win: boolean; show: boolean; canEdit: boolean; onAdd: (d: number) => void }) {
  return (
    <div className={'cc-side' + (win ? ' win' : '') + (tone ? ' ' + tone : '')}>
      <Team ids={ids} tone={tone} />
      <div className="cc-score-wrap">
        {canEdit && (
          <button className="sc-btn minus" onClick={() => onAdd(-1)} aria-label="점수 감소">
            −
          </button>
        )}
        <b key={score} className={'cc-score' + (show ? ' bump' : '')}>
          {show ? score : '-'}
        </b>
        {canEdit && (
          <button className="sc-btn plus" onClick={() => onAdd(1)} aria-label="점수 증가">
            +
          </button>
        )}
      </div>
      {win && <span className="win-tag">🎾 WIN</span>}
    </div>
  );
}
