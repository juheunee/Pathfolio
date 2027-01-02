-- ADMIN-01. 학생이 화면을 연 횟수. 날짜, 시간대, 화면, 학년이 같으면 한 행에 더함
-- 누가 열었는지 알 수 없도록 계정 번호, IP, 정확한 시각은 저장하지 않음
CREATE TABLE usage_counts (
  -- 한국 시각 기준 날짜와 시(0~23)
  used_on DATE NOT NULL,
  used_hour NUMBER(2) NOT NULL,
  -- 화면 구분값. 허용 값과 이름은 server/src/usage.js
  screen VARCHAR2(40) NOT NULL,
  -- 1~4, ALUMNI(졸업생), NONE(학년 정보 없음)
  grade_level VARCHAR2(10) NOT NULL,
  use_count NUMBER(10) DEFAULT 1 NOT NULL,
  CONSTRAINT pk_usage_counts PRIMARY KEY (used_on, used_hour, screen, grade_level),
  CONSTRAINT ck_usage_hour CHECK (used_hour BETWEEN 0 AND 23),
  CONSTRAINT ck_usage_grade CHECK (grade_level IN ('1', '2', '3', '4', 'ALUMNI', 'NONE')),
  CONSTRAINT ck_usage_count CHECK (use_count > 0)
);
