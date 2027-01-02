# Pathfolio API 명세 (현행 구현)

- 이 문서는 **지금 서버에 구현된 API** 의 요청·응답을 적는다. 목표 계약 전체(`/api/v1` 의 로드맵, 공유, 가져오기 등)는 팀 Notion API 계약 통합본이 기준이며, 구현되는 대로 이 문서에 옮긴다.
- 기능 요구사항은 [`SPEC.md`](SPEC.md)
- 서버 주소(개발): `http://localhost:4000`, 기본 경로 `/api/v1`

## 1. 공통 규칙

### 로그인과 토큰

1. `POST /api/v1/auth/login` 으로 로그인하면 `accessToken` 을 받는다.
2. 로그인이 필요한 요청의 헤더에 `Authorization: Bearer <accessToken>` 을 붙인다.
3. 토큰 유효 시간: 8시간. 만료되면 401 → 화면은 로그인 화면으로 보낸다.
4. 서버는 토큰 속 계정으로만 "내 데이터"를 찾는다. 요청 본문의 accountId, ownerId 로 소유자를 고르지 않는다.

### 응답 모양

- JSON, 필드명 camelCase. 성공 응답은 감싸는 칸(`data`) 없이 내용을 그대로 돌려준다.
- ID 는 문자열(`"1"`). 날짜·시각은 ISO 8601, 학기는 `termCode`(`1`, `2`, `SUMMER`, `WINTER`, `SANGSANG`).

실패:

```json
{ "error": { "code": "INVALID_REQUEST", "message": "입력값을 확인해 주세요.", "details": [{ "field": "loginId", "message": "아이디를 입력해 주세요." }] } }
```

- 화면은 `error.message` 를 보여 주고, 분기는 `error.code` 로 한다. `details` 는 400(입력 칸 목록)과 교과 카드 배치 오류(409 `ALREADY_EXISTS`, 422, 아래 plan-check 의 `blockingIssues`, `warnings` 포함)일 때.

| HTTP | code | 언제 |
| --- | --- | --- |
| 200 | - | 성공 |
| 400 | `INVALID_REQUEST` | 필수 칸 누락, 형식 오류, JSON 형식 오류 |
| 401 | `UNAUTHENTICATED` | 토큰 없음·틀림·만료, 아이디·비밀번호 불일치, 비활성 계정 |
| 403 | `FORBIDDEN` | 역할 또는 작성자 권한 부족 |
| 404 | `NOT_FOUND` | 없는 주소, 없거나 다른 사람의 로드맵, 학기 칸, 카드, 마일스톤(존재 여부를 알리지 않음) |
| 409 | `ALREADY_EXISTS` | 같은 학년에 이미 있는 학기 칸 추가 |
| 409 | `STATE_CONFLICT` | 정규학기 칸 삭제, 카드가 있는 학기 칸 삭제, 가져오기 요청 키를 다른 요청에 재사용 |
| 409 | `ALREADY_EXISTS` | 같은 로드맵에 이미 있는 교과 카드 추가 |
| 422 | `COURSE_NOT_OFFERED` | 그 학기에 열리지 않는다고 확인된 과목을 학기 칸에 추가, 이동 |
| 422 | `RETAKE_NOT_ALLOWED` | 이미 이수(B0 이상)했거나 수강 중인 과목, 재수강 표시 없이 C+ 이하 과목 추가, 이수한 적 없는 과목에 재수강 표시 |
| 429 | `RATE_LIMITED` | 같은 아이디와 접속 위치에서 로그인을 10번 틀림(아래 login) |
| 500 | `INTERNAL_ERROR` | 서버 내부 오류 |
| 503 | `DB_UNAVAILABLE` | DB 확인 주소에서 DB 조회 실패 |

## 2. 목록

| 메서드 | 주소 | 하는 일 | 로그인 |
| --- | --- | --- | --- |
| GET | `/api/v1/health` | 서버 실행 여부 | 불필요 |
| GET | `/api/v1/health/db` | DB 조회까지 되는지 | 불필요 |
| POST | `/api/v1/auth/login` | 로그인, 토큰 발급 | 불필요 |
| GET | `/api/v1/me` | 내 프로필, 학적 요약, 실제 트랙, 모드 | 필요 |
| POST | `/api/v1/me/friend-invites` | 내 친구 초대 코드 | 학생·졸업생 |
| POST | `/api/v1/friend-requests/preview` | 초대 코드로 상대 검색 | 학생·졸업생 |
| POST | `/api/v1/friend-requests` | 친구 요청 | 학생·졸업생 |
| GET | `/api/v1/me/friends` | 친구, 받은 요청, 보낸 요청 | 학생·졸업생 |
| PATCH, DELETE | `/api/v1/friend-requests/{id}` | 수락·거절, 취소 | 학생·졸업생 |
| DELETE | `/api/v1/friends/{id}` | 친구 삭제 | 학생·졸업생 |
| GET | `/api/v1/friends/{id}/roadmaps` | 친구의 전체 공개·친구 공개 로드맵 목록 | 수락된 친구 |
| GET | `/api/v1/me/timetable` | 현재 시연 학기 내 시간표 | 학생·졸업생 |
| GET, PATCH | `/api/v1/friends/{id}/timetable-sharing` | 관계별 시간표 공유 조회·내 방향 변경 | 수락된 친구 |
| GET | `/api/v1/friends/{id}/timetable` | 상대가 공유한 현재 학기 시간표 | 공유받은 친구 |
| GET | `/api/v1/me/roadmaps` | 내 로드맵 목록 | 필요 |
| POST | `/api/v1/roadmaps` | 로드맵 생성(정규학기 칸 8개 자동 생성) | 필요 |
| GET, PATCH, DELETE | `/api/v1/roadmaps/{id}` | 로드맵 상세, 제목, 트랙, 직무 수정, 삭제 | 필요 |
| PUT | `/api/v1/roadmaps/{id}/representative` | 대표 로드맵 변경 | 필요 |
| POST, DELETE | `/api/v1/roadmaps/{id}/terms[/{termId}]` | 계절학기, 상상더학기 칸 추가, 빈 칸 삭제 | 필요 |
| POST, PATCH, DELETE | `/api/v1/roadmaps/{id}/items[/{itemId}]` | 카드 추가, 학기 이동, 순서, 완료, 결과 메모 수정, 삭제 | 필요 |
| POST, PATCH, DELETE | `/api/v1/roadmaps/{id}/milestones[/{milestoneId}]` | 졸업 후 1~5년 마일스톤 추가, 수정, 삭제 | 필요 |
| POST | `/api/v1/roadmaps/{id}/plan-check` | 교과 카드 배치 전 확인(저장 안 함) | 필요 |
| GET | `/api/v1/roadmaps/{id}/progress` | 로드맵별 진행률: 학점(실제·계획), 비교과 포인트, 로드맵 진행률 | 필요 |
| GET | `/api/v1/roadmaps/{id}/graduation-simulation` | 로드맵별 졸업 시뮬레이션(학교 공식 판정 아님) | 필요 |
| POST | `/api/v1/roadmaps/{id}/recognition-simulation` | 인정 트랙 바꿔 보기: 이수한 과목의 인정 트랙을 옮겼다고 가정한 졸업 요건 비교(저장 안 함) | 필요 |
| GET | `/api/v1/me/retake-options` | 재수강 대상(C+ 이하) 과목, 지금 평점, 재수강 한도 | 필요 |
| POST | `/api/v1/me/retake-simulation` | 예상 성적으로 바꾼 평점·취득학점, 한도 경고(저장 안 함) | 필요 |
| GET | `/api/v1/me/similar-courses` | 이수 과목이 비슷한 학생들이 많이 들은 미이수 과목(RECO-02) | 필요 |
| GET | `/api/v1/me/academic-records` | 내 교과 이수 원장(조회 전용) | 필요 |
| GET | `/api/v1/me/extracurricular-records` | 내 비교과 포인트 원장과 인정 포인트 | 필요 |
| POST | `/api/v1/me/track-change-simulation` | 트랙 변경 시뮬레이션: 일반선택 전환 학점, 새 조합 부족 학점(저장 안 함) | 필요 |
| GET | `/api/v1/departments` | 학부 목록 | 필요 |
| GET | `/api/v1/tracks[?departmentId=]` | 트랙 목록 | 필요 |
| GET | `/api/v1/tracks/{trackId}` | 트랙 한 개 | 필요 |
| GET | `/api/v1/tracks/{trackId}/courses[?catalogYear=]` | 트랙 분석: 인정 구분별 과목, 내 이수 기록 | 필요 |
| GET | `/api/v1/courses` | 과목 검색(이름·코드, 트랙·인정 구분, 학점, 학기 개설 여부, 커서 페이지) | 필요 |
| GET | `/api/v1/extracurricular-programs[?query=&categoryId=]` | 비교과 프로그램 목록 | 필요 |
| GET | `/api/v1/academic-programs` | 학사제도 목록 | 필요 |
| GET | `/api/v1/jobs` | 희망 직무 목록 | 필요 |
| GET | `/api/v1/track-comparisons?firstTrackId=&secondTrackId=` | 1·2트랙 조합 비교 | 필요 |
| PATCH | `/api/v1/roadmaps/{id}/visibility` | 공개 범위, 이름·이메일 공개 변경 | 필요 |
| GET | `/api/v1/public/roadmaps` | 공개 로드맵 목록(PUBLIC, ANONYMOUS) | 필요 |
| GET | `/api/v1/shared/roadmaps/{id}` | 다른 사람 로드맵 읽기 전용 상세 | 필요 |
| POST | `/api/v1/roadmaps/imports` | 다른 사람 로드맵 통째 가져오기 | 필요 |
| POST | `/api/v1/roadmaps/{id}/items/import` | 다른 사람 로드맵의 카드 1장을 내 로드맵에 가져오기 | 필요 |
| GET | `/api/v1/holland/questions` | 홀랜드 문항 12개, 관심 키워드 8개, 외부 검사 안내 | 필요 |
| POST | `/api/v1/explore/recommendations` | 홀랜드 유형·관심 키워드로 1·2트랙 조합 추천(저장 안 함) | 필요 |
| GET | `/api/v1/explore/popular-jobs` | 트랙·조합별 인기 희망 직무 상위 3개(SHARE-04) | 필요 |
| GET | `/api/v1/explore/milestone-suggestions` | 같은 희망 직무 졸업생의 마일스톤 추천(ROAD-04) | 필요 |
| GET | `/api/v1/academic-events[?from=&to=&grade=]` | 학사일정 조회 | 필요 |
| POST | `/api/v1/admin/academic-events` | 학사일정 단건 등록 | 관리자 |
| PATCH | `/api/v1/admin/academic-events/{id}` | 학사일정 수정(보낸 칸만) | 관리자 |
| DELETE | `/api/v1/admin/academic-events/{id}` | 학사일정 삭제 | 관리자 |
| GET | `/api/v1/admin/roadmaps` | 관리자 작성 로드맵과 공개 로드맵 목록 | 관리자 |
| PATCH | `/api/v1/admin/roadmaps/{id}` | 추천 지정, 해제, 추천 이유 저장 | 관리자 |
| GET | `/api/v1/admin/analytics` | 로드맵 집계(트랙, 조합, 공개 범위별 수) | 관리자 |
| GET | `/api/v1/community/posts` | 트랙별 목록과 다음 커서 | 학생·졸업생 |
| GET | `/api/v1/community/posts/{postId}` | 본문 전체와 공개 댓글 수 | 학생·졸업생 |
| POST | `/api/v1/community/posts` | 게시글 작성 | 학생·졸업생 |
| PATCH | `/api/v1/community/posts/{postId}` | 내 게시글 수정 | 학생·졸업생 |
| DELETE | `/api/v1/community/posts/{postId}` | 내 게시글 삭제 | 학생·졸업생 |
| GET | `/api/v1/community/posts/{postId}/comments` | 공개 댓글 작성순 조회 | 학생·졸업생 |
| POST | `/api/v1/community/posts/{postId}/comments` | 댓글 작성 | 학생·졸업생 |
| PATCH | `/api/v1/community/comments/{commentId}` | 내 댓글 수정 | 학생·졸업생 |
| DELETE | `/api/v1/community/comments/{commentId}` | 내 댓글 삭제 | 학생·졸업생 |

## 3. 상세

### GET /api/v1/health

```json
{ "status": "ok", "time": "2026-12-07T01:00:00.000Z" }
```

DB를 조회하지 않으므로 DB가 멈춰도 200이다.

### GET /api/v1/health/db

DB에 간단한 조회를 보내 성공하면 위와 같은 200을 준다. DB가 멈췄거나 3초 안에 답하지 않으면 503 `DB_UNAVAILABLE`이다.

### POST /api/v1/auth/login

요청:

```json
{ "loginId": "demo-enrolled", "password": "..." }
```

응답 200:

```json
{
  "accessToken": "eyJ...",
  "account": { "id": "2", "role": "STUDENT", "displayName": "가상 재학생", "defaultMode": "ENROLLED", "effectiveMode": "ENROLLED" }
}
```

- `role`: `STUDENT`, `ALUMNI`, `ADMIN`
- `defaultMode`: 학적으로 계산한 모드. 졸업생 `JOB_SEEKER`, 1학년 `FRESHMAN`, 그 외 학생 `ENROLLED`, 관리자 `null`
- `effectiveMode`: 프로필에서 바꾼 모드(`modeOverride`)가 있으면 그 값, 없으면 `defaultMode`
- 없는 아이디와 틀린 비밀번호는 같은 401 로 답하고, 없는 아이디도 비밀번호를 확인할 때와 비슷한 시간이 걸린다(아이디 존재 여부를 알리지 않음)
- 같은 아이디와 같은 접속 위치(IP)에서 10번 틀리면 마지막 실패부터 5분 동안 맞는 비밀번호도 429 `RATE_LIMITED` 로 답한다. 로그인에 성공하거나 5분 동안 실패가 없으면 횟수를 처음부터 센다. 횟수는 서버 메모리에 두므로 서버를 다시 시작하면 초기화된다.
- `loginId` 는 50자까지. 넘으면 400

