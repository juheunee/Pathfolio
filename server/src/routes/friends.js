import { randomBytes } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../auth.js";
import { inTransaction, withConnection } from "../db.js";
import { badRequest, forbidden, HttpError, notFound, parseOrThrow } from "../errors.js";
import { idField, toId } from "../roadmap-store.js";
import { changeFriendship, listFriendRoadmaps, listFriends, previewFriend, requestFriend } from "../friend-store.js";
import { currentTerm, readTimetable, timetableSharing } from "../timetable-store.js";

export const friendsRouter = Router();

function student(req, res, next) {
  if (!["STUDENT", "ALUMNI"].includes(req.role)) throw forbidden();
  res.set("Cache-Control", "no-store");
  next();
}

const auth = [requireAuth, student];
const listSchema = z.object({
  view: z.enum(["friends", "received", "sent"]).default("friends"),
  cursor: idField.optional(),
  limit: z.string().regex(/^[1-9]\d?$/).transform(Number).pipe(z.number().max(50)).default(20),
}).strict();
const decisionSchema = z.object({ status: z.enum(["ACCEPTED", "REJECTED"]) }).strict();
const inviteSchema = z.object({ inviteCode: z.string().regex(/^[A-Za-z0-9_-]{22}$/) }).strict();

// 초대 코드는 로그인 토큰과 분리한다. 단일 API 프로세스에서 계정당 한 개만 15분 유지.
const invites = new Map();
const codes = new Map();
const lifetime = 15 * 60_000;

friendsRouter.post("/me/friend-invites", ...auth, ({ accountId }, res) => {
  const previous = invites.get(accountId);
  if (previous && previous.expiresAt > Date.now()) return res.json(previous);
  const inviteCode = randomBytes(16).toString("base64url");
  const invite = { inviteCode, expiresAt: new Date(Date.now() + lifetime) };
  invites.set(accountId, invite);
  codes.set(inviteCode, accountId);
  setTimeout(() => {
    codes.delete(inviteCode);
    if (invites.get(accountId) === invite) invites.delete(accountId);
  }, lifetime).unref();
  res.status(201).json(invite);
});

const attempts = new Map();
function inviteTarget(req) {
  const viewer = req.accountId;
  if (!attempts.has(viewer)) setTimeout(() => attempts.delete(viewer), 60_000).unref();
  const count = (attempts.get(viewer) ?? 0) + 1;
  attempts.set(viewer, count);
  if (count > 30) throw new HttpError(429, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.");
  const { inviteCode } = parseOrThrow(inviteSchema, req.body);
  const target = codes.get(inviteCode);
  const invite = invites.get(target);
  if (!invite || invite.inviteCode !== inviteCode || invite.expiresAt <= Date.now()) throw notFound();
  if (viewer === target) throw badRequest("자기 자신은 친구로 추가할 수 없습니다.");
  return target;
}

friendsRouter.post("/friend-requests/preview", ...auth, async (req, res) => {
  const target = inviteTarget(req);
  res.json(await withConnection((conn) => previewFriend(conn, req.accountId, target)));
});

friendsRouter.post("/friend-requests", ...auth, async (req, res) => {
  const target = inviteTarget(req);
  const request = await inTransaction((conn) => requestFriend(conn, req.accountId, target));
  res.status(201).json(request);
});

friendsRouter.get("/me/friends", ...auth, async (req, res) => {
  const params = parseOrThrow(listSchema, req.query);
  res.json(await withConnection((conn) => listFriends(conn, req.accountId, params)));
});

const roadmapQuery = listSchema.pick({ cursor: true, limit: true });

friendsRouter.get("/friends/:id/roadmaps", ...auth, async (req, res) => {
  const id = toId(req.params.id);
  const params = parseOrThrow(roadmapQuery, req.query);
  res.json(await withConnection((conn) => listFriendRoadmaps(conn, req.accountId, id, params)));
});

friendsRouter.patch("/friend-requests/:id", ...auth, async (req, res) => {
  const { status } = parseOrThrow(decisionSchema, req.body);
  const id = toId(req.params.id);
  res.json(await inTransaction((conn) => changeFriendship(conn, req.accountId, id, status)));
});

function deleteRelation(action) {
  return async (req, res) => {
    const id = toId(req.params.id);
    await inTransaction((conn) => changeFriendship(conn, req.accountId, id, action));
    res.sendStatus(204);
  };
}

friendsRouter.delete("/friend-requests/:id", ...auth, deleteRelation("CANCEL"));
friendsRouter.delete("/friends/:id", ...auth, deleteRelation("REMOVE"));

// 이번 학기만 제공한다. 일부만 지정하거나 과거·미래 학기를 요청하면 거절한다.
const termQuery = z.union([
  z.object({}).strict(),
  z.object({
    academicYear: z.literal(String(currentTerm.academicYear)),
    termCode: z.literal(currentTerm.termCode),
  }).strict(),
]);
const sharingBody = z.object({ enabled: z.boolean() }).strict();

friendsRouter.get(["/me/timetable", "/friends/:id/timetable"], ...auth, async (req, res) => {
  parseOrThrow(termQuery, req.query);
  const friendId = req.params.id === undefined ? undefined : toId(req.params.id);
  res.json(await withConnection((conn) => readTimetable(conn, req.accountId, friendId)));
});

friendsRouter.get("/friends/:id/timetable-sharing", ...auth, async (req, res) => {
  parseOrThrow(termQuery, req.query);
  const id = toId(req.params.id);
  res.json(await withConnection((conn) => timetableSharing(conn, req.accountId, id)));
});

friendsRouter.patch("/friends/:id/timetable-sharing", ...auth, async (req, res) => {
  parseOrThrow(termQuery, req.query);
  const id = toId(req.params.id);
  const { enabled } = parseOrThrow(sharingBody, req.body);
  res.json(await inTransaction((conn) => timetableSharing(conn, req.accountId, id, enabled)));
});
