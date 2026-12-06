# 기존 Prisma 모델과 통합 데이터 설계 대응표

> 기준: Oracle 전환 전 `main`(`3c0971f`)의 [server/prisma/schema.prisma](https://github.com/juheunee/Pathfolio/blob/3c0971f/server/prisma/schema.prisma)(모델 12개), [academic-data.json](https://github.com/juheunee/Pathfolio/blob/3c0971f/server/prisma/data/academic-data.json), Notion [데이터 설계 통합본](https://app.notion.com/p/425776f72047800bb1c4edbd1e3edea3). 이 문서는 Oracle DDL을 새로 쓰기 전에 **기존 칸이 새 설계의 어디로 가는지, 무엇이 빠지거나 새로 생기는지**를 정리한다. DDL과 구현이 아니며, 표의 이름은 데이터 설계 통합본의 논리 이름(snake_case)이다.

## 1. 요약

- 기존 모델 12개 중 11개는 새 테이블로 이어지고, `CategorySubscription`(비교과 이메일 구독)은 제외 기능이라 옮기지 않는다. `Roadmap.aiExplanation`처럼 범위에서 빠진 칸도 옮기지 않는다.
- P0 새 테이블은 8개다: departments, course_offered_terms, academic_programs, jobs, extracurricular_records, roadmap_import_events, roadmap_terms, milestones.
- 실제 DB에 만든 테이블과 옮길 데이터는 없다. 옮길 것은 **시드 원본(`academic-data.json`)의 내용**뿐이다(3개 트랙, 22과목, 24개 인정 규칙, 비교과 3개 카테고리).
- 통합 데이터 설계와 다르거나 빠져서 팀이 정할 차이가 7가지 있다(현재 계산, 데이터 계약에 쓰는 칸 포함). 3장에서 팀이 정해야 DDL을 쓸 수 있다.

## 2. 모델별 대응

표기: **유지**(이름만 snake_case), **이름 변경**, **이동**(다른 테이블로), **추가**, **삭제**, **확인 필요**(3장).

### Account → accounts

| 기존 칸 | 새 칸 | 구분 | 비고 |
| --- | --- | --- | --- |
| id | id | 유지 | API 응답에서는 문자열 ID |
| loginId | login_id | 유지 | UQ |
| passwordHash | password_hash | 유지 | bcrypt 해시 |
| displayName | display_name | 유지 | |
| email | email | 유지 | 쓰임이 "구독 알림 주소"에서 "공개 시 연락처"로 바뀜 |
| entryYear | admission_year | 이름 변경 | 졸업 요건 적용 학번 |
| currentYear | grade_level | 이름 변경 | 기본 모드 계산 |
| currentSemester | 없음 | 확인 필요 | 3장 ① |
| primaryTrackId, secondaryTrackId | actual_primary_track_id, actual_secondary_track_id | 이름 변경 | 실제 트랙. 1학년은 NULL |
| createdAt | 없음 | 확인 필요 | 설계에 없음. 공통 created_at을 둘지 3장 ⑥ |
| | role, status, department_id, mode_override, career_title, company, is_sample | 추가 | 학생·졸업생·관리자, 학부 FK, 프로필 수동 모드 |

### Track → tracks, departments

| 기존 칸 | 새 칸 | 구분 | 비고 |
| --- | --- | --- | --- |
| id | id | 유지 | |
| code | 없음 | 확인 필요 | 3장 ② |
| name | name | 유지 | UQ(department_id, name) |
| department(문자열) | department_id → departments | 이동 | departments에 college_name, name |
| sourceUrl | source_note | 이름 변경 | URL 외 출처 설명도 담음 |
| isSample | is_sample | 유지 | |
| | former_name, education_goal, career_summary | 추가 | 2027 이전 명칭, 조합 비교 내용 |

### Course → courses

| 기존 칸 | 새 칸 | 구분 | 비고 |
| --- | --- | --- | --- |
| id, code, name, credits | id, code, name, credits | 유지 | code UQ |
| liberalArea | 없음 | 확인 필요 | 3장 ③ |
| summary, profileUrl, syllabusUrl | 없음 | 삭제 | 교과목 상세 프로파일은 제외 기능 |
| sourceUrl | source_note | 이름 변경 | |
| isSample | is_sample | 유지 | |
| | department_id, is_industry_project | 추가 | |
| | recommended_year | 확인 필요 | 3장 ⑦. 지금은 TrackCourseRule에 트랙별로 있음 |

### TrackCourseRule → track_course_rules

| 기존 칸 | 새 칸 | 구분 | 비고 |
| --- | --- | --- | --- |
| trackId, courseId | track_id, course_id | 유지 | |
| category(MAJOR_BASIC, MAJOR_REQUIRED, MAJOR_ELECTIVE) | recognition_category(전기, 전필, 전선, 산학협력) | 이름 변경 | 값에 산학협력 추가. courses.is_industry_project와 겹침, 3장 ⑤ |
| catalogYear | 없음 | 확인 필요 | 3장 ④. 지금 UQ에 들어 있음 |
| recommendedYear, recommendedSemester | 미정 | 확인 필요 | 3장 ⑦. 데이터 설계의 courses.recommended_year에는 권장 학기를 담을 칸이 없음 |
| sourceUrl, note | 없음 | 확인 필요 | 설계에 없음. 공식 출처 기록 원칙상 source_note 추가 제안 |
| | is_required | 추가 | |

### CoursePrerequisite → course_prerequisites

| 기존 칸 | 새 칸 | 구분 |
| --- | --- | --- |
| courseId, prerequisiteId | course_id, prerequisite_course_id | 유지(UQ 두 ID) |

시드의 prerequisites는 지금 비어 있다.

### GraduationRequirement → graduation_requirements

| 기존 칸 | 새 칸 | 구분 | 비고 |
| --- | --- | --- | --- |
| entryYearFrom, entryYearTo | admission_year | 이름 변경 | 범위(from~to)를 연도 하나로 바꾸면 학번마다 행이 필요 |
| rules(JSON) | requirement_type, target_key, required_value | 이동 | JSON 한 덩어리를 규칙 한 줄씩으로 나눔. 총학점, 트랙별 39, 교양 영역 등이 행이 됨 |
| sourceUrl | source_note | 이름 변경 | |
| verifiedAt | 없음 | 확인 필요 | 공식 대조 날짜. 출처 기록 원칙상 유지 제안 |
| isSample | is_sample | 유지 | |
| | department_id, curriculum_type | 추가 | 예: 융합전공Ⅰ |

### AcademicRecord → academic_records

| 기존 칸 | 새 칸 | 구분 | 비고 |
| --- | --- | --- | --- |
| accountId, courseId | account_id, course_id | 유지 | 학생 수정 불가 원장 |
| takenYear | taken_year | 유지 | |
| term(FIRST, SUMMER, SECOND, WINTER) | term_code(1, 2, SUMMER, WINTER, SANGSANG) | 이름 변경 | 값 바꿈: FIRST→1, SECOND→2, 상상더학기 추가 |
| earnedCredits | earned_credits | 유지 | |
| grade | grade_letter | 이름 변경 | 수강 중이면 NULL |
| category(성적표 이수구분 7종) | 없음 | 확인 필요 | 3장 ③ |
| trackId(인정 트랙) | 없음 | 확인 필요 | 3장 ③ |
| UQ(accountId, courseId, takenYear, term) | 재수강 행 허용 UQ | 유지 | 같은 과목을 다른 학기에 다시 들으면 행이 늘어남. 지금 UQ도 재수강을 막지 않음 |
| | section_id(P1), is_sample, source_note | 추가 | |

### Roadmap → roadmaps, roadmap_import_events

| 기존 칸 | 새 칸 | 구분 | 비고 |
| --- | --- | --- | --- |
| accountId | owner_id | 이름 변경 | |
| title, createdAt, updatedAt | title, created_at, updated_at | 유지 | |
| aiExplanation | 없음 | 삭제 | AI 설명은 서비스 기능에서 쓰지 않음 |
| | primary_track_id, secondary_track_id, job_id, is_representative, visibility, show_name, show_email, is_recommended, recommendation_note, copied_from_id | 추가 | 대표 1개는 함수 기반 고유 인덱스 검토 |
| | roadmap_import_events(새 테이블) | 추가 | 가져오기 수는 칸으로 두지 않고 이벤트 건수로 계산 |

### RoadmapItem → roadmap_items, roadmap_terms

| 기존 칸 | 새 칸 | 구분 | 비고 |
| --- | --- | --- | --- |
| roadmapId, kind | roadmap_id, kind | 유지 | kind 값에 ACADEMIC_PROGRAM, EXTERNAL 추가 |
| courseId, programId, customTitle | course_id, program_id, custom_title | 유지 | 종류에 맞는 하나만 채움(CHECK) |
| plannedYear, plannedSemester | term_id → roadmap_terms(plan_year, term_code) | 이동 | 학기 칸을 테이블로 분리. 빈 계절·상상더학기 칸도 저장 |
| status(PLANNED, DONE) | is_completed | 이름 변경 | 공식 이수와 별개인 완료 체크 |
| sortOrder | sort_order | 유지 | |
| | academic_program_id, result_note, completed_at, is_retake | 추가 | |

### ExtracurricularCategory → extracurricular_categories

| 기존 칸 | 새 칸 | 구분 | 비고 |
| --- | --- | --- | --- |
| id, name | id, name | 유지 | name UQ |
| sourceUrl, isSample | 없음 | 확인 필요 | 설계 표에는 id, name만 있음. 출처 원칙상 유지 제안 |

### ExtracurricularProgram → extracurricular_programs

| 기존 칸 | 새 칸 | 구분 | 비고 |
| --- | --- | --- | --- |
| id, categoryId, points, isSample | id, category_id, points, is_sample | 유지 | |
| title | name | 이름 변경 | |
| sourceUrl | source_note | 이름 변경 | |
| applyStart, applyEnd, runStart, runEnd | 없음 | 확인 필요 | 설계에 없음. 신청 기간은 학사일정(academic_events, P1)과 겹침 |
| createdAt | 없음 | 삭제 | 구독 알림 판단용이었음 |
| | offered_term | 추가 | |

### CategorySubscription

옮기지 않는다(비교과 이메일 구독 제외). 이 모델을 쓰는 API와 시드 코드도 Oracle 전환 때 함께 뺀다.

## 3. 팀이 정할 차이

통합 데이터 설계에 없지만 지금 쓰거나 규칙상 필요한 칸이다. 정해지면 데이터 설계 통합본과 DDL에 같이 반영한다.

| 번호 | 차이 | 영향 | 제안 |
| --- | --- | --- | --- |
| ① | accounts에 현재 학기(currentSemester)가 없다 | 홈의 "이번 학기 진행", 진행률의 이번 학기 계획 대비 진행을 계산할 기준이 없음 | `current_term_code` 칸 추가, 또는 서버 설정의 "현재 학기"를 전 계정에 공통 적용 |
| ② | tracks에 code(MOBILE, WEB, BA)가 없다 | 지금 시드 JSON, API 응답, 화면 sample이 코드로 트랙을 가리킴. 10개 트랙이 되면 숫자 ID만으로는 시드 작성과 테스트가 어려움 | `code` UQ 유지. 새 7개 트랙 코드 목록을 정해 화면, 추천 담당과 공유 |
| ③ | academic_records에 성적표 이수구분(category)과 인정 트랙(trackId)이, courses에 교양 영역(liberalArea)이 없다 | 졸업 시뮬레이션이 "이 과목이 어느 영역, 어느 트랙 학점인지"를 알 수 없음. 한 과목은 두 트랙 중 하나에만 인정(성적표의 인정 트랙 사용), 선택필수교양 4개 영역 이상 검사가 불가능 | 세 칸 모두 유지. 기존 규칙(재수강해도 처음 이수구분)도 그대로 둠 |
| ④ | track_course_rules에 적용 교육과정 연도(catalogYear)가 없다 | 과목 분류는 2026-2 책자 기준이고 과거 이수분에 소급하지 않는 원칙을 데이터로 표현할 수 없음. 교육과정이 바뀌는 해에 규칙이 섞임 | `catalog_year` 유지하고 UQ에 포함 |
| ⑤ | 산학협력이 courses.is_industry_project와 track_course_rules의 recognition_category 두 곳에 있다 | 같은 사실을 두 번 저장하면 값이 어긋날 수 있음 | 한 곳만 둔다. 트랙마다 다르면 규칙 쪽, 과목 자체 속성이면 courses 쪽 |
| ⑥ | 출처·검증 칸이 일부 테이블에서 빠졌다(규칙의 source/note, 졸업 요건 verifiedAt, 비교과 카테고리 source/isSample), 공통 created_at도 일부만 있다 | AGENTS.md의 "출처, 적용 학번, 변경일 기록" 원칙과 맞지 않음 | 학사 기준 테이블 전부에 `source_note`, `is_sample`을 두고, 졸업 요건에는 `verified_at` 유지 |
| ⑦ | 데이터 설계는 권장 학년을 courses.recommended_year 하나로만 두고, 지금 track_course_rules에 있는 권장 학기(recommendedSemester)를 둘 곳이 없다 | 같은 과목도 트랙마다 권장 시기가 다를 수 있음. 권장 학기는 개설 학기(course_offered_terms, 과목이 열리는 학기)와 의미가 다름(트랙 공식 로드맵이 권하는 수강 시기) | track_course_rules에 `recommended_year`, `recommended_term_code`를 두고 courses.recommended_year는 두지 않음. 현재 시드 JSON에는 두 값이 없어 비어 있음 |

## 4. 시드와 코드에 미치는 영향

- **시드 원본:** `academic-data.json`의 tracks, courses, rules, extracurricular는 그대로 새 테이블의 입력이 된다. `department` 문자열은 departments 행으로 바꾸고, `category` 값(MAJOR_REQUIRED 등)은 recognition_category 값으로 바꾼다. `data:check`(JSON 검사)는 DB를 건드리지 않아 계속 쓸 수 있다.
- **Prisma 전용이라 교체할 것:** `server/src/db.js`, `server/src/auth.js`, `server/src/routes/auth.js`, `catalog.js`, `me.js`(Prisma 호출 17곳), `server/prisma/seed.js`, `server/prisma.config.js`, `server/package.json`의 `db:*` 스크립트, `server/.env.example`의 `DATABASE_URL`, `docker-compose.yml`의 PostgreSQL 서비스.
- **Term 값:** 화면과 API는 `termCode`(1, 2, SUMMER, WINTER, SANGSANG)를 쓴다. 지금 `FIRST`, `SECOND`를 쓰는 sample과 API 예시는 Oracle 전환 PR에서 함께 바꾼다.
- **Oracle 칸 타입:** 열거형은 문자 칸과 CHECK 제약, 참/거짓은 Oracle 버전에 따라 BOOLEAN(23ai) 또는 `CHAR(1)`/`NUMBER(1)`로 정한다. 데이터 설계의 `is_representative = 'Y'` 예시는 문자 방식이다. 학교 또는 팀이 쓸 Oracle 버전을 확인한 뒤 확정한다.
