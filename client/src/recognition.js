// 인정 트랙 바꿔 보기(RESULT-01) API 호출과 화면용 정리. 서버 docs/API.md 인정 트랙 바꿔 보기
import { apiRequest } from './api.js';
import { unit } from './graduation.js';

export async function simulateRecognition(auth, roadmapId, moves, signal) {
  const data = await apiRequest('/roadmaps/' + roadmapId + '/recognition-simulation', {
    ...auth, signal, method: 'POST', body: JSON.stringify({ moves }),
  });
  if (data?.roadmapId !== roadmapId || !['courses', 'changes', 'reassigned', 'tracks'].every(key => Array.isArray(data[key]))) {
    throw new Error('계산 결과를 확인할 수 없습니다.');
  }
  return data;
}

// 트랙별 칸: 옮긴 과목은 옮긴 트랙 칸에 넣음(칸마다 옮긴 과목이 맨 위)
export function trackColumns({ tracks, courses }, movedIds) {
  return tracks.map(track => ({
    ...track,
    courses: courses.map(course => ({ ...course, moved: movedIds.includes(course.courseId) }))
      .filter(course => (course.moved ? course.to : course.from).trackId === track.id)
      .sort((a, b) => b.moved - a.moved),
  }));
}

const shortBy = (required, value) => Math.max(0, required - value.withPlan);

// 부족한 학점이 늘거나 줄어든 요건. 같은 트랙의 전공기초, 전공필수, 전공선택이 있으면 겹치는 합계는 뺌
export function shortageChanges(changes) {
  const rows = changes.map(c => ({ ...c, delta: shortBy(c.required, c.after) - shortBy(c.required, c.before) })).filter(c => c.delta !== 0);
  return rows.filter(c => !c.key.startsWith('TRACK_TOTAL:')
    || !rows.some(r => r !== c && r.trackId === c.trackId && Math.sign(r.delta) === Math.sign(c.delta)));
}

// 결과 맨 위 결론 한 줄. 예: "모바일소프트웨어트랙 전공필수 3학점이 더 필요해져요"
export function recognitionHeadline({ changes, after }) {
  const list = rows => rows.map(c => `${c.label} ${Math.abs(c.delta)}${unit(c.key)}`).join(', ');
  const rows = shortageChanges(changes);
  const more = rows.filter(c => c.delta > 0);
  const less = rows.filter(c => c.delta < 0);
  if (more.length && less.length) return `${list(more)}이 더 필요해지고, ${list(less)}은 덜 필요해져요`;
  if (more.length) return `${list(more)}이 더 필요해져요`;
  if (less.length) return `부족하던 ${list(less)}이 줄어요`;
  return after.eligibleWithPlan === true ? '옮겨도 졸업 요건을 그대로 채워요' : '옮겨도 부족한 학점은 그대로예요';
}
