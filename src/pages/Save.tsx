import { useRef } from 'react';
import { canRun, useCurrent, useStore } from '../lib/store';
import { standings } from '../lib/standings';
import { PageTitle, Section } from '../components/ui';
import type { DB } from '../lib/types';

function download(name: string, data: string, type: string) {
  const blob = new Blob([data], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export default function SavePage() {
  const { db, replace } = useStore();
  const { t, updateT } = useCurrent();
  const fileRef = useRef<HTMLInputElement>(null);
  const admin = canRun(db);
  const name = (id: string) => db.members.find((m) => m.id === id)?.name ?? id;

  const exportResults = () => {
    if (!t) return;
    const rows = [['라운드', '코트', '왼쪽', '점수', '오른쪽', '결과']];
    t.matches
      .filter((m) => m.status === 'done' && m.teamA.length && m.teamB.length)
      .forEach((m) =>
        rows.push([m.label ?? `R${m.round}`, String(m.court), m.teamA.map(name).join('/'), `${m.scoreA}:${m.scoreB}`, m.teamB.map(name).join('/'), m.winner === 'D' ? '무' : m.winner === 'A' ? '왼쪽 승' : '오른쪽 승']),
      );
    rows.push([]);
    rows.push(['순위', '선수', '경기', '승', '무', '패', '득실', '승점']);
    standings(t, t.matches, 'individual').forEach((r, i) => rows.push([String(i + 1), r.ids.map(name).join('/'), String(r.played), String(r.w), String(r.d), String(r.l), String(r.gf - r.ga), String(r.pts)]));
    const csv = '﻿' + rows.map((r) => r.map((c) => `"${(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    download(`${t.date}_${t.name}_결과.csv`, csv, 'text/csv;charset=utf-8');
  };

  const backup = () => {
    // 일반 회원 권한으로는 등급 정보를 제외하고 내보냄
    const data: DB = structuredClone(db);
    if (!admin) data.members.forEach((m) => ((m as { grade?: string }).grade = undefined as never));
    download(`cheonbo-tennis-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2), 'application/json');
  };

  const restore = (f: File) => {
    f.text().then((txt) => {
      try {
        const d = JSON.parse(txt) as DB;
        if (d.version !== 1 || !Array.isArray(d.members)) throw new Error();
        if (confirm('현재 데이터를 백업 파일로 덮어쓸까요?')) replace(d);
      } catch {
        alert('올바른 백업 파일이 아닙니다.');
      }
    });
  };

  return (
    <>
      <PageTitle kicker="결과 저장" title="결과 저장·백업">
        경기 결과를 엑셀(CSV)로 내보내고, 전체 데이터를 백업하거나 복원합니다.
      </PageTitle>
      {t && (
        <Section title={`${t.name} 결과`}>
          <div className="save-grid">
            <button className="save-card" onClick={exportResults}>
              <span>📄</span>
              <b>결과 CSV 내보내기</b>
              <small>엑셀에서 바로 열립니다</small>
            </button>
            <button className="save-card" onClick={() => window.print()}>
              <span>🖨️</span>
              <b>인쇄 / PDF 저장</b>
              <small>현재 화면 인쇄</small>
            </button>
            <button className="save-card" disabled={!admin} onClick={() => updateT((x) => void (x.status = x.status === 'finished' ? 'running' : 'finished'))}>
              <span>{t.status === 'finished' ? '🔓' : '🏁'}</span>
              <b>{t.status === 'finished' ? '대회 마감 해제' : '대회 마감 처리'}</b>
              <small>{t.status === 'finished' ? '마감됨' : '경기 기록 보관함에 마감 표시'}</small>
            </button>
          </div>
        </Section>
      )}
      <Section title="전체 데이터">
        <div className="save-grid">
          <button className="save-card" onClick={backup}>
            <span>💾</span>
            <b>백업 파일 저장</b>
            <small>회원·대회·결과 전체 (JSON)</small>
          </button>
          <button className="save-card" disabled={!admin} onClick={() => fileRef.current?.click()}>
            <span>📥</span>
            <b>백업 복원</b>
            <small>다른 기기의 데이터를 불러오기</small>
          </button>
          <input ref={fileRef} type="file" accept="application/json" hidden onChange={(e) => e.target.files?.[0] && restore(e.target.files[0])} />
        </div>
        <p className="note">💡 현재 체험판은 데이터를 이 기기 브라우저에 저장합니다. 여러 기기에서 실시간으로 함께 쓰려면 데이터베이스와 로그인 연동이 다음 단계로 필요합니다.</p>
      </Section>
    </>
  );
}
