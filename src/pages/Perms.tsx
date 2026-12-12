import { useEffect, useState } from 'react';
import { api, ROLE_META, useStore } from '../lib/store';
import type { Permissions, Role } from '../lib/types';
import { Locked, PageTitle, Section, Toggle } from '../components/ui';

const ROWS: [string, string, string][] = [
  ['명칭', 'A·B·C 등급', 'A조·B조 등'],
  ['사용 목적', '균형 있는 팀 편성', '대회 진행'],
  ['열람 권한', '최고관리자만', '일반 회원 포함'],
  ['변경 권한', '최고관리자만', '대회 운영진'],
  ['임원·주장 열람', '불가', '가능'],
  ['일반 회원 공개', '절대 비공개', '공개 가능'],
];

const PERM_LABEL: Partial<Record<keyof Permissions, string>> = {
  officerRunsEvent: '임원 — 대회 운영(개설·편성·대진·점수 입력)',
};

export default function Perms() {
  const { db, update } = useStore();
  const { auth } = useStore();
  const isSuper = db.role === 'super';
  return (
    <>
      <PageTitle kicker="권한 관리" title="역할별 권한">
        {isSuper ? '회원의 자존심과 개인정보 보호를 위해 내부 실력 등급과 대회 참가 조를 분리해 관리합니다.' : '최고관리자가 역할별 PIN과 운영 권한을 관리합니다.'}
      </PageTitle>
      {isSuper && (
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
      )}
      <Section title="권한 설정" sub={isSuper ? '최고관리자만 변경할 수 있습니다. 내부 실력 등급은 항상 최고관리자만 열람·변경합니다.' : '최고관리자만 변경할 수 있습니다.'}>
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
      {auth.role === 'super' && <PinAdmin token={auth.token} />}
      {(auth.role === 'super' || auth.role === 'officer') && (
      <Section title="역할별 화면 미리보기" sub="관리자로 로그인한 상태에서 다른 역할의 화면을 확인하거나, 주장에게 기기를 건넬 때 사용합니다.">
        <div className="role-cards">
          {(Object.keys(ROLE_META) as Role[]).filter((r) => auth.role === 'super' || (auth.role === 'officer' && r !== 'super')).map((r) => (
            <button key={r} className={'role-card' + (db.role === r ? ' on' : '')} onClick={() => update((d) => void (d.role = r))}>
              <b>{ROLE_META[r].label}</b>
            </button>
          ))}
        </div>
      </Section>
      )}
    </>
  );
}

function PinAdmin({ token }: { token: string | null }) {
  const [status, setStatus] = useState<Record<string, boolean>>({});
  const [vals, setVals] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState('');
  const load = () =>
    api<{ hasOfficerPin: boolean; hasBluePin: boolean; hasWhitePin: boolean }>('/api/auth')
      .then((r) => r.ok && setStatus({ officer: r.data.hasOfficerPin, captain_blue: r.data.hasBluePin, captain_white: r.data.hasWhitePin }))
      .catch(() => {});
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const run = async (action: 'setPin' | 'clearPin', slot: string) => {
    const pin = vals[slot] ?? '';
    if (action === 'setPin' && !/^\d{4,12}$/.test(pin)) return setMsg('PIN은 숫자 4~12자리입니다.');
    const r = await api<{ ok?: boolean; error?: string }>('/api/auth', { method: 'POST', body: JSON.stringify({ action, slot, pin }) }, token).catch(() => null);
    setMsg(r?.ok ? '✓ 저장했습니다.' : r?.data?.error ?? '실패했습니다.');
    setVals((v) => ({ ...v, [slot]: '' }));
    load();
  };
  const rows: { slot: string; label: string; hint: string }[] = [
    { slot: 'officer', label: '임원', hint: '대회 운영(개설·편성·대진·점수 입력)' },
    { slot: 'captain_blue', label: '청팀 주장', hint: '청팀 드래프트 지명 · 청팀 비밀 대진 제출' },
    { slot: 'captain_white', label: '백팀 주장', hint: '백팀 드래프트 지명 · 백팀 비밀 대진 제출' },
    { slot: 'super', label: '최고관리자', hint: '내 PIN 변경' },
  ];
  return (
    <Section title="역할별 PIN" sub="각 역할에 PIN을 정해 알려주면, 그 PIN으로 로그인해 자기 역할만 할 수 있습니다. 주장 PIN은 월례회마다 바꾸는 것을 권장합니다.">
      <div className="pin-list">
        {rows.map((r) => (
          <div key={r.slot} className="pin-row">
            <div className="pin-info">
              <b>
                {r.label}
                {r.slot !== 'super' && <span className={'pin-state ' + (status[r.slot] ? 'on' : '')}>{status[r.slot] ? '설정됨' : '없음'}</span>}
              </b>
              <small className="muted">{r.hint}</small>
            </div>
            <div className="pin-actions">
              <input
                type="password"
                inputMode="numeric"
                placeholder={r.slot === 'super' ? '새 PIN' : status[r.slot] ? '새 PIN으로 변경' : '새 PIN'}
                value={vals[r.slot] ?? ''}
                onChange={(e) => setVals((v) => ({ ...v, [r.slot]: e.target.value.replace(/\D/g, '') }))}
              />
              <button className="btn small primary" onClick={() => run('setPin', r.slot)}>
                저장
              </button>
              {r.slot !== 'super' && status[r.slot] && (
                <button className="btn small ghost" onClick={() => run('clearPin', r.slot)}>
                  해제
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
      {msg && <p className="small muted">{msg}</p>}
    </Section>
  );
}