### GET /api/v1/me

응답 200:

```json
{
  "id": "2",
  "loginId": "demo-enrolled",
  "role": "STUDENT",
  "displayName": "가상 재학생",
  "email": "demo-enrolled@example.com",
  "department": { "id": "1", "name": "컴퓨터공학부", "collegeName": "IT공과대학" },
  "admissionYear": 2024,
  "gradeLevel": 3,
  "currentTermCode": "2",
  "actualPrimaryTrack": { "id": "1", "code": "MOBILE", "name": "모바일소프트웨어트랙" },
  "actualSecondaryTrack": { "id": "2", "code": "WEB", "name": "웹공학트랙" },
  "defaultMode": "ENROLLED",
  "modeOverride": null,
  "effectiveMode": "ENROLLED",
  "careerTitle": null,
  "company": null,
  "isSample": true
}
```

- 트랙을 고르기 전인 1학년은 `actualPrimaryTrack`, `actualSecondaryTrack` 이 `null`
- 관리자는 `department`, 학년, 트랙이 `null`
- `track.code` 는 시드와 테스트용 내부 식별자다. 화면에는 `name` 을 보여 준다.

## 4. 로드맵

- 모든 로드맵 API 는 토큰 계정의 로드맵만 다룬다. 다른 사람의 로드맵 ID 를 보내면 404 `NOT_FOUND`.
- 요청 본문의 ID 는 응답과 같은 문자열(`"12"`)과 숫자 모두 받는다. 정의되지 않은 칸을 보내면 400.
- 카드 저장 때 개설 학기, 중복, 기이수, 재수강 자격, 학점 상한 검사(ROAD-02)는 아직 하지 않는다.

### GET /api/v1/me/roadmaps

```json
{ "items": [ { "id": "12", "title": "첫 로드맵", "isRepresentative": true, "visibility": "FRIENDS", "...": "아래 요약 칸" } ], "nextCursor": null }
```

### POST /api/v1/roadmaps

요청: `{ "title": "첫 로드맵", "primaryTrackId": "1", "secondaryTrackId": "2", "jobId": "3" }` (`jobId` 생략 가능)

응답 201(로드맵 상세):

```json
{
  "id": "12",
  "title": "첫 로드맵",
  "primaryTrack": { "id": "1", "code": "MOBILE", "name": "모바일소프트웨어트랙" },
  "secondaryTrack": { "id": "2", "code": "WEB", "name": "웹공학트랙" },
  "job": null,
  "isRepresentative": true,
  "visibility": "FRIENDS",
  "showName": false,
  "showEmail": false,
  "copiedFromId": null, "isRecommended": false, "recommendationNote": null,
  "createdAt": "2026-12-14T03:00:00.000Z",
  "updatedAt": "2026-12-14T03:00:00.000Z",
  "terms": [
    { "id": "51", "planYear": 1, "termCode": "1", "items": [
      { "id": "201", "termId": "51", "kind": "COURSE", "courseId": "1", "programId": null, "academicProgramId": null,
        "customTitle": null, "title": "컴퓨터프로그래밍", "courseCode": "CTE0001", "credits": 3, "sortOrder": 0,
        "isCompleted": false, "resultNote": null, "completedAt": null, "isRetake": false,
        "recognizedTrackId": null }
    ] }
  ],
  "milestones": [
    { "id": "7", "yearAfterGraduation": 1, "kind": "CERTIFICATE", "title": "정보처리기사", "memo": null, "sortOrder": 0 }
  ]
}
```

- 새 로드맵은 1~4학년 1, 2학기 칸 8개를 만들고, 공개 범위는 `FRIENDS`(관리자는 `PRIVATE`). 계정의 첫 로드맵이면 대표가 된다.
- 1트랙과 2트랙이 같거나 없는 트랙, 직무 ID 면 400(`details[].field` 에 칸 이름).
- `terms` 는 학년, 학기(1학기, 여름, 2학기, 겨울, 상상더학기) 순서. 카드는 칸 안 `sortOrder` 순서.
- 카드의 `recognizedTrackId` 는 두 트랙 모두에 인정되는 과목에서 학생이 고른 인정 트랙. `null` 이면 고르지 않은 상태로, 졸업 계산이 부족한 트랙에 자동 배정한다.

### GET, PATCH, DELETE /api/v1/roadmaps/{id}

- GET: 위와 같은 상세.
- PATCH: `title`, `primaryTrackId`, `secondaryTrackId`, `jobId`(null 이면 해제) 중 보낸 칸만 수정, 상세 반환. 빈 본문은 400. 공개 범위는 `PATCH /roadmaps/{id}/visibility`. 트랙을 바꾸면 새 조합에 없는 트랙을 고른 카드의 `recognizedTrackId` 는 `null` 이 된다.
- DELETE: 204. 학기 칸, 카드, 마일스톤도 함께 삭제. 대표였으면 대표 없음 상태가 된다.

### PUT /api/v1/roadmaps/{id}/representative

응답: `{ "representativeRoadmapId": "12" }`. 이전 대표 해제와 새 대표 지정을 한 트랜잭션으로 처리해 계정당 대표는 하나.

### POST, DELETE /api/v1/roadmaps/{id}/terms

- POST `{ "planYear": 1, "termCode": "SUMMER" }` → 201 `{ "id", "planYear", "termCode", "items": [] }`. `termCode` 는 `SUMMER`, `WINTER`, `SANGSANG` 만. 같은 학년에 이미 있으면 409 `ALREADY_EXISTS`.
- DELETE `/terms/{termId}` → 204. 정규학기(`1`, `2`) 칸이나 카드가 있는 칸은 409 `STATE_CONFLICT`.

### POST, PATCH, DELETE /api/v1/roadmaps/{id}/items

POST 요청(종류별로 대상 칸 하나만):

| kind | 필요한 칸 |
| --- | --- |
| `COURSE` | `courseId`, `isRetake`(생략 시 false), `recognizedTrackId`(생략, null 이면 선택 안 함) |
| `EXTRACURRICULAR` | `programId` |
| `ACADEMIC_PROGRAM` | `academicProgramId` |
| `EXTERNAL` | `customTitle`(1~200자) |

```json
{ "termId": "51", "kind": "COURSE", "courseId": "1", "isRetake": false, "recognizedTrackId": null }
```

- 201, 칸 맨 뒤에 추가한 카드(위 상세의 `items` 한 줄 모양).
- 교과 카드는 저장 전에 아래 plan-check 와 같은 규칙으로 검사한다. 막는 문제가 있으면 409 `ALREADY_EXISTS`(같은 로드맵 중복) 또는 422(`COURSE_NOT_OFFERED`, `RETAKE_NOT_ALLOWED`). 경고만 있으면 저장한다. PATCH 로 교과 카드를 다른 학기로 옮길 때는 개설 학기만 다시 막고 학점은 경고.
- 400: 종류와 맞지 않는 칸, 다른 로드맵의 `termId`, 없는 대상 ID, 이 로드맵의 1·2트랙이 아니거나 그 과목을 인정하지 않는 `recognizedTrackId`(`details[].field` 에 칸 이름).
- PATCH `/items/{itemId}`: `termId`(학기 이동), `sortOrder`(대상 칸 안 0부터 위치, 생략하면 이동 시 맨 뒤), `isCompleted`, `resultNote`(null 이면 지움), `completedAt`(`isCompleted: true` 일 때만, 생략하면 처음 완료한 시각), `recognizedTrackId`(교과 카드만, null 이면 선택 해제) 중 보낸 칸만 수정. 서버가 이동한 칸과 원래 칸의 순서를 0부터 다시 매긴다. 수정된 카드 반환.
- DELETE `/items/{itemId}` → 204. 같은 칸의 순서를 다시 매긴다.

### POST, PATCH, DELETE /api/v1/roadmaps/{id}/milestones

- POST `{ "yearAfterGraduation": 1, "kind": "CERTIFICATE", "title": "정보처리기사", "memo": "필기 3월", "sortOrder": 0 }` → 201 마일스톤. `yearAfterGraduation` 1~5, `kind` 는 `CERTIFICATE`, `EXAM`, `GRAD_SCHOOL`, `EMPLOYMENT`, `JOB_CHANGE`, `OTHER`. `memo`, `sortOrder` 생략 가능(순서 생략 시 같은 연차 맨 뒤).
- PATCH `/milestones/{milestoneId}`: 보낸 칸만 수정, 마일스톤 반환. 빈 본문은 400.
- DELETE `/milestones/{milestoneId}` → 204.

### POST /api/v1/roadmaps/{id}/plan-check

교과 카드를 학기 칸에 놓기 전 확인한다(저장하지 않음). 화면은 드래그 중 놓을 수 없는 칸을 흐리게 하고 경고 문구를 보여 줄 때 쓴다.

- 새 카드: `{ "termId": "51", "courseId": "7", "isRetake": false }`
- 이미 있는 카드를 옮길 때: `{ "termId": "52", "itemId": "301" }` (그 카드 학점은 칸 합계에서 빼고, 중복·이수 기록은 다시 보지 않음)

```json
{
  "allowed": false,
  "blockingIssues": [
    { "code": "COURSE_NOT_OFFERED", "message": "선택한 학기에 개설되지 않는 과목입니다.",
      "details": { "courseId": "7", "termCode": "1", "offeredTermCodes": ["2"], "isSample": true } }
  ],
  "warnings": [],
  "plannedCredits": 3,
  "creditLimit": { "limit": 18, "carryoverMax": 21 },
  "selectableTracks": [
    { "id": "1", "name": "모바일소프트웨어트랙", "category": "MAJOR_REQUIRED" },
    { "id": "2", "name": "웹공학트랙", "category": "MAJOR_ELECTIVE" }
  ]
}
```

- `selectableTracks`: 학생이 인정 트랙을 고를 수 있는 과목일 때 로드맵의 1·2트랙과 트랙별 인정 구분. 한 트랙에만 인정되거나, 이미 취득했거나 수강 중인 과목(성적표의 인정 트랙 사용)이면 빈 배열.

| 구분 | code | 조건 |
| --- | --- | --- |
| 막음 | `COURSE_NOT_OFFERED` | 해마다 같은 개설 패턴(`academicYear` 없는 개설 학기)이 있는데 그 학기가 아님 |
| 막음 | `DUPLICATE_COURSE` | 같은 로드맵에 같은 과목 카드가 이미 있음(저장 API 는 409 `ALREADY_EXISTS`) |
| 막음 | `RETAKE_NOT_ALLOWED` | 가장 최근 이수 기록이 B0 이상, 수강 중(성적 없음), C+ 이하인데 재수강 표시 없음(`details.retakeEligible: true`), 이수 기록 없이 재수강 표시 |
| 경고 | `CREDIT_LIMIT_EXCEEDED` | 칸 교과 학점 합이 정규학기 18, 계절학기 6, 상상더학기 9 초과. 같은 학년 2학기와 상상더학기 칸의 합이 18 초과일 때도 경고(`details.scope: "SECOND_TERM_WITH_SANGSANG"`, `combinedCredits`). 정규학기는 이월 포함 최대 21 안내. 차단 여부는 학교 확인 전이라 경고만 |
| 경고 | `OFFERING_UNVERIFIED` | 개설 패턴이 없고 연도별 개설 기록에도 그 학기가 없음. 다른 학기 기록이 있으면 메시지에 그 학기를 안내(`details.recordedTermCodes`, 기록이 전혀 없으면 빈 배열). 기록은 공식 패턴이 아니라서 막지 않음 |

- 400: `courseId` 와 `itemId` 를 둘 다 또는 모두 안 보냄, 다른 로드맵의 `termId`, 없는 과목. 404: 남의 로드맵, 이 로드맵의 교과 카드가 아닌 `itemId`.
- 근거: 학업이수가이드 2026-2 5·10쪽(학기 학점), 11쪽(재수강 C+ 이하), 41쪽(상상더학기는 2학기 18학점 중 최대 9학점).
- 남은 졸업 요건은 이 응답에 넣지 않는다. 카드를 추가, 이동, 삭제하거나 인정 트랙을 바꾼 뒤 `GET /roadmaps/{id}/graduation-simulation` 을 다시 조회한다.

## 5. 학사 기준 데이터 조회

모두 로그인 필요. 학사 정보에는 `isSample`(시연용 가정 여부), `sourceNote`(출처)가 붙는다. 조합 비교는 `sameDepartment`, `sameCollege` 값을 주고, 화면이 같은 학부 조합, 다른 학부 조합으로 표시한다.

### GET /api/v1/departments, /api/v1/tracks, /api/v1/tracks/{trackId}

- 학부: `{ "items": [{ "id", "name", "collegeName", "trackCount", "isSample", "sourceNote" }], "nextCursor": null }`
- 트랙: `{ "id", "code", "name", "formerName", "department": { "id", "name", "collegeName" }, "educationGoal", "careerSummary", "isSample", "sourceNote" }`. 목록은 `?departmentId=` 로 거른다. 없는 트랙은 404.

### GET /api/v1/tracks/{trackId}/courses

트랙 분석(S-07). `catalogYear` 를 생략하면 그 트랙의 가장 최근 교육과정 연도. 전공기초 → 전공필수 → 전공선택, 권장 학년 순.

```json
{
  "track": { "id": "1", "code": "MOBILE", "name": "모바일소프트웨어트랙", "...": "..." },
  "catalogYear": 2026,
  "items": [
    { "id": "1", "code": "CTE0001", "name": "컴퓨터프로그래밍", "credits": 3, "isIndustryProject": false,
      "offeredTerms": [{ "termCode": "2", "academicYear": 2026, "isSample": false }],
      "recognitionCategory": "MAJOR_BASIC", "recommendedYear": null, "recommendedTermCode": null,
      "ruleIsSample": false, "ruleSourceNote": "강의정보 책자 76~77쪽",
      "myRecord": { "takenYear": 2024, "termCode": "1", "gradeLetter": "A0", "earnedCredits": 3 },
      "isSample": false, "sourceNote": null }
  ]
}
```

`myRecord` 는 본인의 그 과목 가장 최근 이수 기록(없으면 null).

### GET /api/v1/courses

