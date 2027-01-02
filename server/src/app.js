// 서버 메인: 어떤 주소로 오면 어떤 코드가 처리할지 연결한다
import express from "express";
import cors from "cors";
import { authRouter } from "./routes/auth.js";
import { meRouter } from "./routes/me.js";
import { roadmapsRouter } from "./routes/roadmaps.js";
import { catalogRouter } from "./routes/catalog.js";
import { sharingRouter } from "./routes/sharing.js";
import { recommendationsRouter } from "./routes/recommendations.js";
import { retakeRouter } from "./routes/retake.js";
import { similarCoursesRouter } from "./routes/similar-courses.js";
import { academicEventsRouter } from "./routes/academic-events.js";
import { communityRouter } from "./routes/community.js";
import { friendsRouter } from "./routes/friends.js";
import { adminRouter } from "./routes/admin.js";
import { insightsRouter } from "./routes/insights.js";
import { usageRouter } from "./routes/usage.js";
import { query } from "./db.js";
import { HttpError, notFoundHandler, errorHandler } from "./errors.js";
import { requestLog } from "./request-log.js";

export const app = express();
// 서버 종류를 알려 주는 X-Powered-By 헤더 제거
app.disable("x-powered-by");
app.use(requestLog);

// CLIENT_ORIGIN 은 쉼표로 여러 주소(배포 화면, 시험 API 를 부르는 로컬 화면). 목록에 없는 주소는 허용 헤더 없음
app.use(cors({ origin: (process.env.CLIENT_ORIGIN ?? "http://localhost:5173").split(",").map((o) => o.trim()) }));
app.use(express.json());

// GET /api/v1/health: 서버 실행 여부 확인
app.get("/api/v1/health", (req, res) => {
  res.json({ status: "ok", time: new Date().toISOString() });
});

// GET /api/v1/health/db: DB 조회까지 되는지 확인. DB 가 멈췄거나 3초 안에 답하지 않으면 503
app.get("/api/v1/health/db", async (req, res) => {
  let timer;
  try {
    await Promise.race([
      query("SELECT 1 FROM dual"),
      new Promise((_, reject) => { timer = setTimeout(reject, 3000, new Error("DB 응답 시간 초과")); }),
    ]);
  } catch (e) {
    console.error(`[DB 확인 실패] ${e.message}`);
    throw new HttpError(503, "DB_UNAVAILABLE", "데이터베이스에 연결할 수 없습니다.");
  } finally {
    clearTimeout(timer);
  }
  res.json({ status: "ok", time: new Date().toISOString() });
});

app.use("/api/v1/auth", authRouter);
app.use("/api/v1/community", communityRouter);
app.use("/api/v1", friendsRouter);
app.use("/api/v1/me", meRouter);
// 재수강 시뮬레이션(/me/retake-options, /me/retake-simulation)
app.use("/api/v1/me", retakeRouter);
// 유사 이수 학생 과목 추천(/me/similar-courses, RECO-02)
app.use("/api/v1/me", similarCoursesRouter);
// 공개 범위, 공개 목록, 공유 상세, 가져오기. /roadmaps/... 주소도 있어 roadmapsRouter 의 로그인 검사가 두 번 돌지 않게 먼저 연결
app.use("/api/v1", sharingRouter);
app.use("/api/v1/roadmaps", roadmapsRouter);
// 학부, 트랙, 과목 조회(/departments, /tracks, /courses, /track-comparisons)
app.use("/api/v1", catalogRouter);
// 홀랜드 문항, 1·2트랙 조합 추천(/holland/questions, /explore/recommendations)
app.use("/api/v1", recommendationsRouter);
// 인기 희망 직무, 선배 마일스톤 추천(/explore/popular-jobs, /explore/milestone-suggestions)
app.use("/api/v1", insightsRouter);
// 학사일정 조회(/academic-events)
app.use("/api/v1", academicEventsRouter);
// 화면 이용 기록(/usage)
app.use("/api/v1", usageRouter);
// 관리자 전용. 학생 토큰은 403, 토큰 없으면 401
app.use("/api/v1/admin", adminRouter);

app.use(notFoundHandler);
app.use(errorHandler);
