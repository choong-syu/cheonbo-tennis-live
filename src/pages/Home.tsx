import { useState } from 'react';
import TennisCanvas from '../components/TennisCanvas';
import { visibleRoutes } from '../lib/routes';
import { TYPE_META, useCurrent, useStore, ROLE_META } from '../lib/store';
import { Stat } from '../components/ui';
import { teamScore } from '../lib/standings';

export default function Home() {
  const { db } = useStore();
  const { t } = useCurrent();
  const [hits, setHits] = useState(0);
  const done = t?.matches.filter((m) => m.status === 'done').length ?? 0;
  const live = t?.matches.filter((m) => m.status === 'live').length ?? 0;
  const ts = t && t.type === 'chungbaek' ? teamScore(t) : null;

  return (
    <>
      <section className="hero">
        <div className="court-lines" aria-hidden>
          <i className="l1" />
          <i className="l2" />
          <i className="l3" />
          <i className="net" />
        </div>
        <TennisCanvas className="hero-canvas" colliderSelector="[data-collider]" onHit={setHits} />
        <div className="hero-content">
          <div className="hero-card" data-collider>
            <span className="eyebrow">월례회 통합 관리 시스템</span>
            <h1>
              천보회
              <br />
              <span className="glow">TENNIS LIVE</span>
            </h1>
            <p>청백전부터 조별 리그, 토너먼트까지 — 하나의 앱으로 매월 대회를 운영합니다.</p>
            <div className="hero-actions">
              <a className="btn primary" href="#/create">
                대회 개설
              </a>
              <a className="btn ghost" href="#/live">
                실시간 경기
              </a>
              <button className="btn ball" type="button" onClick={() => window.dispatchEvent(new Event('tennis:serve'))}>
                🎾 서브!
              </button>
            </div>
          </div>
        </div>
        <div className="hero-hint">
          <span>공을 잡아 던지고, 빠르게 스와이프해 받아쳐 보세요 · 빈 곳을 탭하면 공 추가</span>
          {hits > 0 && <b className="hit-count">랠리 {hits}</b>}
        </div>
      </section>

      {t && (
        <section className="section now-card">
          <div className="now-head">
            <div>
              <span className="kicker-sm">이번 월례회</span>
              <h2>
                {t.name} <span className="badge">{TYPE_META[t.type].icon} {TYPE_META[t.type].title}</span>
              </h2>
              <p className="muted">{TYPE_META[t.type].detail}</p>
            </div>
            <span className="muted small">보기 권한: {ROLE_META[db.role].label}</span>
          </div>
          <div className="stats">
            <Stat label="일시" value={t.date.slice(5).replace('-', '/')} sub={`${t.settings.start} ~ ${t.settings.end}`} />
            <Stat label="참가 인원" value={`${t.participantIds.length}명`} sub={`코트 ${t.settings.courts}개`} />
            <Stat label="경기 진행" value={`${done}/${t.matches.length}`} sub={live ? `${live}경기 진행 중` : '라운드 ' + t.settings.rounds + '회'} />
            {ts ? (
              <Stat
                label="청백 승점"
                value={
                  <span>
                    <b className="c-blue">{ts.blue}</b> : <b>{ts.white}</b>
                  </span>
                }
                sub={`${t.teams.blue.name} vs ${t.teams.white.name}`}
              />
            ) : (
              <Stat label="경기 방식" value={TYPE_META[t.type].title} sub={`${t.settings.winGames}게임 선취`} />
            )}
          </div>
        </section>
      )}

      <section className="section">
        <div className="menu-grid">
          {visibleRoutes(db.role).map((r, i) => (
            <a key={r.path} href={'#/' + r.path} className={'menu-tile' + (r.admin ? ' admin' : '')} style={{ animationDelay: `${i * 40}ms` }}>
              <span className="menu-icon">{r.icon}</span>
              <b>{r.label}</b>
              <small>{r.desc}</small>
              {r.admin && <span className="admin-tag">관리자</span>}
            </a>
          ))}
        </div>
      </section>
    </>
  );
}
