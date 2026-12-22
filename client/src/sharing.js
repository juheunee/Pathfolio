import { apiRequest, isRoadmapId } from './api.js';
import { coursePlacement } from './courseApi.js';

export function visibilityBody({ visibility, showName, showEmail }) {
  const publish = visibility === 'PUBLIC';
  return { visibility, showName: publish && !!showName, showEmail: publish && !!showEmail };
}

export function saveVisibility(auth, id, settings) {
  const body = visibilityBody(settings);
  if (body.visibility === 'PUBLIC' && !body.showName && !body.showEmail) {
    throw new Error('이름 또는 이메일을 선택해 주세요.');
  }
  return apiRequest('/roadmaps/' + id + '/visibility', { ...auth, method: 'PATCH', body: JSON.stringify(body) });
}

export async function checkImport(auth, roadmapId, termId, courseId) {
  const check = isRetake => coursePlacement(auth, roadmapId, { courseId, termId, isRetake });
  const first = await check(false);
  if (first.blockingIssues.some(issue => issue.details?.retakeEligible === true)) {
    return { ...await check(true), retake: true };
  }
  return first;
}

export function importRequest(sourceRoadmapId, sourceItemId, targetId, termId) {
  if (!isRoadmapId(sourceRoadmapId)) throw new Error('원본 로드맵을 확인해 주세요.');
  if (sourceItemId === undefined) {
    return { path: '/roadmaps/imports', body: { sourceRoadmapId } };
  }
  if (![sourceItemId, targetId, termId].every(isRoadmapId)) throw new Error('카드와 대상 학기를 확인해 주세요.');
  return { path: '/roadmaps/' + targetId + '/items/import', body: { sourceItemId, termId } };
}

// 응답이 유실되면 같은 탭에서 상세를 다시 열어도 최초의 요청 키를 사용한다.
const pendingKey = 'pathfolio.pendingImports';
export const clearImports = () => sessionStorage.removeItem(pendingKey);

export function importOperation(request, storage = sessionStorage) {
  const signature = JSON.stringify(request);
  const read = () => JSON.parse(storage.getItem(pendingKey) || '{}');
  const pending = () => read()[signature];
  let result;
  let running;
  async function send(auth) {
    const key = pending() || crypto.randomUUID();
    storage.setItem(pendingKey, JSON.stringify({ ...read(), [signature]: key }));
    const clear = () => {
      const keys = read();
      if (keys[signature] !== key) return;
      delete keys[signature];
      storage.setItem(pendingKey, JSON.stringify(keys));
    };
    try {
      const data = await apiRequest(request.path, {
        ...auth, signal: AbortSignal.timeout(30000), method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify(request.body),
      });
      if (!isRoadmapId(data?.id)) throw new Error('저장 결과를 같은 요청으로 다시 확인해 주세요.');
      result = data;
      clear();
      return result;
    } catch (error) {
      if ([400, 403, 404, 409, 422].includes(error.status)) clear();
      throw error;
    }
  }
  return {
    pending,
    submit(auth) {
      if (result) return Promise.resolve(result);
      if (!running) running = send(auth).finally(() => { running = null; });
      return running;
    },
  };
}

export function sharingError(error) {
  if (error.status === 404) return '로드맵 또는 카드를 찾을 수 없거나 접근할 수 없습니다. 목록을 다시 확인해 주세요.';
  if (error.code === 'STATE_CONFLICT') return '이전 요청과 대상이 다릅니다. 내 로드맵을 확인한 뒤 다시 선택해 주세요.';
  if (Array.isArray(error.details) && error.details[0]?.message) return error.details[0].message;
  return error.details?.blockingIssues?.map(issue => issue.message).join(' ') || error.message;
}
