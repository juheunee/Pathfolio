-- 교양 과목의 이수구분(교양필수, 선택필수교양, 일반교양). 전공 과목은 NULL
ALTER TABLE courses ADD liberal_category VARCHAR2(30)
  CONSTRAINT ck_courses_liberal_category CHECK (liberal_category IN ('LIBERAL_REQUIRED', 'LIBERAL_DISTRIBUTION', 'LIBERAL_GENERAL'));
