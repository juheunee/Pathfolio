// 화면에 보이는 출처에서 쪽 번호를 뺀다(예: "학업이수가이드 14·15·25쪽" → "학업이수가이드").
// DB 의 출처 기록은 그대로 두고 표시할 때만 줄인다.
export function withoutPages(text) {
  if (typeof text !== 'string') return null;
  const cleaned = text.replace(/,?\s*\d+(?:\s*[~·,]\s*\d+)*\s*쪽/g, '').replace(/\(\s*\)/g, '').replace(/\s{2,}/g, ' ').trim();
  return cleaned || null;
}
