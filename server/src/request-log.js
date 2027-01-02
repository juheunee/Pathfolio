// 느리거나 실패한 요청 기록: 메서드, 주소 종류, 결과, 걸린 시간만 남김(계정, 검색어, 본문, 토큰 제외)
const SLOW_MS = 2000;

export function requestLog(req, res, next) {
  const start = performance.now();
  // 사용자가 기다리다 나간 요청도 남도록 finish 대신 close 사용
  res.on("close", () => {
    const ms = Math.round(performance.now() - start);
    const status = res.writableFinished ? res.statusCode : "중단";
    if (res.writableFinished && res.statusCode < 500 && res.statusCode !== 429 && ms < SLOW_MS) return;
    // 물음표 뒤 검색 조건은 빼고 번호는 :id 로 바꿈
    const path = req.originalUrl.split("?")[0].replace(/\/\d+(?=\/|$)/g, "/:id");
    console.warn(`[요청] ${req.method} ${path} ${status} ${ms}ms`);
  });
  next();
}