| 쿼리 | 설명 |
| --- | --- |
| `query` | 이름 또는 과목 코드에 포함(대소문자 무시, 50자 이하) |
| `trackId`, `category` | 그 트랙에서, 또는 어느 트랙에서든 그 인정 구분(`MAJOR_BASIC`, `MAJOR_REQUIRED`, `MAJOR_ELECTIVE`)인 과목. `category` 에 교양 구분(`LIBERAL_REQUIRED`, `LIBERAL_DISTRIBUTION`, `LIBERAL_GENERAL`)을 주면 그 교양 과목이며, `trackId` 와 함께 주면 빈 목록. 항목의 `liberalCategory`(교양 구분)와 `liberalArea`(선택필수교양 배분이수 영역)로 확인하며 해당 없으면 null |
| `liberalArea` | 선택필수교양 영역(`인문학적 상상력`, `사회과학적 상상력`, `과학기술 상상력`, `예술과 스포츠 상상력`, `융합적 상상력`). 그 밖의 값은 400 |
| `credits` | 학점 |
| `termCode` | `1`, `2` 는 그 학기에 열린 기록이 있는 과목만. 해마다 같은 개설 패턴(`academicYear: null`)이 있으면 패턴을, 없으면 연도별 기록을 본다. 개설 자료가 전혀 없는 과목은 남긴다. `SUMMER`, `WINTER`, `SANGSANG` 은 개설 자료가 없어 거르지 않는다 |
| `limit`, `cursor` | 1~50(기본 20), 앞 응답의 `nextCursor` |

항목: 위 과목 모양 + `recognitions: [{ "trackId", "trackCode", "trackName", "category", "recommendedYear" }]`(`recommendedYear` 는 그 트랙 기준 권장 학년 1~4, 책자에 표시가 없으면 null. 같은 과목도 트랙마다 다를 수 있음), `offeringStatus`(`termCode` 를 줬을 때 그 학기 개설 패턴이나 기록이 있으면 `OFFERED`, 없으면 `NOT_OFFERED`, 자료가 없어 판단할 수 없으면 `UNKNOWN`. `termCode` 가 없으면 null. `OFFERED` 도 앞으로의 개설을 보장하지 않음), `myRecord`.

`totalCount` 는 조건에 맞는 과목 전체 개수. 쪽을 넘겨도 같은 기준으로 센다.

### GET /api/v1/extracurricular-programs, /api/v1/academic-programs, /api/v1/jobs

로드맵 카드 추가와 직무 선택에 쓰는 목록. 건수가 적어 한 번에 반환한다(`nextCursor` 는 항상 null). 데이터가 없으면 `items` 는 빈 배열.

- 비교과: `{ "id", "name", "categoryId", "categoryName", "points", "offeredTerm", "isSample", "sourceNote" }`. `id` 를 카드 추가의 `programId` 로 보낸다. `query`(이름에 포함, 50자 이하)와 `categoryId` 로 거른다. `points`, `offeredTerm`(`1`, `2`, `SUMMER`, `WINTER`, `SANGSANG`)은 정보가 없으면 null.
- 학사제도: `{ "id", "name", "programType", "description", "isSample", "sourceNote" }`. `id` 를 카드 추가의 `academicProgramId` 로 보낸다. `description` 은 null 일 수 있다.
- 직무: `{ "id", "name", "category", "isSample" }`. `id` 를 로드맵 생성·수정과 공개 로드맵 목록의 `jobId` 로 보낸다.

### GET /api/v1/track-comparisons?firstTrackId=&secondTrackId=

조합 비교(S-08). 두 ID 가 같으면 400.

- `first`, `second`: `{ track, catalogYear, byCategory: { MAJOR_BASIC: { courseCount, credits, courses: [{ id, code, name, credits }] }, ... } }`
- `sameDepartment`, `sameCollege`: 같은 학부, 같은 단과대학인지
- `sharedCourses`: 두 트랙 모두에 있는 과목(한 트랙에만 인정, 총학점에 한 번만 셈)
- `trackRequirements`: 로그인한 계정 입학년도 기준 트랙별 졸업 요건 행(`targetKey`: `TOTAL`, `MAJOR_BASIC`, `MAJOR_REQUIRED`, `MAJOR_ELECTIVE`, `requiredValue`). 입학년도에 맞는 기준이 없으면 빈 목록(다른 학번 기준으로 대신하지 않음)
- `firstTrackAllowed`: 1트랙이 계정의 입학 단과대학 트랙인지(상상력인재학부는 항상 true, 학적 정보가 없으면 null)

## 6. 공유, 가져오기

- 열람 가능한 로드맵: 작성자 본인, `PUBLIC`, `ANONYMOUS`, 수락된 친구의 `FRIENDS`. `PRIVATE` 는 친구도 볼 수 없다. 볼 수 없는 로드맵은 없는 로드맵과 같은 404.
- 공유 응답에는 계정 ID, 성적 원장, 카드의 완료 메모·완료 시각·재수강 표시를 넣지 않는다. 작성자 이름·이메일은 `PUBLIC` 에서 작성자가 고른 것만, `ANONYMOUS` 는 둘 다 null.
- 친구 요청과 수락은 아래 EXTRA-03-2를 따른다. 시드의 재학생·신입생은 수락된 친구다.

### PATCH /api/v1/roadmaps/{id}/visibility

```json
{ "visibility": "PUBLIC", "showName": true, "showEmail": false }
```

- `visibility`: `PRIVATE`, `FRIENDS`, `ANONYMOUS`, `PUBLIC`. `showName`, `showEmail` 은 생략 시 false. 관리자가 보내면 403(관리자 로드맵은 추천 지정, 해제로만 공개 범위가 바뀜).
- `PUBLIC` 은 이름, 이메일 중 하나 이상 true, 그 외 범위에서 true 를 보내면 400. 다른 범위로 바꾸면 둘 다 false 로 저장.
- 200 `{ "id": "12", "visibility": "PUBLIC", "showName": true, "showEmail": false }`. 본인 로드맵이 아니면 404.

### GET /api/v1/public/roadmaps

- 조건(모두 생략 가능): `jobId`, `primaryTrackId`, `secondaryTrackId`, `authorType`(`STUDENT`, `ALUMNI`, `ADMIN`), `recommended`(`true` 추천만, `false` 추천 제외), `sort`(`RECENT` 공개 로드맵 생성 역순 기본, `RECOMMENDED` 추천 먼저, 각각 생성 역순, `IMPORTS` 가져오기 수 역순), `limit`(1~50, 기본 20), `cursor`. 모르는 조건은 400.
- `nextCursor` 는 앞 쪽 마지막 행 기준 값이라 다음 쪽 요청에 그대로 보낸다. 쪽을 넘기는 사이 공개 로드맵이 추가, 삭제돼도 겹치거나 빠지지 않는다. 정렬마다 형식이 달라 다른 정렬의 커서를 보내면 400.

```json
{
  "items": [
    {
      "id": "1", "title": "모바일 앱 개발자 취업 로드맵", "visibility": "PUBLIC",
      "primaryTrack": { "id": "1", "code": "MOBILE", "name": "모바일소프트웨어트랙" },
      "secondaryTrack": { "id": "2", "code": "WEB", "name": "웹공학트랙" },
      "job": { "id": "1", "name": "모바일 앱 개발자" },
      "isRecommended": false, "recommendationNote": null,
      "author": { "type": "ALUMNI", "displayName": "가상 졸업생", "email": null },
      "importCount": 0, "updatedAt": "2026-12-14T10:02:19.940Z"
    }
  ],
  "nextCursor": "1",
  "totalCount": 55
}
```

- `totalCount` 는 조건에 맞는 공개 로드맵 전체 개수. 쪽을 넘겨도 같은 기준으로 센다.
- `isRecommended` 는 관리자가 지정한 추천. 공개 로드맵 화면은 `sort=RECOMMENDED` 를 기본으로 보내 추천을 맨 앞에 둔다. `recommendationNote` 는 추천 이유(없으면 null).
- `author.type` 은 작성자 역할(졸업생 여부 표시용), `importCount` 는 성공한 통째·카드 가져오기 건수.

### GET /api/v1/shared/roadmaps/{id}

- 위 목록 한 줄 + `terms`(학기 칸과 카드), `milestones`. 카드 모양은 내 로드맵 상세의 `items` 에서 `resultNote`, `completedAt`, `isRetake` 를 뺀 것.

### POST /api/v1/roadmaps/imports

헤더 `Idempotency-Key: <요청마다 새로 만든 값>`(1~100자 영문, 숫자, 기호. 예: `crypto.randomUUID()`), 본문:

```json
{ "sourceRoadmapId": "1" }
```

- 201, 새로 만든 내 로드맵 상세(`GET /roadmaps/{id}` 와 같은 모양). `visibility: "PRIVATE"`, `isRepresentative: false`, `copiedFromId` 는 원본 ID.
- 학기 칸, 카드, 마일스톤을 한 트랜잭션으로 복사한다. 카드의 인정 트랙 선택은 함께 복사하고, 완료 표시·메모·재수강 표시는 복사하지 않는다. 같은 과목의 처음 수강한 카드가 있는 재수강 카드는 빼고 복사한다. 원본은 바뀌지 않는다.
- 성공 1회마다 원본의 가져오기 수 +1. 응답을 못 받아 **같은 키로 다시 보내면** 처음 만든 로드맵을 그대로 201 로 돌려주고 수를 올리지 않는다.
- 400: 키 없음·형식 오류, 내 로드맵. 404: 없거나 볼 수 없는 로드맵, 같은 키로 만든 복사본을 이미 삭제한 경우. 409 `STATE_CONFLICT`: 같은 키를 다른 원본에 사용.
### POST /api/v1/roadmaps/{id}/items/import

`{id}` 는 카드를 넣을 내 로드맵. 헤더 `Idempotency-Key` 는 통째 가져오기와 같은 규칙, 본문:

```json
{ "sourceItemId": "301", "termId": "52" }
```

- `sourceItemId`: 공유 상세(`GET /shared/roadmaps/{id}`)의 카드 `id`. `termId`: 내 로드맵의 학기 칸.
- 201, 새 카드(카드 추가 `POST /roadmaps/{id}/items` 응답과 같은 모양). 학기 칸 맨 뒤에 붙고, 완료 표시·메모는 복사하지 않는다. 재수강 표시는 원본 대신 내 성적 기록으로 정한다(마지막 성적이 C+ 이하인 과목이면 `isRetake: true`). 원본의 `recognizedTrackId` 는 내 로드맵 조합에 그 트랙이 있을 때만 복사하고 없으면 `null`.
- 교과 카드는 카드 추가와 같은 배치 검사(plan-check)를 거친다. 422 `COURSE_NOT_OFFERED`(그 학기에 안 열림), `RETAKE_NOT_ALLOWED`(B0 이상 이수, 수강 중), 409 `ALREADY_EXISTS`(같은 과목이 이미 로드맵에 있음). 막히면 기록이 남지 않는다.
- 성공 1회마다 원본 로드맵의 가져오기 수 +1. 같은 키로 다시 보내면 처음 만든 카드를 201 로 돌려주고 수를 올리지 않는다.
- 400: 키 없음·형식 오류, 내 로드맵의 카드, 내 로드맵이 아닌 학기 칸. 404: 내 로드맵이 아닌 `{id}`, 없거나 볼 수 없는 카드, 같은 키로 만든 카드를 이미 삭제한 경우. 409 `STATE_CONFLICT`: 같은 키를 다른 카드, 학기 칸, 통째 가져오기에 사용.

## 7. 진행률과 졸업 시뮬레이션

학교 공식 판정이 아니다(`notice: "학교 공식 판정 아님"`). **실제**(확정 성적으로 취득)와 **계획**(실제 + 수강 중 + 로드맵 교과 카드)을 나눠 계산한다. 로드맵마다 1·2트랙 조합이 달라 결과가 다르다. 근거: 학업이수가이드 2026-2 11쪽(재수강), 14쪽(130학점, 800pt), 15쪽(교양), 25쪽(트랙별 전기 3·전필 15·전선 21), 35~36쪽(비교과), 38쪽(트랙 변경).

계산 규칙:
- 같은 과목 기록이 여러 줄(재수강)이면 학점은 한 번, 성적은 가장 최근 확정 성적, 이수구분·인정 트랙은 처음 기록을 따른다. F 는 0학점. 성적이 없는 기록은 수강 중으로 보고 계획에만 넣는다.
- 로드맵에 넣은 교양 과목은 과목의 교양 구분(`liberalCategory`)대로 교양필수, 선택필수교양(영역 수 포함), 일반교양 계획에 더한다.
- 공식 기록의 인정 트랙이 로드맵 조합에 없으면 그 전공 학점은 일반선택으로 바뀐다(`convertedToGeneralElective`).
- 로드맵 교과 카드는 아직 취득·수강하지 않은 과목만 계획 학점에 더한다. 두 트랙 모두 인정되는 과목은 학생이 고른 인정 트랙(`recognizedTrackId`)에만 더한다(`plannedAssignments[].assumed: false`). 고르지 않았으면 같은 구분에서 더 모자란 트랙(동률이면 1트랙)에 배정한 것으로 가정한다(`assumed: true`). 선택 근거: 학업이수가이드 2026-2 40쪽(선택 트랙 간 상호 전공과목 변경신청). 두 트랙 모두에 없는 과목은 일반선택.
- 세부 부족(트랙 전필 등)을 더해 총 부족 학점을 만들지 않는다. 자유선택 21, 교양 자율선택 3 은 130·31 을 채우고 남는 몫이라 별도 요건으로 판정하지 않는다.
- 비교과: 학기당 200pt 인정, 넘친 몫은 200pt 한도로 다음 학기까지만 이월, 8학기차 400pt.
- 계정 입학년도에 맞는 졸업 요건이 없으면 다른 학번 기준으로 대신 계산하지 않는다. `basis: null`, `requiredCredits: null`, 요건 목록은 빈 배열, `eligibleActual`·`eligibleWithPlan` 은 null, 비교과 `required`·`pointGuide`(원장의 `recognized.required`·`guide` 포함)도 null, `notice` 에 "입학년도에 맞는 졸업 요건이 없어 판정하지 않음(확인 필요)"를 덧붙인다(트랙 비교 API 와 같은 방식).

