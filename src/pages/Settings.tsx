import { canRun, DEFAULT_SETTINGS, useCurrent, useStore } from '../lib/store';
import { TIEBREAK_LABEL } from '../lib/standings';
import { Locked, PageTitle, Section, Stepper } from '../components/ui';
import type { Settings, Tiebreak } from '../lib/types';
import { DropZone, Draggable } from '../lib/dnd';

export default function SettingsPage() {
  const { db, update, reset } = useStore();
  const { t, updateT } = useCurrent();
  const admin = canRun(db);
  if (!admin)
    return (
      <>
        <PageTitle kicker="운영 설정" title="운영 설정" />
        <Locked title="운영진 전용 메뉴입니다" />
      </>
    );
  const d = db.defaults;
  const setD = (fn: (s: Settings) => void) => update((x) => fn(x.defaults));

  const move = (list: Tiebreak[], i: number, dir: -1 | 1) => {
    const n = [...list];
    const j = i + dir;
    if (j < 0 || j >= n.length) return n;
    [n[i], n[j]] = [n[j], n[i]];
    return n;
  };

  return (
    <>
      <PageTitle kicker="운영 설정" title="운영 설정">
        새 월례회를 개설할 때 적용되는 기본값과 순위 결정 기준을 정합니다.
      </PageTitle>

      {t && (
        <Section title="순위 결정 기준" sub={`현재 대회(${t.name})에 적용 · 위에서부터 우선 적용 · ⠿를 끌어 순서 변경`}>
          <div className="tb-list">
            {t.settings.tiebreak.map((k, i) => (
              <DropZone
                key={k}
                id={'tb-' + k}
                className="tb-item"
                accept={(it) => it.type === 'tb' && it.id !== k}
                onDrop={(it) =>
                  updateT((x) => {
                    const list = x.settings.tiebreak.filter((y) => y !== it.id);
                    list.splice(i, 0, it.id as Tiebreak);
                    x.settings.tiebreak = list;
                  })
                }
              >
                <Draggable item={{ type: 'tb', id: k }} label={<b className="tb-ghost">{TIEBREAK_LABEL[k]}</b>}>
                  <span className="tb-handle" title="끌어서 순서 변경">⠿</span>
                </Draggable>
                <span className="tb-no">{i + 1}</span>
                <b>{TIEBREAK_LABEL[k]}</b>
                <span className="inline">
                  <button className="btn tiny ghost" disabled={i === 0} onClick={() => updateT((x) => void (x.settings.tiebreak = move(x.settings.tiebreak, i, -1)))}>
                    ▲
                  </button>
                  <button className="btn tiny ghost" disabled={i === t.settings.tiebreak.length - 1} onClick={() => updateT((x) => void (x.settings.tiebreak = move(x.settings.tiebreak, i, 1)))}>
                    ▼
                  </button>
                </span>
              </DropZone>
            ))}
          </div>
          <div className="settings-table mt">
            <div className="st-row">
              <span>승리 승점</span>
              <Stepper value={t.settings.pointsWin} min={1} max={5} onChange={(v) => updateT((x) => void (x.settings.pointsWin = v))} />
            </div>
            <div className="st-row">
              <span>무승부 승점</span>
              <Stepper value={t.settings.pointsDraw} min={0} max={3} onChange={(v) => updateT((x) => void (x.settings.pointsDraw = v))} />
            </div>
            <div className="st-row">
              <span>패배 승점</span>
              <Stepper value={t.settings.pointsLoss} min={0} max={2} onChange={(v) => updateT((x) => void (x.settings.pointsLoss = v))} />
            </div>
          </div>
        </Section>
      )}

      <Section title="새 월례회 기본값" right={<button className="btn tiny ghost" onClick={() => update((x) => void (x.defaults = DEFAULT_SETTINGS))}>초기값 복원</button>}>
        <div className="settings-table">
          <div className="st-row">
            <span>시작 시간</span>
            <input type="time" value={d.start} onChange={(e) => setD((s) => void (s.start = e.target.value))} />
          </div>
          <div className="st-row">
            <span>종료 시간</span>
            <input type="time" value={d.end} onChange={(e) => setD((s) => void (s.end = e.target.value))} />
          </div>
          <div className="st-row">
            <span>코트</span>
            <Stepper value={d.courts} min={1} max={12} suffix="개" onChange={(v) => setD((s) => void (s.courts = v))} />
          </div>
          <div className="st-row">
            <span>라운드</span>
            <Stepper value={d.rounds} min={1} max={20} suffix="회" onChange={(v) => setD((s) => void (s.rounds = v))} />
          </div>
          <div className="st-row">
            <span>일반 선수 배정</span>
            <Stepper value={d.draftNormal} min={1} max={10} suffix="분" onChange={(v) => setD((s) => void (s.draftNormal = v))} />
          </div>
          <div className="st-row">
            <span>최종 선수 배정</span>
            <Stepper value={d.draftFinal} min={1} max={15} suffix="분" onChange={(v) => setD((s) => void (s.draftFinal = v))} />
          </div>
          <div className="st-row">
            <span>경기 제한 시간</span>
            <Stepper value={d.matchLimit} min={5} max={60} step={5} suffix="분" onChange={(v) => setD((s) => void (s.matchLimit = v))} />
          </div>
          <div className="st-row">
            <span>시작 스코어</span>
            <Stepper value={d.startScore} min={0} max={3} suffix={`:${d.startScore}`} onChange={(v) => setD((s) => void (s.startScore = v))} />
          </div>
          <div className="st-row">
            <span>무승부 스코어</span>
            <Stepper value={d.drawAt} min={2} max={d.winGames - 1} suffix={`:${d.drawAt}`} onChange={(v) => setD((s) => void (s.drawAt = v))} />
          </div>
        </div>
      </Section>

      <Section title="체험 데이터">
        <button className="btn danger" onClick={() => confirm('모든 데이터를 체험용 기본 데이터로 초기화할까요?') && reset()}>
          체험 데이터로 초기화
        </button>
      </Section>
    </>
  );
}
