# 1주차 PC 웹 내비게이션·구현 순서

> 문서 작업 기준: 2026-11-29, 현재 로컬 main. 이 문서는 **목표 화면과 이후 PR 순서**를 정한다. 아래 목표 경로·API는 구현 완료 표시가 아니다. 기능 범위는 [SPEC](SPEC.md)과 [MVP](MVP.md), 화면 ID·경로는 [Notion 정보구조·화면 흐름도 통합본](https://app.notion.com/p/425776f72047800392b2f5e2e2db8471), 목표 API는 [Notion API 계약 통합본](https://app.notion.com/p/425776f7204780f7b0d1c81d631ca7cb)을 따른다. 현행 API는 [API.md](API.md)에 있다.

> 2026-12-14 작업 확인: `/login`에서 실제 Oracle 로그인·프로필 API를 호출하고, 학생 모드별 홈·관리자 분기·`/roadmaps` 목록 조회를 화면에 연결했다. 아래 “현재 출발점” 표는 11/29 당시 기록이다. 로드맵 CRUD는 서버 API가 구현됐지만 생성·편집 화면은 연결 전이다. 모드 변경·대시보드 API는 없으며 `/academic`, `/courses`, `/sample/roadmap`은 sample 화면이다.

## 현재 출발점

- [main.jsx](../client/src/main.jsx)의 BrowserRouter 안에서 [App.jsx](../client/src/App.jsx)가 `/`, `/academic`, `/courses`, `/roadmap`과 `*`만 렌더링한다. 로그인·권한 가드·관리자 메뉴가 없고 왼쪽 내비게이션과 브라우저 메모리 `draft`를 사용한다.
- [Dashboard.jsx](../client/src/pages/Dashboard.jsx), [Academic.jsx](../client/src/pages/Academic.jsx), [Courses.jsx](../client/src/pages/Courses.jsx), [Roadmap.jsx](../client/src/pages/Roadmap.jsx)는 `client/src/data/sample.js`에 의존한다. `/academic`의 이수 내역은 예시이며 `/roadmap` 초안은 새로고침 후 사라진다.
- [서버 라우팅](../server/src/app.js)은 현재 `/api/auth`, `/api/me`, `/api`다. [로그인 API](../server/src/routes/auth.js), [목록·저장 API](../server/src/routes/me.js), [트랙·교과 API](../server/src/routes/catalog.js)는 PostgreSQL/Prisma에 의존한다. 졸업 분석·트랙 비교는 [고정 예시](../server/src/samples.js)다. 목표 `/api/v1`과 Oracle은 아직 연결되지 않았다.

## 화면 ID ↔ 경로 ↔ 현재 코드

‘예시’는 sample 화면 또는 고정 API 응답만 있다는 뜻이다. ‘없음’은 해당 IA 화면 경로·컴포넌트가 없다는 뜻이다. 화면 ID는 IA 통합본을 그대로 쓴다.

| IA ID·목적 | 목표 URL | 현재 경로·컴포넌트 | 상태 |
| --- | --- | --- | --- |
| S-01 사전 등록 계정 로그인 | `/login` | 화면 없음. 서버 `POST /api/auth/login`만 존재 | 화면 없음, API 전환 필요 |
| S-03 모드별 홈·대표 계획 요약 | `/` | `/` → `Dashboard.jsx`, `ProfileStrip.jsx` | sample 홈만 있음; 인증·모드·대표 연결 없음 |
| S-06 학부·트랙 둘러보기 | `/explore/departments` | 화면 없음. `/courses`는 교과 목록이므로 대체 화면 아님 | 없음 |
| S-07 트랙별 과목·인정 영역 분석 | `/tracks/:trackId` | 화면 없음. 서버 `GET /api/tracks`·`/api/courses`는 일부 목록 제공 | 없음; API 일부만 있음 |
| S-08 두 트랙 조합 비교 | `/tracks/compare` | 화면 없음. `POST /api/me/track-comparisons`는 트랙 **변경** 고정 예시 | 없음 |
| S-09 내 로드맵 목록·생성·대표 | `/roadmaps` | 화면 없음. `GET/POST /api/me/roadmaps`는 기존 DB 저장 API | 없음; API 일부만 있음 |
| S-10 학기·5년 카드 편집·공개 설정 | `/roadmaps/:id/edit` | `/roadmap` → `Roadmap.jsx`, `Courses.jsx`·`TermDialog.jsx`에서 과목 추가 | 교과 sample 보드 일부; 저장·4종 카드·공개 없음 |
| S-11 이수 결과 반영 | `/roadmaps/:id/records` | 화면 없음. `/academic` → `Academic.jsx`는 조회 전용 sample 참고 화면 | 없음; 본인 이수 조회 API 일부 |
| S-12 로드맵별 진행률·졸업 시뮬레이션 | `/roadmaps/:id/progress` | `/academic` → `Academic.jsx`·`CreditTable.jsx`는 계정 단위 예시 표시 | 목표 화면 없음; 고정 졸업 분석 API만 있음 |
| S-13 공개 로드맵 검색·목록 | `/discover` | 경로·컴포넌트·API 없음 | 없음 |
| S-14 허용된 로드맵 상세·가져오기 | `/discover/:id` | 경로·컴포넌트·API 없음 | 없음 |
| S-16 교과 검색(공통 메뉴 지원 화면) | `/courses` | `/courses` → `Courses.jsx` | sample 목록·상세 패널; 목표 필터·API 연결 없음 |

S-11의 학기 회고는 PROG-04(P1), S-13의 인기 희망 직무는 SHARE-04(P1)이다. S-10의 선배 마일스톤 추천은 ROAD-04(P1)이다. 같은 화면에 있다는 이유로 P0 PR의 완료 항목에 넣지 않는다. 관리자 대시보드 S-18의 목표 경로는 `/admin`(P1)이며 현재 화면·역할 데이터가 없다. S-19/20/24/28은 관리자 하위 메뉴로 이후에 둔다.

## PC 웹 진입과 화면 간 이동

1. **로그인 전:** `/login`만 표시한다. 학생·관리자 화면과 공개 로드맵 목록도 인증 후에 연다. 보호 URL 직접 진입 시 로그인으로 보내고 성공하면 원래 허용된 화면으로 돌아간다. 인증 실패·만료는 화면의 입력을 보존할지 포함해 공통 처리한다. 서버 권한 확인은 별도 필수다.
2. **학생 로그인 후:** `/`에 도착한다. IA의 상단 공통 메뉴는 **홈 → 트랙 탐색 → 내 로드맵 → 커뮤니티 → 교과목** 다섯 개다. 오른쪽에는 검색·알림·친구·마이페이지가 계획되어 있으나 P1/P2 항목은 화면을 만들기 전부터 작동 링크처럼 보이지 않게 한다. 신입생·재학생·취준생 모드는 홈 카드·빠른 진입만 바꾸며 공통 메뉴와 URL은 같다. 프로필에서 모드 변경은 P1 마이페이지를 포함한 계약을 별도 조율한다.
3. **탐색 → 계획:** 홈/트랙 탐색에서 S-06 → 트랙 카드로 S-07 → 조합 비교 S-08 → ‘이 조합으로 로드맵 만들기’로 S-09의 생성 동작. 생성 API 성공으로 받은 문자열 ID를 사용해 S-10으로 간다. 생성 취소·실패는 S-08/S-09에 머물고 기존 계획을 지우지 않는다. S-16 교과 검색에서 과목을 골라도 저장 대상 로드맵·학기 확인 뒤 S-10으로 돌아간다.
4. **계획 → 결과:** 상단 ‘내 로드맵’은 S-09. 목록에서 S-10 편집, S-11 결과 반영, S-12 진행·졸업으로 이동한다. 홈의 진행률 요약은 **대표 로드맵** S-12로 간다. 대표가 없거나 로드맵이 전혀 없으면 진행률 링크 대신 ‘첫 로드맵 만들기’로 S-09에 보낸다. 없는 ID·타인 소유 ID는 내용 노출 없이 404 안내 후 내 목록으로 돌아갈 수 있게 한다.
5. **공개 탐색 → 복사:** ‘커뮤니티’의 P0 진입은 S-13이고 목록 항목을 열면 S-14다. 일반 목록에는 PUBLIC·ANONYMOUS만 보인다. FRIENDS 계획의 허용된 친구 열람은 P0에서 시드된 수락 관계와 상세 직접 URL로 검증하고, 친구 목록·요청 UI는 EXTRA-03(P1)에서 연결한다. 통째 가져오기 성공 시 새 PRIVATE 계획의 S-10으로 간다. 카드 가져오기는 내 대상 로드맵·학기를 고른 뒤 성공하면 해당 S-10으로 간다. 내 계획이 없으면 먼저 S-09에서 생성하도록 안내한다. 취소·권한 오류·중복 요청·저장 실패 때 원본과 집계는 바뀌지 않는다. 상세에서 목록으로 돌아갈 수 있다.
6. **관리자:** 관리자 계정은 학생 GNB 대신 별도 왼쪽 메뉴의 `/admin`으로 분기한다. 현재 UI·서버 역할 구분 모두 없으므로 관리자 화면을 학생 메뉴에 섞지 않는다. 일반 계정의 관리자 URL은 서버에서 403, 존재를 숨겨야 하는 타인 로드맵은 404로 처리한다. 화면에서 버튼을 숨기는 것만으로 권한을 충족하지 않는다.

위 순서는 최종 사용자 흐름이다. 각 PR이 끝나기 전 아직 없는 경로를 활성 링크로 연결하지 않는다. `NotFound.jsx`는 현재 범용 404 화면이므로 로그인 필요·권한 부족·자원 없음·서버 실패의 서로 다른 상태는 공통 라우팅 PR에서 구분한다.

## 작은 PR 단위와 선행 관계

권장 순서는 `A → B → C → D → E → F → G → G2 → G3 → H → I → J → K → K2 → K3`이다. 실제 선행 조건은 각 행에 적었다. A는 기술 기반 PR이므로 API 호출로 검증하고 사용자가 화면에서 확인하는 흐름은 B에서 완성한다. 각 PR의 개인 담당자는 Issue에서 정한다. 표의 ‘협의’는 FE 담당과 BE/DB 담당이 응답 필드·오류를 함께 확정할 역할이며, 누구에게나 이미 배정됐다는 뜻이 아니다. A가 끝나기 전 화면 PR은 sample 시연까지만 가능하고 **API 연결 완료로 표시하지 않는다.**

| PR · 범위 / 선행 | 필요한 API·데이터와 담당자 협의 필드 | 사용자가 확인할 완료 기준 |
| --- | --- | --- |
| **A. Oracle·인증 계약 기반** / 없음 | BE·DB가 Oracle 접속·DDL·가상 계정 시드를 검증. FE와 `POST /api/v1/auth/login`의 `accessToken`, `account.id/role/defaultMode/effectiveMode`, `GET /api/v1/me`, 401 오류를 합의. 기존 `token`/숫자 ID/`data` 래퍼와의 차이도 정리 | 시연 계정 로그인 API와 본인 조회가 Oracle에서 동작하고, 미인증 조회가 거부됨. 아직 로그인 **화면**은 없음 |
| **B. 공통 라우팅·S-01·S-03 껍질** / A | FE·BE가 `GET /api/v1/me/dashboard`의 `effectiveMode`, `representativeRoadmap`(없으면 null), 역할·로그아웃·토큰 만료 처리를 합의. 관리자 역할·모드 구분 필요 | 로그인 후 모드별 홈과 5개 GNB가 보임. 보호 URL·관리자 URL·로그아웃을 확인. 없는 화면은 비활성 또는 준비 중으로 표시 |
| **C. S-06 학부 둘러보기** / B | FE·BE/DB가 `GET /departments`, `GET /tracks?departmentId`의 문자열 ID, 이름·옛 명칭·`isSample/sourceNote`, 빈 목록을 합의. 검증된 트랙 데이터 우선 | 홈/트랙 탐색에서 학부·트랙 카드를 열고 출처를 확인. 데이터가 없으면 안내가 보임 |
| **D. S-07·S-08 분석·비교** / C | FE·BE/DB가 `GET /tracks/{trackId}`, `GET /tracks/{trackId}/courses`와 `GET /track-comparisons?firstTrackId&secondTrackId`의 교육목표·진로·인정 영역·요건·조합 종류를 합의. 기존 트랙 변경 sample API는 재사용 완료가 아님 | 트랙 과목 영역을 보고 서로 다른 두 조합을 나란히 비교. 무효·동일 ID는 안내하며 기존 화면으로 복귀 가능 |
| **E. S-09 목록·생성·대표** / D | FE·BE/DB가 `GET /me/roadmaps`, `POST /roadmaps`, `PUT /roadmaps/{id}/representative`의 `id/title/primaryTrackId/secondaryTrackId/isRepresentative/visibility`를 합의. Oracle 대표 1개 제약·트랜잭션 필요 | 두 계획 생성·목록·대표 변경·재조회. 빈 목록은 첫 생성 CTA, 실패는 기존 대표 보존 |
| **F. S-10 학기 보드 저장** / E | FE·BE/DB가 `GET/PATCH /roadmaps/{id}`, `POST /roadmaps/{id}/terms`, `DELETE /roadmaps/{id}/terms/{termId}`, `POST /roadmaps/{id}/items`, `PATCH/DELETE /roadmaps/{id}/items/{itemId}`의 `planYear/termCode/kind/termId`, 완료 상태·저장 시각을 합의. 교과·비교과·학사제도·교외활동 데이터 필요 | 4종 카드를 배치·이동·저장·재조회. 계절·상상더학기 칸은 직접 추가. 저장 실패 시 미저장 안내 |
| **G. S-10 배치 검사** / F | FE·BE/DB가 `POST /roadmaps/{id}/plan-check`의 `allowed/blockingIssues/warnings/plannedCredits/remainingRequirements`를 합의. 개설 학기·요건·학점 규칙 필요 | 잘못된 배치를 막고 저장 시에도 같은 규칙으로 재검사. 확인되지 않은 상한은 임의로 차단하지 않음 |
| **G2. S-10 5년 마일스톤** / F | FE·BE/DB가 `POST /roadmaps/{id}/milestones`와 `PATCH/DELETE /roadmaps/{id}/milestones/{milestoneId}`의 `yearAfterGraduation/kind/title/memo/sortOrder`를 합의. 1~5년 카드 종류 필요 | 연도별 카드를 추가·수정·삭제하고 재로그인 후 복원 |
| **G3. S-10 공개 설정** / E | FE·BE/DB가 `PATCH /roadmaps/{id}/visibility`의 `visibility/showName/showEmail`과 기본값을 합의. Oracle 공개 범위 데이터·권한 검사 필요 | 직접 만든 계획의 FRIENDS 기본값과 공개 범위 변경·재조회가 동작. 복사본 PRIVATE와 타인 열람 차단은 K2·K에서 통합 확인 |
| **H. S-11 원장 대조·결과 입력** / F | FE·BE/DB가 `GET /me/academic-records`, `/me/extracurricular-records`와 항목 완료 PATCH의 `isCompleted/resultNote/completedAt`, `isSample/sourceNote`를 합의. 공식 원장 시연 시드와 권한 필요 | 공식 교과·포인트는 읽기 전용이며 교외활동·학사제도 결과만 입력·재조회. 학기 회고(P1)는 제외 |
| **I. S-12 진행·졸업** / G,H | FE·BE/DB가 `GET /roadmaps/{id}/progress`의 `earnedCredits/plannedCredits/creditsByCategory/roadmapCompletion` 및 `/graduation-simulation`의 `actual/withPlan/missingCredits/missingCourses/notice`를 합의. 검증된 규칙·원장 필요 | 로드맵마다 취득과 계획이 분리되고 부족 항목이 보임. 원장 부족 시 판정 대신 이유와 ‘학교 공식 판정 아님’ 안내 |
| **J. S-13 공개 목록** / B,G3 | FE·BE/DB가 `GET /public/roadmaps`의 `items/nextCursor`, 직무·트랙·작성자 표시·`visibility`·정렬을 합의. 공개 범위가 있는 Oracle 계획·샘플 선배 필요 | 커뮤니티에서 검색·필터·정렬, 빈 결과·로딩·실패 확인. PRIVATE·FRIENDS 계획은 일반 목록에 없음 |
| **K. S-14 허용된 상세** / J,G3 | FE·BE/DB가 `GET /shared/roadmaps/{id}`의 읽기 전용 카드·마일스톤과 조건부 `author.displayName/email`을 합의. 서버 권한·익명화 필요 | 목록에서 상세를 열고 돌아감. PRIVATE·미수락 FRIENDS는 404, 익명 이름·이메일은 응답에도 없음 |
| **K2. S-14 전체 가져오기** / E,K | FE·BE/DB가 `POST /roadmaps/imports`의 새 ID·`copiedFromId`, `Idempotency-Key`를 합의. 복사 트랜잭션·원본 집계 필요 | 새 PRIVATE 복사본이 내 목록·편집에 보이고 원본은 유지. 실패·재전송은 집계 제외 |
| **K3. S-14 카드 가져오기** / F,G,K | FE·BE/DB가 `POST /roadmaps/{targetId}/items/import`의 `sourceItemId/termId`, 반환 카드 ID·`Idempotency-Key`를 합의. 대상 소유권·배치 검증 필요 | 내 로드맵·학기를 골라 카드 1개를 복사. 성공마다 원본 로드맵 수 +1, 실패·재전송은 제외 |

API 경로는 모두 `/api/v1` 기준이며 표 안에서 반복되는 접두어를 생략했다. **A에서만 일부 경로를 풀어 썼다.** API 응답의 공통 규칙은 문자열 ID, camelCase, 시간대 포함 ISO 8601, `academicYear`·`termCode` 분리, 목록 `{items,nextCursor}`, `{error:{code,message,details?}}`이다. 빈 목록과 로딩, 401·403·404·409·422·500을 화면별로 확인한다. 코드·데이터 작업 시에는 [Notion API 계약](https://app.notion.com/p/425776f7204780f7b0d1c81d631ca7cb)과 응답 예시를 한 번 더 맞춘다.

## 현재 문서·코드와의 차이 및 결정 필요

| 차이 | 근거·영향 | 처리 |
| --- | --- | --- |
| IA는 로그인 전 로그인 화면만 허용하고 상단 5개 메뉴를 둔다. 현재는 인증 없이 4개 왼쪽 링크가 모두 열린다 | [IA 1~2절](https://app.notion.com/p/425776f72047800392b2f5e2e2db8471), [App.jsx](../client/src/App.jsx) | B에서 보호 라우트·GNB를 구현. 현재 링크를 완료된 화면처럼 재명명하지 않음 |
| IA `/academic`을 로드맵별 S-12로, `/roadmap`을 ID별 S-10으로 옮긴다. 현재 화면은 계정 단위 sample과 메모리 초안이다 | [IA 4절](https://app.notion.com/p/425776f72047800392b2f5e2e2db8471), [Academic.jsx](../client/src/pages/Academic.jsx), [Roadmap.jsx](../client/src/pages/Roadmap.jsx) | E~I의 ID·데이터 연결 후 기존 진입 경로의 이동/리다이렉트 방식을 결정. 현행 페이지를 목표 구현으로 표시하지 않음 |
| IA 메뉴 트리의 공개 설정 칸은 ‘비공개(기본)’이라 쓰지만 기능명세·API 계약은 직접 작성 FRIENDS, 가져온 복사본 PRIVATE를 명시한다 | [IA 2절](https://app.notion.com/p/425776f72047800392b2f5e2e2db8471), [API 계약 3·4절](https://app.notion.com/p/425776f7204780f7b0d1c81d631ca7cb), [SPEC 6절](SPEC.md) | 공유 기본값은 구체적 계약을 기준으로 계획. IA 표 문구는 팀이 정정해야 함 |
| IA는 로그인 뒤 학부·공개 계획을 보게 하지만 현재 카탈로그 API는 익명 GET을 허용한다. API 계약도 인증 없는 목록을 언급한다 | [IA 1절](https://app.notion.com/p/425776f72047800392b2f5e2e2db8471), [catalog.js](../server/src/routes/catalog.js), [API 계약 1절](https://app.notion.com/p/425776f7204780f7b0d1c81d631ca7cb) | UI는 로그인 뒤에만 진입. 서버 익명 카탈로그 허용 여부는 FE/BE·팀이 계약에서 결정; 화면 가드만으로 데이터 보호를 주장하지 않음 |
| 목표 API는 `/api/v1`·문자열 ID·`accessToken`·표준 오류 코드다. 현재는 `/api`·숫자 ID·`data.token`·`UNAUTHORIZED` 등이다 | [API 계약 1~4절](https://app.notion.com/p/425776f7204780f7b0d1c81d631ca7cb), [auth.js](../server/src/routes/auth.js), [errors.js](../server/src/errors.js), [API.md](API.md) | A에서 FE/BE가 전환 응답을 합의하고 Oracle 구현과 함께 교체. 구 경로·필드를 목표로 복사하지 않음 |
| 목표의 로드맵 조합·대표·공개·학기 칸·마일스톤·가져오기는 현행 DB 모델/라우트에 없다 | [데이터 설계 통합본](https://app.notion.com/p/425776f72047800bb1c4edbd1e3edea3), [schema.prisma](../server/prisma/schema.prisma), [me.js](../server/src/routes/me.js) | Oracle DDL·시드 선행. 기존 로드맵 CRUD를 화면 연결 완료로 세지 않음 |
| S-11에는 P0 원장 대조와 P1 회고가 함께 있고, S-13에는 P0 목록과 P1 인기 직무가 함께 있다 | [IA 4절](https://app.notion.com/p/425776f72047800392b2f5e2e2db8471), [MVP](MVP.md) | H·J는 P0 부분만 완료 기준으로 삼고 P1은 별도 PR |
| `/courses`는 현재 상세 패널·추천 근거를 보여 주지만 IA는 별도 교과목 상세 프로파일을 두지 않는다 | [Courses.jsx](../client/src/pages/Courses.jsx), [IA 2절](https://app.notion.com/p/425776f72047800392b2f5e2e2db8471) | 기존 패널의 검색·배치 도움은 재사용 여부를 검토. 별도 프로파일 경로를 만들지 않음 |

개설 학기·학점 상한의 경고/차단 경계, 상상더학기 귀속, 재수강 평점 공식, Oracle 접속 환경은 [SPEC의 미확정 사항](SPEC.md)에 남아 있다. 이 값들이 확인되기 전에는 배치·졸업 계산의 정확성을 완료로 표시하지 않는다. 관리자 인증 역할, 시연용 가상 원장·트랙 데이터, 친구 관계 시드도 A 및 해당 PR의 선행 데이터 작업으로 Issue에 명시한다.
