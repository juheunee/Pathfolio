// 인기 희망 직무(SHARE-04), 선배 마일스톤 추천(ROAD-04) 집계 규칙 단위 테스트(DB 없이 실행)
import { test } from "node:test";
import assert from "node:assert/strict";
import { milestoneSuggestions, popularJobs } from "../src/insights.js";

const job = (jobId, name, count, category = "IT") => ({ jobId, name, category, count });
// 로드맵(작성자) 번호와 마일스톤 한 줄
const ms = (roadmapId, title, year = 1, kind = "CERTIFICATE") => ({ roadmapId, kind, title, year });

test("인기 직무: 표본 5개 미만이면 표본 수도 없이 자료 부족", () => {
  assert.deepEqual(popularJobs([job(1, "웹 백엔드 개발자", 4)], 4), { minSample: 5, isHidden: true, items: [] });
});

test("인기 직무: 많은 순 상위 3개, 같으면 이름순, 비율은 표본 대비 정수 %", () => {
  const r = popularJobs([job(1, "웹 백엔드 개발자", 3), job(2, "프론트엔드 개발자", 5), job(3, "데이터 분석가", 3), job(4, "서비스 기획자", 1)], 12);
  assert.equal(r.isHidden, false);
  assert.deepEqual(r.items.map((i) => [i.job.name, i.count, i.ratio]), [["프론트엔드 개발자", 5, 42], ["데이터 분석가", 3, 25], ["웹 백엔드 개발자", 3, 25]]);
  assert.equal(r.items[0].job.id, "2");
});

test("선배 마일스톤: 졸업생 3명 미만이면 졸업생 수도 없이 자료 부족", () => {
  assert.deepEqual(milestoneSuggestions([ms(1, "정보처리기사"), ms(2, "정보처리기사")], 2), { minSample: 3, isHidden: true, items: [] });
});

test("선배 마일스톤: 같은 종류·제목은 합치고 연차는 가장 많이 넣은 연차", () => {
  const rows = [
    ms(1, "정보처리기사"), ms(2, "정보처리기사"), ms(3, "정보처리기사"), ms(4, "정보처리기사", 2),
    ms(1, "TOEIC 800점 이상", 1, "EXAM"), ms(2, "TOEIC 800점 이상", 1, "EXAM"),
    ms(3, "대학원 석사 진학", 2, "GRAD_SCHOOL"), ms(5, "대학원 석사 진학", 2, "GRAD_SCHOOL"),
    ...[1, 2, 3, 4, 5].map((id) => ms(id, "웹 백엔드 개발자 취업", 1, "EMPLOYMENT")),
  ];
  assert.deepEqual(milestoneSuggestions(rows, 5).items.map((i) => [i.title, i.yearAfterGraduation, i.count, i.ratio]), [
    ["웹 백엔드 개발자 취업", 1, 5, 100],
    ["정보처리기사", 1, 4, 80],
    ["TOEIC 800점 이상", 1, 2, 40],
    ["대학원 석사 진학", 2, 2, 40],
  ]);
});

test("선배 마일스톤: 한 졸업생이 같은 목표를 1년 차와 2년 차에 넣어도 1명으로 셈", () => {
  const rows = [ms(1, "정보처리기사", 1), ms(1, "정보처리기사", 2), ms(2, "정보처리기사", 2), ms(3, "SQLD", 1), ms(4, "SQLD", 1)];
  const r = milestoneSuggestions(rows, 4);
  const cert = r.items.find((i) => i.title === "정보처리기사");
  assert.equal(cert.count, 2);
  // 연차도 졸업생마다 한 번씩: 1년 차 1명, 2년 차 2명 → 2년 차
  assert.equal(cert.yearAfterGraduation, 2);
});

test("선배 마일스톤: 한 명만 넣은 목표는 문구가 드러나지 않게 제외", () => {
  const rows = [ms(1, "정보처리기사"), ms(2, "정보처리기사"), ms(3, "나만 쓴 특별한 목표", 3, "OTHER")];
  assert.deepEqual(milestoneSuggestions(rows, 3).items.map((i) => i.title), ["정보처리기사"]);
});

test("선배 마일스톤: 상위 5개까지만", () => {
  const rows = Array.from({ length: 8 }, (_, k) => Array.from({ length: 9 - k }, (_, id) => ms(id, `목표 ${k}`, 1, "OTHER"))).flat();
  assert.equal(milestoneSuggestions(rows, 10).items.length, 5);
});
