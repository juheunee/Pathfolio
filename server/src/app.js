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
import { notFoundHandler, errorHandler } from "./errors.js";

export const app = express();

// CLIENT_ORIGIN 은 쉼표로 여러 주소(배포 화면, 시험 API 를 부르는 로컬 화면). 목록에 없는 주소는 허용 헤더 없음
app.use(cors({ origin: (process.env.CLIENT_ORIGIN ?? "http://localhost:5173").split(",").map((o) => o.trim()) }));
app.use(express.json());

// GET /api/v1/health: 서버 실행 여부 확인
app.get("/api/v1/health", (req, res) => {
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
// 관리자 전용. 학생 토큰은 403, 토큰 없으면 401
app.use("/api/v1/admin", adminRouter);

app.use(notFoundHandler);
app.use(errorHandler);
