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

// 신고 예시는 서로 다른 작성자에게 배정해 각각 첫 숨김(경고)까지만 발생한다. 관리자 목록은 신고 번호 순이라 오래된 신고부터 적는다.
// reports 는 [대상을 쓴 뒤 신고까지 걸린 시간, 사유, 자세한 내용], doneAfter 는 처리까지, appealAfter 는 소명까지 걸린 시간
const cases = [
  { login: "alumni-017", board: "VISUAL", action: "keep", title: "졸업 전시 관람도 수업 기록에 넣으세요?",
    content: "전시를 보고 색 조합을 정리한 개인 노트를 만들고 있어요.",
    reports: [[5, "OTHER", "전시 홍보 글 같아요."]], doneAfter: 44 },
  { login: "sample-029", board: "DCVR", action: "hide", title: "태블릿 거치대 급처합니다",
    content: "한 달 정도 써서 상태 좋아요. 1만 5천 원에 드립니다. 어제 올린 글이 묻혀서 다시 올려요!",
    reports: [[11.5, "SPAM"]], doneAfter: 37 },
  { login: "sample-011", board: "DCVR", action: "appeal", title: "전시 체험단 추가 모집",
    content: "주말에 여는 미디어아트 전시 체험단을 두 분 더 모셔요. 관람 후기를 SNS에 올려 주시면 입장권을 드립니다. 댓글로 신청해 주세요.",
    reports: [[7, "SPAM"]], doneAfter: 28, appealAfter: 49,
    appeal: "모집이 끝난 뒤에 두 자리가 비어서 한 번 더 올린 글이에요. 수업에서 만든 전시라 판매 목적은 없었습니다." },
  { login: "sample-028", board: "BIZMGMT", action: "comment", title: "발표 연습할 공간 추천 부탁드려요",
    content: "세 명이 모여서 발표 시간을 재 보려고 합니다.",
    comment: "발표용 셔츠 두 번 입고 팝니다. 사이즈 95, 관심 있으면 댓글 주세요!", reports: [[20, "SPAM"]] },
  { login: "sample-022", board: "BIZMGMT", action: "auto", title: "[오늘만] 헬스장 3개월 등록 반값",
    content: "학생증 보여 주시면 3개월 등록이 반값이에요. 자리 얼마 안 남았으니 오늘 안에 댓글 남겨 주세요. 친구랑 같이 오시면 한 달 더 드려요!",
    reports: [[1.2, "SPAM"], [3.7, "SPAM"], [6.1, "SPAM", "어제도 같은 글을 봤어요."], [22.4, "SPAM"], [26.9, "SPAM"]], doneAfter: 26.9 },
  // 한 명만 더 신고하면 자동으로 숨겨지는 상태
  { login: "sample-027", board: "ELEC", action: "review", title: "공동 구매 신청 오늘 마감합니다",
    content: "텀블러 공동 구매 마지막 날이에요. 열 명만 더 모이면 개당 9,900원입니다. 색상이랑 수량을 댓글로 남겨 주세요.",
    reports: [[13, "SPAM"], [16.5, "SPAM"], [21.3, "OTHER", "트랙과 관계없는 판매 글이에요."], [25, "SPAM"]] },
];

const highlights = [
  ["alumni-002", ["V020012", "V024005"], "WEB", "MOBILE", "CAREER", "백엔드 면접에서 시간표 프로젝트를 설명한 순서",
    "졸업하고 첫 면접 때 기능을 전부 소개하다가 시간이 끝났어요. 다음엔 두 사람이 마지막 한 자리에 동시에 신청한 상황부터 얘기했습니다. 데이터베이스에서 배운 트랜잭션을 왜 썼는지 설명하기도 훨씬 쉬웠고요.",
    "혹시 실패한 요청 화면도 보여 주셨나요?", "저는 같은 요청을 두 번 보낸 테스트 결과를 한 장으로 정리했어요."],
  ["sample-019", ["V020018", "V021008"], "MOBILE", "WEB", "PROJECT", "캡스톤 알림 기능, 설계패턴 수업이 도움 될까요?",
    "앱에 푸시만 넣었다가 이메일 알림도 추가하니 조건문이 계속 늘어요. 2학기에 설계패턴을 들어 볼까 하는데 팀 프로젝트에 적용해 보신 분 있나요?",
    "전송 부분만 바꿔 끼우도록 해 두니 테스트할 때 진짜 메일을 보낼 필요가 없었어요."],
  ["alumni-001", ["V020002", "V021004"], "MOBILE", null, "ACADEMIC", "앱을 처음 만든다면 자료구조부터 추천해요",
    "신입생 때는 화면부터 만들고 싶었는데 막상 버스 즐겨찾기를 만들다 보니 중복 정류장 처리에서 막혔어요. 자료구조 시간에 배운 집합을 써 보고 나서야 감이 왔습니다. 안드로이드 실습 때 같은 앱을 다시 만들어 보는 것도 재밌었어요.",
    "저는 최근 검색어 목록으로 연습해 볼게요!", "검색어를 다시 눌렀을 때 맨 위로 옮기는 것도 해 보세요."],
];

// 글을 올린 때(며칠 전, 한국 시각). examples, cases, highlights 순서와 같음
const postedTimes = [
  [27, "21:14"], [41, "13:52"], [16, "10:37"], [36, "23:08"], [9, "12:26"], [23, "18:45"], [30, "22:51"], [20, "14:03"],
  [38, "16:19"], [13, "20:32"], [6, "11:47"], [16, "19:05"], [44, "09:21"], [9, "17:58"], [33, "15:40"], [25, "21:36"],
  [33, "12:11"], [11, "19:49"], [22, "23:27"], [39, "15:06"], [29, "17:33"], [16, "08:54"], [26, "20:18"], [7, "22:09"],
  [30, "13:24"], [14, "18:02"], [43, "11:15"], [12, "21:43"], [19, "16:57"], [8, "10:29"],
  [18, "15:27"], [12, "22:06"], [6, "10:15"], [5, "17:32"], [4, "12:08"], [2, "20:41"],
  [4, "20:23"], [2, "14:16"], [1, "18:39"],
];
// 앞선 글이나 댓글 뒤에 댓글이 달리기까지 걸린 분
const replyMinutes = [42, 195, 17, 610, 88, 1480, 26, 330, 131, 2205, 54, 9, 760];

