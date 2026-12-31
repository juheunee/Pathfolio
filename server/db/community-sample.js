import { autoHide, hideTarget, submitAppeal } from "../src/community-restrictions.js";
import { posts } from "./community-posts.js";

// 가상 작성자, 선택한 순서의 과목 코드, 게시판, 연관 트랙, 분류, 제목, 본문, 댓글들
const examples = [
  ...posts,
  ["sample-025", ["R01G016"], "BA", "BIGDATA", "ACADEMIC", "재구매율 계산할 때 첫 달을 빼시나요?",
    "한 달치 주문만 봤더니 마지막 주 가입자가 너무 불리하네요. 가입일 기준 7일로 맞춰 볼까 합니다.",
    "저희는 관찰 기간이 짧은 사람은 따로 표시했어요."],
  ["alumni-008", [], "BA", null, "CAREER", "면접에서 엑셀 파일을 다시 열어 본 이유",
    "대시보드 얘기보다 매주 내려받는 표의 열 이름이 바뀌면 어떻게 할 거냐는 질문을 오래 받았습니다. 원본 한 장도 챙겨 두길 잘했어요."],
  ["sample-016", ["V023003"], "DCVR", null, "PROJECT", "걷는 모션에서 발이 미끄러져요",
    "제자리에서는 괜찮은데 이동을 붙이면 얼음판 같아요. 보폭부터 다시 재야 할까요?",
    "바닥에 격자를 깔고 발이 닿는 프레임만 넘겨 보세요."],
  ["sample-021", [], "DCVR", "UXUI", "PROJECT", "VR 전시 동선 같이 걸어 보실 분",
    "설명 없이 첫 방에서 출구까지 가는 데 얼마나 걸리는지 보고 싶어요. 다음 주 수요일 공강에 십 분 정도 가능하신 분 계세요?"],
  ["sample-017", ["V030023"], "ELEC", null, "ACADEMIC", "회로 실험 노트에 사진도 붙이나요?",
    "나중에 보니 측정값은 있는데 어느 지점에서 잰 건지 모르겠네요.",
    "회로도에 번호를 매기고 사진 파일명에 같은 번호를 넣어요."],
  ["alumni-005", ["V030025"], "ELEC", "MOBILE", "CAREER", "센서가 안 읽히던 날의 기록",
    "인턴 지원서에 완성 사진 대신 잡음이 심했던 파형과 배선을 바꾼 뒤의 파형을 넣었어요. 원인을 어떻게 좁혔는지 설명하기 편했습니다."],
  ["sample-024", ["T02A001"], "UXUI", null, "PROJECT", "예약 화면 테스트 질문 좀 봐주세요",
    "‘취소 버튼이 잘 보이나요’라고 물으니 다들 보인다고만 해요. 어떻게 질문을 바꾸면 좋을까요?",
    "약속이 취소됐다고만 하고 다음에 뭘 누르는지 기다려 보세요."],
  ["sample-030", [], "UXUI", "VISUAL", "FREE", "버튼 글자 두 글자 줄이기가 제일 어렵네요",
    "작업하다 보니 아이콘보다 안내 문구에 시간을 더 쓰고 있습니다. 다들 화면별 문구도 따로 모으세요?"],
  ["sample-014", ["T020078"], "VISUAL", null, "ACADEMIC", "화면에선 괜찮았던 자간이 인쇄하니까 좁아요",
    "포스터를 축소해서 출력해 봤는데 제목이 좀 답답합니다. 보통 몇 번 정도 시험 인쇄하시나요?",
    "제목 부분만 실제 크기로 잘라서 두세 가지 뽑아 봐요."],
  ["sample-020", [], "VISUAL", null, "PROJECT", "공모전 작업 과정도 전시하려고요",
    "버린 시안이 스무 장쯤 돼요. 최종안이랑 제일 다른 두 장을 골라서 옆에 붙여 볼 생각입니다."],
  ["sample-012", ["R010059"], "BIZMGMT", "BA", "ACADEMIC", "교내 매점 설문 응답이 한 학년에 몰렸어요",
    "아는 사람한테만 부탁했더니 응답자 대부분이 동기네요. 중간 발표 때 이 한계를 어떻게 설명하셨나요?",
    "모집 경로와 학년별 인원을 먼저 보여 주고 해석 범위를 좁혔습니다."],
  ["alumni-009", ["R010117"], "BIZMGMT", null, "CAREER", "현장실습 일지에 남겨 두면 좋은 숫자",
    "매주 처리한 문의 수와 가장 오래 걸린 유형을 적었어요. 나중에 자기소개서를 쓸 때 그 주에 왜 바빴는지 떠올리기 좋았습니다."],
  ["sample-042", ["R010119"], "PUBADMIN", null, "ACADEMIC", "같은 정책인데 구마다 결과가 다르네요",
    "자전거 보관대 설치 전후를 비교 중입니다. 설치 대수 말고 이용률 자료를 찾을 만한 곳이 있을까요?",
    "공공데이터에서 대여소별 대여 건수를 찾아봤어요. 집계 기간도 같이 확인해 보세요."],
  ["alumni-010", [], "PUBADMIN", "BIGDATA", "PROJECT", "민원 분류 실습에서 제일 늦게 정한 것",
    "한 문장에 소음과 주차 문제가 같이 나오면 어떻게 분류할지가 제일 어려웠습니다. 애매한 예시 열 개를 같이 읽고 시작하니 훨씬 빨랐어요."],
];

