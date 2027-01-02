// 화면 공통 안내(12/30 회의 5-6 B안).
// 출처와 시연용 안내는 모든 화면 맨 아래 한 곳에 두고, 화면 안에는 아래 두 짧은 문구만 남긴다.
export const SITE_NOTICE = '가상 학생 데이터가 포함된 시연용 서비스입니다. 최종 졸업 판정은 학사팀 기준을 따릅니다.\n'
  + '출처: 한성대학교 2026학년도 2학기 학업이수가이드, 수강신청 책자, 트랙 홈페이지';
// 졸업 판정·학점 계산 결과 옆
export const OFFICIAL_NOTE = '학교 공식 판정 아님';
// 가상 데이터로 만든 집계 아래
export const SAMPLE_NOTE = '가상 데이터 포함';

// 서버 안내 문장 뒤에 가상 데이터 표시를 붙인다.
export function withSampleNote(notice, isSample) {
  const text = (notice ?? '').trim();
  if (!isSample) return text;
  return text ? `${text} · ${SAMPLE_NOTE}` : SAMPLE_NOTE;
}
