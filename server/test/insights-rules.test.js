// 인기 희망 직무(SHARE-04), 선배 마일스톤 추천(ROAD-04) 집계 규칙 단위 테스트(DB 없이 실행)
import { test } from "node:test";
import assert from "node:assert/strict";
import { milestoneSuggestions, popularJobs } from "../src/insights.js";

const job = (jobId, name, count, category = "IT") => ({ jobId, name, category, count });

test("인기 직무: 표본 5개 미만이면 숫자 없이 자료 부족", () => {
  assert.deepEqual(popularJobs([job(1, "웹 백엔드 개발자", 4)], 4), { sampleSize: 4, minSample: 5, isHidden: true, items: [] });
});

test("인기 직무: 많은 순 상위 3개, 같으면 이름순, 비율은 표본 대비 정수 %", () => {
  const r = popularJobs([job(1, "웹 백엔드 개발자", 3), job(2, "프론트엔드 개발자", 5), job(3, "데이터 분석가", 3), job(4, "서비스 기획자", 1)], 12);
  assert.equal(r.isHidden, false);
  assert.deepEqual(r.items.map((i) => [i.job.name, i.count, i.ratio]), [["프론트엔드 개발자", 5, 42], ["데이터 분석가", 3, 25], ["웹 백엔드 개발자", 3, 25]]);
  assert.equal(r.items[0].job.id, "2");
});

test("선배 마일스톤: 졸업생 3명 미만이면 자료 부족", () => {
  assert.equal(milestoneSuggestions([{ kind: "CERTIFICATE", title: "정보처리기사", year: 1, count: 2 }], 2).isHidden, true);
});

test("선배 마일스톤: 같은 종류·제목은 합치고 연차는 가장 많이 넣은 연차, 인원을 넘지 않음", () => {
  const rows = [
    { kind: "CERTIFICATE", title: "정보처리기사", year: 1, count: 3 },
    { kind: "CERTIFICATE", title: "정보처리기사", year: 2, count: 1 },
    { kind: "EXAM", title: "TOEIC 800점 이상", year: 1, count: 2 },
    { kind: "GRAD_SCHOOL", title: "대학원 석사 진학", year: 2, count: 2 },
    { kind: "EMPLOYMENT", title: "웹 백엔드 개발자 취업", year: 1, count: 5 },
  ];
  const r = milestoneSuggestions(rows, 5);
  assert.deepEqual(r.items.map((i) => [i.title, i.yearAfterGraduation, i.count, i.ratio]), [
    ["웹 백엔드 개발자 취업", 1, 5, 100],
    ["정보처리기사", 1, 4, 80],
    ["TOEIC 800점 이상", 1, 2, 40],
    ["대학원 석사 진학", 2, 2, 40],
  ]);
});

test("선배 마일스톤: 상위 5개까지만", () => {
  const rows = Array.from({ length: 8 }, (_, k) => ({ kind: "OTHER", title: `목표 ${k}`, year: 1, count: 8 - k }));
  assert.equal(milestoneSuggestions(rows, 10).items.length, 5);
});