### GET /api/v1/roadmaps/{id}/progress

```json
{
  "roadmapId": "12", "tracks": [{ "id": "1", "name": "모바일소프트웨어트랙" }, { "id": "2", "name": "웹공학트랙" }],
  "earnedCredits": 23, "inProgressCredits": 0, "plannedCredits": 3, "requiredCredits": 130,
  "creditsByCategory": [
    { "key": "TOTAL_CREDITS", "label": "졸업 학점", "required": 130, "actual": 23, "withPlan": 26 },
    { "key": "TRACK_MAJOR_ELECTIVE:1", "label": "모바일소프트웨어트랙 전공선택", "required": 21, "actual": 3, "withPlan": 6, "trackId": "1" }
  ],
  "generalElective": { "actual": 0, "withPlan": 0, "reference": 21 },
  "extracurricular": { "required": 800, "recognized": 700, "raw": 700, "byCategory": [{ "category": "상담 및 검사", "rawPoints": 260 }],
                       "terms": [{ "ordinal": 2, "raw": 250, "recognized": 200 }] },
  "pointGuide": { "remainingPoints": 100, "remainingTerms": 3, "maxAchievable": 800, "achievable": true },
  "roadmapCompletion": { "totalItems": 2, "completedItems": 0, "rate": 0 },
  "basis": { "admissionYear": 2024, "curriculumType": "융합전공Ⅰ", "admissionYearFrom": 2024, "admissionYearTo": null, "isSample": false, "sourceNote": "..." },
  "notice": "학교 공식 판정 아님"
}
```

- `creditsByCategory[].key`: `TOTAL_CREDITS`, `MAJOR_CREDITS`, `TRACK_TOTAL:{trackId}`, `TRACK_MAJOR_BASIC|MAJOR_REQUIRED|MAJOR_ELECTIVE:{trackId}`, `LIBERAL_CREDITS`, `LIBERAL_REQUIRED`, `LIBERAL_DISTRIBUTION`, `LIBERAL_AREAS`(영역 수).
- `creditsByCategory[].exemption`: 전공기초 예외 안내 문장. 두 트랙의 전공기초가 같은 과목이면(모바일소프트웨어+빅데이터, 웹공학+디지털콘텐츠·가상현실) 한 트랙의 `TRACK_MAJOR_BASIC` 행에만 붙고 그 행의 `required` 는 0. 예외가 아니면 이 칸이 없다. 트랙 합계 39, 전공필수 15, 전공 78 기준은 그대로다. 근거: 컴퓨터공학부 공지 「학점 및 졸업 관련 문의 답변 모음」(2026.08.05) 2번.
- `plannedCredits` = 계획 합계 − 실제 − 수강 중. `roadmapCompletion` 은 완료 체크했거나 공식 기록에서 취득이 확인된 교과 카드 수.
- `pointGuide`: 지금 학기부터 8학기까지 더 받을 수 있는 최대 포인트로 800pt 달성 가능 여부. 졸업생은 null.

### GET /api/v1/roadmaps/{id}/graduation-simulation

- `eligibleActual`, `eligibleWithPlan`: 실제만, 계획 포함 졸업 요건 충족 여부
- `requirements[]`: `{ key, label, required, actual, withPlan, metActual, metWithPlan, trackId?, exemption? }` (비교과 `EXTRACURRICULAR_POINTS` 포함, `exemption` 은 진행률과 같음)
- `missingCredits[]`: 계획까지 넣어도 모자란 요건 `{ key, label, shortBy }`
- `missingCourses[]`: 전필이 모자란 트랙의 아직 넣지 않은 전공필수 과목 `{ trackId, trackName, courseId, code, name, credits, recommendedYear, isIppOnly }`. `recommendedYear` 는 그 트랙 기준 권장 학년(1~4, 없으면 null). `isIppOnly: true` 는 IPP 일학습병행 참여 학생 지정과목(과목명 끝 "(IPP)", 가이드 48쪽)이라 화면에서 "IPP 참여 학생용"으로 따로 표시한다. 학점 판정에는 영향 없음
- `convertedToGeneralElective[]`, `plannedAssignments[]`, `basis`, `notice`
- 남의 로드맵은 404.

### POST /api/v1/roadmaps/{id}/recognition-simulation

이수한 전공과목의 인정 트랙을 옮겼다고 가정해 지금과 바꾼 뒤를 비교한다. 성적 원장, 로드맵, 기존 졸업 판정은 바꾸지 않는다. 근거: 학업이수가이드 2026-2 40쪽(선택 트랙 간 상호 전공과목 변경신청).

```json
{ "moves": [{ "courseId": "31", "trackId": "2" }] }
```

`moves` 를 비우거나 생략하면 옮길 수 있는 과목과 지금 판정만 돌려준다(최대 100개, 같은 과목은 한 번).

```json
{
  "roadmapId": "12", "tracks": [{ "id": "2", "name": "웹공학트랙" }, { "id": "1", "name": "모바일소프트웨어트랙" }],
  "courses": [{ "courseId": "31", "code": "V021004", "name": "안드로이드프로그래밍", "credits": 3, "status": "EARNED",
                "from": { "trackId": "1", "category": "MAJOR_REQUIRED" }, "to": { "trackId": "2", "category": "MAJOR_ELECTIVE" } }],
  "before": { "eligibleActual": false, "eligibleWithPlan": true }, "after": { "eligibleActual": false, "eligibleWithPlan": false },
  "changes": [{ "key": "TRACK_MAJOR_REQUIRED:1", "label": "모바일소프트웨어트랙 전공필수", "required": 15, "trackId": "1",
                "before": { "actual": 6, "withPlan": 15 }, "after": { "actual": 3, "withPlan": 12 } }],
  "reassigned": [{ "itemId": "301", "code": "V020017", "name": "네트워크프로그래밍", "credits": 3, "fromTrackId": "2", "toTrackId": "1" }],
  "basis": { "admissionYear": 2024 }, "notice": "학교 공식 판정 아님. 실제 인정 트랙은 바뀌지 않음"
}
```

- `courses[]`: 취득했거나 수강 중(`status: "IN_PROGRESS"`)인 전공 중 로드맵의 두 트랙이 모두 인정하는 과목. `from` 은 성적표의 인정 트랙과 이수구분, `to` 는 옮길 트랙과 그 트랙 기준 이수구분. 옮긴 뒤 이수구분이 옮긴 트랙 기준이라는 것은 계산상 가정이며 최종 구분은 학교에서 확인한다.
- 졸업생이거나 로드맵 조합이 학적의 실제 1·2트랙과 다르면 `courses` 는 빈 배열(학교 신청이 실제 두 트랙 사이에서만 됨).
- `changes[]`: 값이 달라지는 요건만. 수강 중 과목은 `withPlan` 만 바뀐다. 총 취득학점은 달라지지 않는다. 전공기초가 같은 조합에서 그 과목을 옮기면 예외를 받는 트랙만 바뀌므로 전공기초 행은 넣지 않는다.
- `reassigned[]`: 직접 옮기지 않았지만 자동 배정이 달라진 계획 과목. 인정 트랙을 고르지 않은 카드는 부족한 트랙에 자동 배정하므로 과목을 옮기면 함께 바뀔 수 있고, 화면은 이를 눈에 띄게 알린다.
- 400: `courses` 에 없는 과목이나 `to` 가 아닌 트랙, 같은 과목 중복, 형식 오류. 404: 내 로드맵이 아님.

### POST /api/v1/me/track-change-simulation

트랙 변경 시뮬레이션(EXPL-04). 지금 실제 1·2트랙(`/me` 의 `actualPrimaryTrack`, `actualSecondaryTrack`)을 바꾸면 무엇이 달라지는지 계산한다. 원장, 실제 트랙, 로드맵은 바꾸지 않고 결과도 저장하지 않는다. 근거: 학업이수가이드 38쪽(3~7학기 변경, 기존 전공학점은 일반선택으로 전환).

요청: `{ "newPrimaryTrackId": "1", "newSecondaryTrackId": "3", "roadmapId": "12" }` (`roadmapId` 생략 가능)

- `roadmapId` 를 주면 그 로드맵의 교과 카드를 계획으로 함께 넣어 계산한다(카드는 바꿀 조합 기준으로 인정). 생략하면 확정 성적과 수강 중 과목만.
- 바꿀 조합에 없는 트랙으로 인정된 전공 학점은 모두 일반선택으로 바뀐다. 그 과목이 새 트랙에서도 인정되는 과목이어도 다시 배정하지 않는다(학교 재인정 규칙 확인 전, 보수적으로 계산). 예전 변경으로 이미 일반선택이 된 과목은 이번 전환량에서 뺀다.
- 총 취득학점은 변하지 않는다. 전공 학점과 일반선택 학점만 옮겨진다.

```json
{
  "currentTermOrdinal": 6, "remainingTerms": 2,
  "currentTracks": [{ "trackId": "1", "name": "모바일소프트웨어트랙" }, { "trackId": "2", "name": "웹공학트랙" }],
  "newTracks": [{ "trackId": "1", "name": "모바일소프트웨어트랙" }, { "trackId": "3", "name": "빅데이터트랙" }],
  "roadmapId": null,
  "convertedToGeneralElective": [{ "code": "V020004", "name": "...", "credits": 3, "fromTrackId": "2" }],
  "convertedCredits": 9,
  "totalCredits": { "actual": 23, "withPlan": 23 },
  "majorCredits": { "required": 78, "before": { "actual": 18, "withPlan": 18 }, "after": { "actual": 9, "withPlan": 9 } },
  "generalElective": { "reference": 21, "before": { "actual": 0, "withPlan": 0 }, "after": { "actual": 9, "withPlan": 9 } },
  "newTrackStatus": [
    { "trackId": "3", "name": "빅데이터트랙", "isNew": true, "required": 39, "actual": 0, "withPlan": 0, "shortBy": 39,
      "byCategory": [{ "category": "MAJOR_BASIC", "label": "전공기초", "required": 3, "actual": 0, "withPlan": 0, "shortBy": 3 }] }
  ],
  "eligibleWithPlan": { "before": false, "after": false },
  "missingCredits": [{ "key": "TRACK_TOTAL:3", "label": "빅데이터트랙 합계", "shortBy": 39 }],
  "missingCourses": [{ "trackId": "3", "trackName": "빅데이터트랙", "courseId": "40", "code": "...", "name": "...", "credits": 3, "recommendedYear": 2, "isIppOnly": false }],
  "basis": { "admissionYear": 2024, "curriculumType": "융합전공Ⅰ", "...": "..." },
  "notice": "학교 공식 판정 아님. 실제 트랙과 이수 기록은 바뀌지 않음"
}
```

- `newTrackStatus[]`: 바꿀 조합의 두 트랙(1트랙, 2트랙 순서). `isNew` 는 지금 조합에 없던 트랙. `shortBy` 는 계획까지 넣고도 모자란 학점(0 이상). `byCategory[].exemption` 은 진행률의 전공기초 예외와 같음.
- `missingCredits`, `missingCourses`: 바꾼 조합 기준 졸업 시뮬레이션과 같은 모양.
- `remainingTerms`: 8학기까지 남은 정규학기 수(지금 학기 제외).
- 입학년도에 맞는 졸업 요건이 없으면 `basis: null`, 요건 값(`required`, `shortBy`)은 null, `eligibleWithPlan` 은 null, `notice` 에 확인 필요 안내.
- 400: 형식 오류, 1·2트랙이 같음. 404: 없는 트랙, 내 로드맵이 아닌 `roadmapId`. 422 `TRACK_CHANGE_NOT_ALLOWED`: 3~7학기 재학생이 아님(신입생 2학기 이하, 8학기, 졸업생, 학적 정보 없음, `details.currentTermOrdinal`). 422 `NO_CURRENT_TRACKS`: 학적에 지금 1·2트랙이 없음. 422 `SAME_TRACKS`: 지금과 같은 조합(1·2트랙 순서만 바꾼 경우 포함).

### GET /api/v1/me/academic-records, /api/v1/me/extracurricular-records

조회 전용. 학생이 고치는 API 는 없다.

- 교과: `items[]`(기록 그대로, 재수강 이력 포함: `course`, `takenYear`, `termCode`, `gradeLetter`(수강 중이면 null), `earnedCredits`, `recordCategory`, `recognizedTrack`, `isSample`)와 `courses[]`(과목별 현재 상태: `status` 가 `EARNED`, `IN_PROGRESS`, `RETAKING`, `FAILED`, `earnedCredits`, `retakeCount`)
- 비교과: `items[]`(학기별 기록)와 `recognized`(`required`, `recognized`, `raw`, `byCategory`, `terms`, `guide`)

### GET /api/v1/me/retake-options, POST /api/v1/me/retake-simulation

재수강 시뮬레이션(RESULT-03). 로드맵과 상관없이 학생마다 하나. 예상 성적으로 다시 계산만 하고 원장은 바꾸지 않는다. 근거: 학업이수가이드 11쪽(재수강).

계산 규칙:
- 대상: 과목별 최종 확정 성적이 C+ 이하(C+, C0, D+, D0, F)이고 지금 재수강 중이 아닌 과목. 이미 재수강했다면 마지막 성적으로 판단한다.
- 재수강 성적은 A0 까지. 재수강한 최종 성적(F 포함)만 인정한다. 그래서 취득학점은 늘지 않고, F 과목을 통과하면 늘고, 통과했던 과목을 재수강해 F 를 받으면 준다.
- 평점평균: 4.5 만점(A+ 4.5, A0 4.0, B+ 3.5, B0 3.0, C+ 2.5, C0 2.0, D+ 1.5, D0 1.0, F 0, 가이드에 표가 없어 종합정보시스템 성적표의 평점총계·평균평점으로 대조 확인). 11학번 이후는 `총 평점 계 / 총 신청 학점`(F 포함), 10학번 이전은 `/ 총 취득 학점`. P/NP 는 평점에서 뺀다. 과목마다 최종 성적 한 번만 센다.
- 한도: 재학 중 12학점(F 과목 재수강, 계절학기 재수강은 제외), 정규학기 한 학기 3학점(4학년은 학기 제한 없음). 넘어도 막지 않고 `warnings` 로 알린다.

