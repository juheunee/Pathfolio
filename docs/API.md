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

- 화면은 `error.message` 를 보여 주고, 분기는 `error.code` 로 한다. `details` 는 400 일 때만.

| HTTP | code | 언제 |
| --- | --- | --- |
| 200 | - | 성공 |
| 400 | `INVALID_REQUEST` | 필수 칸 누락, 형식 오류, JSON 형식 오류 |
| 401 | `UNAUTHENTICATED` | 토큰 없음·틀림·만료, 아이디·비밀번호 불일치, 비활성 계정 |
| 404 | `NOT_FOUND` | 없는 주소, 없거나 다른 사람의 로드맵, 학기 칸, 카드, 마일스톤(존재 여부를 알리지 않음) |
| 409 | `ALREADY_EXISTS` | 같은 학년에 이미 있는 학기 칸 추가 |
| 409 | `STATE_CONFLICT` | 정규학기 칸 삭제, 카드가 있는 학기 칸 삭제, 가져오기 요청 키를 다른 요청에 재사용 |
| 500 | `INTERNAL_ERROR` | 서버 내부 오류 |

## 2. 목록

| 메서드 | 주소 | 하는 일 | 로그인 |
| --- | --- | --- | --- |
| GET | `/api/v1/health` | 서버 실행 여부 | 불필요 |
| POST | `/api/v1/auth/login` | 로그인, 토큰 발급 | 불필요 |
| GET | `/api/v1/me` | 내 프로필, 학적 요약, 실제 트랙, 모드 | 필요 |
| GET | `/api/v1/me/roadmaps` | 내 로드맵 목록 | 필요 |
| POST | `/api/v1/roadmaps` | 로드맵 생성(정규학기 칸 8개 자동 생성) | 필요 |
| GET, PATCH, DELETE | `/api/v1/roadmaps/{id}` | 로드맵 상세, 제목, 트랙, 직무 수정, 삭제 | 필요 |
| PUT | `/api/v1/roadmaps/{id}/representative` | 대표 로드맵 변경 | 필요 |
| POST, DELETE | `/api/v1/roadmaps/{id}/terms[/{termId}]` | 계절학기, 상상더학기 칸 추가, 빈 칸 삭제 | 필요 |
| POST, PATCH, DELETE | `/api/v1/roadmaps/{id}/items[/{itemId}]` | 카드 추가, 학기 이동, 순서, 완료, 결과 메모 수정, 삭제 | 필요 |
| POST, PATCH, DELETE | `/api/v1/roadmaps/{id}/milestones[/{milestoneId}]` | 졸업 후 1~5년 마일스톤 추가, 수정, 삭제 | 필요 |
| PATCH | `/api/v1/roadmaps/{id}/visibility` | 공개 범위, 이름·이메일 공개 변경 | 필요 |
| GET | `/api/v1/public/roadmaps` | 공개 로드맵 목록(PUBLIC, ANONYMOUS) | 필요 |
| GET | `/api/v1/shared/roadmaps/{id}` | 다른 사람 로드맵 읽기 전용 상세 | 필요 |
| POST | `/api/v1/roadmaps/imports` | 다른 사람 로드맵 통째 가져오기 | 필요 |

## 3. 상세

### GET /api/v1/health

