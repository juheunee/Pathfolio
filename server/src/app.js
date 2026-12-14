// 서버 메인: 어떤 주소로 오면 어떤 코드가 처리할지 연결한다
import express from "express";
import cors from "cors";
import { authRouter } from "./routes/auth.js";
import { meRouter } from "./routes/me.js";
import { roadmapsRouter } from "./routes/roadmaps.js";
import { catalogRouter } from "./routes/catalog.js";
import { notFoundHandler, errorHandler } from "./errors.js";

export const app = express();

app.use(cors({ origin: process.env.CLIENT_ORIGIN ?? "http://localhost:5173" }));
app.use(express.json());

// GET /api/v1/health: 서버 실행 여부 확인
app.get("/api/v1/health", (req, res) => {
  res.json({ status: "ok", time: new Date().toISOString() });
});

app.use("/api/v1/auth", authRouter);
app.use("/api/v1/me", meRouter);
app.use("/api/v1/roadmaps", roadmapsRouter);
// 학부, 트랙, 과목 조회(/departments, /tracks, /courses, /track-comparisons)
app.use("/api/v1", catalogRouter);

app.use(notFoundHandler);
app.use(errorHandler);