`GET /me/retake-options`:

```json
{
  "current": { "gpa": 3.61, "gradePoints": 86.7, "gpaCredits": 24, "earnedCredits": 24 },
  "retakeLimit": { "total": 12, "perTerm": 3, "used": 0, "remaining": 12 },
  "maxGrade": "A0",
  "gradeOptions": ["A0", "B+", "B0", "C+", "C0", "D+", "D0", "F"],
  "items": [{ "courseId": "5", "code": "V020010", "name": "알고리즘", "credits": 3, "gradeLetter": "C+", "takenYear": 2025, "termCode": "2",
              "recordCategory": "MAJOR_ELECTIVE", "recognizedTrackId": "1", "retakeCount": 0, "countsTowardLimit": true }],
  "notice": "학교 공식 판정 아님. 예상 성적으로 계산했으며 이수 원장은 바뀌지 않음"
}
```

- `current.gpa`: 소수 둘째 자리 반올림, 성적이 하나도 없으면 null. `gpaCredits`: 평점 분모 학점.
- `retakeLimit.used`: 이미 쓴 재수강 학점(수강 중인 재수강 포함). 4학년은 `perTerm: null`.
- `countsTowardLimit: false` 는 F 과목(12학점 한도 밖).

`POST /me/retake-simulation` 요청: `{ "retakes": [{ "courseId": "5", "expectedGrade": "A0" }] }` (여러 과목을 한 번에 계산할 수 있게 API 계약의 과목 1개 대신 배열)

```json
{
  "before": { "gpa": 3.61, "gradePoints": 86.7, "gpaCredits": 24, "earnedCredits": 24 },
  "after":  { "gpa": 3.68, "gradePoints": 88.2, "gpaCredits": 24, "earnedCredits": 24 },
  "gpaChange": 0.07,
  "items": [{ "courseId": "5", "code": "V020010", "gradeLetter": "C+", "expectedGrade": "A0", "earnedCreditsChange": 0, "...": "재수강 대상 항목과 같음" }],
  "retakeLimit": { "total": 12, "used": 0, "selected": 3, "remainingAfter": 9 },
  "warnings": [],
  "notice": "학교 공식 판정 아님. 예상 성적으로 계산했으며 이수 원장은 바뀌지 않음"
}
```

- `warnings[].code`: `RETAKE_LIMIT_EXCEEDED`(재학 중 12학점 초과, `details: { used, selected, limit }`), `RETAKE_TERM_LIMIT`(고른 과목이 한 학기 3학점 초과, 4학년 제외, `details: { selected, perTerm }`).
- 400: 빈 목록, 같은 과목 두 번, A+ 등 고를 수 없는 성적, 형식 오류. 422 `RETAKE_NOT_ALLOWED`: C+ 이하가 아니거나 재수강 중인 과목(`details.courseIds`).

### GET /api/v1/me/similar-courses

유사 이수 학생 과목 추천(RECO-02). 들은 과목이 얼마나 겹치는지(자카드 유사도 = 겹치는 과목 ÷ 둘 중 한 명이라도 들은 과목)로 같은 학부 재학생·졸업생 중 가장 비슷한 10명을 고르고, 그 학생들이 들었지만 본인은 기록이 없고 대표 로드맵에도 담지 않은 과목을 수강 인원 순으로 5개까지 반환. 관리자·비활성 계정·본인은 비교 대상에서 제외.

```json
{
  "reason": null,
  "peerCount": 10,
  "minPeers": 5,
  "minMyCourses": 5,
  "myCourseCount": 29,
  "plannedExcluded": 12,
  "isSample": true,
  "notice": "이수 과목이 비슷한 학생들의 기록으로 계산한 참고용 추천입니다. 수강 전 개설 여부와 선수과목을 확인하세요.",
  "items": [
    {
      "course": { "id": "57", "code": "V021008", "name": "모바일 캡스톤디자인", "credits": 3 },
      "count": 5,
      "ratio": 0.5,
      "recognitions": [{ "track": { "id": "1", "name": "모바일소프트웨어트랙" }, "category": "MAJOR_REQUIRED", "recommendedYear": 4 }]
    }
  ]
}
```

- 개인정보: 비슷한 학생의 번호, 이름, 성적은 반환하지 않고 인원만. 1명만 들은 과목은 제외(`count >= 2`).
- 교양필수(`liberalCategory = LIBERAL_REQUIRED`)는 학번별로 정해진 과목이라 추천하지 않음.
- `reason`: `null`(정상), `FEW_COURSES`(본인 이수 과목 5개 미만, 계산 안 함), `FEW_PEERS`(겹치는 과목이 있는 학생 5명 미만, 결과 숨김). 이때 `items` 는 빈 배열.
- `recognitions`: 본인 실제 1·2트랙의 가장 최근 교육과정 인정 규칙. 트랙 인정 과목이 아니면 빈 배열.
- `plannedExcluded`: 2명 이상이 들었지만 본인 대표 로드맵에 이미 담겨 있어 뺀 과목 수. 대표 로드맵이 없으면 0. 비슷한 학생을 고를 때는 계획을 쓰지 않음(실제 이수 기록만 비교).
- `isSample`: 추천에 쓴 비슷한 학생의 기록이 모두 시연용 가상 데이터이면 true. 비슷한 학생이 없으면 false.
- 수강 순서 같은 학기·성적은 반영하지 않음. 재수강으로 여러 번 들은 과목은 한 번으로 셈.

## 8. 홀랜드(RIASEC) 기반 1·2트랙 추천

공식 진단이 아니다. 노션 "트랙 매핑표 v4"(`ruleVersion: "riasec-map-v4"`) 규칙으로 같은 입력이면 항상 같은 결과를 낸다. 결과는 저장하지 않는다. 규칙 코드는 `server/src/holland.js`, 표 13개 사례는 `server/test/holland-rules.test.js`.

계산 규칙:
- 유형 점수: 유형별 2문항(1~5점) 합, 2~10점. 상위 2유형은 점수 순. 동점이면 고른 관심 키워드의 동점 처리 유형이 앞, 그래도 같으면 R→I→A→S→E→C 순서.
- 트랙 점수: `2 × 1순위 유형 가중치 + 2순위 유형 가중치 + (관심 키워드 가산 트랙이면 2)`. 가중치는 트랙마다 0~3.
- 1트랙은 입학한 단과대학의 트랙에서만 고른다. 상상력인재학부, 학적 정보가 없는 계정은 전체 트랙(`firstTrackScope.allColleges: true`). 2트랙은 1트랙과 다른 트랙이면 단과대학 제한 없음.
- 두 트랙 중 하나는 1순위 유형 가중치가 2 이상이어야 한다. 조건을 지키는 조합 중 점수 합이 가장 큰 조합, 같으면 1트랙 점수가 높은 쪽, 그래도 같으면 매핑표 순서.
- 키워드를 골랐는데 그 가산 트랙이 조합에 하나도 없으면, 가산 트랙 중 점수가 가장 높은 1개를 `alternative`(관심 분야 기준 대안)로 따로 보여 준다.
- 1트랙 후보가 시연 범위(트랙 10개)에 없으면 `recommendation: null`, `unavailableReason` 에 이유.

### GET /api/v1/holland/questions

```json
{
  "ruleVersion": "riasec-map-v4",
  "scale": { "min": 1, "max": 5, "hint": "..." },
  "types": [{ "code": "R", "label": "현실형" }],
  "questions": [{ "id": "R1", "type": "R", "text": "..." }],
  "keywords": [{ "code": "APP_SW", "label": "앱·소프트웨어" }],
  "maxKeywords": 2,
  "externalTest": { "label": "고용24 직업선호도검사", "url": "https://www.work24.go.kr", "guide": "..." },
  "notice": "..."
}
```

- 문항 12개(`R1`~`C2`, 유형별 2개), 키워드 8개: `APP_SW`, `DATA_AI`, `HARDWARE`, `GAME_VR`, `DESIGN_UX`, `BUSINESS`, `FINANCE`, `PUBLIC`.
- `externalTest`: 고용24 직업선호도검사를 이미 했다면 결과의 상위 2유형을 직접 선택 방식으로 넣으면 된다는 안내용.

### POST /api/v1/explore/recommendations

```json
{ "inputMethod": "QUESTIONNAIRE", "answers": { "R1": 4, "R2": 3, "I1": 5, "I2": 4, "A1": 3, "A2": 2, "S1": 2, "S2": 2, "E1": 3, "E2": 2, "C1": 3, "C2": 3 }, "keywords": ["APP_SW"] }
```
```json
{ "inputMethod": "DIRECT", "selectedTypes": ["A", "I"], "keywords": ["DESIGN_UX"] }
```

- `QUESTIONNAIRE`: 12문항 모두 1~5 정수. `DIRECT`: 서로 다른 유형 2개, 순서가 1·2순위. `keywords`: 0~2개, 중복 없음, 생략하면 [].
- 200:

```json
{
  "ruleVersion": "riasec-map-v4", "inputMethod": "QUESTIONNAIRE",
  "typeScores": { "R": 7, "I": 9, "A": 5, "S": 4, "E": 5, "C": 6 },
  "topTypes": [{ "rank": 1, "code": "I", "label": "탐구형", "score": 9 }, { "rank": 2, "code": "R", "label": "현실형", "score": 7 }],
  "keywords": [{ "code": "APP_SW", "label": "앱·소프트웨어" }],
  "firstTrackScope": { "allColleges": false, "collegeName": "IT공과대학" },
  "recommendation": {
    "primaryTrack": { "id": "1", "code": "MOBILE", "name": "모바일소프트웨어트랙", "department": { "id": "1", "name": "컴퓨터공학부", "collegeName": "IT공과대학" },
                      "score": 10, "reason": "...", "keywordBonus": true, "isSample": false },
    "secondaryTrack": { "id": "2", "code": "WEB", "name": "웹공학트랙", "...": "..." },
    "sameDepartment": true, "sameCollege": true
  },
  "unavailableReason": null,
  "alternative": null,
  "externalTest": { "...": "..." },
  "notice": "..."
}
```

- `DIRECT` 이면 `typeScores: null`, `topTypes[].score: null`.
- `alternative`: `{ "label": "관심 분야 기준 대안", "track": { 트랙 모양 } }` 또는 null.
- 추천 트랙으로 로드맵을 만들려면 `primaryTrack.id`, `secondaryTrack.id` 를 `POST /roadmaps` 의 `primaryTrackId`, `secondaryTrackId` 로 넘긴다.
- 400: 형식 오류(빠진 문항, 1~5 밖, 같은 유형 2번, 키워드 3개 이상, 없는 키워드). 401: 로그인 필요.

## 8-1. 인기 희망 직무, 선배 마일스톤 추천

**활성 계정(`status = 'ACTIVE'`)인** 학생·졸업생의 **대표 로드맵 중 희망 직무가 있고 누구나 볼 수 있는 것(전체 공개 `PUBLIC`, 익명 공개 `ANONYMOUS`)**만 집계한다. 친구 공개(`FRIENDS`)와 비공개(`PRIVATE`)는 보는 사람과 친구인지와 상관없이 집계하지 않는다(친구에게만 보이는 목표 문구가 모든 학생의 추천에 나오지 않게). 개인을 알아볼 수 없게 이름·로그인 ID·로드맵 ID는 보내지 않고, 표본이 기준보다 적으면 표본 수(`sampleSize`, `alumniCount`)도 빼고 `minSample`, `isHidden: true`, 빈 `items` 만 보낸다. 가상 데이터가 섞이면 `isSample: true`.

### GET /api/v1/explore/popular-jobs

- 쿼리: `trackId`(선택), `otherTrackId`(선택, `trackId` 와 함께, 서로 달라야 함)
  - 없음: 전체 / `trackId` 만: 그 트랙을 1·2트랙 어느 쪽으로든 고른 로드맵 / 둘 다: 순서와 관계없이 그 조합
- 표본 5개 미만이면 `{ "minSample": 5, "isHidden": true, "items": [], "isSample": …, "notice": "…" }` (표본 수 없음). 조합 비교 화면은 이때 두 트랙 각각의 인기 직무를 대신 보여 준다
- 응답 200: `{ "sampleSize": 28, "minSample": 5, "isHidden": false, "items": [{ "job": { "id": "3", "name": "웹 백엔드 개발자", "category": "IT" }, "count": 7, "ratio": 25 }], "isSample": true, "notice": "…" }`
- `ratio` 는 `count / sampleSize` 의 정수 %. 많은 순, 같으면 이름순 상위 3개
- 오류: 400(ID 형식, `otherTrackId` 만 보냄, 같은 트랙), 401

### GET /api/v1/explore/milestone-suggestions

- 쿼리: `jobId`(필수)
- 같은 희망 직무 **졸업생** 대표 로드맵의 마일스톤을 종류·제목으로 묶어 많은 순 상위 5개
  - `count` 는 그 목표를 넣은 졸업생 수(로드맵 기준 한 번만, 1년 차와 2년 차에 같은 목표를 넣어도 1명)
  - 연차는 졸업생마다 한 번씩 세어 가장 많이 넣은 연차(같으면 빠른 연차)
  - **2명 이상이 넣은 목표만** 보낸다(한 명이 직접 쓴 문구가 그대로 드러나지 않게)
- 공개한 졸업생 3명 미만이면 `{ "job": …, "minSample": 3, "isHidden": true, "items": [], … }` (졸업생 수 없음)
- 응답 200: `{ "job": { "id": "3", "name": "웹 백엔드 개발자" }, "alumniCount": 5, "minSample": 3, "isHidden": false, "items": [{ "kind": "CERTIFICATE", "title": "정보처리기사", "yearAfterGraduation": 1, "count": 4, "ratio": 80 }], "isSample": true, "notice": "…" }`
- 추천을 로드맵에 넣을 때는 기존 `POST /api/v1/roadmaps/:roadmapId/milestones` 를 그대로 쓴다
- 오류: 400(ID 형식, 없음), 401, 404(없는 직무)

