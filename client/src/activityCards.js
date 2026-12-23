import { apiRequest, isRoadmapId } from './api.js';
import { TERM_LABELS } from './trackInfo.js';

const paths = { EXTRACURRICULAR: '/extracurricular-programs', ACADEMIC_PROGRAM: '/academic-programs' };

export function activityPayload(kind, termId, value) {
  if (!isRoadmapId(termId)) throw new Error('배치할 학기를 선택해 주세요.');
  if (kind === 'EXTERNAL') {
    const customTitle = value.trim();
    if (!customTitle || customTitle.length > 200) throw new Error('활동명을 1~200자로 입력해 주세요.');
    return { kind, termId, customTitle };
  }
  if (!isRoadmapId(value)) throw new Error('목록에서 항목을 선택해 주세요.');
  if (kind === 'EXTRACURRICULAR') return { kind, termId, programId: value };
  if (kind === 'ACADEMIC_PROGRAM') return { kind, termId, academicProgramId: value };
  throw new Error('카드 유형을 확인해 주세요.');
}

export async function programs(kind, auth, signal, filters = {}) {
  const params = new URLSearchParams();
  if (kind === 'EXTRACURRICULAR') {
    if (filters.query?.trim()) params.set('query', filters.query.trim());
    if (filters.categoryId) params.set('categoryId', filters.categoryId);
  }
  const data = await apiRequest(paths[kind] + (params.size ? '?' + params : ''), { ...auth, signal });
  if (!Array.isArray(data?.items) || data.items.some(p => !isRoadmapId(p?.id) || typeof p.name !== 'string')) {
    throw new Error('프로그램 목록 형식을 확인할 수 없습니다.');
  }
  return data.items;
}

const types = {
  MULTI_MAJOR: '다전공', MICRO_DEGREE: '마이크로디그리', SELF_DESIGNED_TERM: '자기설계학기',
  GLOBAL: '국제교류', INDUSTRY: '산학협력', STARTUP: '창업', CAREER: '진로',
  CREDIT_EXCHANGE: '학점교류', GRADUATE_LINK: '대학원 연계', GRADUATION: '졸업',
};

export const typeLabel = type => types[type] ?? type;

export function programMeta(p) {
  if (!p) return '';
  return [p.categoryName, typeLabel(p.programType), Number.isFinite(p.points) && p.points + '포인트',
    p.offeredTerm && '운영 ' + (TERM_LABELS[p.offeredTerm] ?? p.offeredTerm), p.isSample && '시연 데이터']
    .filter(Boolean).join(' · ');
}
