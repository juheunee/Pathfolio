// 화면 이용 횟수: 기록과 기간별 집계. 계정 정보 없이 날짜, 시간대, 화면, 학년별 횟수만 다룸
import { query, withConnection } from "./db.js";

// 화면 구분값과 관리자 화면, 파일에 쓰는 이름
export const SCREENS = {
  home: "홈",
  departments: "학과 둘러보기",
  recommend: "트랙 추천",
  "track-compare": "트랙 조합 비교",
  "track-change": "트랙 변경",
  roadmaps: "내 로드맵",
  academic: "학업 현황",
  graduation: "졸업 시뮬레이션",
  retake: "재수강",
  courses: "교과목",
  "public-roadmaps": "공개 로드맵",
  community: "게시판",
  friends: "친구",
  timetable: "시간표",
  mypage: "마이페이지",
};

// 서버와 DB 시간대와 관계없이 한국 시각 기준
const NOW = "CAST(SYSTIMESTAMP AT TIME ZONE 'Asia/Seoul' AS DATE)";

const MERGE = `MERGE INTO usage_counts t
  USING (SELECT TRUNC(${NOW}) AS used_on, TO_NUMBER(TO_CHAR(${NOW}, 'HH24')) AS used_hour,
                CASE WHEN role = 'ALUMNI' THEN 'ALUMNI' ELSE NVL(TO_CHAR(grade_level), 'NONE') END AS grade_level
           FROM accounts WHERE id = :accountId) s
     ON (t.used_on = s.used_on AND t.used_hour = s.used_hour AND t.screen = :screen AND t.grade_level = s.grade_level)
   WHEN MATCHED THEN UPDATE SET use_count = t.use_count + 1
   WHEN NOT MATCHED THEN INSERT (used_on, used_hour, screen, grade_level)
        VALUES (s.used_on, s.used_hour, :screen, s.grade_level)`;

export async function recordUsage(accountId, screen) {
  const run = () => withConnection((conn) => conn.execute(MERGE, { accountId, screen }, { autoCommit: true }));
  try {
    await run();
  } catch (err) {
    // ORA-00001: 같은 시간대의 첫 기록 두 개가 동시에 들어온 경우. 이미 생긴 행에 다시 더함
    if (err.errorNum !== 1) throw err;
    await run();
  }
}

// 오늘을 포함한 최근 days 일의 화면별, 날짜별, 시간대별 횟수. 기록이 없는 날짜와 시간대, 화면은 0
export async function loadUsage({ days, gradeLevel = null }) {
  const rows = await query(
    `SELECT TO_CHAR(used_on, 'YYYY-MM-DD') AS "date", used_hour AS "hour", screen AS "screen", SUM(use_count) AS "count"
       FROM usage_counts
      WHERE used_on > TRUNC(${NOW}) - :days AND (:gradeLevel IS NULL OR grade_level = :gradeLevel)
      GROUP BY used_on, used_hour, screen`,
    { days, gradeLevel },
  );
  const sum = (key, value) => rows.reduce((total, row) => (row[key] === value ? total + row.count : total), 0);
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date());
  const dates = Array.from({ length: days }, (_, i) => new Date(Date.parse(today) - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10));
  return {
    days,
    totalCount: rows.reduce((total, row) => total + row.count, 0),
    screens: Object.entries(SCREENS).map(([id, name]) => ({ id, name, count: sum("screen", id) })).sort((a, b) => b.count - a.count),
    daily: dates.map((date) => ({ date, count: sum("date", date) })),
    hourly: Array.from({ length: 24 }, (_, hour) => ({ hour, count: sum("hour", hour) })),
  };
}
