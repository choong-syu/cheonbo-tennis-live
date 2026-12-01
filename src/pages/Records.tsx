import { canRun, groupLabel, TYPE_META, useCurrent, useStore } from '../lib/store';
import { teamScore } from '../lib/standings';
import { Empty, PageTitle, Section, Team } from '../components/ui';

export default function Records() {
  const { db, update } = useStore();
  const { t } = useCurrent();
  const done = (t?.matches ?? []).filter((m) => m.status === 'done' && m.teamA.length && m.teamB.length).sort((a, b) => b.round - a.round || a.court - b.court);
  const admin = canRun(db);

  return (
    <>
      <PageTitle kicker="경기 기록" title="경기 기록">
        이번 월례회 결과와 지난 월례회를 확인합니다.
      </PageTitle>
      {t && (
        <Section title={`${t.name} 경기 결과`} sub={`${done.length}경기 완료`}>
          {done.length ? (
            <div className="match-list">
              {done.map((m) => {
                const gi = t.groups.findIndex((g) => g.id === m.groupId);
                const tone = m.stage === 'team';
                return (
                  <div key={m.id} className="match-row done">
                    <span className="court-no">
                      {m.label?.replace(' · 부전승', '') ?? `R${m.round}`} · 코트 {m.court}
                      {gi >= 0 && <em>{groupLabel(t, gi)}</em>}
                    </span>
                    <span className={m.winner === 'A' ? 'w' : ''}>
                      <Team ids={m.teamA} tone={tone ? 'blue' : undefined} />
                    </span>
                    <span className="score-mini">
                      {m.scoreA} : {m.scoreB}
                      {m.winner === 'D' && <em>무</em>}
                    </span>
                    <span className={m.winner === 'B' ? 'w' : ''}>
                      <Team ids={m.teamB} tone={tone ? 'white' : undefined} />
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <Empty title="아직 완료된 경기가 없습니다" />
          )}
        </Section>
      )}

      <Section title="월례회 보관함" sub="대회를 선택하면 현재 대회로 전환됩니다.">
        <div className="archive">
          {db.tournaments.map((x) => {
            const d = x.matches.filter((m) => m.status === 'done').length;
            const ts = x.type === 'chungbaek' ? teamScore(x) : null;
            return (
              <div key={x.id} className={'archive-item' + (x.id === db.currentId ? ' on' : '')}>
                <div>
                  <b>{x.name}</b>
                  <span className="muted small">
                    {x.date} · {TYPE_META[x.type].title} · {x.participantIds.length}명 · {d}경기
                    {ts && ` · ${x.teams.blue.name} ${ts.blue} : ${ts.white} ${x.teams.white.name}`}
                  </span>
                </div>
                <div className="inline">
                  {x.id !== db.currentId && (
                    <button className="btn tiny ghost" onClick={() => update((dd) => void (dd.currentId = x.id))}>
                      열기
                    </button>
                  )}
                  {x.id === db.currentId && <span className="badge">현재</span>}
                  {admin && db.tournaments.length > 1 && (
                    <button
                      className="btn tiny danger"
                      onClick={() =>
                        confirm(`'${x.name}'을(를) 삭제할까요?`) &&
                        update((dd) => {
                          dd.tournaments = dd.tournaments.filter((y) => y.id !== x.id);
                          if (dd.currentId === x.id) dd.currentId = dd.tournaments[0]?.id ?? null;
                        })
                      }
                    >
                      삭제
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Section>
    </>
  );
}
