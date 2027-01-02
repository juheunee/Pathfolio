// 서버 시작 파일: pnpm dev 를 실행하면 여기부터 시작한다
import { app } from "./app.js";
import { closePool, initPool } from "./db.js";

for (const name of ["ORACLE_USER", "ORACLE_PASSWORD", "ORACLE_CONNECT_STRING", "JWT_SECRET"]) {
  if (!process.env[name]) {
    console.error(`[설정 오류] server/.env 에 ${name} 값이 없습니다. .env.example 을 참고하세요.`);
    process.exit(1);
  }
}

try {
  await initPool();
} catch (e) {
  console.error(`[DB 연결 오류] Oracle 에 연결하지 못했습니다. 컨테이너 실행과 ORACLE_* 값을 확인하세요.\n${e.message}`);
  process.exit(1);
}

const port = Number(process.env.PORT ?? 4000);
const server = app.listen(port, () => {
  console.log(`Pathfolio 서버 실행 중 → http://localhost:${port}/api/v1/health`);
});

// 배포로 서버가 바뀔 때 새 요청은 받지 않고, 처리 중인 요청을 끝낸 뒤 DB 연결을 닫고 종료
process.once("SIGTERM", () => {
  server.close(async () => {
    await closePool().catch((e) => console.error(e));
    process.exit(0);
  });
});
