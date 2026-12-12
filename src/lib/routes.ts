export const ROUTES: { path: string; label: string; icon: string; desc: string; admin?: boolean; superOnly?: boolean }[] = [
  { path: 'create', label: '대회 개설', icon: '🗓️', desc: '경기 방식 선택·설정' },
  { path: 'live', label: '실시간 경기', icon: '⚡', desc: '코트별 점수 입력' },
  { path: 'bracket', label: '대진표', icon: '🧩', desc: '자동 대진·비밀 제출' },
  { path: 'teams', label: '팀·조 편성', icon: '👥', desc: '드래프트·조 배정' },
  { path: 'standings', label: '순위표', icon: '📊', desc: '실시간 승점 집계' },
  { path: 'records', label: '경기 기록', icon: '📝', desc: '결과·지난 대회' },
  { path: 'members', label: '회원 관리', icon: '🧑‍🤝‍🧑', desc: '회원 등록·참가', admin: true },
  { path: 'grades', label: '비공개 등급', icon: '🔒', desc: '내부 실력 등급', admin: true, superOnly: true },
  { path: 'perms', label: '권한 관리', icon: '🛡️', desc: '역할별 열람 권한', admin: true },
  { path: 'settings', label: '운영 설정', icon: '⚙️', desc: '기본값·순위 기준', admin: true },
  { path: 'save', label: '결과 저장', icon: '💾', desc: '내보내기·백업' },
  { path: 'qr', label: '접속 QR', icon: '📱', desc: '회원 접속 코드' },
  { path: 'tablet', label: '태블릿 모드', icon: '📺', desc: '경기장용 큰 화면' },
];

/** 현재 보기 권한에서 보이는 메뉴 */
export const visibleRoutes = (role: string) => ROUTES.filter((r) => !r.superOnly || role === 'super');
