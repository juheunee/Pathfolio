// 개인 개발 Oracle 전용. 기존 학사 시드와 분리하고 커뮤니티 외에는 쓰지 않는다.
import { initPool, closePool, inTransaction } from "../src/db.js";
import { posts } from "./community-posts.js";

const prefix = "D1V1-";
const action = process.argv[2] ?? "add";
if (!["add", "clean"].includes(action) || process.env.NODE_ENV === "production"
    || !/^(localhost|127\.0\.0\.1):\d+\/FREEPDB1$/i.test(process.env.ORACLE_CONNECT_STRING)) {
  throw new Error("개인 로컬 FREEPDB1에서 add 또는 clean만 사용할 수 있습니다.");
}

await initPool();
try {
  const counts = await inTransaction(async (conn) => {
    await conn.execute("LOCK TABLE community_posts IN EXCLUSIVE MODE NOWAIT");
    await conn.execute("LOCK TABLE community_comments IN EXCLUSIVE MODE NOWAIT");
    const pattern = prefix + "%";
    if (action === "clean") {
      // 사용자가 작성한 댓글이 있으면 FK가 글 삭제를 막고 전체 정리를 롤백한다.
      const comments = await conn.execute("DELETE FROM community_comments WHERE fixture_key LIKE :pattern", { pattern });
      const articles = await conn.execute("DELETE FROM community_posts WHERE fixture_key LIKE :pattern", { pattern });
      return [articles.rowsAffected, comments.rowsAffected];
    }

    // 기본 시드에 같은 예시가 있으면 개인용 사본을 만들지 않는다.
    const seeded = await conn.execute("SELECT 1 FROM community_posts WHERE fixture_key LIKE 'DEMO-%' FETCH FIRST 1 ROW ONLY");
    if (seeded.rows.length) return [0, 0];

    const tracks = new Map((await conn.execute('SELECT code AS "code", id AS "id" FROM tracks')).rows.map(t => [t.code, t.id]));
    const authors = (await conn.execute(
      `SELECT id AS "id" FROM accounts WHERE is_sample = TRUE AND role IN ('STUDENT','ALUMNI')
         AND status = 'ACTIVE' AND login_id LIKE 'sample-%' ORDER BY login_id FETCH FIRST 12 ROWS ONLY`)).rows;
    if (authors.length < 3) throw new Error("기존 가상 학생 계정 3개 이상이 필요합니다.");
    let added = 0;
    let replies = 0;
    for (const [i, [, , track, related, category, title, content, ...comments]] of posts.entries()) {
      if (!tracks.has(track) || (related && !tracks.has(related))) throw new Error("시연 트랙을 확인해 주세요.");
      const key = prefix + (i + 1);
      const result = await conn.execute(
        `INSERT INTO community_posts (fixture_key, author_id, track_id, related_track_id, category, title, content)
         SELECT :marker, :authorId, :trackId, :relatedId, :category, :title, :content FROM dual
          WHERE NOT EXISTS (SELECT 1 FROM community_posts WHERE fixture_key = :marker)`,
        { marker: key, authorId: authors[i % authors.length].id, trackId: tracks.get(track),
          relatedId: tracks.get(related) ?? null, category, title, content });
      added += result.rowsAffected;
      for (const [j, reply] of comments.entries()) {
        const inserted = await conn.execute(
          `INSERT INTO community_comments (fixture_key, post_id, author_id, content)
           SELECT :marker, p.id, :authorId, :content FROM community_posts p
            WHERE p.fixture_key = :parentKey AND p.deleted_at IS NULL AND p.hidden_at IS NULL
              AND NOT EXISTS (SELECT 1 FROM community_comments WHERE fixture_key = :marker)`,
          { marker: key + "-" + (j + 1), parentKey: key, authorId: authors[(i + j + 1) % authors.length].id, content: reply });
        replies += inserted.rowsAffected;
      }
    }
    return [added, replies];
  });
  console.log(`${action} · 게시글 ${counts[0]}개, 댓글 ${counts[1]}개`);
} finally {
  await closePool();
}