// 신고 예시는 서로 다른 작성자에게 배정해 각각 첫 숨김(경고)까지만 발생한다.
const cases = [
  ["sample-027", "ELEC", "공동 구매 신청 오늘 마감합니다", "실습과 무관한 생활용품 공동 구매를 받습니다.", "review"],
  ["sample-028", "BIZMGMT", "발표 연습할 공간 추천 부탁드려요", "세 명이 모여서 발표 시간을 재 보려고 합니다.", "comment"],
  ["sample-029", "DCVR", "다른 게시판에도 올린 판매 글입니다", "같은 중고 물품 판매 글을 다시 올립니다.", "hide"],
  ["alumni-017", "VISUAL", "졸업 전시 관람도 수업 기록에 넣으세요?", "전시를 보고 색 조합을 정리한 개인 노트를 만들고 있어요.", "keep"],
  ["sample-022", "BIZMGMT", "매일 올리는 할인 행사 안내", "수업과 관계없는 할인 행사를 매일 같은 내용으로 올립니다.", "auto"],
  ["sample-011", "DCVR", "전시 체험단 추가 모집", "지난번과 같은 전시 체험 공지를 다시 올립니다.", "appeal"],
];

const highlights = [
  ["alumni-002", ["V020012", "V024005"], "WEB", "MOBILE", "CAREER", "백엔드 면접에서 시간표 프로젝트를 설명한 순서",
    "졸업하고 첫 면접 때 기능을 전부 소개하다가 시간이 끝났어요. 다음엔 두 사람이 마지막 한 자리에 동시에 신청한 상황부터 얘기했습니다. 데이터베이스에서 배운 트랜잭션을 왜 썼는지 설명하기도 훨씬 쉬웠고요.",
    "혹시 실패한 요청 화면도 보여 주셨나요?", "저는 같은 요청을 두 번 보낸 테스트 결과를 한 장으로 정리했어요."],
  ["sample-019", ["V020018", "V021008"], "MOBILE", "WEB", "PROJECT", "캡스톤 알림 기능, 설계패턴 수업이 도움 될까요?",
    "앱에 푸시만 넣었다가 이메일 알림도 추가하니 조건문이 계속 늘어요. 다음 학기에 설계패턴을 들어 볼까 하는데 팀 프로젝트에 적용해 보신 분 있나요?",
    "전송 부분만 바꿔 끼우도록 해 두니 테스트할 때 진짜 메일을 보낼 필요가 없었어요."],
  ["alumni-001", ["V020002", "V021004"], "MOBILE", null, "ACADEMIC", "앱을 처음 만든다면 자료구조부터 추천해요",
    "신입생 때는 화면부터 만들고 싶었는데 막상 버스 즐겨찾기를 만들다 보니 중복 정류장 처리에서 막혔어요. 자료구조 시간에 배운 집합을 써 보고 나서야 감이 왔습니다. 안드로이드 실습 때 같은 앱을 다시 만들어 보는 것도 재밌었어요.",
    "저는 최근 검색어 목록으로 연습해 볼게요!", "검색어를 다시 눌렀을 때 맨 위로 옮기는 것도 해 보세요."],
];

