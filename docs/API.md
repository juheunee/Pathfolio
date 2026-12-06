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
| 404 | `NOT_FOUND` | 없는 주소 |
| 500 | `INTERNAL_ERROR` | 서버 내부 오류 |

## 2. 목록

| 메서드 | 주소 | 하는 일 | 로그인 |
| --- | --- | --- | --- |
| GET | `/api/v1/health` | 서버 실행 여부 | 불필요 |
| POST | `/api/v1/auth/login` | 로그인, 토큰 발급 | 불필요 |
| GET | `/api/v1/me` | 내 프로필, 학적 요약, 실제 트랙, 모드 | 필요 |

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
