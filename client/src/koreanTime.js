// 시각을 "오후 2:35" 형식으로 표시. 한국어인데도 AM, PM으로 표시하는 브라우저(ICU 78)가 있어 직접 변경
export function koreanTime(options) {
  const format = new Intl.DateTimeFormat('ko-KR', options);
  return date => format.format(date).replace('AM', '오전').replace('PM', '오후');
}