## 9. 학사일정과 관리자 권한

- `/api/v1/admin/...` 은 모두 로그인 후 토큰 계정의 DB 역할이 `ADMIN` 인지 서버가 확인한다. 토큰 없음 401, 학생·졸업생 계정 403 `FORBIDDEN`.
- 일정 모양:

```json
{
  "id": "2", "title": "2027-1학기 수강신청", "category": "REGISTRATION",
  "startDate": "2027-02-16", "endDate": "2027-02-18",
  "targetGrade": null, "targetSemesterFrom": null, "targetSemesterTo": null, "targetYear": 2027, "targetTermCode": "1",
  "description": "4학년, 3학년, 2학년 순서. 학년별 날짜는 학사공지 확인",
  "sourceNote": "2026학년도 2학기 학업이수가이드 1~2쪽. 학교 사정에 따라 변동 가능", "isSample": false
}
```

- `category`: `REGISTRATION`(수강신청), `TRACK_SELECTION`(트랙 선택), `EXTRACURRICULAR`(비교과), `OTHER`(기타 학사).
- 날짜는 `YYYY-MM-DD`. `targetGrade` 와 대상 재학 학기가 모두 null 이면 전 학년 대상.
- `targetSemesterFrom`, `targetSemesterTo`(1~8): 대상 재학 학기 범위. 1학년 1학기가 1, 4학년 2학기가 8. 예: 트랙변경 신청은 3~7학기(학업이수가이드 38쪽). 둘 다 있거나 둘 다 null 이고 `targetGrade` 와 함께 쓰지 않는다.
- `targetYear`, `targetTermCode`: 일정이 속한 학기(학년도와 학기 구분). 로드맵 학기 칸에 놓을 때 쓴다(1학기 수강신청은 2월이라 날짜만으로는 칸을 정할 수 없음). 둘 다 있거나 둘 다 null.
- 시드의 일정 9개는 2026-2 학업이수가이드 1~2쪽 달력과 졸업사정 학사공지(2026-12-11)의 공식 날짜(`isSample: false`). 학교 사정에 따라 바뀔 수 있어 `sourceNote` 에 출처를 둔다.
- 화면: 홈은 오늘 이후 끝나는 일정 중 전 학년과 본인 학년 대상 3개를 보여 준다. 대상 재학 학기가 본인 학년에 걸치지 않으면 숨기고, 학년은 걸치지만 현재 학기가 범위 밖이면(4학년 2학기의 트랙변경 신청) "3~7학기 재학생 대상" 을 함께 보여 준다. 로드맵 학기 칸은 `입학년도 + 학년 - 1` 을 학년도로 보고 `targetYear`, `targetTermCode` 가 같은 일정을 보여 준다(휴학 기간은 반영하지 않음). 대상 재학 학기는 칸이 아니라 일정 날짜의 재학 학기로 비교한다(2학년 1학기 칸의 1월 신청은 1학년 2학기 재학 중).

### GET /api/v1/academic-events

- `from`, `to`(날짜): 기간과 하루라도 겹치는 일정. `grade`(1~6): 그 학년 대상과 전 학년 대상 일정만(대상 재학 학기가 그 학년에 걸치면 포함). 모두 생략하면 전체.
- 200: `{ "items": [일정, ...] }`, 시작일 순.
- 400: 날짜 형식 오류, `from` 이 `to` 보다 뒤.

### POST /api/v1/admin/academic-events

- 필수: `title`, `category`, `startDate`, `endDate`. 나머지는 생략하면 null(`isSample` 은 false).
- 201: 만든 일정.
- 400: 종료일이 시작일보다 앞섬, 대상 학기 연도와 구분 중 하나만 보냄, 대상 재학 학기의 시작과 끝 중 하나만 보내거나 순서가 뒤바뀜, 대상 학년과 대상 재학 학기를 함께 보냄, 없는 날짜(2월 30일 등).

### PATCH /api/v1/admin/academic-events/{id}

- 바꿀 칸만 보낸다. 기존 값과 합친 뒤 등록과 같은 규칙으로 검사한다.
- 200: 수정한 일정. 404: 없는 일정.

### DELETE /api/v1/admin/academic-events/{id}

- 204: 삭제(되돌릴 수 없음). 404: 없는 일정.
- API 계약의 삭제 경로는 없으며, 잘못 등록한 일정을 고칠 방법으로 추가했다.

### POST /api/v1/admin/academic-events/imports?dryRun=

- CSV 파일 내용을 `Content-Type: text/csv` 본문으로 보낸다(1MB, 500건까지). UTF-8 과 한글 Excel 의 기본 저장 형식(CP949)을 읽는다.
- 첫 줄은 칸 이름. 필수: `제목`, `분류`, `시작일`, `종료일`. 선택: `대상 학년`, `대상 재학 학기`(`3~7` 또는 `8`), `대상 연도`, `대상 학기`, `설명`, `출처`, `시연용`(`O` 면 `isSample`). 분류와 학기는 화면의 한국어 이름으로 적는다. 예시 파일: `client/public/academic-events-template.csv`.
- 모든 줄을 단건 등록과 같은 규칙으로 검사한다. 제목, 기간, 대상(학년, 재학 학기, 연도, 학기)이 모두 같은 일정은 이미 있는 것으로 보고 건너뛴다.
- `dryRun=true`: 저장하지 않고 검사 결과만 보낸다. 화면은 이 결과를 보여 준 뒤 확인을 받고 같은 내용을 `dryRun` 없이 다시 보낸다. 200:

```json
{
  "newCount": 1, "duplicateCount": 0, "errorCount": 1,
  "rows": [
    { "row": 2, "status": "NEW", "title": "2027-2학기 수강신청", "event": { "title": "2027-2학기 수강신청", "category": "REGISTRATION" }, "errors": [] },
    { "row": 3, "status": "ERROR", "title": "트랙 선택 신청", "event": null, "errors": ["종료일은 시작일과 같거나 뒤여야 합니다."] }
  ]
}
```

- `row` 는 Excel 의 줄 번호(첫 줄 포함). `status`: `NEW`(등록 대상), `DUPLICATE`(건너뜀), `ERROR`. `event` 는 등록할 값 전체(예시는 일부만 표시)이고 오류인 줄은 null.
- `dryRun` 없음: 201 `{ "createdCount": 1, "skippedCount": 0 }`. 잘못된 줄이 하나라도 있으면 아무것도 저장하지 않고 400, `details` 의 `field` 는 `rows.{줄 번호}`.
- 400: 필요한 칸이 없거나 알 수 없는 칸이 있음, 일정이 없음, 500건 초과, 읽을 수 없는 파일. 413 `PAYLOAD_TOO_LARGE`: 1MB 초과.

### GET /api/v1/admin/roadmaps

- 요청한 관리자가 작성한 로드맵(공개 범위 무관)과 `PUBLIC`, `ANONYMOUS` 로드맵. 다른 사람의 `FRIENDS`, `PRIVATE` 는 나오지 않는다.
- 조건, 정렬, 커서, 한 줄의 모양은 공개 목록(`GET /public/roadmaps`)과 같고 `isMine`(본인이 작성해 편집할 수 있는지)이 더 있다. `totalCount` 는 이 목록에 나오는 로드맵 기준이다. 익명 로드맵의 작성자는 관리자에게도 null.
- 공개 로드맵의 내용은 `GET /shared/roadmaps/{id}` 로 확인한다. 관리자도 남의 로드맵 내용은 고칠 수 없다.

### PATCH /api/v1/admin/roadmaps/{id}

```json
{ "isRecommended": true, "recommendationNote": "학기별 과목과 활동을 고르게 배치한 사례" }
```

- `isRecommended` 필수. `recommendationNote` 는 1000자까지, 생략하면 null. 해제(`false`)하면 추천 이유도 비운다.
- 200: `GET /admin/roadmaps` 의 한 줄. 로드맵 내용이 바뀐 것이 아니라 `updatedAt` 은 그대로다.
- 요청한 관리자가 작성한 로드맵은 추천으로 지정하면 `PUBLIC`(이름만 공개), 해제하면 `PRIVATE` 로 바뀐다. 다른 사람의 로드맵은 공개 범위를 바꾸지 않는다.
- 422 `ROADMAP_NOT_PUBLIC`: 다른 사람의 `PUBLIC`, `ANONYMOUS` 가 아닌 로드맵의 추천 지정(해제는 가능). 404: 없는 로드맵.
- 작성자가 공개 범위를 좁히면 추천 표시는 남아 있어도 공개 목록에서 빠지고, 다시 공개하면 추천 목록에 돌아온다.
- API 계약의 `POST /admin/roadmaps` 는 만들지 않았다. 관리자도 `POST /roadmaps` 와 기존 편집 API 로 작성한 뒤 추천으로 지정한다. 관리자가 만든 로드맵은 `PRIVATE` 로 시작한다.

### GET /api/v1/admin/analytics?departmentId=&gradeLevel=

- 학생과 졸업생이 만든 로드맵의 집계. 관리자가 작성한 로드맵은 세지 않는다.
- `departmentId`: 작성자의 소속 학부. `gradeLevel`: `1`~`4`, 졸업생은 `ALUMNI`. 생략하면 전체.
- 200:

```json
{
  "isHidden": false,
  "accountCount": 53, "ownerCount": 52, "roadmapCount": 59, "representativeCount": 52,
  "tracks": [{ "id": "4", "name": "디지털콘텐츠·가상현실트랙", "departmentName": "컴퓨터공학부", "primaryCount": 9, "secondaryCount": 7 }],
  "combinations": { "sameDepartment": 28, "differentDepartment": 31 },
  "visibility": { "PUBLIC": 12, "ANONYMOUS": 13, "FRIENDS": 18, "PRIVATE": 16 },
  "isSample": true
}
```

- `accountCount` 는 조건에 맞는 계정, `ownerCount` 는 그중 로드맵이 있는 계정. 트랙별 수와 조합, 공개 범위는 대표가 아닌 로드맵까지 센다.
- `tracks` 는 전체 트랙을 1트랙과 2트랙 합계가 많은 순으로 보낸다(0개 포함).
- 조건에 맞는 계정이 5명 미만이면 누구의 로드맵인지 드러날 수 있어 `{ "isHidden": true, "minAccounts": 5 }` 만 보낸다.
- 이름, 로그인 ID, 이메일, 성적은 응답에 없다. `isSample` 은 시연용 계정이 집계에 포함됐는지 나타낸다.
- 400: 학부 ID 형식 오류, 없는 학년 값.

### GET /api/v1/admin/analytics/export?format=&departmentId=&gradeLevel=

- 위 집계를 파일로 내려받는다. `format`(필수): `csv` 또는 `xlsx`. 나머지 조건은 집계 조회와 같다.
- 200: 파일 내용(JSON 아님). 두 형식 모두 기준일(한국 날짜), 선택한 학부와 학년, 시연용 데이터 포함 여부, 집계값을 담고 이름, 로그인 ID, 이메일, 성적은 담지 않는다.
  - `csv`: `구분,항목,세부,값` 표 하나. Excel 에서 한글이 깨지지 않도록 UTF-8 BOM 을 붙인다.
  - `xlsx`: `요약`, `트랙별`, `조합과 공개 범위` 시트 3개.
- 422 `TOO_FEW_ACCOUNTS`: 조건에 맞는 계정이 5명 미만(파일을 만들지 않음).
- 400: `format` 이 없거나 다른 값, 학부 ID 형식 오류, 없는 학년 값.

### POST /api/v1/usage

```json
{ "screen": "graduation" }
```

- 로그인한 학생, 졸업생이 화면을 연 횟수를 1 더한다. 화면은 다른 메뉴로 옮길 때 한 번 보내고, 같은 메뉴 안의 탭이나 목록과 상세 이동은 보내지 않는다.
- `screen`: `home`, `departments`, `recommend`, `track-compare`, `track-change`, `roadmaps`, `academic`, `graduation`, `retake`, `courses`, `public-roadmaps`, `community`, `friends`, `timetable`, `mypage`. 이름은 `server/src/usage.js` 에 있다.
- 날짜, 시간대(한국 시각), 화면, 학년별 횟수만 저장한다. 계정 번호, IP, 정확한 시각은 저장하지 않아 같은 학생이 여러 번 연 것과 여러 학생이 연 것을 구분할 수 없다.
- 204: 내용 없음. 관리자가 보내면 204 이지만 세지 않는다. 400: 없는 화면.

### GET /api/v1/admin/analytics/usage?days=&gradeLevel=

- 오늘을 포함한 최근 `days`(`7`, `30`, `90`, 기본 30)일의 화면 이용 횟수. `gradeLevel` 은 로드맵 집계와 같다. 학부는 저장하지 않아 고를 수 없다.
- 200:

```json
{
  "isHidden": false, "days": 30, "totalCount": 120,
  "screens": [{ "id": "home", "name": "홈", "count": 52 }],
  "daily": [{ "date": "2027-01-03", "count": 14 }],
  "hourly": [{ "hour": 19, "count": 9 }]
}
```

- `screens` 는 횟수가 많은 순, `daily` 는 오래된 순, `hourly` 는 0~23시이며 기록이 없는 화면, 날짜, 시간대도 0으로 보낸다.
- 그 학년의 계정이 5명 미만이면 `{ "isHidden": true, "minAccounts": 5 }` 만 보낸다.
- 400: 없는 기간이나 학년 값.

### GET /api/v1/admin/analytics/usage/export?format=&days=&gradeLevel=

- 위 이용 횟수를 `csv` 또는 `xlsx` 로 내려받는다. 기준일, 기간, 학년과 화면별, 날짜별, 시간대별 횟수를 담는다(`xlsx` 는 `요약`, `화면별`, `날짜별`, `시간대별` 시트).
- 422 `TOO_FEW_ACCOUNTS`, 400 은 로드맵 집계 파일과 같다.


## 학기 회고 · PROG-04

STUDENT 전용이며 Bearer 토큰에서 확인한 계정만 대상으로 한다. 응답은 private, no-store.

