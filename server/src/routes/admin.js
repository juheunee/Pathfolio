// 관리자 API(/api/v1/admin): 로그인과 관리자 역할을 한곳에서 확인한 뒤 기능별 라우터로 연결
import { Router } from "express";
import { requireAdmin, requireAuth } from "../auth.js";
import { adminEventsRouter } from "./academic-events.js";
import { adminAnalyticsRouter } from "./analytics.js";
import { adminReportsRouter } from "./reports.js";
import { adminRoadmapsRouter } from "./sharing.js";

export const adminRouter = Router();

adminRouter.use(requireAuth, requireAdmin);
adminRouter.use("/academic-events", adminEventsRouter);
adminRouter.use("/analytics", adminAnalyticsRouter);
adminRouter.use("/reports", adminReportsRouter);
adminRouter.use("/roadmaps", adminRoadmapsRouter);
