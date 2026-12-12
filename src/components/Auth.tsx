import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { api, isCaptainRole, ROLE_META, useStore } from '../lib/store';
import type { Role } from '../lib/types';

export function SyncBadge() {
  const { sync } = useStore();
  const label =
    sync.mode === 'connecting' ? '연결 중' : sync.mode === 'local' ? '이 기기에만 저장' : sync.saving ? '저장 중…' : sync.error ? '저장 오류' : '실시간 동기화';
  const tone = sync.mode === 'server' && !sync.error ? 'ok' : sync.mode === 'connecting' ? 'wait' : 'warn';
  return (
    <span className={'sync-badge ' + tone} title={sync.error ?? undefined}>
      <i />
      {label}
    </span>
  );
}

export function AuthControl() {
  const { db, auth, logout, update, sync } = useStore();
  const [open, setOpen] = useState(false);
  if (!auth.role)
    return (
      <>
        <button className="btn tiny primary" onClick={() => setOpen(true)} disabled={sync.mode === 'local'} title={sync.mode === 'local' ? '서버 연결 시 사용할 수 있습니다' : ''}>
          🔑 로그인
        </button>
        {open && <LoginModal onClose={() => setOpen(false)} />}
      </>
    );
  if (isCaptainRole(auth.role))
    return (
      <div className="auth-box">
        <span className={'captain-chip ' + (auth.role === 'captain_blue' ? 'blue' : 'white')}>{ROLE_META[auth.role as Role].label}</span>
        <button className="btn tiny ghost" onClick={logout}>
          로그아웃
        </button>
      </div>
    );
  const roles: Role[] = auth.role === 'super' ? ['super', 'officer', 'captain_blue', 'captain_white', 'member'] : ['officer', 'captain_blue', 'captain_white', 'member'];
  return (
    <div className="auth-box">
      <label className="role-select" title="다른 역할의 화면 미리보기 / 주장에게 기기를 건넬 때 사용">
        <span>{ROLE_META[auth.role].short}</span>
        <select value={db.role} onChange={(e) => update((d) => void (d.role = e.target.value as Role))}>
          {roles.map((r) => (
            <option key={r} value={r}>
              {r === auth.role ? `${ROLE_META[r].label} 화면` : `${ROLE_META[r].label} 화면으로 보기`}
            </option>
          ))}
        </select>
      </label>
      <button className="btn tiny ghost" onClick={logout}>
        로그아웃
      </button>
    </div>
  );
}

function LoginModal({ onClose }: { onClose: () => void }) {
  const { login } = useStore();
  const [hasPin, setHasPin] = useState<boolean | null>(null);
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ hasPin: boolean; error?: string }>('/api/auth')
      .then((r) => {
        if (r.ok) setHasPin(r.data.hasPin);
        else setErr(r.data?.error ?? '서버에 연결할 수 없습니다.');
      })
      .catch(() => setErr('서버에 연결할 수 없습니다.'));
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (!/^\d{4,12}$/.test(pin)) return setErr('PIN은 숫자 4~12자리입니다.');
    if (hasPin === false && pin !== pin2) return setErr('두 PIN이 서로 다릅니다.');
    setBusy(true);
    const r = await api<{ token: string; role: 'super' | 'officer' | 'captain_blue' | 'captain_white'; error?: string }>('/api/auth', {
      method: 'POST',
      body: JSON.stringify({ action: hasPin ? 'login' : 'setup', pin }),
    }).catch(() => null);
    setBusy(false);
    if (r?.ok) {
      login(r.data.token, r.data.role);
      onClose();
    } else setErr(r?.data?.error ?? '로그인하지 못했습니다.');
  };

  return createPortal(
    <div className="modal-back" onClick={onClose}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="modal-ball" />
        <h3>{hasPin === false ? '최고관리자 PIN 설정' : '운영진·주장 로그인'}</h3>
        <p className="muted small">
          {hasPin === false
            ? '처음 사용합니다. 최고관리자만 아는 숫자 PIN(4~12자리)을 정해 주세요. 이 PIN으로 비공개 등급을 열람·관리합니다.'
            : '운영진 또는 청·백팀 주장 PIN을 입력하세요. 일반 회원은 로그인 없이 대진·점수·순위를 볼 수 있습니다.'}
        </p>
        <input type="password" inputMode="numeric" autoComplete="current-password" placeholder="PIN" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} autoFocus />
        {hasPin === false && (
          <input type="password" inputMode="numeric" autoComplete="new-password" placeholder="PIN 확인" value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, ''))} />
        )}
        {err && <p className="err">{err}</p>}
        <div className="inline">
          <button className="btn primary" disabled={busy || hasPin === null}>
            {busy ? '확인 중…' : hasPin === false ? 'PIN 설정하고 시작' : '로그인'}
          </button>
          <button type="button" className="btn ghost" onClick={onClose}>
            취소
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
