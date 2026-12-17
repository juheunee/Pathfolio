// 서버 메인: 어떤 주소로 오면 어떤 코드가 처리할지 연결한다
import express from "express";
import cors from "cors";
import { authRouter } from "./routes/auth.js";
import { meRouter } from "./routes/me.js";
import { roadmapsRouter } from "./routes/roadmaps.js";
import { catalogRouter } from "./routes/catalog.js";
import { sharingRouter } from "./routes/sharing.js";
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
app.use("/api/v1/me", meRouter);
// 공개 범위, 공개 목록, 공유 상세, 가져오기. /roadmaps/... 주소도 있어 roadmapsRouter 의 로그인 검사가 두 번 돌지 않게 먼저 연결
app.use("/api/v1", sharingRouter);
app.use("/api/v1/roadmaps", roadmapsRouter);
// 학부, 트랙, 과목 조회(/departments, /tracks, /courses, /track-comparisons)
app.use("/api/v1", catalogRouter);

app.use(notFoundHandler);
app.use(errorHandler);
