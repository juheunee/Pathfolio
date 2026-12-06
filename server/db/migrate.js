// DB 마이그레이션 실행: db/migrations의 .sql 파일을 이름 순으로 한 번씩 적용
import { readdir, readFile } from "node:fs/promises";
import oracledb from "oracledb";

const dir = new URL("./migrations/", import.meta.url);

// 줄 끝 ';'로 문장 구분, 주석만 있는 조각은 제외
function splitStatements(sql) {
  return sql
    .split(/;\s*$/m)
    .map((s) => s.trim())
    .filter((s) => s.replace(/^--.*$/gm, "").trim());
}

const conn = await oracledb.getConnection({
  user: process.env.ORACLE_USER,
  password: process.env.ORACLE_PASSWORD,
  connectString: process.env.ORACLE_CONNECT_STRING,
});

try {
  await conn.execute(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name       VARCHAR2(200) PRIMARY KEY,
    applied_at TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
  )`);
  const { rows } = await conn.execute("SELECT name FROM schema_migrations");
  const applied = new Set(rows.map(([name]) => name));

  const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) {
    if (applied.has(file)) continue;
    // Oracle DDL은 문장마다 자동 커밋이라 중간 실패 시 앞 문장은 남음. 로컬은 스키마 초기화 후 재실행
    for (const stmt of splitStatements(await readFile(new URL(file, dir), "utf8"))) {
      await conn.execute(stmt);
    }
    await conn.execute("INSERT INTO schema_migrations (name) VALUES (:name)", [file], { autoCommit: true });
    console.log(`적용: ${file}`);
  }
  console.log("마이그레이션 완료");
} finally {
  await conn.close();
}
