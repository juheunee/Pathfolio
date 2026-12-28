import { apiRequest, isRoadmapId } from './api.js';
import { sharing } from './friendsApi.js';

export async function loadTimetable(auth, id) {
  if (!id) return { mine: await apiRequest('/me/timetable', auth) };
  if (!isRoadmapId(id)) return { unavailable: true };
  const access = await sharing(auth, id);
  if (access.canView !== true) return { access };
  const [friend, mine] = await Promise.all([
    apiRequest('/friends/' + id + '/timetable', auth),
    access.canCompare === true ? apiRequest('/me/timetable', auth) : null,
  ]);
  return { access, mine, friend };
}
