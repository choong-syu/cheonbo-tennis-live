import { useEffect, useState, type ReactNode } from 'react';
import { ROLE_META, TYPE_META, useCurrent, useStore } from './lib/store';
import type { Role } from './lib/types';
import { MiniBall } from './components/ui';
import { ROUTES } from './lib/routes';
import Home from './pages/Home';
import Create from './pages/Create';
import Live from './pages/Live';
import Bracket from './pages/Bracket';
import Teams from './pages/Teams';
import Standings from './pages/Standings';
import Records from './pages/Records';
import Members from './pages/Members';
import Grades from './pages/Grades';
import Perms from './pages/Perms';
import SettingsPage from './pages/Settings';
import SavePage from './pages/Save';
import QR from './pages/QR';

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
  const { db, update } = useStore();
  const { t } = useCurrent();
  const page = ROUTES.find((x) => x.path === route);
  const [bounceKey, setBounceKey] = useState(0);
  useEffect(() => setBounceKey((k) => k + 1), [route]);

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
          <label className="role-select" title="체험용 보기 권한 전환">
            <span>보기 권한</span>
            <select value={db.role} onChange={(e) => update((d) => void (d.role = e.target.value as Role))}>
              {(Object.keys(ROLE_META) as Role[]).map((r) => (
                <option key={r} value={r}>
                  {ROLE_META[r].label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="route-ball" key={bounceKey} aria-hidden>
          <MiniBall size={12} />
        </div>
      </header>

      <nav className="tabs" aria-label="메뉴">
        <a href="#/" className={!page ? 'on' : ''}>
          🏠 홈
        </a>
        {ROUTES.map((x) => (
          <a key={x.path} href={'#/' + x.path} className={page?.path === x.path ? 'on' : ''}>
            {x.icon} {x.label}
          </a>
        ))}
      </nav>

      <main className="main" key={route}>
        {page ? PAGES[page.path]() : <Home />}
      </main>

      <footer className="footer">
        <p>
          천보회 TENNIS LIVE · 월례회 통합 관리 시스템 <span className="muted">— 체험판: 데이터는 이 기기 브라우저에 저장됩니다.</span>
        </p>
      </footer>
    </div>
  );
}
