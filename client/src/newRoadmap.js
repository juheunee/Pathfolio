// 새 로드맵 만들기: 마지막으로 본 트랙 조합 보관과 미리 고르기, 생성 요청(만들기 창과 트랙 조합 비교 공용)
import { ApiError, createRoadmap, isRoadmapId } from './api.js';

// 지금 화면 위에 만들기 창을 여는 주소. 창을 닫으면 보던 화면이 그대로 남음
export const NEW_ROADMAP_LINK = '?new=1';

// 추천 결과나 비교 화면에서 마지막으로 본 조합. 추천 결과처럼 이 브라우저에만 계정별로 보관
const keyOf = accountId => 'pathfolio.tracks.' + accountId;

export function rememberTracks(accountId, first, second, storage = globalThis.localStorage) {
  try {
    storage?.setItem(keyOf(accountId), JSON.stringify([first, second]));
  } catch {
    // 저장하지 못해도 화면은 그대로 사용하고 만들 때 직접 고름
  }
}

export function lastTracks(accountId, storage = globalThis.localStorage) {
  try {
    const saved = JSON.parse(storage?.getItem(keyOf(accountId)) ?? 'null');
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

// 1트랙 선택지: 입학한 단과대학의 트랙. 상상력인재학부와 학적 정보가 없는 계정은 전체(트랙 비교 API와 같은 기준)
export function firstTrackOptions(tracks, department) {
  if (!department?.collegeName || department.name === '상상력인재학부') return tracks;
  return tracks.filter(track => track.department.collegeName === department.collegeName);
}

// 만들기 창의 첫 선택: 마지막으로 본 조합, 없으면 학적의 트랙. 지금 고를 수 없는 조합은 제외
export function startTracks(tracks, profile, saved) {
  const firsts = firstTrackOptions(tracks, profile.department);
  const pairs = [saved, [profile.actualPrimaryTrack?.id, profile.actualSecondaryTrack?.id]];
  return pairs.find(([first, second]) => first !== second
    && firsts.some(track => track.id === first) && tracks.some(track => track.id === second)) ?? ['', ''];
}

// 트랙 분석에서 연 만들기 창의 첫 선택: 1트랙으로 고를 수 있으면 1트랙, 아니면 2트랙 칸에 넣음
export function startWithTrack(tracks, profile, trackId) {
  return firstTrackOptions(tracks, profile.department).some(track => track.id === trackId) ? [trackId, ''] : ['', trackId];
}

// 트랙 이름으로 제목을 붙여 만들고 새 로드맵 ID 반환
export async function createFromTracks({ token, onUnauthenticated }, first, second) {
  const names = [first, second].map(track => track.name.replace(/트랙$/, ''));
  const created = await createRoadmap(token,
    { title: `${names.join(' + ')} 로드맵`, primaryTrackId: first.id, secondaryTrackId: second.id }, onUnauthenticated);
  if (!isRoadmapId(created?.id)) throw new ApiError('생성 결과를 확인할 수 없습니다. 내 로드맵 목록을 확인해 주세요.', 0, 'INVALID_RESPONSE');
  return created.id;
}

export const createErrorText = error => (error.code === 'NETWORK_ERROR'
  ? '연결이 끊겨 생성 여부를 확인할 수 없습니다. 다시 만들기 전에 내 로드맵 목록을 확인해 주세요.'
  : error.message);