```json
{ "status": "ok", "time": "2026-12-07T01:00:00.000Z" }
```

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
- 없는 아이디와 틀린 비밀번호는 같은 401 로 답한다(아이디 존재 여부를 알리지 않음)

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
  "copiedFromId": null,
  "createdAt": "2026-12-14T03:00:00.000Z",
  "updatedAt": "2026-12-14T03:00:00.000Z",
  "terms": [
    { "id": "51", "planYear": 1, "termCode": "1", "items": [
      { "id": "201", "termId": "51", "kind": "COURSE", "courseId": "1", "programId": null, "academicProgramId": null,
        "customTitle": null, "title": "컴퓨터프로그래밍", "courseCode": "CTE0001", "credits": 3, "sortOrder": 0,
        "isCompleted": false, "resultNote": null, "completedAt": null, "isRetake": false }
    ] }
  ],
  "milestones": [
    { "id": "7", "yearAfterGraduation": 1, "kind": "CERTIFICATE", "title": "정보처리기사", "memo": null, "sortOrder": 0 }
  ]
}
```

- 새 로드맵은 1~4학년 1, 2학기 칸 8개를 만들고, 공개 범위는 `FRIENDS`. 계정의 첫 로드맵이면 대표가 된다.
- 1트랙과 2트랙이 같거나 없는 트랙, 직무 ID 면 400(`details[].field` 에 칸 이름).
- `terms` 는 학년, 학기(1학기, 여름, 2학기, 겨울, 상상더학기) 순서. 카드는 칸 안 `sortOrder` 순서.

### GET, PATCH, DELETE /api/v1/roadmaps/{id}

- GET: 위와 같은 상세.
- PATCH: `title`, `primaryTrackId`, `secondaryTrackId`, `jobId`(null 이면 해제) 중 보낸 칸만 수정, 상세 반환. 빈 본문은 400. 공개 범위는 `PATCH /roadmaps/{id}/visibility`.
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
| `COURSE` | `courseId`, `isRetake`(생략 시 false) |
| `EXTRACURRICULAR` | `programId` |
| `ACADEMIC_PROGRAM` | `academicProgramId` |
| `EXTERNAL` | `customTitle`(1~200자) |

```json
{ "termId": "51", "kind": "COURSE", "courseId": "1", "isRetake": false }
```

- 201, 칸 맨 뒤에 추가한 카드(위 상세의 `items` 한 줄 모양).
- 400: 종류와 맞지 않는 칸, 다른 로드맵의 `termId`, 없는 대상 ID(`details[].field` 에 칸 이름).
- PATCH `/items/{itemId}`: `termId`(학기 이동), `sortOrder`(대상 칸 안 0부터 위치, 생략하면 이동 시 맨 뒤), `isCompleted`, `resultNote`(null 이면 지움), `completedAt`(`isCompleted: true` 일 때만, 생략하면 처음 완료한 시각) 중 보낸 칸만 수정. 서버가 이동한 칸과 원래 칸의 순서를 0부터 다시 매긴다. 수정된 카드 반환.
- DELETE `/items/{itemId}` → 204. 같은 칸의 순서를 다시 매긴다.

### POST, PATCH, DELETE /api/v1/roadmaps/{id}/milestones

- POST `{ "yearAfterGraduation": 1, "kind": "CERTIFICATE", "title": "정보처리기사", "memo": "필기 3월", "sortOrder": 0 }` → 201 마일스톤. `yearAfterGraduation` 1~5, `kind` 는 `CERTIFICATE`, `EXAM`, `GRAD_SCHOOL`, `EMPLOYMENT`, `JOB_CHANGE`, `OTHER`. `memo`, `sortOrder` 생략 가능(순서 생략 시 같은 연차 맨 뒤).
- PATCH `/milestones/{milestoneId}`: 보낸 칸만 수정, 마일스톤 반환. 빈 본문은 400.
- DELETE `/milestones/{milestoneId}` → 204.

## 5. 공유, 가져오기

- 열람 가능한 로드맵: 작성자 본인, `PUBLIC`, `ANONYMOUS`, 수락된 친구의 `FRIENDS`. `PRIVATE` 는 친구도 볼 수 없다. 볼 수 없는 로드맵은 없는 로드맵과 같은 404.
- 공유 응답에는 계정 ID, 성적 원장, 카드의 완료 메모·완료 시각·재수강 표시를 넣지 않는다. 작성자 이름·이메일은 `PUBLIC` 에서 작성자가 고른 것만, `ANONYMOUS` 는 둘 다 null.
- 친구 요청·수락 API 는 아직 없다. 친구 관계는 시드(`demo-enrolled` 와 `demo-freshman` 수락)로만 있다.

### PATCH /api/v1/roadmaps/{id}/visibility

```json
{ "visibility": "PUBLIC", "showName": true, "showEmail": false }
```

- `visibility`: `PRIVATE`, `FRIENDS`, `ANONYMOUS`, `PUBLIC`. `showName`, `showEmail` 은 생략 시 false.
- `PUBLIC` 은 이름, 이메일 중 하나 이상 true, 그 외 범위에서 true 를 보내면 400. 다른 범위로 바꾸면 둘 다 false 로 저장.
- 200 `{ "id": "12", "visibility": "PUBLIC", "showName": true, "showEmail": false }`. 본인 로드맵이 아니면 404.

### GET /api/v1/public/roadmaps

- 조건(모두 생략 가능): `jobId`, `primaryTrackId`, `secondaryTrackId`, `authorType`(`STUDENT`, `ALUMNI`, `ADMIN`), `sort`(`RECENT` 공개 로드맵 생성 역순 기본, `IMPORTS` 가져오기 수 역순), `limit`(1~50, 기본 20), `cursor`. 모르는 조건은 400.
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
  "nextCursor": "1"
}
```

- `author.type` 은 작성자 역할(졸업생 여부 표시용), `importCount` 는 성공한 통째·카드 가져오기 건수.

### GET /api/v1/shared/roadmaps/{id}

- 위 목록 한 줄 + `terms`(학기 칸과 카드), `milestones`. 카드 모양은 내 로드맵 상세의 `items` 에서 `resultNote`, `completedAt`, `isRetake` 를 뺀 것.

### POST /api/v1/roadmaps/imports

헤더 `Idempotency-Key: <요청마다 새로 만든 값>`(1~100자 영문, 숫자, 기호. 예: `crypto.randomUUID()`), 본문:

```json
{ "sourceRoadmapId": "1" }
```

- 201, 새로 만든 내 로드맵 상세(`GET /roadmaps/{id}` 와 같은 모양). `visibility: "PRIVATE"`, `isRepresentative: false`, `copiedFromId` 는 원본 ID.
- 학기 칸, 카드, 마일스톤을 한 트랜잭션으로 복사한다. 카드의 완료 표시·메모·재수강 표시는 복사하지 않는다. 원본은 바뀌지 않는다.
- 성공 1회마다 원본의 가져오기 수 +1. 응답을 못 받아 **같은 키로 다시 보내면** 처음 만든 로드맵을 그대로 201 로 돌려주고 수를 올리지 않는다.
- 400: 키 없음·형식 오류, 내 로드맵. 404: 없거나 볼 수 없는 로드맵, 같은 키로 만든 복사본을 이미 삭제한 경우. 409 `STATE_CONFLICT`: 같은 키를 다른 원본에 사용.
- 카드 가져오기(`POST /roadmaps/{id}/items/import`)는 배치 검사(plan-check) 병합 후 추가 예정.
