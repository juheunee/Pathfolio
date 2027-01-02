// 로드맵 한 장 요약(저장 및 인쇄)에 넣을 값 정리와 이미지 파일 만들기
import { buildBoard, courseCredits, itemLabel } from './roadmapBoard.js';
import { TERM_LABELS } from './trackInfo.js';
import { byCareerYear, careerYears } from './roadmapPlans.js';

// A4 가로(96dpi). 인쇄할 때 다음 쪽으로 넘치지 않도록 실제 용지보다 1px 작게 맞춤
export const SHEET = { width: 1122, height: 792 };

const termOrder = ['1', 'SUMMER', 'SANGSANG', '2', 'WINTER'];
const summaryKeys = { TOTAL_CREDITS: '총학점', MAJOR_CREDITS: '전공', LIBERAL_CREDITS: '교양', EXTRACURRICULAR_POINTS: '비교과 포인트' };

// 과목별 확정 성적을 들은 순서대로 묶음
export function gradesByCourse(records = []) {
  const taken = new Map();
  for (const record of [...records].sort((a, b) => a.takenYear - b.takenYear || termOrder.indexOf(a.termCode) - termOrder.indexOf(b.termCode))) {
    if (!record.gradeLetter) continue;
    taken.set(record.course.id, [...(taken.get(record.course.id) ?? []), record.gradeLetter]);
  }
  return taken;
}

// 카드에 표시할 성적. 재수강 카드는 두 번째 이후의 마지막 성적, 나머지는 처음 성적
function gradeOf(item, grades) {
  const letters = grades.get(item.courseId) ?? [];
  return item.isRetake ? (letters.length > 1 ? letters.at(-1) : null) : letters[0] ?? null;
}

// 학년마다 한 열. 정규학기는 비어 있어도 자리를 두고, 계획이 없는 계절학기와 상상더학기는 생략
export function sheetYears(terms, records, currentTerm = null) {
  const grades = gradesByCourse(records);
  return buildBoard(terms).years.map(({ year, columns }) => ({
    year,
    terms: columns.flat().filter(slot => slot.regular || slot.term.items.length).map(({ code, term }) => ({
      key: code,
      name: `${year}학년 ${TERM_LABELS[code]}`,
      current: currentTerm?.planYear === year && currentTerm.termCode === code,
      credits: term ? courseCredits(term.items) : null,
      items: (term?.items ?? []).map(item => ({
        id: item.id, course: item.kind === 'COURSE',
        title: (item.title?.trim() || item.customTitle?.trim() || '제목 없음') + (item.isRetake ? ' (재수강)' : ''),
        note: item.kind !== 'COURSE' ? itemLabel(item.kind) : Number.isFinite(item.credits) ? item.credits + '학점' : '',
        grade: item.kind === 'COURSE' ? gradeOf(item, grades) : null,
      })),
    })),
  }));
}

// 졸업 후 목표. 하나도 없으면 영역을 빼도록 빈 목록 반환
export function sheetGoals(milestones = []) {
  return milestones.length ? careerYears.map(year => ({ year, titles: byCareerYear(milestones, year).map(goal => goal.title) })) : [];
}

// 졸업 요건 요약. 적용 기준이 없으면 빈 목록
export const sheetRequirements = simulation => (simulation?.basis ? simulation.requirements ?? [] : [])
  .filter(row => Object.hasOwn(summaryKeys, row.key))
  .map(row => ({ name: summaryKeys[row.key], actual: row.actual, withPlan: row.withPlan, required: row.required }));

// 화면 요소를 그대로 그린 PNG 파일. 글꼴과 색은 요소 안의 style 로 함께 전달
export async function sheetImage(node, scale = 2) {
  const { width, height } = SHEET;
  const html = new XMLSerializer().serializeToString(node);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="100%" height="100%">${html}</foreignObject></svg>`;
  const image = new Image();
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const pen = canvas.getContext('2d');
  pen.scale(scale, scale);
  pen.drawImage(image, 0, 0, width, height);
  return new Promise((done, fail) => canvas.toBlob(blob => (blob ? done(blob) : fail(new Error('이미지를 만들지 못했어요.'))), 'image/png'));
}
