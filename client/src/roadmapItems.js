import { apiRequest, isRoadmapId } from './api.js';

export function itemChanges(item, { termId, position, completed, note, recognizedTrackId = item.recognizedTrackId ?? '' }, originalPosition) {
  const changes = {};
  if (termId !== item.termId) changes.termId = termId;
  else if (position !== originalPosition) changes.sortOrder = position;
  if (completed !== (item.isCompleted === true)) changes.isCompleted = completed;
  if (note !== (item.resultNote ?? '')) changes.resultNote = note.trim() ? note : null;
  if (recognizedTrackId !== (item.recognizedTrackId ?? '')) changes.recognizedTrackId = recognizedTrackId || null;
  return changes;
}

export function itemActions(auth, roadmapId, itemId, refreshGraduationSimulation) {
  if (![roadmapId, itemId].every(isRoadmapId)) throw new Error('카드 주소를 확인해 주세요.');
  const base = '/roadmaps/' + roadmapId;
  const path = base + '/items/' + itemId;
  return {
    check: termId => apiRequest(base + '/plan-check', {
      ...auth, method: 'POST', body: JSON.stringify({ termId, itemId }),
    }),
    async update(changes) {
      const result = await apiRequest(path, { ...auth, method: 'PATCH', body: JSON.stringify(changes) });
      if (changes.termId || 'recognizedTrackId' in changes) refreshGraduationSimulation?.();
      return result;
    },
    async remove() {
      const result = await apiRequest(path, { ...auth, method: 'DELETE' });
      refreshGraduationSimulation?.();
      return result;
    },
  };
}
