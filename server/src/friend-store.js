import { conflict, notFound } from "./errors.js";
import { newIdBind, toRoadmapPreview } from "./roadmap-store.js";
import { accepted, sharingColumns, sharingState } from "./timetable-store.js";

const eligible = "a.status = 'ACTIVE' AND a.role IN ('STUDENT', 'ALUMNI')";
const pair = `((f.requester_id = :viewer AND f.addressee_id = :target)
            OR (f.requester_id = :target AND f.addressee_id = :viewer))`;

// 초대 코드 확인과 수락 전 요청에는 항상 가명만 쓴다.
const peer = (id) => ({ id: String(id), label: `사용자 ${id}` });

export async function previewFriend(conn, viewer, target) {
  const [row] = (await conn.execute(
    `SELECT f.id AS "id", f.status AS "status", f.requester_id AS "sender"
       FROM accounts a LEFT JOIN friendships f ON ${pair}
      WHERE a.id = :target AND ${eligible}`,
    { viewer, target },
  )).rows;
  if (!row) throw notFound();
  let relation = "NONE";
  if (row.status === "ACCEPTED") relation = "FRIENDS";
  if (row.status === "PENDING") relation = row.sender === viewer ? "SENT" : "RECEIVED";
  return {
    user: peer(target), relation, requestable: relation === "NONE",
    relationshipId: relation === "NONE" ? null : String(row.id),
  };
}

export async function requestFriend(conn, viewer, target) {
  // 역방향 요청도 같은 순서로 잠근다. 최초 요청에는 잠글 관계 행이 없다.
  const accounts = await conn.execute(
    `SELECT a.id FROM accounts a WHERE a.id IN (:viewer, :target) AND ${eligible}
      ORDER BY a.id FOR UPDATE`,
    { viewer, target },
  );
  if (accounts.rows.length !== 2) throw notFound();
  const { relation } = await previewFriend(conn, viewer, target);
  if (relation === "RECEIVED") throw conflict("STATE_CONFLICT", "이미 받은 친구 요청을 확인해 주세요.");
  if (relation === "SENT") throw conflict("ALREADY_EXISTS", "이미 친구 요청을 보냈습니다.");
  if (relation === "FRIENDS") throw conflict("ALREADY_EXISTS", "이미 친구입니다.");

  // 거절 뒤 새 요청에는 새 ID를 발급해 이전 화면의 수락이 적용되지 않게 한다.
  await conn.execute(`DELETE FROM friendships f WHERE ${pair} AND f.status = 'REJECTED'`, { viewer, target });
  try {
    const { outBinds } = await conn.execute(
      `INSERT INTO friendships (requester_id, addressee_id) VALUES (:viewer, :target)
       RETURNING id INTO :newId`,
      { viewer, target, newId: newIdBind() },
    );
    return { id: String(outBinds.newId[0]), status: "PENDING" };
  } catch (err) {
    if (err.errorNum === 1 && err.message.includes("UX_FRIENDSHIPS_PAIR")) {
      throw conflict("ALREADY_EXISTS", "이미 친구이거나 처리 중인 요청입니다.");
    }
    throw err;
  }
}

const views = {
  friends: "f.status = 'ACCEPTED' AND (f.requester_id = :viewer OR f.addressee_id = :viewer)",
  received: "f.status = 'PENDING' AND f.addressee_id = :viewer",
  sent: "f.status = 'PENDING' AND f.requester_id = :viewer",
};

export async function listFriends(conn, viewer, { view, cursor, limit }) {
  const { rows } = await conn.execute(
    `SELECT f.id AS "id", f.status AS "status", f.created_at AS "requestedAt", a.id AS "peerId",
            ${view === "friends" ? 'a.display_name AS "displayName",' : ""}
            ${sharingColumns}
       FROM friendships f
       JOIN accounts a ON a.id = CASE WHEN f.requester_id = :viewer THEN f.addressee_id ELSE f.requester_id END
      WHERE ${views[view]} AND ${eligible} AND (:cursorId IS NULL OR f.id < :cursorId)
      ORDER BY f.id DESC FETCH FIRST :take ROWS ONLY`,
    { viewer, cursorId: cursor ?? null, take: limit + 1 },
  );
  const items = rows.slice(0, limit).map((r) => ({
    id: String(r.id), status: r.status, requestedAt: r.requestedAt,
    user: r.status === "ACCEPTED" && r.displayName?.trim()
      ? { id: String(r.peerId), label: r.displayName.trim() } : peer(r.peerId),
    canAccept: view === "received", canReject: view === "received", canCancel: view === "sent",
    ...(view === "friends" && { timetableSharing: sharingState(r, viewer) }),
  }));
  return { items, nextCursor: rows.length > limit ? items.at(-1).id : null };
}

// 당사자와 방향을 먼저 확인한다. 상태를 읽은 뒤 수락·취소가 엇갈리지 않도록 행 잠금.
export async function changeFriendship(conn, viewer, id, action) {
  const [row] = (await conn.execute(
    `SELECT requester_id AS "sender", addressee_id AS "receiver", status AS "status"
       FROM friendships WHERE id = :id AND (requester_id = :viewer OR addressee_id = :viewer)
       FOR UPDATE`,
    { viewer, id },
  )).rows;
  if (!row) throw notFound();
  const remove = action === "REMOVE";
  const cancel = action === "CANCEL";
  if (!remove && (cancel ? row.sender : row.receiver) !== viewer) throw notFound();
  if (row.status !== (remove ? "ACCEPTED" : "PENDING")) {
    throw conflict("STATE_CONFLICT", "친구 관계가 변경되었습니다. 목록을 다시 확인해 주세요.");
  }
  if (remove || cancel) {
    await conn.execute("DELETE FROM friendships WHERE id = :id", { id });
    return;
  }
  const result = await conn.execute(
    `UPDATE friendships SET status = :decision WHERE id = :id
       AND EXISTS (SELECT 1 FROM accounts a WHERE a.id = friendships.requester_id AND ${eligible})`,
    { id, decision: action },
  );
  if (!result.rowsAffected) throw notFound();
  return { id: String(id), status: action };
}

// 관계가 없으면 0행, 유효한 친구의 빈 페이지는 로드맵 ID가 NULL인 한 행이다.
export async function listFriendRoadmaps(conn, viewer, friendId, { cursor, limit }) {
  const { rows } = await conn.execute(
    `SELECT r.id AS "id", r.title AS "title", r.visibility AS "visibility", r.updated_at AS "updatedAt",
            p.id AS "primaryId", p.code AS "primaryCode", p.name AS "primaryName",
            s.id AS "secondaryId", s.code AS "secondaryCode", s.name AS "secondaryName",
            j.id AS "jobId", j.name AS "jobName"
       FROM (SELECT a.id ${accepted}) peer
       LEFT JOIN roadmaps r ON r.owner_id = peer.id AND r.visibility IN ('PUBLIC', 'FRIENDS')
         AND (:cursorId IS NULL OR r.id < :cursorId)
       LEFT JOIN tracks p ON p.id = r.primary_track_id
       LEFT JOIN tracks s ON s.id = r.secondary_track_id
       LEFT JOIN jobs j ON j.id = r.job_id
      ORDER BY r.id DESC FETCH FIRST :fetchRows ROWS ONLY`,
    { viewer, friendId, cursorId: cursor ?? null, fetchRows: limit + 1 },
  );
  if (!rows.length) throw notFound();
  const items = rows[0].id == null ? [] : rows.slice(0, limit).map(toRoadmapPreview);
  return { items, nextCursor: rows.length > limit ? items.at(-1).id : null };
}
