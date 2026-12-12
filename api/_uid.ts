// ⚠️ 자동 생성 파일: src/lib 에서 복사됨 (npm run sync-api). 직접 수정하지 마세요.
export const uid = () =>
  (typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36)
  ).slice(0, 12);