- GET /api/v1/me/reflections → {items:[학기]}. 본인의 교과 원장 또는 기존 회고가 있는 학기를 반환한다.
- GET /api/v1/me/reflections/{year}/{termCode} → 학기 한 건. year는 4자리 학년도, termCode는 1, 2, SUMMER, WINTER, SANGSANG 중 하나다.
- PUT /api/v1/me/reflections/{year}/{termCode} → 200 회고. 생성·수정 공통이며 같은 내용 재전송은 수정 시각도 보존한다.

요청 예시

    {"satisfaction":4,"wentWell":"팀 과제 완료","nextChange":"복습 시간 확보"}

만족도는 정수 1~5, 두 문장은 trim 후 각각 1~500 UTF-16 단위다. 응답 회고에는 createdAt, updatedAt(ISO 8601)이 추가된다. 학기 예시

    {"academicYear":2025,"termCode":"2","resultsPosted":true,"canWrite":true,"recognizedPoints":140,"recordResults":[{"recordId":"6","status":"EARNED"}],"reflection":null}

reflection은 미작성 시 null이다. recordResults는 해당 시도 기준이며 비교과 인정량이 불분명하면 recognizedPoints는 null이다. 400 INVALID_REQUEST, 401 UNAUTHENTICATED, 403 FORBIDDEN, 404 NOT_FOUND(본인 학기 없음), 422 RESULTS_PENDING(작성 미개방 또는 미확정).

## 친구 관계 · EXTRA-03-2

모든 주소는 /api/v1 기준이며 ACTIVE 학생·졸업생의 Bearer 인증이 필요하다. 계정은 로그인 토큰으로 결정한다. 응답의 `id`는 친구 관계 행 ID, `user.id`는 상대 계정 ID다. 수락 전후 같은 관계 ID를 사용한다. 경로에 상대 계정 ID를 넣지 않는다.

|메서드·경로|요청|성공|
|---|---|---|
|POST /me/friend-invites|본문 없음|201 새 코드, 200 유효한 코드 재조회|
|POST /friend-requests/preview|`{"inviteCode":"abcdefghijklmnopqrstuv"}`|200 일치하는 상대 1명과 내 관계|
|POST /friend-requests|위와 동일|201 `{"id":"81","status":"PENDING"}`|
|GET /me/friends|view=friends(기본) 또는 received 또는 sent. limit 기본 20, 1~50, cursor 선택|200 아래 목록|
|PATCH /friend-requests/{id}|`{"status":"ACCEPTED"}` 또는 `{"status":"REJECTED"}`|200 `{"id":"81","status":"ACCEPTED"}` 또는 동일 형식의 REJECTED|
|DELETE /friend-requests/{id}|본문 없음, 보낸 대기 요청 취소|204 본문 없음|
|DELETE /friends/{id}|본문 없음, 수락된 관계 삭제|204 본문 없음|

### 초대와 검색

상대가 직접 전달한 22자 초대 코드만 완전 일치로 확인한다. 이름·학번·이메일 검색과 빈 검색은 지원하지 않는다. 코드는 발급자별 15분 동안 재사용할 수 있고 단일 서버 프로세스 메모리에 보관하므로 서버 재시작 시 만료된다. 인증 토큰으로 쓸 수 없다. 본문으로만 전송한다.

발급 예시

```json
{"inviteCode":"abcdefghijklmnopqrstuv","expiresAt":"2026-12-26T08:15:00.000Z"}
```

미리보기 예시

```json
{"user":{"id":"12","label":"사용자 12"},"relation":"RECEIVED","requestable":false,"relationshipId":"81"}
```

- `NONE`은 요청 가능하며 relationshipId가 null이다. 거절 여부도 NONE으로 감춘다. `SENT`는 내가 보낸 요청, `RECEIVED`는 받은 요청, `FRIENDS`는 수락된 친구다. 요청 시 대상의 활성 상태와 관계를 다시 검사한다.
- 초대 코드 확인(이미 친구인 경우 포함)과 받은·보낸 요청에서는 `user.label`에 가명 `사용자 {id}`만 제공한다.
- 수락된 친구 목록(`GET /me/friends?view=friends`)에서만 관계 당사자에게 상대의 `accounts.display_name`을 `user.label`로 반환한다. 이름이 없거나 공백이면 가명을 사용한다. 시간표 공유 여부와 무관하며 아래 공유 상태 외에 소속·학번·이메일 등 프로필 정보는 추가하지 않는다.
- 친구 삭제 후 재수락 전까지 이름을 제공하지 않는다. 친구 전용 화면의 이름은 커뮤니티 익명 표시 및 공유 로드맵의 작성자 공개 설정에 영향을 주지 않는다.

### 목록과 전이

GET /me/friends?view=received&limit=20 예시

```json
{"items":[{"id":"81","user":{"id":"12","label":"사용자 12"},"status":"PENDING","requestedAt":"2026-12-26T08:00:00.000Z","canAccept":true,"canReject":true,"canCancel":false}],"nextCursor":null}
```

관계 ID 내림차순이다. 다음 페이지에는 같은 view와 응답의 nextCursor를 cursor로 보낸다. 빈 결과는 `{"items":[],"nextCursor":null}`. requestedAt은 요청 생성 시각이다. 수락 시각은 별도로 저장하지 않는다.

- received와 sent는 PENDING만 반환한다. 받은 사람만 수락·거절할 수 있고 보낸 사람만 취소할 수 있다. sent에서는 canCancel만 true다.
- 수락하면 ACCEPTED 한 행으로 양쪽 friends 목록에 표시한다. 세 동작 플래그는 모두 false이며 당사자 누구나 친구 삭제 가능하다. 거절하면 REJECTED로 남고 모든 목록에서 제외한다. 취소·친구 삭제는 해당 관계 행만 지운다. 거절 후 재요청은 이전 행을 새 ID의 PENDING으로 교체한다. 반대 방향 요청을 자동 수락하지 않는다.
- FRIENDS 원본은 수락한 친구에게만 공유 상세와 신규 전체·카드 가져오기를 허용한다. 삭제 또는 PRIVATE 전환 뒤에는 해당 친구의 새 접근을 404로 차단한다. 소유자 권한 및 기존 복사본은 유지한다. 일반 공개 목록에는 FRIENDS가 나오지 않는다. 시간표 공유 동의는 포함하지 않는다.

### 오류

예시 `{"error":{"code":"STATE_CONFLICT","message":"이미 받은 친구 요청을 확인해 주세요."}}`

|HTTP|code|조건|
|---|---|---|
|400|INVALID_REQUEST|빈 코드, 잘못된 형식·상태·목록 조건, 자기 요청, 요청 본문에 requesterId 등 추가 필드|
|401 / 403|UNAUTHENTICATED / FORBIDDEN|인증 실패 또는 관리자|
|404|NOT_FOUND|만료·미등록 코드, 비활성 대상, 없는 관계, 당사자·처리 방향 불일치|
|409|ALREADY_EXISTS / STATE_CONFLICT|이미 보낸 요청·친구 또는 반대 요청·이미 처리된 상태|
|429|RATE_LIMITED|미리보기와 전송 합산 계정별 첫 시도부터 60초에 30회 초과(프로세스 단위)|

## 친구별 공개 로드맵 · EXTRA-03-8A

`GET /api/v1/friends/{id}/roadmaps?limit=20&cursor=82` · Bearer 토큰 필수 · `Cache-Control: no-store`

- `GET /api/v1/me/friends`의 `items[].id`(관계 ID)를 사용한다. `items[].user.id`는 상대 계정 ID다.
- 페이지마다 활성 학생·졸업생인 두 당사자의 수락 관계를 확인한다. 요청 방향과 시간표 공유 여부는 무관하다.
- 상대 소유의 PUBLIC·FRIENDS만 반환한다. PRIVATE는 본인 전용이고 ANONYMOUS는 작성자 추론을 막기 위해 친구별 목록에서 제외한다. 작성자 정보는 포함하지 않는다.
- 생성 최신순(공개 목록 RECENT와 동일한 ID 내림차순). 선택 쿼리 `limit`은 1~50, 기본 20이다. 첫 요청은 `cursor`를 생략한다. 이후 직전 응답의 `nextCursor`(마지막 로드맵 ID, 1~10자리 양의 정수 문자열)보다 작은 ID부터 조회한다. null이면 종료한다.

```json
{
  "items": [{
    "id": "81",
    "title": "백엔드 준비",
    "visibility": "FRIENDS",
    "primaryTrack": { "id": "1", "code": "MOBILE", "name": "모바일소프트웨어트랙" },
    "secondaryTrack": { "id": "2", "code": "WEB", "name": "웹공학트랙" },
    "job": { "id": "3", "name": "웹 백엔드 개발자" },
    "updatedAt": "2026-12-28T00:00:00.000Z"
  }],
  "nextCursor": null
}
```

직무 미설정 시 `job`은 null이다. 상세는 `GET /api/v1/shared/roadmaps/{로드맵 ID}`에서 권한을 다시 검사한다.

- 유효한 관계에서 결과가 없으면 200 `{"items":[],"nextCursor":null}`.
- 400 `INVALID_REQUEST`는 잘못된 limit·cursor 또는 추가 쿼리, 401 `UNAUTHENTICATED`는 인증 실패·본인 비활성, 403 `FORBIDDEN`은 관리자 요청이다.
- 잘못된 관계 ID, 없는 관계, 제3자, 대기·거절·삭제 관계, 상대 비활성은 모두 404 `{"error":{"code":"NOT_FOUND","message":"찾을 수 없습니다."}}`로 처리한다. 재수락 시 새 관계 ID가 필요하다.

## 친구 시간표 · EXTRA-03-3

기본 경로 /api/v1. 활성 학생·졸업생의 Bearer 인증 필요. 모든 응답은 no-store. `{id}`는 GET /me/friends의 `items[].id`(친구 관계 ID)다. 상대 계정 ID인 `user.id`를 사용하지 않는다.

|요청|성공 응답|제약|
|---|---|---|
|GET /me/timetable|200 내 시간표|요청 주체의 계정만 조회|
|GET /friends/{id}/timetable-sharing|200 아래 공유 상태|수락된 관계의 당사자만|
|PATCH /friends/{id}/timetable-sharing|200 갱신한 공유 상태|본문 `{"enabled":true}` 또는 `{"enabled":false}`. 로그인한 방향만 변경|
|GET /friends/{id}/timetable|200 상대 시간표|수락된 관계이며 상대가 나에게 공유한 경우만|

네 경로 모두 쿼리 생략 또는 `?academicYear=2026&termCode=2`만 지원한다. 현재 학년도 정보가 없어 시연 학기를 2026-2로 고정했다. 서버에서 관계·활성 계정·공유 대상 학기를 매번 확인한다. 다른 학기로 허용을 승계하지 않는다.

### 공유 상태

```json
{
  "friendshipId": "81",
  "academicYear": 2026,
  "termCode": "2",
  "sharingWithFriend": true,
  "sharedByFriend": false,
  "canView": false,
  "canCompare": false
}
```

내 관점에서 sharingWithFriend는 내가 허용한 값, sharedByFriend는 상대가 허용한 값이다. GET /me/friends의 수락 목록에는 마지막 네 필드만 `items[].timetableSharing`에 함께 제공한다. 보낸/받은 요청 목록에는 이 객체가 없다. 친구별 추가 요청이 필요 없다.

|내가 공유|상대가 공유|내가 상대를 조회(canView)|서비스 상호 비교 권한(canCompare)|
|---|---|---|---|
|OFF|OFF|불가|불가|
|ON|OFF|불가|불가|
|OFF|ON|가능|불가|
|ON|ON|가능|가능|

일방향 공유를 받은 사람도 받은 수업을 자신의 시간표와 직접 대조할 수 있다. canCompare는 서비스 비교 동작을 위한 권한이며 데이터 완전성까지 보장하지 않는다. 공유 철회 시 반대 방향은 그대로 둔다. 관계 삭제 즉시 재조회가 차단되고 다시 친구가 되면 둘 다 OFF다. FRIENDS 로드맵 열람은 기존 정책을 유지한다.

### 시간표

본인·친구 공통 응답 예시(시연 과목 한 개로 축약, ID는 예시).

```json
{
  "academicYear": 2026,
  "termCode": "2",
  "isSample": true,
  "coverage": "COMPLETE",
  "items": [{
    "courseId": "202",
    "courseCode": "GEN0736",
    "courseName": "철학의 이해",
    "sectionId": "1",
    "sectionNo": "01",
    "times": [
      {"dayOfWeek": 1, "startTime": "09:00", "endTime": "10:15"},
      {"dayOfWeek": 4, "startTime": "09:00", "endTime": "10:15"}
    ]
  }]
}
```

- `isSample: true`는 시연용 분반·시간·수강 등록을 뜻한다. 기존 개설 과목을 이용하며 공식 수강신청 기록이 아니다. 강의실·교수·개인 신원·출결·성적·학점 원장·메모·로드맵은 응답에 없다.
- `UNKNOWN`은 학기 명단 자체가 없음(isSample null, items 빈 배열), `EMPTY`는 명단이 있고 확인된 0과목, `PARTIAL`은 등록 과목 수 또는 시간 회차 수 불일치, `COMPLETE`는 등록 및 시간 회차 수가 모두 맞는 1과목 이상이다. 허용된 조회는 네 경우 모두 200이다.
- 같은 학기 내 courseId 일치는 같은 과목, sectionId까지 일치하면 같은 분반이다. 표시용 sectionNo는 과목 간 중복될 수 있다. times의 dayOfWeek는 월 1~일 7, 시간은 서울 현지 24시간제 HH:mm. [시작, 종료)로 다루므로 끝과 다음 시작이 같으면 겹침도 공강도 없다.
- 공통 공강은 양방향 공유, 같은 학년도·학기, 두 표 모두 COMPLETE일 때만 화면에서 계산한다. 미확인·누락·빈 배열로 종일 공강을 추론하지 않는다. 요일별 운영 창에서 두 표의 수업 합집합을 빼고 연속 구간을 합친 후 30분 이상을 남긴다. 개인 일정은 포함하지 않는다.
- 400 INVALID_REQUEST는 지원하지 않는 학기, 일부만 지정한 쿼리, 다른 계정 필드나 잘못된 enabled 형식이다. 401 UNAUTHENTICATED는 인증 실패, 403 FORBIDDEN은 관리자다. 없는 관계·제3자·비활성 상대·대기·거절·삭제·미공유 시간표는 404 NOT_FOUND다. 수락 상태라면 공유 OFF여도 공유 설정 조회는 허용한다.

