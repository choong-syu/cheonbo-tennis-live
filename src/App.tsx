import { useEffect, useState, type ReactNode } from 'react';
import { TYPE_META, useCurrent, useStore } from './lib/store';
import { MiniBall } from './components/ui';
import { AuthControl, SyncBadge } from './components/Auth';
import { visibleRoutes } from './lib/routes';
import Home from './pages/Home';
import Create from './pages/Create';
import Live from './pages/Live';
import Bracket from './pages/Bracket';
import Teams, { DraftAutoPick } from './pages/Teams';
import Standings from './pages/Standings';
import Records from './pages/Records';
import Members from './pages/Members';
import Grades from './pages/Grades';
import Perms from './pages/Perms';
import SettingsPage from './pages/Settings';
import SavePage from './pages/Save';
import QR from './pages/QR';
import Tablet, { enterTablet } from './pages/Tablet';

const PAGES: Record<string, () => ReactNode> = {
  create: () => <Create />,
  live: () => <Live />,
  bracket: () => <Bracket />,
  teams: () => <Teams />,
  standings: () => <Standings />,
  records: () => <Records />,
  members: () => <Members />,
  grades: () => <Grades />,
  perms: () => <Perms />,
  settings: () => <SettingsPage />,
  save: () => <SavePage />,
  qr: () => <QR />,
  tablet: () => <Tablet />,
};

function useHashRoute() {
  const get = () => location.hash.replace(/^#\/?/, '').split('?')[0];
  const [r, setR] = useState(get);
  useEffect(() => {
    const on = () => {
      setR(get());
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return r;
}

export default function App() {
  const route = useHashRoute();
  const { sync, db } = useStore();
  const menu = visibleRoutes(db.role);
  const { t } = useCurrent();
  const page = menu.find((x) => x.path === route);
  const [bounceKey, setBounceKey] = useState(0);
  useEffect(() => setBounceKey((k) => k + 1), [route]);

  if (route === 'tablet')
    return (
      <>
        <DraftAutoPick />
        <Tablet />
      </>
    );

  return (
    <div className="app">
      <header className="topbar">
        <a href="#/" className="brand" aria-label="홈">
          <MiniBall size={26} spin />
          <span className="brand-text">
            <b>천보회</b> <span>TENNIS LIVE</span>
          </span>
        </a>
        <div className="topbar-right">
          {t && (
            <a className="current-chip" href="#/create" title="현재 월례회">
              <span className="dot" />
              {t.name} · {TYPE_META[t.type].title}
            </a>
          )}
          <button className="btn tiny ghost tablet-btn" onClick={enterTablet} title="경기장 태블릿용 큰 화면">
            📺<span> 태블릿</span>
          </button>
          <SyncBadge />
          <AuthControl />
        </div>
        <div className="route-ball" key={bounceKey} aria-hidden>
          <MiniBall size={12} />
        </div>
      </header>

      <nav className="tabs" aria-label="메뉴">
        <a href="#/" className={!page ? 'on' : ''}>
          🏠 홈
        </a>
        {menu.map((x) => (
          <a key={x.path} href={'#/' + x.path} className={page?.path === x.path ? 'on' : ''}>
            {x.icon} {x.label}
          </a>
        ))}
      </nav>

      {sync.mode === 'local' && (
        <div className="banner warn">⚠️ 서버(DB)에 연결되지 않아 이 기기에만 저장됩니다.{sync.error ? ` (${sync.error})` : ''}</div>
      )}
      {sync.mode === 'server' && sync.error && <div className="banner warn">⚠️ {sync.error}</div>}
      <DraftAutoPick />
      <main className="main" key={route}>
        {page ? PAGES[page.path]() : <Home />}
      </main>

      <footer className="footer">
        <p>
          천보회 TENNIS LIVE · 월례회 통합 관리 시스템 <span className="muted">— 일반 회원은 로그인 없이 대진·점수·순위를 볼 수 있습니다.</span>
        </p>
      </footer>
    </div>
  );
}
