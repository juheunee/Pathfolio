-- 학사일정의 대상 재학 학기 범위(1학년 1학기 = 1, 4학년 2학기 = 8). 예: 트랙변경 신청은 3~7학기
-- 학년 하나로 정할 수 없는 대상에만 쓰고, 대상 학년(target_grade)과 함께 쓰지 않음. 셋 다 비면 전 학년 대상

ALTER TABLE academic_events ADD (
  target_semester_from NUMBER(1),
  target_semester_to   NUMBER(1),
  CONSTRAINT ck_events_semesters CHECK (
    (target_semester_from IS NULL AND target_semester_to IS NULL)
    OR (target_grade IS NULL AND target_semester_from IS NOT NULL AND target_semester_to IS NOT NULL
        AND target_semester_from BETWEEN 1 AND target_semester_to AND target_semester_to <= 8))
);
