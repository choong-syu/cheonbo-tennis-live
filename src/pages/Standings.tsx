import { groupLabel, useCurrent } from '../lib/store';
import { standings, teamScore, TIEBREAK_LABEL, type Row } from '../lib/standings';
import { Empty, PageTitle, Section, Team } from '../components/ui';
import { BracketView } from './Bracket';
import type { Tournament } from '../lib/types';

export default function Standings() {
  const { t } = useCurrent();
  if (!t) return <Empty title="개설된 월례회가 없습니다" />;
  const tb = t.settings.tiebreak.map((x) => TIEBREAK_LABEL[x]).join(' → ');
  const league = t.matches.filter((m) => m.stage === 'league');
  const ko = t.matches.filter((m) => m.stage === 'knockout');
  const isGroup = t.type === 'group' || t.type === 'league_tournament';
  const unitMode = t.type === 'fixed_doubles' || (isGroup && t.groupFormat === 'fixed') ? 'unit' : 'individual';

  return (
    <>
      <PageTitle kicker="순위표" title={`${t.name} 순위`}>
        승 {t.settings.pointsWin} · 무 {t.settings.pointsDraw} · 패 {t.settings.pointsLoss}점 · 순위 기준: {tb}
      </PageTitle>

      {t.type === 'chungbaek' && <ChungBaekBoard t={t} />}

      {isGroup &&
        t.groups.map((g, i) => (
          <Section key={g.id} title={`${groupLabel(t, i)} 리그 순위`} sub={unitMode === 'unit' ? '고정 파트너 팀별 성적' : '파트너가 바뀌어도 개인 성적이 누적됩니다'}>
            <Table rows={standings(t, league.filter((m) => m.groupId === g.id), unitMode)} highlight={t.type === 'league_tournament' ? t.advancePerGroup : 0} />
          </Section>
        ))}

      {(t.type === 'indiv_doubles' || t.type === 'fixed_doubles') && (
        <Section title={t.type === 'fixed_doubles' ? '고정 복식 팀 순위' : '개인 순위'}>
          <Table rows={standings(t, league, unitMode)} />
        </Section>
      )}

      {(t.type === 'tournament' || (t.type === 'league_tournament' && ko.length > 0)) && (
        <Section title="토너먼트" sub={<Champion t={t} />}>
          {ko.length ? <BracketView matches={ko} /> : <Empty title="대진이 아직 없습니다" />}
        </Section>
      )}
    </>
  );
}

function Champion({ t }: { t: Tournament }) {
  const ko = t.matches.filter((m) => m.stage === 'knockout');
  const final = ko.find((m) => !m.nextId);
  if (!final || final.status !== 'done' || !final.winner || final.winner === 'D') return <>결승 결과를 기다리는 중</>;
  return (
    <span className="champ">
      🏆 우승 <Team ids={final.winner === 'A' ? final.teamA : final.teamB} />
    </span>
  );
}

function ChungBaekBoard({ t }: { t: Tournament }) {
  const s = teamScore(t);
  const team = t.matches.filter((m) => m.stage === 'team');
  const total = t.settings.rounds * t.settings.courts;
  const done = team.filter((m) => m.status === 'done').length;
  const sum = s.blue + s.white || 1;
  return (
    <>
      <Section title="팀 승점" sub={`${done} / ${total} 경기 완료`}>
        <div className="tug">
          <div className="tug-labels">
            <span className="c-blue">
              {t.teams.blue.name} <b>{s.blue}</b>
            </span>
            <span>
              <b>{s.white}</b> {t.teams.white.name}
            </span>
          </div>
          <div className="tug-bar">
            <i className="blue" style={{ width: (s.blue / sum) * 100 + '%' }} />
            <i className="white" style={{ width: (s.white / sum) * 100 + '%' }} />
            <span className="tug-ball" style={{ left: (s.blue / sum) * 100 + '%' }} />
          </div>
          <p className="muted small">
            {t.teams.blue.name} {s.bw}승 · 무 {s.dr} · {t.teams.white.name} {s.ww}승
          </p>
        </div>
      </Section>
      <Section title="개인 성적" sub="청백전 개인 기여도 (팀 경기 결과 기준)">
        <Table rows={standings(t, team, 'individual')} tone={(id) => (t.teams.blue.memberIds.includes(id) || t.teams.blue.captainId === id ? 'blue' : 'white')} />
      </Section>
    </>
  );
}

function Table({ rows, highlight = 0, tone }: { rows: Row[]; highlight?: number; tone?: (id: string) => 'blue' | 'white' }) {
  if (!rows.length) return <p className="muted">완료된 경기가 없습니다.</p>;
  return (
    <div className="table-wrap">
      <table className="rank-table">
        <thead>
          <tr>
            <th>순위</th>
            <th className="left">선수</th>
            <th>경기</th>
            <th>승</th>
            <th>무</th>
            <th>패</th>
            <th>득실</th>
            <th>승점</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.key} className={(i < highlight ? 'adv ' : '') + (i === 0 ? 'first' : '')} style={{ animationDelay: i * 30 + 'ms' }}>
              <td>
                <span className={'rank r' + (i + 1)}>{i + 1}</span>
              </td>
              <td className="left">
                <Team ids={r.ids} tone={tone?.(r.ids[0])} />
              </td>
              <td>{r.played}</td>
              <td>{r.w}</td>
              <td>{r.d}</td>
              <td>{r.l}</td>
              <td className={r.gf - r.ga > 0 ? 'pos' : r.gf - r.ga < 0 ? 'neg' : ''}>{r.gf - r.ga > 0 ? '+' : ''}{r.gf - r.ga}</td>
              <td>
                <b>{r.pts}</b>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
