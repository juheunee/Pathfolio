import { semestersText } from './academicEvents.js';
import { apiRequest } from './api.js';

export const eventCategories = {
  REGISTRATION: '수강신청', TRACK_SELECTION: '트랙 선택', EXTRACURRICULAR: '비교과', OTHER: '기타 학사',
};
export const eventTerms = { 1: '1학기', 2: '2학기', SUMMER: '여름 계절학기', WINTER: '겨울 계절학기', SANGSANG: '상상더학기' };

export const emptyForm = {
  title: '', category: 'REGISTRATION', startDate: '', endDate: '', targetGrade: '',
  targetSemesterFrom: '', targetSemesterTo: '', targetYear: '',
  targetTermCode: '', description: '', sourceNote: '', isSample: false,
};

// 대상 학년 선택칸에서 학년 대신 재학 학기 범위를 고르는 값
export const BY_SEMESTER = 'SEMESTER';

// 응답의 null 칸을 입력칸 값('')으로
export const toForm = event => ({
  ...Object.fromEntries(Object.keys(emptyForm).map(key => [key, event[key] ?? emptyForm[key]])),
  ...(event.targetSemesterFrom != null && { targetGrade: BY_SEMESTER }),
});

// 입력칸 값을 요청 본문으로. 빈 칸은 null, 숫자 칸은 숫자. 연도는 학기를 고른 일정에만 보냄
export function toBody(form) {
  const text = value => value.trim() || null;
  const number = value => (value === '' ? null : Number(value));
  const bySemester = form.targetGrade === BY_SEMESTER;
  return {
    title: form.title.trim(), category: form.category, startDate: form.startDate, endDate: form.endDate,
    targetGrade: bySemester ? null : number(form.targetGrade),
    targetSemesterFrom: bySemester ? number(form.targetSemesterFrom) : null,
    targetSemesterTo: bySemester ? number(form.targetSemesterTo) : null, targetYear: form.targetTermCode ? number(form.targetYear) : null,
    targetTermCode: form.targetTermCode || null, description: text(form.description),
    sourceNote: text(form.sourceNote), isSample: form.isSample,
  };
}

// 일정 대상과 로드맵 표시 학기
export const targetText = event =>
  event.targetSemesterFrom != null ? semestersText(event) : event.targetGrade ? event.targetGrade + '학년' : '전 학년';
export const termText = ({ targetYear, targetTermCode }) => (targetYear ? targetYear + '년 ' + eventTerms[targetTermCode] : '-');

export const listEvents = auth => apiRequest('/academic-events', auth);

export const saveEvent = (auth, id, form) => apiRequest('/admin/academic-events' + (id ? '/' + id : ''), {
  ...auth, method: id ? 'PATCH' : 'POST', body: JSON.stringify(toBody(form)),
});

export const deleteEvent = (auth, id) => apiRequest('/admin/academic-events/' + id, { ...auth, method: 'DELETE' });

// CSV 일괄 등록. dryRun 이면 저장하지 않고 줄별 검사 결과만 받음
export const importEvents = (auth, bytes, dryRun = false) =>
  apiRequest('/admin/academic-events/imports' + (dryRun ? '?dryRun=true' : ''), {
    ...auth, method: 'POST', headers: { 'Content-Type': 'text/csv' }, body: bytes,
  });

export const importSummary = ({ createdCount, skippedCount }) =>
  `${createdCount}건을 등록했습니다.` + (skippedCount ? ` 이미 있는 ${skippedCount}건은 건너뛰었습니다.` : '');
