# Pathfolio ERD (Oracle)

- 실제 코드: [`server/db/migrations/`](../server/db/migrations/) 의 SQL 파일(`0001_p0_schema.sql` 부터 번호 순). 둘이 다르면 SQL 이 기준이며, 이 문서를 같이 고친다.
- 칸 이름은 snake_case, API 응답에서는 camelCase 로 바꾼다. 참/거짓 칸은 Oracle 23ai 이상의 `BOOLEAN` 이다.
- 시연용 데이터는 `is_sample = TRUE`, 출처는 `source_note` 에 적는다.
- 학부, 트랙, 과목, 트랙별 인정 규칙, 선수과목, 비교과 데이터는 [`server/db/data/academic-data.json`](../server/db/data/academic-data.json) 에서 넣는다(형식: 같은 폴더 `README.md`). 졸업 요건, 시연 계정, 이수 내역, 직무, 공개 시연 로드맵, 친구 관계, 학사일정 예시는 [`server/db/seed.js`](../server/db/seed.js), 가상 학생·졸업생 90명은 [`server/db/dummy-students.js`](../server/db/dummy-students.js).
- 기존 PostgreSQL 모델과의 대응은 [oracle-model-mapping.md](oracle-model-mapping.md). [ERDCloud 그림](https://www.erdcloud.com/d/kvMfT3qtAjhd2kHEc)은 이전 PostgreSQL 스키마 기준이다.

## 전체 관계도

```mermaid
erDiagram
    accounts ||--o{ community_posts : "작성"
    tracks ||--o{ community_posts : "게시 대상"
    tracks |o--o{ community_posts : "관련 주제"
    community_posts ||--o{ community_comments : "댓글"
    community_posts ||--o{ community_post_courses : "태그"
    courses ||--o{ community_post_courses : "참조"
    accounts ||--o{ community_comments : "작성"

    departments ||--o{ tracks : "소속 트랙"
    departments ||--o{ courses : "개설 학부"
    departments ||--o{ accounts : "소속"
    departments ||--o{ graduation_requirements : "적용 학부"

    tracks ||--o{ track_course_rules : "인정 규칙"
    courses ||--o{ track_course_rules : "인정 규칙"
    courses ||--o{ course_offered_terms : "개설 학기"
    courses ||--o{ course_prerequisites : "선수과목"

    extracurricular_categories ||--o{ extracurricular_programs : "프로그램"

    accounts }o--o| tracks : "실제 1트랙, 2트랙"
    accounts ||--o{ academic_records : "교과 이수 원장"
    accounts ||--o{ extracurricular_records : "비교과 포인트 원장"
    courses ||--o{ academic_records : "수강"
    tracks ||--o{ academic_records : "인정 트랙"
    extracurricular_categories ||--o{ extracurricular_records : "카테고리"

    accounts ||--o{ roadmaps : "소유"
    tracks ||--o{ roadmaps : "가정한 1트랙, 2트랙"
    jobs ||--o{ roadmaps : "희망 직무"
    roadmaps ||--o{ roadmaps : "복사 원본"
    roadmaps ||--o{ roadmap_terms : "학기 칸"
    roadmap_terms ||--o{ roadmap_items : "카드"
    roadmap_items }o--o| courses : "교과"
    roadmap_items }o--o| tracks : "인정 트랙 선택"
    roadmap_items }o--o| extracurricular_programs : "비교과"
    roadmap_items }o--o| academic_programs : "학사제도"
    roadmaps ||--o{ milestones : "졸업 후 5년"
    roadmaps ||--o{ roadmap_import_events : "가져오기 기록"
    roadmap_items |o--o{ roadmap_import_events : "가져온 카드"
    accounts ||--o{ friendships : "친구 요청, 받음"
    accounts ||--o{ timetables : "학기별 수강 명단"
    timetables ||--o{ timetable_enrollments : "등록"
    courses ||--o{ course_sections : "개설 분반"
    course_sections ||--o{ section_times : "주간 수업"
    course_sections ||--o{ timetable_enrollments : "분반 수강"
```

## 테이블

### EXTRA-03 시간표 (0010)

- friendships의 requester_timetable_term, addressee_timetable_term은 각 당사자가 상대에게 허용한 학기(예 2026-2)다. NULL은 OFF이며 *_timetable_at에 변경 시각을 기록한다. ACCEPTED에서만 학기를 지정할 수 있고 관계 행 삭제 시 동의도 제거된다.
- timetables는 계정·학년도·학기당 하나의 명단이다. expected_courses로 명단 없음·0과목·등록 누락을 구분한다. course_sections는 과목·학년도·학기·분반 번호가 유일하고 expected_sessions는 예상 주간 회차 수다. 두 표의 is_sample·source_note에 출처를 남긴다.
- section_times는 분반에 속하는 요일(1~7)·시작 분·종료 분이다. 같은 분반·요일·시작 중복 금지, 0 ≤ 시작 < 종료 < 1440. timetable_enrollments는 명단·과목당 한 분반이다. 복합 FK로 양쪽 학기와 분반 과목이 일치해야 한다. 원장·로드맵과 별개로 조회한다.

### 기존 테이블

| 구분 | 테이블 | 쓰임 |
| --- | --- | --- |
| 학사 기준 | `departments` | 단과대학, 학부. 1트랙 후보 범위, 같은/다른 학부 조합 판정 |
| | `tracks` | 트랙. `code` 는 내부 식별자(학교 공식 코드 아님), `former_name` 은 이전 명칭 |
| | `courses` | 교과목. `liberal_category`(교양필수, 선택필수교양, 일반교양. 전공은 NULL), `liberal_area`(선택필수교양 영역), `is_industry_project`(산학협력 과목 여부) |
| | `course_offered_terms` | 개설 학기. `academic_year` 가 NULL 이면 해마다 같은 패턴 |
| | `track_course_rules` | 트랙별 인정 구분(전기, 전필, 전선), 교육과정 연도, 트랙별 권장 학년·학기 |
| | `course_prerequisites` | 선수과목 |
| | `graduation_requirements` | 입학년도 구간, 교육과정별 졸업 요건 한 줄씩 |
| | `extracurricular_categories`, `extracurricular_programs` | 비교과 |
| | `academic_programs`, `jobs` | 학사제도, 희망 직무 |
| 계정 | `accounts` | 사전 등록 계정. 역할(STUDENT, ALUMNI, ADMIN), 학년, 현재 학기, 실제 트랙, 수동 모드 |
| 학사 원장(학생 수정 불가) | `academic_records` | 교과 이수. 성적표 이수구분, 인정 트랙. 재수강은 학기가 다른 행 |
| | `extracurricular_records` | 비교과 포인트 |
| 로드맵 | `roadmaps` | 트랙 조합별 계획. 공개 범위(기본 FRIENDS), 대표 여부, 복사 원본 |
| | `roadmap_terms` | 학년·학기 칸(1~4학년, 계절학기·상상더학기 칸 포함) |
| | `roadmap_items` | 칸 안의 카드(교과, 비교과, 학사제도, 교외활동). 완료 체크는 공식 이수와 별개. `recognized_track_id` 는 두 트랙 모두에 인정되는 교과에서 학생이 고른 인정 트랙(NULL 이면 선택 안 함) |
| | `milestones` | 졸업 후 1~5년 카드 |
| | `roadmap_import_events` | 통째, 카드 가져오기 성공 1건씩. 원본의 가져오기 수 = 건수. `target_item_id` 는 카드 가져오기로 만든 카드 |
| 친구 | `friendships` | 한 쌍당 요청 방향을 보존한 한 행. PENDING에서 ACCEPTED 또는 REJECTED로 전이한다. ACCEPTED만 양방향 FRIENDS 열람을 허용한다. 취소·친구 삭제 시 행을 제거하고 거절 후 재요청은 새 ID로 생성한다. created_at은 요청 시각이다. |
| 커뮤니티 | `community_posts`, `community_comments` | 트랙별 게시글과 단일 단계 댓글 |
| 운영 | `academic_events` | 관리자가 등록하는 학사일정. 기간, 분류, 대상 학년 또는 대상 재학 학기 범위(`target_semester_from`, `target_semester_to`), 대상 학기(학년도, 학기 구분) |

## DB 가 막는 규칙(제약)

| 규칙 | 제약 |
| --- | --- |
| 계정당 대표 로드맵 최대 1개 | `ux_roadmaps_one_representative` (함수 기반 고유 인덱스) |
| 로드맵의 1트랙과 2트랙은 서로 다름 | `ck_roadmaps_tracks_differ` |
| 이름·이메일 공개는 PUBLIC 에서만, PUBLIC 은 둘 중 하나 이상 공개 | `ck_roadmaps_public_fields` |
| 카드는 종류에 맞는 대상 하나만 | `ck_items_target` |
| 재수강 표시는 교과 카드에만 | `ck_items_retake_course` |
| 인정 트랙 선택은 교과 카드에만(로드맵의 트랙인지, 과목을 인정하는지는 API 가 확인) | `ck_items_recognized_course` |
| 카드는 같은 로드맵의 학기 칸에만 | `fk_items_term` (복합 FK) |
| 같은 계정이 같은 요청 키로 가져오기를 다시 보내면 거절 | `uq_imports_account_request_key` |
| 복사본을 지워도 원본의 가져오기 수 유지 | `fk_imports_target` (ON DELETE SET NULL) |
| 친구 관계는 방향과 관계없이 한 쌍에 한 행, 자기 자신 금지 | `ux_friendships_pair`, `ck_friendships_not_self` |
| 학사일정 종료일은 시작일과 같거나 뒤 | `ck_events_period` |
| 학사일정 대상 학기는 학년도와 학기 구분을 함께 두거나 둘 다 비움 | `ck_events_target_term` |
| 학사일정 대상 재학 학기는 1~8 사이의 시작과 끝을 함께 두고, 대상 학년과 함께 쓰지 않음 | `ck_events_semesters` |
| 학기 코드, 학년 범위, 마일스톤 1~5년 등 | 각 칸의 CHECK |

로드맵, 카드를 부모로 둔 외래키 칸에는 모두 인덱스를 둔다(`ix_milestones_roadmap`, `ix_roadmaps_copied_from`, `ix_imports_target`, `ix_imports_source_item`, `ix_imports_target_item` 등). 인덱스가 없으면 Oracle 이 부모 행을 지울 때 자식 테이블 전체를 잠가, 여러 사용자가 동시에 로드맵, 카드를 지울 때 대기, 교착(ORA-00060)이 생긴다. 시드에서만 지우는 기준 데이터(과목, 트랙, 학부 등)의 외래키는 제외.

데이터 설계와 다르게 둔 곳: `track_course_rules.is_required` 는 인정 구분과 같은 정보라 두지 않음, 졸업 요건은 입학년도 하나 대신 시작·끝 구간, 가져오기 요청 키는 전체가 아니라 계정별로 유일. 시연 분반 등록은 `academic_records`와 분리한다. 시간표 동의는 방향별로 저장하며 로드맵은 기존 공개 범위를 유지한다. `academic_events` 에는 데이터 설계에 없는 대상 학기 칸(`target_year`, `target_term_code`)을 더함(날짜만으로는 일정이 어느 학기 칸에 속하는지 정할 수 없음), 시작·끝은 시각이 아닌 날짜(`start_date`, `end_date`).


## 학기 회고 · PROG-04

0005_semester_reflections.sql의 semester_reflections는 accounts 1:N 개인 기록이다. account_id(FK), academic_year, term_code 복합 PK로 로드맵 수와 관계없이 공식 학기별 한 행을 저장한다. satisfaction(1~5), went_well·next_change(각 500 CHAR), created_at·updated_at(TIMESTAMP WITH TIME ZONE)은 필수다. 원장과 로드맵에는 쓰지 않는다.

## 화면 이용 횟수, ADMIN-01

[0014_usage_counts.sql](../server/db/migrations/0014_usage_counts.sql)의 `usage_counts`는 날짜, 시간대, 화면, 학년이 같은 이용을 한 행에 더한다. 네 칸이 복합 PK다.

| 칸 | 자료형 및 용도 |
| --- | --- |
| used_on, used_hour | DATE, NUMBER(2). 한국 시각 기준 날짜와 시(0~23) |
| screen | VARCHAR2(40). 화면 구분값. 허용 값은 `server/src/usage.js` |
| grade_level | VARCHAR2(10). 1~4, ALUMNI(졸업생), NONE(학년 정보 없음) |
| use_count | NUMBER(10). 화면을 연 횟수 |

누가 열었는지 알 수 없도록 다른 테이블을 참조하지 않는다. 시드를 다시 넣어도 지우지 않는다.

## 트랙별 커뮤니티 · COMM-01

[0011_community_post_courses.sql](../server/db/migrations/0011_community_post_courses.sql)의 `community_post_courses`가 글과 과목을 다대다로 연결한다.

- `post_id NUMBER(10)`과 `course_id NUMBER(10)`는 각각 community_posts.id, courses.id를 참조하며 두 칸이 복합 PK다. 과목 역참조 인덱스를 둔다.
- `sort_order NUMBER(1)`는 0~4이며 글 안에서 유일해 최대 5개다. `created_at TIMESTAMP WITH TIME ZONE`은 연결 생성 시각이다. 네 칸 모두 필수다.
- 글 숨김과 논리 삭제 시 연결은 유지하고 공개 조회에서 제외한다. 글 물리 삭제 시 연결만 CASCADE로 정리한다. 참조 중인 과목 삭제는 FK가 막는다. 과목명·코드·학점은 courses에서 읽는다.

[0006_community.sql](../server/db/migrations/0006_community.sql)에 두 테이블을 추가했다. 계정의 실제 1트랙은 기본 피드를 정할 때만 참조한다. 게시글은 로드맵이나 별도 트랙 조합 테이블을 참조하지 않는다.

| 칸 | Oracle 자료형 및 관계 |
| --- | --- |
| 공통 id, author_id | NUMBER(10) IDENTITY PK, NUMBER(10) FK → accounts.id |
| 공통 created_at, updated_at | TIMESTAMP WITH TIME ZONE, 기본 SYSTIMESTAMP. PATCH 시 updated_at 갱신 |
| 공통 deleted_at, hidden_at | nullable TIMESTAMP WITH TIME ZONE. 각각 작성자 삭제와 후속 관리자 숨김 |
| 공통 fixture_key | nullable VARCHAR2(40) UNIQUE. 기본 시드(DEMO-)와 개인 개발용(D1V1-) 데이터를 구분하는 식별자. API로 설정 불가 |
| community_posts.track_id, related_track_id | NUMBER(10) FK → tracks.id. 대상은 필수, 관련은 선택, 동일 값 금지 |
| community_posts.category, title, content | VARCHAR2(20) CHECK 5종, VARCHAR2(100 CHAR), CLOB. API는 본문 5,000자까지 허용 |
| community_comments.post_id, content | NUMBER(10) FK → community_posts.id, VARCHAR2(1000 CHAR) |

트랙별·전체 최신순 인덱스는 (track_id, created_at, id)와 (created_at, id)다. (related_track_id, track_id), 댓글 (post_id, created_at, id), 각 author_id에도 인덱스가 있다. 두 상태 시각이 모두 NULL인 글과 그 아래 동일 조건의 댓글만 공개한다. 글을 삭제해도 댓글 행은 남긴다. 댓글 수는 저장하지 않고 조회 시 계산한다. 물리 삭제 연쇄는 두지 않았다. 신고는 아래 community_reports에 저장한다.

### 신고 · COMM-02

[0009_community_reports.sql](../server/db/migrations/0009_community_reports.sql)의 `community_reports`는 신고 1건당 1행이다. 같은 글이나 댓글의 신고는 관리자가 한 번에 처리하고 결과를 각 행에 남긴다.

| 칸 | 자료형 및 용도 |
| --- | --- |
| reporter_id, author_id | NUMBER(10) FK → accounts.id. 신고자와 신고된 글의 작성자. 같은 계정이면 저장 불가 |
| post_id, comment_id | NUMBER(10) FK. 둘 중 하나만 필수 |
| reason, detail | ABUSE, SPAM, PRIVACY, OTHER / VARCHAR2(300 CHAR). OTHER는 detail 필수 |
| reported_title, reported_content | 신고 당시 제목과 내용(CLOB). 작성자가 고치거나 삭제해도 관리자가 확인하는 용도 |
| status, resolved_at | OPEN(처리 전), HIDDEN(숨김), APPEALED(소명 확인 전), DISMISSED(문제 없음 또는 숨김 해제)와 처리 시각 |

대상별 신고자 유일 인덱스로 중복 신고를 막는다. 글의 공개 여부는 기존 `hidden_at`이 정하고, 이용 정지는 저장하지 않고 아래 community_hides로 계산한다(`server/src/community-restrictions.js`).

[0013_community_hides.sql](../server/db/migrations/0013_community_hides.sql)의 `community_hides`는 숨김 1건당 1행이다. 숨긴 방식과 소명을 남기고 이용 정지 횟수를 세는 기준이 된다.

| 칸 | 자료형 및 용도 |
| --- | --- |
| author_id, post_id, comment_id | NUMBER(10) FK. 작성자와 숨긴 대상(둘 중 하나만 필수). 글, 댓글, 계정을 물리 삭제하면 함께 삭제 |
| is_auto, hidden_at | 신고 누적 자동 숨김 여부와 숨긴 시각 |
| appeal, appealed_at, rejected_at | 소명 내용 VARCHAR2(500 CHAR), 보낸 시각, 받아들이지 않은 시각 |
| released_at | 숨김 해제 시각. 값이 있으면 횟수에서 제외 |

같은 대상의 해제되지 않은 숨김은 유일 인덱스로 하나만 허용한다. 자동 숨김의 7일은 조회할 때 계산하므로 정해진 시각에 실행하는 작업이 없다.