export async function seedCommunity({ conn, insert, insertMany, account, track, course, authors }) {
  const writers = new Map(authors.map(a => [a.loginId, a]));
  const replies = ["sample-023", "alumni-032", "sample-031", "alumni-034", "sample-017", "alumni-036"];
  const reporters = ["sample-001", "sample-002", "sample-003", "sample-004", "sample-005"];
  const tags = [];
  let sequence = 0;

  async function publish([login, codes, board, related, category, title, content, ...comments]) {
    if (writers.get(login)?.primaryTrack !== board) throw new Error("시연 작성자의 1트랙 확인 필요: " + login);
    if (codes.length > 5 || new Set(codes).size !== codes.length) throw new Error("교과목 태그 확인 필요: " + title);
    sequence += 1;
    const key = "DEMO-" + sequence;
    const author = account[login];
    const postId = await insert("community_posts", {
      fixture_key: key, author_id: author, track_id: track[board], related_track_id: related ? track[related] : null,
      category, title, content,
    });
    for (const [index, code] of codes.entries()) {
      if (!course[code]) throw new Error("커뮤니티 시연 과목 없음: " + code);
      tags.push({ post_id: postId, course_id: course[code].id, sort_order: index });
    }
    const others = replies.filter(id => id !== login);
    for (const [i, reply] of comments.entries()) {
      await insert("community_comments", {
        fixture_key: key + "-" + (i + 1), post_id: postId,
        author_id: account[others[(sequence + i) % others.length]], content: reply,
      });
    }
    return { key, postId, author };
  }

  for (const row of examples) await publish(row);
  for (const [login, board, title, content, action] of cases) {
    const post = await publish([login, [], board, null, "FREE", title, content]);
    const comment = action === "comment";
    const author = comment ? account["sample-018"] : post.author;
    const snapshot = comment ? "질문과는 상관없지만 제 판매 글도 좀 봐 주세요." : content;
    const commentId = comment ? await insert("community_comments", {
      fixture_key: post.key + "-1", post_id: post.postId, author_id: author, content: snapshot,
    }) : null;
    const postId = comment ? null : post.postId;
    const target = { postId, commentId };
    const keep = action === "keep";
    for (const reporter of reporters.slice(0, action === "auto" ? 5 : 1)) {
      await insert("community_reports", {
        reporter_id: account[reporter], author_id: author, post_id: postId, comment_id: commentId,
        reason: keep ? "OTHER" : "SPAM", detail: keep ? "전시 홍보 글로 보입니다." : null,
        reported_title: comment ? null : title, reported_content: snapshot,
      });
    }
    // 새 글은 이 트랜잭션에서만 보인다. 실제 서비스와 같은 숨김 이력과 소명 상태를 만든다.
    if (action === "auto") await autoHide(conn, target);
    if (action === "hide" || action === "appeal") await hideTarget(conn, target, false);
    if (action === "appeal") {
      const { rows: [hide] } = await conn.execute('SELECT id AS "id" FROM community_hides WHERE post_id = :id', [postId]);
      await submitAppeal(conn, hide.id, author, "이전 모집이 끝난 뒤 추가 자리가 생겨 다시 올렸습니다.");
    }
    if (keep) {
      await conn.execute(
        "UPDATE community_reports SET status = 'DISMISSED', resolved_at = SYSTIMESTAMP WHERE post_id = :id", [postId]);
    }
  }
  for (const row of highlights) await publish(row);
  await insertMany("community_post_courses", tags);
}
