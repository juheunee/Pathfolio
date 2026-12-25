# Pathfolio

**Pathfolio**는 한성대학교 학생을 위한 HSU 진로로드맵 e-Advisor 웹앱 프로토타입이다. 학생이 전공트랙을 탐색하고 학년·학기별 교과·비교과 계획, 졸업 후 5년 계획을 작성·관리하도록 돕는다. 팀 Veylo(이주흔·문차민·장수안)가 공모전용으로 개발 중이다.

학업 이력, 트랙 요건, 비교과 활동을 여러 곳에서 찾아 계획해야 하는 부담을 줄이는 것이 목표다. 주요 사용자는 신입생·재학생·취업 준비 졸업생이다. 결과는 진로 설계 참고 자료이며 학교의 공식 이수·졸업 판정이 아니다. 시연용 가상 데이터는 sample로 표시한다.

## 핵심 흐름과 MVP

- 신입생: 로그인 → 트랙 둘러보기·조합 비교 → 학기별 계획 작성 또는 공개 계획 가져오기 → 대표 로드맵 설정.
- 재학생: 확정된 학업 결과 확인 → 로드맵별 계획·진행·졸업 가능성 확인 → 카드 수정·저장 → 재로그인 후 조회.
- 취준생: 졸업 후 5년 마일스톤 작성 → 공개 범위 설정 → 후배에게 허용된 계획 공유.

직접 만든 로드맵은 친구 공개가 기본이고 가져온 복사본은 비공개로 시작한다. 학생은 공식 교과 성적·비교과 포인트를 수정하지 않는다. 홀랜드 RIASEC 기반 트랙 추천과 트랙 변경·재수강 시뮬레이션은 P1 목표다. [MVP 범위와 인수 기준](docs/MVP.md) 및 [제품 동작 명세](docs/SPEC.md)에 전체 범위를 적었다.

## 기술과 현재 구현

| 영역 | 목표·결정 | 현재 main (2026-11-28 확인) |
| --- | --- | --- |
| 프런트엔드 | React PC 웹 | React 19, Vite 6, React Router와 4개 sample 화면 |
| 백엔드 | Node.js·Express JSON API | Express 5, JWT·bcryptjs, `/api/v1` 로그인·`/me` API |
| DB | **Oracle 확정** | Oracle Free 23ai 이상 로컬 컨테이너, node-oracledb와 SQL 파일(P0 스키마·시드) |
| 패키지 | JavaScript·pnpm workspace | 루트 package.json, client·server 패키지 |
| 배포 | Vercel(화면), Render(API), OCI Autonomous Database(DB) | 절차와 환경 변수는 [DEPLOY.md](docs/DEPLOY.md), 공개 시연 화면은 <https://pathfolio-two.vercel.app>, API는 <https://pathfolio-api-42aq.onrender.com/api/v1/health>(15분 미사용 후 첫 접속은 약 1분 대기) |

현재 화면은 /login에서 실제 /api/v1/auth/login과 /api/v1/me를 사용한다. 인증한 학생은 모드별 홈(/)과 내 로드맵(/roadmaps)에, 관리자는 /admin에 진입한다. 토큰은 브라우저 탭의 sessionStorage에 보관하고 새로고침 때 /me로 다시 확인한다. /roadmaps는 /api/v1/me/roadmaps로 실제 목록을 조회한다. /academic, /courses, /sample/roadmap은 별도 표기한 sample 화면이며 초안은 페이지 실행 중 메모리에만 있다. 로드맵 CRUD는 서버 API가 구현됐지만 생성·편집 화면은 아직 연결 전이다. 공유·졸업 계산 API는 구현 전이다.

## 저장소 구조

| 경로 | 내용 |
| --- | --- |
| client/src/ | 화면, 컴포넌트, sample 데이터 |
| server/src/ | Express 라우트, 인증, DB 접근 |
| server/db/ | Oracle 스키마 SQL(migrations), 시드, 학사 기준 JSON(data), 컨테이너 계정 생성 스크립트 |
| server/test/ | 서버 통합 테스트(node --test) |
| docs/ | 제품 명세, MVP, 현행 API·ERD·실행 안내 |

## 로컬에서 확인하기

현재 화면을 보려면 Node.js 22.22 이상과 pnpm이 필요하다. 저장소 루트에서 아래 **실제 스크립트**를 사용한다.

~~~sh
pnpm install
pnpm dev:client
~~~

Vite 기본 주소는 http://localhost:5173이다. pnpm build:client는 화면 빌드, pnpm --filter server data:check는 학사 JSON 데이터 검사를 실행한다. 서버는 Docker Desktop과 Oracle 컨테이너가 필요하며 pnpm db:up → pnpm db:migrate → pnpm db:seed → pnpm dev:server 순서로 실행하고, pnpm test:server로 로그인과 저장을 확인한다. 자세한 절차와 문제 해결은 [docs/SETUP.md](docs/SETUP.md)에 있다.

현재 server/.env.example에는 PORT, JWT_SECRET, DEMO_PASSWORD, CLIENT_ORIGIN, ORACLE_ADMIN_PASSWORD, ORACLE_USER, ORACLE_PASSWORD, ORACLE_CONNECT_STRING이 정의돼 있다. 값은 각자 설정하고 비밀 값이나 .env 파일을 커밋하지 않는다.

## 문서와 출처

- [AGENTS.md](AGENTS.md): 개발·협업·검증 규칙
- [docs/SPEC.md](docs/SPEC.md): 제품 정책과 요구사항 ID
- [docs/MVP.md](docs/MVP.md): P0/P1 범위와 인수 시나리오
- [docs/week1-navigation-plan.md](docs/week1-navigation-plan.md): IA 화면별 목표 경로와 1주차 내비게이션·PR 구현 순서
- [docs/oracle-model-mapping.md](docs/oracle-model-mapping.md): 기존 Prisma 모델과 Oracle 통합 데이터 설계의 칸 대응, 팀이 정할 차이
- [docs/API.md](docs/API.md), [docs/ERD.md](docs/ERD.md), [docs/SETUP.md](docs/SETUP.md): 현행 구현 계약과 전환 전 실행 기록
- [Notion HSU 진로로드맵 개발 공모전](https://app.notion.com/p/411776f72047803db6b1d8821851f90b): 프로젝트와 최신 통합 기획 문서의 상위 페이지

요구사항은 최신 Notion 통합본을 기준으로, 구현 상태는 원격 main의 실제 코드로 확인했다. 둘의 차이는 [MVP.md](docs/MVP.md)에 남겼다.

## 자동 검사(CI)

모든 PR(base 가 main 이 아닌 쌓인 PR 포함)과 main 푸시마다 GitHub Actions(.github/workflows/ci.yml)가 Node.js 24, pnpm 12로 두 검사를 함께 실행하고 결과를 PR의 검사 항목에 표시한다.

- check: 잠금 파일 기준 설치, 화면 빌드, 화면 단위 테스트, 학사 JSON 검사. 30초 안팎
- server-test: 실행마다 임시 비밀번호로 server/.env를 만들고 Oracle 컨테이너를 새로 띄워 아래 명령을 실행한다. 1분 30초 안팎(이미지 내려받기 약 40초, DB 준비 약 30초)

~~~sh
pnpm db:up
pnpm install --frozen-lockfile
pnpm db:migrate
pnpm db:seed
pnpm test:server
~~~

실패하면 PR 검사 항목의 로그에서 실패한 명령을 찾아 로컬에서 같은 명령으로 재현한다. 의존성을 바꿨다면 pnpm install로 갱신한 pnpm-lock.yaml을 함께 커밋한다.
