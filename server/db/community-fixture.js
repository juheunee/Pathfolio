// 개인 개발 Oracle 전용. 기존 학사 시드와 분리하고 커뮤니티 외에는 쓰지 않는다.
import { initPool, closePool, inTransaction } from "../src/db.js";

const posts = [
  ["MOBILE", "WEB", "ACADEMIC", "운영체제를 듣기 전에 무엇을 복습할까요?", "프로세스와 메모리를 공부하려고 해요. 시스템프로그래밍에서 특히 도움이 된 부분이 궁금합니다.",
    "저는 포인터랑 동적 할당을 작은 예제로 다시 풀었어요.", "프로세스 생성 실습에서 출력 순서를 그려 보니 이해하기 좋았어요."],
  ["WEB", "MOBILE", "PROJECT", "웹 프레임워크 프로젝트 팀원을 구해요", "스터디 일정 투표 도구를 만들고 있어요. 한 달 동안 함께 API와 화면을 연결할 분 계신가요?",
    "모바일 화면을 맡아 보고 싶어요. 작은 화면부터 맞춰 볼까요?", "테스트 데이터를 함께 만들어 보고 싶습니다."],
  ["BIGDATA", null, "CAREER", "데이터 분석 직무 포트폴리오 구성", "공공데이터로 통근 시간 분석을 해 봤어요. 전처리 과정을 어디까지 보여 주시나요?",
    "저는 결측치 처리 전후로 결론이 달라진 사례를 한 장 넣었어요.", "처음 세운 가설과 달라진 이유도 같이 쓰면 좋겠어요."],
  ["MOBILE", "BIGDATA", "PROJECT", "캡스톤 주제를 고를 때 도움이 된 질문", "제가 매일 겪는 불편을 일주일간 기록한 뒤 가장 자주 나온 문제부터 골랐어요. 다들 어떻게 정하셨나요?",
    "저희는 실제로 한 번이라도 사용해 줄 사람이 있는지 먼저 봤어요.", "시연 가능한 범위를 먼저 정하니 주제가 좁혀졌습니다."],
  ["WEB", "MOBILE", "ACADEMIC", "두 트랙 시간표를 짤 때 실습을 나누시나요?", "팀 프로젝트가 겹칠까 걱정입니다. 각자 시간을 어떻게 배분했는지 듣고 싶어요.",
    "지난 학기엔 실습 뒤에 복습 시간을 한 칸 비웠어요.", "첫 회의 때 중간 발표 일정을 같이 정리했어요."],
  ["BIGDATA", "WEB", "PROJECT", "졸업 프로젝트 시각화 스터디 모집", "차트를 고르고 서로의 대시보드를 사용해 보는 모임을 계획하고 있어요. 격주로 참여하실 분 있나요?",
    "그래프 색상과 범례를 같이 검토해 보고 싶어요.", "첫 주는 같은 데이터로 다른 차트를 만들어 보면 어떨까요?"],
  ["MOBILE", null, "CAREER", "현장실습과 전공 공부를 병행하신 분", "실습 준비 중에 개인 공부가 자꾸 밀려요. 생활 습관을 어떻게 바꾸셨나요?",
    "저는 출근 전에 짧은 복습만 하고 주말에 실습을 정리했어요.", "업무에서 모르는 용어를 모아 두고 찾아봤어요."],
  ["WEB", null, "CAMPUS", "교환학생 수업과 학점 인정 상담 준비", "해외 강의계획서를 모으고 있어요. 상담할 때 어떤 자료를 준비하셨나요?",
    "저는 주차별 주제와 실습 시간을 표로 만들었어요. 인정 여부는 담당 부서에 확인했어요.", "과목 설명 원문도 같이 가져갔어요."],
  ["BIGDATA", null, "ACADEMIC", "통계 복습에 작은 데이터셋 써 보셨나요?", "평균과 중앙값이 크게 다른 사례를 직접 만들어 보고 싶어요. 어떤 예제가 좋을까요?",
    "대기 시간이 긴 버스 한 대를 넣고 비교해 봤어요."],
  ["MOBILE", "WEB", "PROJECT", "오프라인에서도 쓰는 메모 앱 연습", "동기화 충돌을 화면에 보여 주는 방식이 궁금해요. 두 버전을 모두 남겨 보신 분 있나요?",
    "제 프로젝트에서는 수정한 시각과 두 문장을 나란히 보여 줬어요."],
  ["WEB", "BIGDATA", "CAREER", "서버 개발 면접에 프로젝트를 소개하는 법", "느린 목록 조회를 개선한 경험을 짧게 설명하려고 합니다. 어떤 수치를 보여 주셨나요?",
    "같은 데이터와 조건에서 개선 전후 응답 시간을 비교했어요."],
  ["BIGDATA", null, "FREE", "이번 주에 가장 흥미로웠던 그래프", "하루 중 시간대별 도서관 이용 패턴을 그렸어요. 예상과 다른 결과를 본 경험 있으신가요?",
    "요일을 나누니 평일에 가려졌던 주말 패턴이 보였어요."],
  ["MOBILE", null, "CAMPUS", "공강에 짧게 모이는 코드 읽기 모임", "수요일 점심에 예제 코드 한 파일씩 읽어 볼 분 계신가요?", "처음엔 간단한 화면 전환 예제로 시작하면 좋겠어요."],
  ["WEB", null, "FREE", "한 학기 동안 만든 것 중 가장 작은 도구", "실습 파일 이름을 정리하는 도구를 만들었어요. 여러분의 작은 자동화도 궁금해요.", "저는 발표 순서를 무작위로 정하는 페이지를 만들었어요."],
  ["BIGDATA", "MOBILE", "PROJECT", "휴대폰 센서 데이터로 걷기 패턴 비교", "내 기기에서 직접 수집한 가속도만으로 걷기와 달리기를 구분해 보고 싶어요. 어떤 특성부터 볼까요?"],
  ["WEB", null, "ACADEMIC", "접근성 점검을 언제 시작하시나요?", "첫 화면을 만들 때부터 키보드로만 이동해 보고 있어요. 팀에서 함께 쓰는 점검 목록이 있나요?"],
];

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

    const tracks = new Map((await conn.execute('SELECT code AS "code", id AS "id" FROM tracks')).rows.map(t => [t.code, t.id]));
    const authors = (await conn.execute(
      `SELECT id AS "id" FROM accounts WHERE is_sample = TRUE AND role IN ('STUDENT','ALUMNI')
         AND status = 'ACTIVE' AND login_id LIKE 'sample-%' ORDER BY login_id FETCH FIRST 12 ROWS ONLY`)).rows;
    if (authors.length < 3) throw new Error("기존 가상 학생 계정 3개 이상이 필요합니다.");
    let added = 0;
    let replies = 0;
    for (const [i, [track, related, category, title, content, ...comments]] of posts.entries()) {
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