## 트랙별 학술 커뮤니티 · COMM-01 D1-1

2026-12-23 기준 S-15·S-23의 기존 조합 라운지 초안을 변경했다. 기존 Notion의 `/lounge/posts?roadmapId=...`는 구현된 경로가 아니다. 이 API는 `/api/v1/community`를 사용하고 로드맵 정보를 읽거나 변경하지 않는다.

### 피드와 검색

- 모든 요청에 Bearer 토큰이 필요하다. 활성 STUDENT와 ALUMNI가 모든 트랙을 탐색하고 글·댓글을 쓸 수 있다. ADMIN은 이 학생용 API에서 403이다.
- `GET /api/v1/community/posts`는 서버가 확인한 계정의 실제 1트랙을 기본으로 삼는다. 미배정이면 전체다. 모드나 대표 로드맵 변경은 영향을 주지 않는다. 응답의 `trackId`는 조회 대상이며 전체일 때 null이다.
- `trackId=all`은 전체, `trackId=2`는 지정 트랙이다. `relatedTrackId`는 글의 주제와 관련된 다른 트랙이다. 방향이 있는 조건으로 1→2와 2→1은 다르다. 전체에서 관련 트랙만 검색할 때도 `trackId=all`을 명시한다.
- `category`는 ACADEMIC(수강/학업), CAREER(진로/취업), PROJECT(프로젝트/스터디), CAMPUS(학교생활), FREE(자유게시판) 중 하나다. `query`는 제목 또는 본문에 포함된 문자열로 1~50자, 대소문자 무시, %와 _는 일반 문자다. 빈 검색어는 생략한다. 필터를 함께 보내면 모두 만족해야 한다.
- `limit`은 1~50, 기본 20이다. 작성 시각 내림차순 후 ID 내림차순으로 조회한다. 응답의 `nextCursor`를 같은 조건의 다음 요청에 `cursor`로 보내고 null이면 끝낸다. 현재 커서는 마지막 글의 양의 정수 ID 문자열이다. 필터가 바뀌면 커서를 비운다.
- 예시 요청은 `GET /api/v1/community/posts?trackId=1&relatedTrackId=2&category=ACADEMIC&query=운영체제&limit=10`이다.

### 게시글

`POST /api/v1/community/posts`에 아래 JSON을 보낸다. 관련 트랙은 생략 또는 null 가능하다. 제목은 1~100자, 본문은 1~5,000자다. 텍스트의 양끝 공백을 제거하고 유니코드 코드 포인트 수로 검사한다. HTML로 해석하지 않는다.

```json
{
  "trackId": "1", "relatedTrackId": "2", "category": "ACADEMIC",
  "title": "운영체제 수강 전에 무엇을 복습할까요?",
  "content": "다음 학기 수강을 고민하고 있습니다.",
  "courseIds": ["372"]
}
```

작성 성공(201), 상세 GET(200), 수정 PATCH(200)는 아래와 같은 상세 객체를 반환한다. 목록은 `{ "items": [...], "nextCursor": null, "trackId": "1" }` 형태이며 각 글의 `content` 대신 최대 120자(본문이 더 길면 끝에 `…` 포함)의 `preview`를 준다.

```json
{
  "id": "41",
  "track": { "id": "1", "name": "모바일소프트웨어트랙" },
  "relatedTrack": { "id": "2", "name": "웹공학트랙" },
  "category": "ACADEMIC", "title": "운영체제 수강 전에 무엇을 복습할까요?",
  "content": "다음 학기 수강을 고민하고 있습니다.", "commentCount": 0,
  "courseTags": [{ "id": "372", "code": "CTE0001", "name": "컴퓨터프로그래밍", "credits": 3 }],
  "author": { "displayName": "나", "affiliation": "모바일소프트웨어트랙" }, "isMine": true, "canEdit": true, "canDelete": true,
  "createdAt": "2026-12-23T07:00:00.000Z", "updatedAt": "2026-12-23T07:00:00.000Z"
}
```

- `PATCH /posts/{postId}`에는 title, content, category, relatedTrackId, courseIds 중 하나 이상을 보낸다. 예를 들어 `{"category":"PROJECT","relatedTrackId":null}`은 관련 트랙을 해제한다. 게시 대상 트랙과 작성자는 바꿀 수 없다.
- 선택 필드 `courseIds`는 `GET /api/v1/courses`의 실제 ID를 선택 순서대로 최대 5개 받는다. 예시 ID는 환경마다 다르다. 타 트랙과 교양도 허용한다. 댓글에는 사용할 수 없고 이수 인증이나 계획 추가 효과도 없다.
- POST 생략 시 태그 없이 작성한다. PATCH 생략 시 유지하고 `{"courseIds":[]}`로 모두 지우거나 배열로 순서까지 교체한다. 글과 태그 변경은 함께 커밋한다.
- 목록·상세·작성·수정 응답의 `courseTags`는 선택 순서의 배열이며 기존 글 등 연결이 없으면 `[]`다. 개설 학기와 개인 이수 기록은 교과목 검색에서 확인한다.
- ID는 1~10자리 양의 정수 또는 그 문자열이다. 배열 형식 오류, 중복(숫자와 같은 값의 문자열 포함), 5개 초과, 없는 과목은 400 INVALID_REQUEST다. 타인 수정과 작성 제한은 403이다. 숨김·삭제 글은 목록에서 제외하고 상세 및 수정은 404다. 작성 제한 검사가 수정 대상 확인에 앞선다.
- `DELETE /posts/{postId}`는 204와 빈 본문을 반환한다. 댓글은 보존하되 글과 함께 비공개 처리한다.

### 댓글과 권한

- `POST /posts/{postId}/comments`와 `PATCH /comments/{commentId}`는 `{"content":"저는 포인터를 먼저 복습했습니다."}`만 받는다. 1~1,000자다. POST는 201, PATCH는 200과 댓글 객체를 준다. `DELETE /comments/{commentId}`는 204다.
- `GET /posts/{postId}/comments`는 공개 댓글 전체를 작성 시각, ID 오름차순으로 반환한다. 댓글이 없으면 items는 빈 배열이다. 대댓글은 지원하지 않는다.

```json
{
  "items": [{
    "id": "221", "postId": "41", "content": "저는 포인터를 먼저 복습했습니다.",
    "author": { "displayName": "익명", "affiliation": "컴퓨터공학부 1학년" }, "isMine": false, "canEdit": false, "canDelete": false,
    "createdAt": "2026-12-23T07:05:00.000Z", "updatedAt": "2026-12-23T07:05:00.000Z"
  }],
  "nextCursor": null
}
```

작성자는 토큰 계정에서 정한다. 본인은 ‘나’, 타인은 ‘익명’으로 표시한다. `affiliation`은 작성자의 실제 1트랙 이름이며, 트랙이 없으면 학부 이름(1학년은 뒤에 ‘1학년’)이고 둘 다 없으면 null이다. 글에 저장하지 않고 조회할 때 학적에서 읽으므로 학적이 바뀌면 이전 글의 표시도 바뀐다. 클라이언트가 보낸 값은 400이다. 계정 ID, 실명, 학번, 이메일, 2트랙은 응답에 넣지 않는다. 수정·삭제는 본인만 가능하며 서버가 매 요청 검사한다. 댓글 수는 삭제·숨김 없는 댓글만 집계한다. 글 삭제·숨김 후에는 소유자를 포함해 상세, 댓글 조회·작성·수정·삭제가 모두 차단된다.

| 상태 | 코드 | 처리 기준 |
| --- | --- | --- |
| 400 | INVALID_REQUEST | 공백·길이, 없는 트랙, 중복 트랙, 잘못된 분류·목록 파라미터, 허용되지 않은 작성·수정 필드 |
| 401 | UNAUTHENTICATED | 토큰 누락·만료, 비활성 계정 |
| 403 | FORBIDDEN | 관리자 계정, 타인의 공개 글·댓글 변경, 본인 글·댓글 신고 |
| 403 | COMMUNITY_RESTRICTED | 이용 정지 중인 계정의 글·댓글 작성과 수정 |
| 409 | ALREADY_EXISTS | 이미 신고한 글·댓글, 이미 소명을 보냈거나 해제된 숨김 |
| 409 | APPEAL_CLOSED | 숨긴 뒤 7일이 지난 소명 |
| 429 | REPORT_LIMIT | 하루 신고 10번 초과 |
| 404 | NOT_FOUND | 경로 ID 형식 오류, 없는 글·댓글, 삭제·숨김 상태 또는 비공개 부모 |

### 신고, 소명, 이용 정지 · COMM-02

- `POST /api/v1/community/reports`: `postId`와 `commentId` 중 하나, `reason`(ABUSE 욕설·비방, SPAM 광고·도배, PRIVACY 개인정보 노출, OTHER 기타), `detail`(1~300자, OTHER만 필수)을 보낸다. 성공하면 201과 `{ "id": "7" }`를 준다. 신고 당시 제목과 내용을 함께 저장하고, 처리 전 신고가 5건 모이면 같은 요청에서 자동으로 숨긴다. 삭제되거나 숨긴 대상은 404, 같은 사람의 중복 신고는 409, 한국 시각으로 하루 10번을 넘으면 429 `REPORT_LIMIT`다.
- `GET /api/v1/community/status`: 본인의 최근 1년 숨겨진 횟수, 이용 정지 종료 시각, 경고, 숨겨진 글과 댓글. 정지 중에는 글과 댓글의 작성, 수정이 403 `COMMUNITY_RESTRICTED`이고 조회, 삭제, 신고, 소명은 가능하다. `warning`은 정지 중이 아니고 최근 7일 안에 횟수가 올라갔을 때만 값이 있다.
- `POST /api/v1/community/hides/{id}/appeal`: 본인의 숨겨진 글이나 댓글에 `{ "content": "1~500자" }`로 소명한다. 숨김마다 한 번, 숨긴 뒤 7일 안에만 가능하며 성공하면 201과 `{ "id": "3" }`이다. 남의 숨김은 404다.

```json
{
  "hiddenCount": 1, "restrictedUntil": null, "warning": { "nextRestrictDays": 3 },
  "hides": [{ "id": "3", "targetType": "POST", "postId": "12", "text": "스터디 모집", "isAuto": true, "state": "OPEN", "appealUntil": "2027-01-07T04:44:00.000Z" }]
}
```

`text`는 글 제목이나 댓글 내용이다. `state`는 OPEN(소명 가능), PENDING(관리자 확인 중), REJECTED(받아들이지 않음), RESTORED(받아들여 해제), EXPIRED(기한 지남)이고 `appealUntil`은 OPEN일 때만 있다. REJECTED, RESTORED, EXPIRED는 7일 뒤 목록에서 빠진다.

관리자 전용 API는 `/api/v1/admin/reports`를 쓴다. 학생 토큰은 403이다.

`GET /admin/reports?status=OPEN&limit=20`은 같은 글이나 댓글의 신고를 한 건으로 묶어 최근 신고 순으로 준다. `status`는 OPEN(기본), HIDDEN, APPEALED(소명 확인 전), DISMISSED이고 다음 목록은 `nextCursor`를 `cursor`로 보낸다.

```json
{
  "items": [{
    "id": "7", "status": "OPEN", "targetType": "POST", "postTitle": "스터디 모집", "title": "스터디 모집", "content": "고친 내용",
    "isDeleted": false,
    "earlierVersions": [{ "title": "스터디 모집", "content": "신고 당시 내용", "reportCount": 2 }],
    "reportCount": 2, "reasons": [{ "reason": "SPAM", "count": 2 }], "details": ["같은 글을 여러 번 올림"],
    "firstReportedAt": "2026-12-27T03:00:00.000Z", "resolvedAt": null,
    "author": { "hiddenCount": 1, "restrictedUntil": null },
    "hide": null
  }],
  "nextCursor": null
}
```

- `earlierVersions`는 신고 당시 내용 중 지금과 다른 것만 담는다. 비어 있으면 신고 뒤 바뀌지 않은 글이다. 댓글은 `title`이 null이고 `postTitle`이 원글 제목이다.
- `author.hiddenCount`는 이 작성자의 최근 1년 이용 정지 횟수, `author.restrictedUntil`은 현재 이용 정지의 종료 시각이다. 신고자와 작성자의 이름, 로그인 ID, 이메일, 계정 ID는 응답에 없다.

`PATCH /admin/reports/{id}`에는 화면이 보던 상태와 바꿀 상태를 보낸다.

```json
{ "currentStatus": "OPEN", "status": "HIDDEN" }
```

- `hide`는 숨긴 상태일 때만 `{ "isAuto": true, "appeal": "소명 내용", "appealedAt": "...", "rejectedAt": null }`이고 소명이 없으면 뒤 세 값이 null이다.
- `currentStatus`가 APPEALED일 때 DISMISSED는 소명을 받아들여 해제, HIDDEN은 받아들이지 않음이다.
- HIDDEN은 글이나 댓글을 숨기고 그 대상의 신고를 모두 처리한다. DISMISSED는 문제 없음 또는 숨김 해제이며, 관리자가 본 신고 뒤에 들어온 신고는 OPEN으로 남긴다.
- 이용 정지는 최근 1년 동안 숨긴 횟수로 서버가 정한다. 1회 경고, 2회 3일, 3회 7일, 4회부터 30일이다. 관리자 숨김은 바로, 자동 숨김은 소명 없이 7일이 지나거나 소명을 받아들이지 않은 때부터 센다. 숨김을 해제하면 횟수와 기간을 다시 계산한다.
- 200과 `{ "id": "7", "status": "HIDDEN" }`을 준다. `currentStatus`가 실제와 다르면 409 `STATE_CONFLICT`다.

과목 태그 선택 화면과 로드맵 연결은 후속 작업이다.
