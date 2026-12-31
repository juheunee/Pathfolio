import { apiRequest, isRoadmapId } from './api.js';
import { reportReasons } from './communityApi.js';

export const reportTabs = { APPEALED: '소명 요청', OPEN: '검토할 글', HIDDEN: '숨긴 글', DISMISSED: '유지한 글' };

export const reasonText = reasons => reasons.map(r => reportReasons[r.reason] + ' ' + r.count + '건').join(', ');

export async function listReports(auth, status, cursor) {
  const data = await apiRequest('/admin/reports?status=' + status + (cursor ? '&cursor=' + cursor : ''), auth);
  const valid = item => isRoadmapId(item?.id) && typeof item.content === 'string'
    && Array.isArray(item.reasons) && Array.isArray(item.earlierVersions);
  if (!Array.isArray(data?.items) || !data.items.every(valid)) throw new Error('신고 목록 응답 형식을 확인해야 합니다.');
  return data;
}

// 화면이 보던 상태를 함께 보내 다른 창에서 먼저 처리한 신고를 서버가 거부하도록 함
export const decideReport = (auth, item, status) => apiRequest('/admin/reports/' + item.id, {
  ...auth, method: 'PATCH',
  body: JSON.stringify({ currentStatus: item.status, status }),
});
