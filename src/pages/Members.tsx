import { useState } from 'react';
import { canRun, uid, useCurrent, useStore } from '../lib/store';
import { Locked, PageTitle, Section, Toggle } from '../components/ui';

export default function Members() {
  const { db, update } = useStore();
  const { t, updateT } = useCurrent();
  const admin = canRun(db);
  const [name, setName] = useState('');
  const [age, setAge] = useState('50대');
  const [q, setQ] = useState('');

  if (db.role === 'member' || db.role === 'captain_blue' || db.role === 'captain_white')
    return (
      <>
        <PageTitle kicker="회원 관리" title="회원 관리" />
        <Locked title="운영진 전용 메뉴입니다" />
      </>
    );

  const add = () => {
    if (!name.trim()) return;
    update((d) => {
      const id = 'm' + uid();
      d.members.push({ id, name: name.trim(), grade: 'B', ageGroup: age, active: true });
      const cur = d.tournaments.find((x) => x.id === d.currentId);
      if (cur && cur.status === 'setup') cur.participantIds.push(id);
    });
    setName('');
  };

  const inT = new Set(t?.participantIds ?? []);
  const list = db.members.filter((m) => m.name.includes(q.trim()));
  const toggleJoin = (id: string) =>
    updateT((x) => {
      if (x.participantIds.includes(id)) {
        x.participantIds = x.participantIds.filter((p) => p !== id);
        x.groups.forEach((g) => (g.memberIds = g.memberIds.filter((p) => p !== id)));
        x.teams.blue.memberIds = x.teams.blue.memberIds.filter((p) => p !== id);
        x.teams.white.memberIds = x.teams.white.memberIds.filter((p) => p !== id);
        x.fixedPairs = x.fixedPairs.filter((p) => !p.includes(id));
      } else {
        x.participantIds.push(id);
        if (x.groups.length) x.groups.sort((a, b) => a.memberIds.length - b.memberIds.length)[0].memberIds.push(id);
      }
    });

  return (
    <>
      <PageTitle kicker="회원 관리" title="회원 관리">
        회원을 등록하고 이번 월례회 참가 여부를 정합니다. 실력 등급은 <a href="#/grades">비공개 등급</a> 메뉴에서만 관리합니다.
      </PageTitle>
      <Section title="회원 등록">
        <div className="add-row">
          <input placeholder="이름" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} disabled={!admin} />
          <select value={age} onChange={(e) => setAge(e.target.value)} disabled={!admin}>
            {['30대', '40대', '50대', '60대', '70대'].map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
          <button className="btn primary" onClick={add} disabled={!admin}>
            추가
          </button>
        </div>
      </Section>
      <Section
        title={`회원 목록 (${db.members.length}명)`}
        sub={t ? `${t.name} 참가 ${inT.size}명` : undefined}
        right={<input className="search" placeholder="이름 검색" value={q} onChange={(e) => setQ(e.target.value)} />}
      >
        {t && admin && (
          <div className="inline mb">
            <button className="btn tiny ghost" onClick={() => updateT((x) => void (x.participantIds = db.members.filter((m) => m.active).map((m) => m.id)))}>
              활동 회원 전체 참가
            </button>
            <button className="btn tiny ghost" onClick={() => updateT((x) => void ((x.participantIds = []), x.groups.forEach((g) => (g.memberIds = []))))}>
              참가 전체 해제
            </button>
          </div>
        )}
        <div className="member-list">
          {list.map((m) => (
            <div key={m.id} className={'member-row' + (m.active ? '' : ' inactive')}>
              <input
                className="name-input"
                value={m.name}
                disabled={!admin}
                onChange={(e) => update((d) => void (d.members.find((x) => x.id === m.id)!.name = e.target.value))}
              />
              <select value={m.ageGroup} disabled={!admin} onChange={(e) => update((d) => void (d.members.find((x) => x.id === m.id)!.ageGroup = e.target.value))}>
                {['30대', '40대', '50대', '60대', '70대'].map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </select>
              <Toggle checked={m.active} disabled={!admin} label="활동" onChange={(v) => update((d) => void (d.members.find((x) => x.id === m.id)!.active = v))} />
              {t && <Toggle checked={inT.has(m.id)} disabled={!admin} label="참가" onChange={() => toggleJoin(m.id)} />}
              {admin && (
                <button
                  className="btn tiny danger"
                  onClick={() => confirm(`${m.name} 회원을 삭제할까요?`) && update((d) => void (d.members = d.members.filter((x) => x.id !== m.id)))}
                >
                  삭제
                </button>
              )}
            </div>
          ))}
        </div>
      </Section>
    </>
  );
}
