// Oracle 연결 풀: 서버 시작 때 한 번 만들고 요청마다 연결을 빌려 씀
import oracledb from "oracledb";

// 조회 결과를 { 칸이름: 값 } 객체로 받음(SQL 별칭을 큰따옴표로 감싸면 camelCase 유지)
oracledb.outFormat = oracledb.OUT_FORMAT_OBJECT;

export async function initPool() {
  await oracledb.createPool({
    user: process.env.ORACLE_USER,
    password: process.env.ORACLE_PASSWORD,
    connectString: process.env.ORACLE_CONNECT_STRING,
    // 연결을 기다리는 요청 수 제한. 홈 하나가 7건을 요청해 100명이 몰리면 기본값 500을 넘으므로 늘림. 그보다 몰리면 오래 기다리게 하지 않고 바로 실패
    queueMax: 2000,
  });
  // 풀 생성만으로는 접속하지 않으므로 잘못된 접속 정보를 시작 시점에 확인
  await withConnection((conn) => conn.ping());
}

export async function closePool() {
  await oracledb.getPool().close(10);
}

// 연결을 빌려 fn 실행 후 반납. 여러 문장을 한 트랜잭션으로 묶을 때 사용(커밋은 fn 안에서)
export async function withConnection(fn) {
  const conn = await oracledb.getConnection();
  try {
    return await fn(conn);
  } finally {
    await conn.close();
  }
}

// fn 을 한 트랜잭션으로 실행 후 커밋. 중간에 오류가 나면 커밋 없이 연결을 반납해 롤백
export function inTransaction(fn) {
  return withConnection(async (conn) => {
    const result = await fn(conn);
    await conn.commit();
    return result;
  });
}

// SQL 한 문장 실행 후 행 목록 반환
export async function query(sql, binds = {}) {
  const result = await withConnection((conn) => conn.execute(sql, binds));
  return result.rows ?? [];
}
