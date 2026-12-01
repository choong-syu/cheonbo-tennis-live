import { ROLE_META, useStore } from '../lib/store';
import type { Permissions, Role } from '../lib/types';
import { Locked, PageTitle, Section, Toggle } from '../components/ui';

const ROWS: [string, string, string][] = [
  ['명칭', 'A·B·C 등급', 'A조·B조 등'],
  ['사용 목적', '균형 있는 팀 편성', '대회 진행'],
  ['열람 권한', '최고관리자 및 허가된 임원', '일반 회원 포함'],
  ['변경 권한', '허가된 관리자', '대회 운영진'],
  ['일반 회원 공개', '절대 비공개', '공개 가능'],
  ['주장 열람', '별도 권한이 없으면 불가', '가능'],
];

const PERM_LABEL: Record<keyof Permissions, string> = {
  officerSeesGrade: '임원 — 내부 등급 열람',
  officerEditsGrade: '임원 — 내부 등급 변경',
  captainSeesGrade: '주장 — 내부 등급 열람 (별도 권한)',
  officerRunsEvent: '임원 — 대회 운영(개설·대진·점수 입력)',
};

export default function Perms() {
  const { db, update } = useStore();
  const isSuper = db.role === 'super';
  return (
    <>
      <PageTitle kicker="권한 관리" title="역할별 권한">
        회원의 자존심과 개인정보 보호를 위해 내부 실력 등급과 대회 참가 조를 분리해 관리합니다.
      </PageTitle>
      <Section title="내부 등급 vs 대회 참가 조">
        <div className="table-wrap">
          <table className="cmp-table">
            <thead>
              <tr>
                <th>구분</th>
                <th>🔒 내부 실력 등급</th>
                <th>🎾 대회 참가 조</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r) => (
                <tr key={r[0]}>
                  <th>{r[0]}</th>
                  <td>{r[1]}</td>
                  <td>{r[2]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
      <Section title="권한 설정" sub={isSuper ? '최고관리자만 변경할 수 있습니다.' : undefined}>
        {!isSuper && <Locked title="최고관리자 전용">현재 권한 설정은 읽기 전용입니다.</Locked>}
        <div className="perm-list">
          {(Object.keys(PERM_LABEL) as (keyof Permissions)[]).map((k) => (
            <div key={k} className="perm-row">
              <span>{PERM_LABEL[k]}</span>
              <Toggle checked={db.perms[k]} disabled={!isSuper} onChange={(v) => update((d) => void (d.perms[k] = v))} />
            </div>
          ))}
        </div>
      </Section>
      <Section title="체험용 보기 권한" sub="역할을 바꿔 각 회원에게 화면이 어떻게 보이는지 확인하세요. 실제 서비스에서는 로그인 계정에 따라 자동 적용됩니다.">
        <div className="role-cards">
          {(Object.keys(ROLE_META) as Role[]).map((r) => (
            <button key={r} className={'role-card' + (db.role === r ? ' on' : '')} onClick={() => update((d) => void (d.role = r))}>
              <b>{ROLE_META[r].label}</b>
            </button>
          ))}
        </div>
      </Section>
    </>
  );
}
