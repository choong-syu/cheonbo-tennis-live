import type { ReactNode } from 'react';
import { useMemberMap, useStore, canSeeGrade } from '../lib/store';

export function Section({ title, sub, right, children, id }: { title: ReactNode; sub?: ReactNode; right?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section className="section" id={id}>
      <div className="section-head">
        <div>
          <h2>{title}</h2>
          {sub && <p className="muted">{sub}</p>}
        </div>
        {right && <div className="section-right">{right}</div>}
      </div>
      {children}
    </section>
  );
}

export function PageTitle({ kicker, title, children }: { kicker: string; title: string; children?: ReactNode }) {
  return (
    <header className="page-title">
      <span className="kicker">
        <MiniBall /> {kicker}
      </span>
      <h1>{title}</h1>
      {children && <p className="muted">{children}</p>}
    </header>
  );
}

export function MiniBall({ size = 14, spin = false }: { size?: number; spin?: boolean }) {
  return (
    <span className={'mini-ball' + (spin ? ' spin' : '')} style={{ width: size, height: size }} aria-hidden>
      <i />
    </span>
  );
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; disabled?: boolean }) {
  return (
    <label className={'toggle' + (disabled ? ' disabled' : '')}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="track">
        <span className="thumb" />
      </span>
      {label && <span>{label}</span>}
    </label>
  );
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  disabled,
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  return (
    <div className="segmented" role="radiogroup">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          className={o.value === value ? 'on' : ''}
          disabled={disabled}
          onClick={() => onChange(o.value)}
        >
          {o.value === value && <span className="check">✓</span>}
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Stepper({ value, onChange, min = 0, max = 99, step = 1, suffix, disabled }: { value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; suffix?: string; disabled?: boolean }) {
  return (
    <div className="stepper">
      <button type="button" disabled={disabled || value <= min} onClick={() => onChange(Math.max(min, value - step))} aria-label="감소">
        −
      </button>
      <span className="num">
        {value}
        {suffix && <small>{suffix}</small>}
      </span>
      <button type="button" disabled={disabled || value >= max} onClick={() => onChange(Math.min(max, value + step))} aria-label="증가">
        +
      </button>
    </div>
  );
}

/** 선수 이름 칩 — 등급은 권한이 있을 때만 표시 */
export function Player({ id, onClick, active, tone, hideGrade }: { id: string; onClick?: () => void; active?: boolean; tone?: 'blue' | 'white' | 'ball'; hideGrade?: boolean }) {
  const { db } = useStore();
  const get = useMemberMap();
  const m = get(id);
  const show = !hideGrade && canSeeGrade(db);
  const cls = 'player' + (active ? ' active' : '') + (tone ? ' ' + tone : '') + (onClick ? ' clickable' : '');
  const inner = (
    <>
      {m?.name ?? '—'}
      {show && m?.grade && <em className={'g g-' + m.grade}>{m.grade}</em>}
    </>
  );
  return onClick ? (
    <button type="button" className={cls} onClick={onClick}>
      {inner}
    </button>
  ) : (
    <span className={cls}>{inner}</span>
  );
}

export function Team({ ids, tone }: { ids: string[]; tone?: 'blue' | 'white' | 'ball' }) {
  if (!ids.length) return <span className="muted small">미정</span>;
  return (
    <span className="team">
      {ids.map((id) => (
        <Player key={id} id={id} tone={tone} />
      ))}
    </span>
  );
}

export function Locked({ title = '권한이 필요합니다', children }: { title?: string; children?: ReactNode }) {
  return (
    <div className="locked">
      <div className="lock-icon">🔒</div>
      <h3>{title}</h3>
      <p className="muted">{children ?? '상단의 보기 권한을 변경하거나 최고관리자에게 권한을 요청하세요.'}</p>
    </div>
  );
}

export function Empty({ icon = '🎾', title, children, action }: { icon?: string; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-ball">{icon}</div>
      <h3>{title}</h3>
      {children && <p className="muted">{children}</p>}
      {action}
    </div>
  );
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="stat">
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
      {sub && <span className="stat-sub">{sub}</span>}
    </div>
  );
}
