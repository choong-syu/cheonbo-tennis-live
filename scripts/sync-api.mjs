// 앱의 대진/편성 알고리즘을 서버 함수(api/)에서도 그대로 쓰도록 복사
import fs from 'node:fs';
const banner = '// ⚠️ 자동 생성 파일: src/lib 에서 복사됨 (npm run sync-api). 직접 수정하지 마세요.\n';
const copy = (from, to, fix = (s) => s) => fs.writeFileSync(to, banner + fix(fs.readFileSync(from, 'utf8')));
copy('src/lib/types.ts', 'api/_types.ts');
copy('src/lib/uid.ts', 'api/_uid.ts');
copy('src/lib/schedule.ts', 'api/_schedule.ts', (s) => s.replace("from './types'", "from './_types.js'").replace("from './uid'", "from './_uid.js'"));
console.log('synced api/_schedule.ts');
