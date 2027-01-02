const API_BASE = (import.meta.env?.VITE_API_BASE_URL ?? '/api/v1').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(message, status = 0, code = 'NETWORK_ERROR', details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function apiRequest(path, { token, onUnauthenticated, blob, ...options } = {}) {
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...options.headers,
      },
    });
  } catch {
    throw new ApiError('서버에 연결할 수 없습니다. 연결 상태를 확인하고 다시 시도해 주세요.');
  }

  // 파일 응답. 오류는 파일이 아니라 JSON 으로 오므로 아래에서 처리
  if (blob && response.ok) return response.blob().catch(() => {
    throw new ApiError('파일을 받는 중 연결이 끊어졌습니다. 다시 시도해 주세요.');
  });

  const body = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status >= 500 && !body?.error)
      throw new ApiError('서버가 응답하지 않습니다. 서버 실행 상태를 확인해 주세요.');
    const code = body?.error?.code ?? 'REQUEST_FAILED';
    if (response.status === 401 && token) onUnauthenticated?.();
    throw new ApiError(body?.error?.message ?? '요청을 처리하지 못했습니다.', response.status, code, body?.error?.details);
  }
  return body;
}

export const login = (loginId, password) => apiRequest('/auth/login', {
  method: 'POST', body: JSON.stringify({ loginId, password }),
});

export const getMe = (token, onUnauthenticated) =>
  apiRequest('/me', { token, onUnauthenticated });

// 화면 이용 횟수 기록. 실패해도 화면 사용에는 영향이 없어 알리지 않음
export const recordUsage = (token, screen) =>
  apiRequest('/usage', { token, method: 'POST', body: JSON.stringify({ screen }) }).catch(() => {});

export const getAcademicRecords = (token, onUnauthenticated, signal) =>
  apiRequest('/me/academic-records', { token, onUnauthenticated, signal });

export const getExtracurricularRecords = (token, onUnauthenticated, signal) =>
  apiRequest('/me/extracurricular-records', { token, onUnauthenticated, signal });

export const getMyRoadmaps = (token, onUnauthenticated) =>
  apiRequest('/me/roadmaps', { token, onUnauthenticated });

export const isRoadmapId = id => typeof id === 'string' && /^[1-9]\d{0,9}$/.test(id);

export async function getRoadmap(token, id, onUnauthenticated) {
  if (!isRoadmapId(id)) throw new ApiError('로드맵 주소를 확인해 주세요.', 400, 'INVALID_ID');
  const data = await apiRequest(`/roadmaps/${encodeURIComponent(id)}`, { token, onUnauthenticated });
  if (data?.id !== id || typeof data.title !== 'string' ||
      typeof data.primaryTrack?.name !== 'string' || typeof data.secondaryTrack?.name !== 'string' ||
      !Array.isArray(data.terms) ||
      !Array.isArray(data.milestones) || !data.milestones.every(item => typeof item?.title === 'string')) {
    throw new ApiError('로드맵 상세 응답을 확인할 수 없습니다.', 502, 'INVALID_RESPONSE');
  }
  return data;
}

// 학사 기준 데이터(트랙 탐색 S-06~08). 서버 docs/API.md 5장
export const getDepartments = (token, onUnauthenticated) =>
  apiRequest('/departments', { token, onUnauthenticated });

export const getTracks = (token, onUnauthenticated, signal) =>
  apiRequest('/tracks', { token, onUnauthenticated, signal });

export const getJobs = (token, onUnauthenticated) =>
  apiRequest('/jobs', { token, onUnauthenticated });

export const getTrackCourses = (token, trackId, onUnauthenticated) =>
  apiRequest(`/tracks/${encodeURIComponent(trackId)}/courses`, { token, onUnauthenticated });

export const getTrackComparison = (token, firstTrackId, secondTrackId, onUnauthenticated) =>
  apiRequest(`/track-comparisons?${new URLSearchParams({ firstTrackId, secondTrackId })}`, { token, onUnauthenticated });

export const createRoadmap = (token, body, onUnauthenticated) =>
  apiRequest('/roadmaps', { method: 'POST', body: JSON.stringify(body), token, onUnauthenticated });

export const renameRoadmap = (auth, id, title) =>
  apiRequest('/roadmaps/' + id, { ...auth, method: 'PATCH', body: JSON.stringify({ title }) });

export const setRepresentative = (auth, id) =>
  apiRequest('/roadmaps/' + id + '/representative', { ...auth, method: 'PUT' });

export const deleteRoadmap = (auth, id) => apiRequest('/roadmaps/' + id, { ...auth, method: 'DELETE' });