const HOUR = 60 * 60 * 1000;
const koreanHour = (time) => new Date(time + 9 * HOUR).getUTCHours();

export async function seedCommunity({ conn, insert, insertMany, account, track, course, authors }) {
  const writers = new Map(authors.map(a => [a.loginId, a]));
  const replies = ["sample-023", "alumni-032", "sample-031", "alumni-034", "sample-017", "alumni-036"];
  const reporters = ["sample-001", "sample-002", "sample-003", "sample-004", "sample-005"];
  const tags = [];
  const now = Date.now();
  let sequence = 0;
  let replyCount = 0;

  function postedAt() {
    const [days, clock] = postedTimes[sequence];
    const day = new Date(now + 9 * HOUR - days * 24 * HOUR).toISOString().slice(0, 10);
    return Date.parse(`${day}T${clock}:00+09:00`);
  }

  // 새벽 1시부터 8시 전은 낮으로 미루고, 시드를 넣는 시각보다 늦지 않게 함
  function later(time, hours) {
    const next = time + hours * HOUR;
    const hour = koreanHour(next);
    return Math.min(hour >= 1 && hour < 8 ? next + 8 * HOUR : next, now);
  }

  // 만든 시각과 고친 시각이 다르면 화면에 "수정됨"이 표시되므로 같은 값 저장
  const written = (time) => ({ created_at: new Date(time), updated_at: new Date(time) });

  async function publish([login, codes, board, related, category, title, content, ...comments]) {
    if (writers.get(login)?.primaryTrack !== board) throw new Error("시연 작성자의 1트랙 확인 필요: " + login);
    if (codes.length > 5 || new Set(codes).size !== codes.length) throw new Error("교과목 태그 확인 필요: " + title);
    const time = postedAt();
    sequence += 1;
    const key = "DEMO-" + sequence;
    const author = account[login];
    const postId = await insert("community_posts", {
      fixture_key: key, author_id: author, track_id: track[board], related_track_id: related ? track[related] : null,
      category, title, content, ...written(time),
    });
    for (const [index, code] of codes.entries()) {
      if (!course[code]) throw new Error("커뮤니티 시연 과목 없음: " + code);
      tags.push({ post_id: postId, course_id: course[code].id, sort_order: index });
    }
    const others = replies.filter(id => id !== login);
    let last = time;
    for (const [i, reply] of comments.entries()) {
      last = later(last, replyMinutes[replyCount++ % replyMinutes.length] / 60);
      await insert("community_comments", {
        fixture_key: key + "-" + (i + 1), post_id: postId,
        author_id: account[others[(sequence + i) % others.length]], content: reply, ...written(last),
      });
    }
    return { key, postId, author, time };
  }

  for (const row of examples) await publish(row);
  for (const item of cases) {
    const { action, title, content } = item;
    const post = await publish([item.login, [], item.board, null, "FREE", title, content]);
    const author = item.comment ? account["sample-018"] : post.author;
    const writtenAt = item.comment ? later(post.time, 2.5) : post.time;
    const commentId = item.comment ? await insert("community_comments", {
      fixture_key: post.key + "-1", post_id: post.postId, author_id: author, content: item.comment, ...written(writtenAt),
    }) : null;
    const postId = item.comment ? null : post.postId;
    const target = { postId, commentId };
    for (const [i, [hours, reason, detail = null]] of item.reports.entries()) {
      await insert("community_reports", {
        reporter_id: account[reporters[i]], author_id: author, post_id: postId, comment_id: commentId, reason, detail,
        reported_title: item.comment ? null : title, reported_content: item.comment ?? content,
        created_at: new Date(later(writtenAt, hours)),
      });
    }
    // 새 글은 이 트랜잭션에서만 보인다. 실제 서비스와 같은 숨김 이력과 소명 상태를 만든 뒤 처리 시각만 앞당긴다.
    if (action === "auto") await autoHide(conn, target);
    if (action === "hide" || action === "appeal") await hideTarget(conn, target, false);
    if (action === "appeal") {
      const { rows: [hide] } = await conn.execute('SELECT id AS "id" FROM community_hides WHERE post_id = :id', [postId]);
      await submitAppeal(conn, hide.id, author, item.appeal);
      await conn.execute("UPDATE community_hides SET appealed_at = :time WHERE id = :id",
        { time: new Date(later(writtenAt, item.appealAfter)), id: hide.id });
    }
    if (action === "keep") {
      await conn.execute(
        "UPDATE community_reports SET status = 'DISMISSED', resolved_at = SYSTIMESTAMP WHERE post_id = :id", [postId]);
    }
    if (item.doneAfter) {
      const done = { time: new Date(later(writtenAt, item.doneAfter)), id: postId };
      await conn.execute("UPDATE community_reports SET resolved_at = :time WHERE post_id = :id", done);
      await conn.execute("UPDATE community_hides SET hidden_at = :time WHERE post_id = :id", done);
      await conn.execute("UPDATE community_posts SET hidden_at = :time WHERE id = :id AND hidden_at IS NOT NULL", done);
    }
  }
  for (const row of highlights) await publish(row);
  await insertMany("community_post_courses", tags);
}
