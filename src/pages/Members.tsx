import { useState } from 'react';
import { canEditGrade, canRun, canSeeGrade, uid, useCurrent, useStore } from '../lib/store';
import type { Grade } from '../lib/types';
import { Locked, PageTitle, Section, Toggle } from '../components/ui';

export default function Members() {
  const { db, update } = useStore();
  const { t, updateT } = useCurrent();
  const admin = canRun(db);
  const [name, setName] = useState('');
  const [age, setAge] = useState('50대');
  const [q, setQ] = useState('');
  const [bulk, setBulk] = useState('');
  const [msg, setMsg] = useState('');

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
      d.members.push({ id, name: name.trim(), ageGroup: age, active: true });
      const cur = d.tournaments.find((x) => x.id === d.currentId);
      if (cur && cur.status === 'setup') cur.participantIds.push(id);
    });
    setName('');
  };

  const parse = (txt: string) =>
    txt
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const tok = line.split(/[\s,\t|]+/).filter(Boolean);
        const name = tok.find((x) => /[가-힣A-Za-z]{2,}/.test(x) && !/^[ABCabc]$/.test(x) && !/^(이름|연령대|등급|번호)$/.test(x));
        const nums = tok.filter((x) => /^\d{2}(대)?$/.test(x)).map((x) => parseInt(x, 10));
        const age = nums.find((n) => n >= 20 && n <= 90);
        const g = [...tok].reverse().find((x) => /^[ABCabc]$/.test(x));
        return name ? { name, ageGroup: age ? `${age}대` : undefined, grade: g ? (g.toUpperCase() as Grade) : undefined } : null;
      })
      .filter((x): x is { name: string; ageGroup: string | undefined; grade: Grade | undefined } => !!x);

  const preview = parse(bulk);
  const importBulk = () => {
    if (!preview.length) return;
    const allowGrade = canEditGrade(db);
    let added = 0;
    let updated = 0;
    update((d) => {
      const cur = d.tournaments.find((x) => x.id === d.currentId);
      for (const r of preview) {
        let m = d.members.find((x) => x.name === r.name);
        if (m) updated++;
        else {
          m = { id: 'm' + uid(), name: r.name, ageGroup: r.ageGroup ?? '50대', active: true };
          d.members.push(m);
          added++;
        }
        if (r.ageGroup) m.ageGroup = r.ageGroup;
        if (allowGrade && r.grade) m.grade = r.grade;
        if (cur && !cur.participantIds.includes(m.id)) cur.participantIds.push(m.id);
      }
    });
    setMsg(`추가 ${added}명 · 갱신 ${updated}명`);
    setBulk('');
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
        회원을 등록하고 이번 월례회 참가 여부를 정합니다.{canSeeGrade(db) && <> 실력 등급은 <a href="#/grades">비공개 등급</a> 메뉴에서만 관리합니다.</>}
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
      {admin && (
        <Section title="명단 일괄 입력" sub={canSeeGrade(db) ? '표를 그대로 붙여 넣으세요. 한 줄에 ‘이름 연령대 등급’ (번호·머리글은 자동 무시). 같은 이름은 갱신됩니다.' : '표를 그대로 붙여 넣으세요. 한 줄에 ‘이름 연령대’ (번호·머리글은 자동 무시). 같은 이름은 갱신됩니다.'}>
          <textarea className="bulk" rows={6} placeholder={canSeeGrade(db) ? '1  홍길동  50  a\n2  김철수  60  B' : '1  홍길동  50\n2  김철수  60'} value={bulk} onChange={(e) => setBulk(e.target.value)} />
          {preview.length > 0 && (
            <div className="bulk-preview">
              <span className="kicker-sm">인식된 회원 {preview.length}명</span>
              <div className="chips">
                {preview.map((r, i) => (
                  <span key={i} className="player">
                    {r.name} <small className="muted">{r.ageGroup ?? ''}</small>
                    {r.grade && canEditGrade(db) && <em className={'g g-' + r.grade}>{r.grade}</em>}
                  </span>
                ))}
              </div>
            </div>
          )}
          <div className="inline mt">
            <button className="btn primary" disabled={!preview.length} onClick={importBulk}>
              {preview.length ? `${preview.length}명 저장하고 이번 대회 참가로 등록` : '명단 저장'}
            </button>
            {msg && <span className="ok-text">✓ {msg}</span>}
          </div>
        </Section>
      )}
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
