import { canEditGrade, canSeeGrade, useStore } from '../lib/store';
import type { Grade } from '../lib/types';
import { Locked, PageTitle, Section, Segmented } from '../components/ui';

export default function Grades() {
  const { db, update } = useStore();
  if (!canSeeGrade(db))
    return (
      <>
        <PageTitle kicker="비공개 등급" title="내부 실력 등급" />
        <Locked title="비공개 정보입니다">내부 실력 등급은 최고관리자와 허가된 임원만 열람할 수 있습니다. 일반 회원에게는 절대 공개되지 않습니다.</Locked>
      </>
    );
  const edit = canEditGrade(db);
  const count = (g: Grade) => db.members.filter((m) => m.grade === g && m.active).length;
  const total = db.members.filter((m) => m.active).length || 1;

  return (
    <>
      <PageTitle kicker="비공개 등급" title="내부 실력 등급">
        균형 있는 팀 편성을 위한 내부 자료입니다. 내부 A등급이라고 해서 반드시 A조에 배정되지 않습니다.
      </PageTitle>
      <div className="confidential">🔒 CONFIDENTIAL · 화면 공유·캡처에 주의하세요</div>
      {db.members.length === 0 && <p className="note">아직 회원이 없습니다. 회원 관리의 ‘명단 일괄 입력’으로 이름·연령대·등급을 한 번에 넣을 수 있습니다.</p>}
      <p className="note">🔐 등급은 서버 DB에 별도로 저장되며, 최고관리자와 허가된 임원이 로그인했을 때만 전송됩니다. 일반 회원의 화면·데이터에는 포함되지 않습니다.</p>
      <Section title="등급 분포">
        <div className="dist">
          {(['A', 'B', 'C'] as Grade[]).map((g) => (
            <div key={g} className={'dist-bar g-' + g}>
              <span>{g}등급</span>
              <div className="bar">
                <i style={{ width: (count(g) / total) * 100 + '%' }} />
              </div>
              <b>{count(g)}명</b>
            </div>
          ))}
        </div>
      </Section>
      <Section title="회원별 등급" sub={edit ? '등급을 눌러 변경합니다.' : '열람 전용 권한입니다. 변경은 허가된 관리자만 가능합니다.'}>
        <div className="grade-list">
          {db.members.map((m) => (
            <div key={m.id} className={'grade-row' + (m.active ? '' : ' inactive')}>
              <b>{m.name}</b>
              <span className="muted small">{m.ageGroup}</span>
              {!m.grade && <span className="small warn-text">미지정</span>}
              <Segmented<Grade>
                value={m.grade as Grade}
                disabled={!edit}
                options={(['A', 'B', 'C'] as Grade[]).map((g) => ({ value: g, label: g }))}
                onChange={(g) => update((d) => void (d.members.find((x) => x.id === m.id)!.grade = g))}
              />
            </div>
          ))}
        </div>
      </Section>
    </>
  );
}
