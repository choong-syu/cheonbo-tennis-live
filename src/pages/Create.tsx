import { GROUP_NAME_PRESETS, TYPE_META, canRun, canSeeGrade, groupLabel, newTournament, uid, useCurrent, useStore } from '../lib/store';
import type { GroupFormat, GroupNaming, TournamentType } from '../lib/types';
import type { ReactNode } from 'react';
import { Locked, PageTitle, Section, Segmented, Stepper } from '../components/ui';
import { roundsFromTime } from '../lib/schedule';

const FORMAT_LABEL: Record<GroupFormat, string> = {
  singles: '단식 풀리그',
  fixed: '고정 파트너 복식 리그',
  rotate: '파트너 순환 복식 리그',
};

export default function Create() {
  const { db, update } = useStore();
  const { t, updateT } = useCurrent();
  const editable = canRun(db);

  const createNew = () => {
    if (!confirm('새 월례회를 개설할까요? 현재 대회는 경기 기록에 보관됩니다.')) return;
    update((d) => {
      const nt = newTournament(t?.type ?? 'chungbaek', d.defaults, d.members.filter((m) => m.active).map((m) => m.id));
      d.tournaments.unshift(nt);
      d.currentId = nt.id;
    });
  };

  if (!t)
    return (
      <>
        <PageTitle kicker="새로운 월례회 개설" title="대회 개설" />
        <button className="btn primary" onClick={createNew} disabled={!editable}>
          ＋ 새 월례회 개설
        </button>
      </>
    );

  const hasMatches = t.matches.length > 0;
  const setType = (type: TournamentType) => {
    if (type === t.type) return;
    if (hasMatches && !confirm('경기 방식을 바꾸면 생성된 대진과 결과가 초기화됩니다. 계속할까요?')) return;
    updateT((x) => {
      x.type = type;
      x.matches = [];
      x.lineups = [];
      x.draft = null;
      if ((type === 'group' || type === 'league_tournament') && x.groups.length === 0) makeGroups(x, 2);
    });
  };

  const makeGroups = (x: typeof t, n: number) => {
    const ids = x.participantIds;
    const old = x.groups;
    x.groups = Array.from({ length: n }, (_, i) => ({
      id: old[i]?.id ?? uid(),
      name: '',
      memberIds: [],
      courts: old[i]?.courts ?? [],
    }));
    const size = Math.ceil(ids.length / n);
    ids.forEach((id, i) => x.groups[Math.min(n - 1, Math.floor(i / size))].memberIds.push(id));
  };

  const s = t.settings;
  const calc = roundsFromTime(s.start, s.end, s.matchLimit);
  const isGroup = t.type === 'group' || t.type === 'league_tournament';
  const perGame = t.type === 'chungbaek' || t.type === 'indiv_doubles' || (isGroup && t.groupFormat === 'rotate') ? 4 : t.type === 'fixed_doubles' || (isGroup && t.groupFormat === 'fixed') || (t.type === 'tournament' && t.knockoutUnit === 'doubles') ? 4 : 2;
  const slots = s.courts * s.rounds * perGame;
  const avg = t.participantIds.length ? (slots / t.participantIds.length).toFixed(1) : '0';

  return (
    <>
      <PageTitle kicker="새로운 월례회 개설" title="대회 개설">
        대회 운영 방식을 고르고 기본 설정을 정합니다. 모든 설정은 월례회마다 바꿀 수 있습니다.
      </PageTitle>

      {!editable && <Locked title="대회 개설은 운영진만 할 수 있어요">현재 설정은 읽기 전용으로 표시됩니다.</Locked>}

      <Section
        title="1. 대회 유형 선택"
        sub="이번 달 월례회의 운영 방식을 선택하세요."
        right={
          <button className="btn small ghost" onClick={createNew} disabled={!editable}>
            ＋ 새 월례회
          </button>
        }
      >
        <div className="type-grid">
          {(Object.keys(TYPE_META) as TournamentType[]).map((k) => (
            <button key={k} className={'type-card' + (t.type === k ? ' on' : '')} disabled={!editable} onClick={() => setType(k)}>
              <span className="type-icon">{TYPE_META[k].icon}</span>
              <b>{TYPE_META[k].title}</b>
              <small>{TYPE_META[k].desc}</small>
              {t.type === k && <span className="type-check">✓</span>}
            </button>
          ))}
        </div>
        <div className="selected-bar">
          <span className="kicker-sm">선택된 경기 운영 방식</span>
          <b>{TYPE_META[t.type].title}</b>
          <span className="muted">{TYPE_META[t.type].detail}</span>
        </div>
      </Section>

      <Section title="2. 기본 정보">
        <div className="form-grid">
          <label className="field">
            <span>대회명</span>
            <input value={t.name} disabled={!editable} onChange={(e) => updateT((x) => void (x.name = e.target.value))} />
          </label>
          <label className="field">
            <span>날짜</span>
            <input type="date" value={t.date} disabled={!editable} onChange={(e) => updateT((x) => void (x.date = e.target.value))} />
          </label>
          <div className="field">
            <span>참가 인원</span>
            <div className="big-num">
              {t.participantIds.length}
              <small>명</small>
              <a href="#/members" className="link small">
                참가자 선택 →
              </a>
            </div>
          </div>
        </div>
      </Section>

      {t.type === 'chungbaek' && (
        <Section title="3. 청백전 설정" sub="양 팀 이름과 주장을 정합니다. 선수 배정은 팀·조 편성 메뉴의 드래프트로 진행합니다.">
          <div className="form-grid">
            {(['blue', 'white'] as const).map((side) => (
              <div key={side} className={'team-setup ' + side}>
                <label className="field">
                  <span>{side === 'blue' ? '청팀' : '백팀'} 이름</span>
                  <input value={t.teams[side].name} disabled={!editable} onChange={(e) => updateT((x) => void (x.teams[side].name = e.target.value))} />
                </label>
                <label className="field">
                  <span>주장</span>
                  <select
                    value={t.teams[side].captainId ?? ''}
                    disabled={!editable}
                    onChange={(e) =>
                      updateT((x) => {
                        const v = e.target.value || null;
                        const other = side === 'blue' ? 'white' : 'blue';
                        if (v && x.teams[other].captainId === v) x.teams[other].captainId = null;
                        x.teams[side].captainId = v;
                        x.teams.blue.memberIds = x.teams.blue.memberIds.filter((id) => id !== v);
                        x.teams.white.memberIds = x.teams.white.memberIds.filter((id) => id !== v);
                      })
                    }
                  >
                    <option value="">선택</option>
                    {t.participantIds.map((id) => (
                      <option key={id} value={id}>
                        {db.members.find((m) => m.id === id)?.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            ))}
          </div>
        </Section>
      )}

      {isGroup && (
        <Section title="3. 조별 리그전 설정" sub="참가 인원에 따라 C조·D조를 추가할 수 있습니다.">
          <div className="setup-rows">
            <div className="setup-row">
              <span className="setup-label">참가 인원</span>
              <b className="big-num">
                {t.participantIds.length}
                <small>명</small>
              </b>
            </div>
            <div className="setup-row">
              <span className="setup-label">리그 조 편성</span>
              <Segmented
                value={t.groups.length || 2}
                disabled={!editable}
                options={[2, 3, 4].map((n) => ({ value: n, label: `${n}개 조` }))}
                onChange={(n) => updateT((x) => makeGroups(x, n))}
              />
            </div>
            <div className="group-preview">
              {t.groups.map((g, i) => (
                <div key={g.id} className="group-pill">
                  <b>{groupLabel(t, i)}</b>
                  <span>{g.memberIds.length}명</span>
                </div>
              ))}
            </div>
            <div className="setup-row">
              <span className="setup-label">조 명칭</span>
              <Segmented<GroupNaming>
                value={t.naming}
                disabled={!editable}
                options={[
                  { value: 'alpha', label: 'A조·B조' },
                  { value: 'beast', label: '청룡·백호' },
                  { value: 'number', label: '1조·2조' },
                  { value: 'custom', label: '직접 입력' },
                ]}
                onChange={(v) => updateT((x) => void (x.naming = v))}
              />
            </div>
            {t.naming === 'custom' && (
              <div className="custom-names">
                {t.groups.map((g, i) => (
                  <input
                    key={g.id}
                    placeholder={GROUP_NAME_PRESETS.number[i]}
                    value={t.customNames[i] ?? ''}
                    disabled={!editable}
                    onChange={(e) => updateT((x) => void (x.customNames[i] = e.target.value))}
                  />
                ))}
              </div>
            )}
            {canSeeGrade(db) && (
            <p className="note">
              💡 실력 등급과 참가 조가 같게 인식되지 않도록 조 명칭을 바꿀 수 있습니다. 다만 실력별 리그를 운영하면 상대적 수준을 추측하는 것까지 완전히 막을 수는 없습니다.
            </p>
            )}
            <div className="setup-row col">
              <span className="setup-label">조별 경기 방식</span>
              <div className="format-list">
                {(Object.keys(FORMAT_LABEL) as GroupFormat[]).map((f) => (
                  <button key={f} className={'format-item' + (t.groupFormat === f ? ' on' : '')} disabled={!editable} onClick={() => updateT((x) => void ((x.groupFormat = f), (x.matches = [])))}>
                    <span className="radio" />
                    {f === 'rotate' && <span className="tag">rotate</span>}
                    {FORMAT_LABEL[f]}
                  </button>
                ))}
              </div>
            </div>
            {t.type === 'league_tournament' && (
              <div className="setup-row">
                <span className="setup-label">조별 본선 진출</span>
                <Stepper value={t.advancePerGroup} min={1} max={4} suffix="명/팀" disabled={!editable} onChange={(v) => updateT((x) => void (x.advancePerGroup = v))} />
              </div>
            )}
          </div>
          <div className="selected-bar">
            <span className="kicker-sm">현재 선택된 운영 방식</span>
            <b>
              {t.groups.length}개 조 · {FORMAT_LABEL[t.groupFormat]}
            </b>
            <span className="muted">실제 경기 수는 코트 수, 운영 시간, 선수별 출전 목표에 따라 결정됩니다. 조별 인원과 소속 선수는 팀·조 편성에서 자유롭게 변경하세요.</span>
          </div>
        </Section>
      )}

      {t.type === 'tournament' && (
        <Section title="3. 토너먼트 설정">
          <div className="setup-row">
            <span className="setup-label">경기 단위</span>
            <Segmented
              value={t.knockoutUnit}
              disabled={!editable}
              options={[
                { value: 'singles', label: '단식' },
                { value: 'doubles', label: '복식 (고정 파트너)' },
              ]}
              onChange={(v) => updateT((x) => void ((x.knockoutUnit = v), (x.matches = [])))}
            />
          </div>
        </Section>
      )}

      {t.type === 'league_tournament' && (
        <Section title="본선 토너먼트 설정">
          <div className="setup-row">
            <span className="setup-label">본선 경기 단위</span>
            <Segmented
              value={t.groupFormat === 'singles' ? 'singles' : t.knockoutUnit}
              disabled={!editable || t.groupFormat === 'singles'}
              options={[
                { value: 'singles', label: '단식' },
                { value: 'doubles', label: '복식' },
              ]}
              onChange={(v) => updateT((x) => void (x.knockoutUnit = v))}
            />
          </div>
          <p className="note">파트너 순환 리그 후 본선은 진출자끼리 랜덤 파트너로 자동 구성됩니다.</p>
        </Section>
      )}

      <Section title={(t.type === 'chungbaek' || isGroup || t.type === 'tournament' ? '4' : '3') + '. 이번 월례회 기본 설정'} sub="모든 설정은 향후 월례회마다 변경할 수 있습니다.">
        <div className="settings-table">
          <Row label="경기 유형">
            <b>{TYPE_META[t.type].title}</b>
          </Row>
          <Row label="시작 시간">
            <input type="time" value={s.start} disabled={!editable} onChange={(e) => updateT((x) => void (x.settings.start = e.target.value))} />
          </Row>
          <Row label="종료 시간">
            <input type="time" value={s.end} disabled={!editable} onChange={(e) => updateT((x) => void (x.settings.end = e.target.value))} />
          </Row>
          <Row label="운영 시간">
            <b>{calc.total}분</b>
          </Row>
          <Row label="참가 인원">
            <b>{t.participantIds.length}명</b>
          </Row>
          <Row label="코트">
            <Stepper value={s.courts} min={1} max={12} suffix="개" disabled={!editable} onChange={(v) => updateT((x) => void (x.settings.courts = v))} />
          </Row>
          <Row label="라운드">
            <div className="inline">
              <Stepper value={s.rounds} min={1} max={20} suffix="회" disabled={!editable} onChange={(v) => updateT((x) => void (x.settings.rounds = v))} />
              <button className="btn tiny ghost" disabled={!editable} onClick={() => updateT((x) => void (x.settings.rounds = calc.rounds))}>
                시간 기준 자동 ({calc.rounds}회)
              </button>
            </div>
          </Row>
          {t.type === 'chungbaek' && (
            <>
              <Row label="일반 선수 배정">
                <Stepper value={s.draftNormal} min={1} max={10} suffix="분" disabled={!editable} onChange={(v) => updateT((x) => void (x.settings.draftNormal = v))} />
              </Row>
              <Row label="최종 선수 배정">
                <Stepper value={s.draftFinal} min={1} max={15} suffix="분" disabled={!editable} onChange={(v) => updateT((x) => void (x.settings.draftFinal = v))} />
              </Row>
            </>
          )}
          <Row label="경기 제한 시간">
            <Stepper value={s.matchLimit} min={5} max={60} step={5} suffix="분" disabled={!editable} onChange={(v) => updateT((x) => void (x.settings.matchLimit = v))} />
          </Row>
          <Row label="시작 스코어">
            <Stepper value={s.startScore} min={0} max={3} suffix={`:${s.startScore}`} disabled={!editable} onChange={(v) => updateT((x) => void (x.settings.startScore = v))} />
          </Row>
          <Row label="승리 게임 수">
            <Stepper value={s.winGames} min={3} max={8} suffix="게임 선취" disabled={!editable} onChange={(v) => updateT((x) => void ((x.settings.winGames = v), (x.settings.drawAt = Math.min(x.settings.drawAt, v - 1))))} />
          </Row>
          <Row label={`${s.drawAt}:${s.drawAt} 도달`}>
            <div className="inline">
              <b>즉시 무승부</b>
              <Stepper value={s.drawAt} min={2} max={s.winGames - 1} disabled={!editable} onChange={(v) => updateT((x) => void (x.settings.drawAt = v))} />
            </div>
          </Row>
          {canSeeGrade(db) && (
          <Row label="실력 등급 공개">
            <span className="lock-badge">🔒 비공개 (권한 관리에서 열람자 지정)</span>
          </Row>
          )}
        </div>
        <div className="capacity">
          <div>
            <span className="kicker-sm">경기 용량 계산</span>
            <p>
              코트 {s.courts} × 라운드 {s.rounds} = <b>{s.courts * s.rounds}경기</b> · 1인 평균 출전 <b>{avg}경기</b>
            </p>
          </div>
          <a className="btn primary" href={t.type === 'chungbaek' || isGroup || t.type === 'fixed_doubles' || t.type === 'tournament' ? '#/teams' : '#/bracket'}>
            다음: {t.type === 'chungbaek' || isGroup ? '팀·조 편성' : t.type === 'fixed_doubles' || t.type === 'tournament' ? '파트너 편성' : '대진표 생성'} →
          </a>
        </div>
      </Section>
    </>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="st-row">
      <span>{label}</span>
      <div>{children}</div>
    </div>
  );
}

