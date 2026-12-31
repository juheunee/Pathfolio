# 개발 환경 실행 안내

## 1. 초기 1회
### 1-1. 프로그램 설치

| 프로그램 | 버전 | 설치 확인 명령 |
| --- | --- | --- |
| Git | 최신 버전 | `git --version` |
| Node.js | **24 LTS** (22.22 이상이면 동작) | `node -v` |
| pnpm | **12** | `pnpm -v` |
| Docker Desktop | 최신 | `docker --version` |

- Node.js: https://nodejs.org → LTS 버전 설치
- pnpm: Node 설치 후 터미널에서 `npm install -g pnpm@12`
- Docker Desktop: https://www.docker.com/products/docker-desktop → 설치 후 **실행해 둔다** (창 닫지 않고 내려두기). Oracle 컨테이너가 메모리를 쓰므로 Docker 메모리는 4GB 이상 권장

### 1-2. 저장소 받기와 설정

```bash
git clone https://github.com/juheunee/Pathfolio.git
cd Pathfolio
pnpm install
```

`server/.env.example` 파일을 복사해 `server/.env` 를 만들고 값을 채운다.

| 키 | 넣을 값 |
| --- | --- |
| `PORT` | 그대로 둠 (4000) |
| `JWT_SECRET` | 긴 영문·숫자 (각자 달라도 됨) |
| `DEMO_PASSWORD` | 팀에서 따로 공유한 시연용 비밀번호 |
| `CLIENT_ORIGIN` | 그대로 둠 (화면 개발 서버 주소) |
| `ORACLE_ADMIN_PASSWORD` | 내 컴퓨터 Oracle 관리자 비밀번호. 각자 정함 (영문·숫자, 따옴표·`@` 없이) |
| `ORACLE_USER` | 그대로 둠 (`pathfolio`) |
| `ORACLE_PASSWORD` | 앱 계정 비밀번호. 각자 정함 (영문·숫자, 따옴표·`@` 없이) |
| `ORACLE_CONNECT_STRING` | 그대로 둠 (`localhost:1522/FREEPDB1`) |

### 1-3. Oracle 컨테이너와 표 만들기

서버(`pnpm dev:server`)를 실행하거나 서버 테스트를 돌릴 사람만 한다. 화면만 개발할 때는 이 단계와 2장의 서버 실행 없이 `pnpm dev:client` 만으로 된다.

```bash
pnpm db:up        # Oracle Free 컨테이너 만들기 (처음 한 번 이미지를 내려받음, 디스크 약 2.7GB)
```

처음 실행하면 DB 를 만드는 데 몇 분 걸린다. 아래 명령의 마지막 줄에 `DATABASE IS READY TO USE!` 가 보이면 다음으로 넘어간다.

```bash
docker logs pathfolio-oracle --tail 20
```

```bash
pnpm db:migrate   # 표 만들기 (server/db/migrations 의 SQL 을 순서대로 한 번씩 적용)
pnpm db:seed      # 시연 데이터 넣기 (기존 데이터는 모두 지우고 다시 넣음)
```

- 컨테이너 이름 `pathfolio-oracle`, 내 컴퓨터 포트 1522, 데이터 볼륨 `pathfolio-oracle-data`
- 앱 계정(`ORACLE_USER`)은 컨테이너가 켜질 때 `server/db/oracle-setup/01-app-user.sh` 가 없을 때만 만든다
- `ORACLE_ADMIN_PASSWORD`, `ORACLE_PASSWORD` 는 **처음 DB 를 만들 때** 정해진다. 나중에 `.env` 만 바꾸면 접속이 안 된다(6장)

## 2. 서버 실행

```bash
pnpm db:up        # Docker Desktop 이 켜져 있어야 함
pnpm dev:server   # 서버 실행
```

브라우저에서 http://localhost:4000/api/v1/health → `"status":"ok"` 가 보이면 성공.

화면은 터미널을 하나 더 열어서:

```bash
pnpm dev:client   # 화면 실행 → http://localhost:5173
```

개발 서버는 `/api` 요청을 `http://localhost:4000`으로 전달한다. 로그인 화면은 실제 `POST /api/v1/auth/login`과 `GET /api/v1/me`가 필요하므로 Oracle 서버가 꺼져 있으면 연결 오류를 표시한다. 다른 API 주소를 쓰는 배포 환경에서는 `VITE_API_BASE_URL`을 `/api/v1`을 포함한 주소로 설정한다. 브라우저 탭의 `sessionStorage`에 토큰을 보관하며 로그아웃 시 삭제한다. `/roadmaps`는 `GET /api/v1/me/roadmaps`로 목록을 조회한다. 로드맵 생성·편집 화면은 아직 서버 CRUD API와 연결되지 않았다.

## 3. 검증

```bash
pnpm test:client  # API 요청·오류 처리 회귀 검사 (DB 불필요)
pnpm test:server  # 로그인, /me, 401, 로드맵 저장·재조회 (db:migrate, db:seed 후 실행)
```

## 4. 시연 계정

| loginId | 설명 |
| --- | --- |
| `demo-freshman` | 가상 신입생 (1학년, 트랙 선택 전) |
| `demo-enrolled` | 가상 재학생 (3학년, 모바일소프트웨어·웹공학) |
| `demo-alumni` | 가상 졸업생 (취준생 모드) |
| `demo-admin` | 관리자 |

비밀번호는 모두 `server/.env` 의 `DEMO_PASSWORD`. (실제 비밀번호가 커밋되지 않도록 주의)

시드에는 공개·가져오기 시연용 로드맵 3개(졸업생 PUBLIC, 재학생 ANONYMOUS, 재학생 FRIENDS)와 수락된 친구 1쌍(재학생, 신입생)이 들어 있다. 신입생은 재학생의 FRIENDS 로드맵을 볼 수 있고 관리자는 볼 수 없다. 재학생과 졸업생의 대표 로드맵에는 졸업 후 1~5년 목표가 해마다 1개씩 있다. 서버 테스트를 돌려도 이 로드맵은 지워지지 않는다.

새 DB에서는 `demo-enrolled`와 `demo-freshman`의 2026-2 시간표가 상호 공유된다. 재학생이 받은 요청(`sample-013`)과 보낸 요청(`sample-019`)은 각각 1건이며 둘 다 비공개다. 일반 친구 수락은 양쪽 모두 비공개로 시작한다.

기존 시연 계정이 있으면 전체 시드 재실행 시 위 수락 쌍에서 이미 켠 방향만 유지한다. 기존 비공개 DB는 각 계정으로 로그인해 커뮤니티 → 친구 관리 → 내 시간표 공유를 켠다. 전체 시드는 글·로드맵 등 기존 데이터를 지우고 친구와 대기 요청도 다시 생성하므로 설정 복구용으로 실행하지 않는다.

0010 이후 새 로컬 DB의 전체 시드에는 2026-2 시연 시간표 3개가 포함된다. 시연 재학생과 신입생의 시간표는 이수 기록의 2026-2 수강 중 과목과 같고, 재학생 대표 로드맵의 3학년 2학기도 같은 과목이다. 기존 DB에 마이그레이션만 적용하면 시간표는 비어 있다. 최신 과목과 시연 계정이 이미 있는 로컬 DB에 시간표만 추가하려면 연결 대상을 확인한 뒤 루트에서 `node --env-file=server/.env server/db/timetable-sample.js`를 실행한다. 기존 시연 명단 3개가 있으면 건너뛴다. 개설 자료 누락이나 충돌 시 추가를 취소하므로 기존 DB에서 전체 시드를 다시 실행하지 않는다. 배포에서 전체 시드가 실행되면 이 시간표도 포함된다([배포 절차](DEPLOY.md)).

시연 계정과 별도로 공개 목록, 관리자 집계 시연용 가상 학생·졸업생 90명(기본 50명 `sample-001` ~ `sample-050`, 졸업생 진로 보충 40명 `alumni-001` ~ `alumni-040`)이 들어간다. 기본 50명은 1~4학년 각 10명, 졸업생 10명, 학부 4개에 나뉘며, 성적 원장(C+ 이하는 한 사람에 3과목까지), 비교과 활동(`sample-022`, `sample-034`, `sample-045` 는 한 학기 200pt 초과분이 다음 학기로 이월), 대표 로드맵(공개 범위 섞음)이 있다. 트랙을 고른 40명은 같은 학부 조합과 다른 학부 조합이 대략 절반씩이다. 비밀번호는 시드 때마다 무작위로 만들어 로그인할 수 없다. 과목은 트랙마다 전공기초, 전공필수(IPP 과목 제외)와 전공선택 일부를 트랙 39학점까지 넣고, 개설 기록이 한 학기뿐인 과목은 그 학기에, 한 학기는 18학점 안으로 둔다. 생성 규칙은 `server/db/dummy-students.js`(고정 난수라 시드마다 같은 내용). 23학번 이전(4학년, 졸업생)도 입학년도에 맞는 졸업 요건(17~18학번, 19~23학번)으로 판정한다. 졸업생(기본 10명 + 진로 보충 40명 `alumni-001` ~ `alumni-040`)은 19~22학번이고, 트랙별 전공기초 3·전공필수 15·전공선택 21, 교양 28학점·3영역 이상, 총 130학점, 비교과 800pt를 채운 졸업 가능 상태다. 부족한 학점은 선택필수교양, 교양 자율선택, 다른 트랙 전공과목(일반선택)으로 보충하고, F는 재수강해 통과한 것으로 보고 C0로 둔다. 트랙을 고른 재학생 30명도 같은 방식으로 보충해, 성적 원장과 대표 로드맵 계획을 합치면 입학년도별 졸업 요건(24학번 이후 교양 31·교양필수 13·선택필수교양 15·4영역, 23학번 교양 28·3영역)을 채운다. 남은 학기에 놓인 보충 과목은 계획 카드가 된다. 단, 두 트랙의 전공기초가 같은 한 과목뿐인 조합(예: 디지털콘텐츠·가상현실 + 웹공학의 CTE0002)은 한쪽 전공기초를 채울 수 없다. 보충은 별도 난수를 써서 1학년 데이터, 비교과 포인트, 로드맵 순서와 공개 범위·직무·마일스톤은 바뀌지 않는다. 졸업생의 절반 정도는 직무에 맞는 4~5년 차 목표까지 있다. 진로 보충 졸업생 40명 중 트랙마다 대표 직무 졸업생 3명은 공개(전체 1·익명 2), 대체 직무 1명은 친구 공개다. 인기 희망 직무·선배 마일스톤 추천이 전체·익명 공개 로드맵만 집계하기 때문이다(직무마다 공개 졸업생 3명 이상). 추천 로드맵은 전체 공개 졸업생 로드맵 3개(`alumni-001`, `alumni-006`, `alumni-008`)를 추천 이유와 함께 미리 지정한다. 시연 졸업생(`demo-alumni`)의 로드맵은 관리자 화면에서 추천을 지정하는 시연에 쓰도록 지정하지 않는다.

## 5. 자주 쓰는 명령

| 명령 | 하는 일 |
| --- | --- |
| `pnpm db:seed` | 시연 데이터를 지우고 처음 상태로 다시 넣기 |
| `pnpm db:migrate` | 아직 적용하지 않은 표 변경 SQL 적용 (이미 적용한 파일은 건너뜀) |
| `pnpm --filter server data:check` | 학사 기준 JSON 형식만 검사 (DB 를 건드리지 않음) |
| `pnpm db:down` | DB 끄기 (데이터는 볼륨에 남음) |
| `git pull` 후 표 구조가 바뀌었으면 | `pnpm install` → `pnpm db:migrate` → `pnpm db:seed` |

## 6. 문제 해결

| 증상 | 해결 |
| --- | --- |
| `pnpm db:up` 에서 `Cannot connect to the Docker daemon` / `docker: command not found` | Docker Desktop 을 실행하고 1분 뒤 다시 |
| `pnpm db:up` 에서 `server/.env 에 ... 필요` | `server/.env` 에 `ORACLE_*` 값이 없음 → 1-2 |
| `port is already allocated` (1522) | 다른 Oracle 이 1522 를 쓰고 있음 → 끄거나 팀에 공유 |
| `NJS-503` / `ORA-12541` 연결 실패 | 컨테이너가 꺼져 있거나 아직 준비 중 → `pnpm db:up`, `docker logs pathfolio-oracle --tail 20` |
| `ORA-01017` 로그인 거부 | `.env` 의 `ORACLE_PASSWORD` 가 DB 를 처음 만들 때와 다름 → 처음 값으로 되돌리거나, 데이터를 버려도 되면 `docker rm -f pathfolio-oracle`, `docker volume rm pathfolio-oracle-data` 후 1-3 다시 |
| `ORA-00942` 표 없음 | `pnpm db:migrate` 를 안 함 |
| `EADDRINUSE: address already in use :::4000` | 서버가 이미 켜져 있음 → 다른 터미널의 서버를 Ctrl + C |
| `pnpm install` 에서 `ERR_PNPM_IGNORED_BUILDS` | 최신 main 을 받았는지 확인 (`pnpm-workspace.yaml` 의 `allowBuilds` 에 `esbuild`, `oracledb` 가 있어야 함) |
| `client` 폴더에서 `npm install` 을 했음 | 화면도 pnpm 으로 설치한다. `client/package-lock.json`, `client/node_modules` 를 지우고 맨 위 폴더에서 `pnpm install` |
| 로그인하면 401 | 비밀번호가 `.env` 의 `DEMO_PASSWORD` 와 다름. 바꿨다면 `pnpm db:seed` |


## 학기 회고 · PROG-04

기존 DB는 pnpm db:migrate로 신규 테이블을 적용한다. 기존 데이터를 유지할 때 db:seed를 실행하지 않는다. server/.env의 REFLECTION_RELEASED_TERMS에 확인된 학기만 쉼표로 구분해 지정하고 서버를 다시 시작한다. 미설정 시 회고 조회만 가능하다. 시연 예시는 2024/1,2024/2,2025/1,2025/2 이며 학교 공식 일정을 의미하지 않는다. 별도 서버 사용 시 Vite 실행 환경에 PATHFOLIO_API_TARGET을 지정할 수 있다(기본 http://localhost:4000).

## 커뮤니티 시연 데이터

기본 시드는 트랙 10개의 글·댓글·과목 태그와 신고 검토, 숨김, 유지, 소명 사례를 함께 만든다. 작성과 신고 시각은 시드를 넣은 때를 기준으로 최근 6주에 흩어지고, 신고가 4건인 글은 한 명이 더 신고하면 자동으로 숨겨진다. 대표 계정은 신고자와 제재 대상에서 제외한다. 기본 시드가 있으면 개인용 fixture 추가는 건너뛴다. 정리 명령은 기본 시드의 DEMO- 키를 삭제하지 않는다.

배포 시작 명령에 `seed.js --if-changed`가 있으면 시드 파일 변경 시 사용자 작성 데이터도 초기화된다. 보존 기간에는 배포 담당자와 자동 시드 중단 여부를 먼저 확인한다.

## 기존 개인 Oracle에 커뮤니티 추가

1. `server/.env`가 개인 개발용 Oracle을 가리키는지 확인한다. `pnpm db:migrate`는 미적용 SQL을 순서대로 실행한다. 0006은 새 테이블 2개와 인덱스를 만든다. 기존 DB에 `pnpm db:seed`를 다시 실행하면 커뮤니티를 포함한 기존 데이터가 삭제된다.
2. 학사 시드가 이미 있는 로컬 FREEPDB1에서 `pnpm --filter server community:fixture add`로 가상 학생의 글 16개와 댓글 22개를 추가한다. MOBILE, WEB, BIGDATA 트랙과 활성 sample 계정 3개 이상이 필요하다. 시연 데이터는 질문·경험 예시다. 반복 실행해도 기존 D1V1 키를 덮어쓰지 않는다.
3. `pnpm --filter server community:fixture clean`은 D1V1 키로 등록된 댓글과 글만 정리한다. 시연 글에 일반 댓글이 달려 있으면 FK가 삭제를 막아 트랜잭션 전체가 롤백된다. 이 경우 댓글 보존 방안을 먼저 합의한다.
4. 서버 폴더에서 `node --env-file=.env --test test/community.test.js`로 통합 검증한다. 테스트가 만든 ID만 정리한다.

이 저장소는 번호 SQL을 한 번 적용하는 방식으로 자동 down 명령이 없다. Oracle DDL은 문장마다 커밋된다. 중간 실패 시 schema_migrations와 사용자 테이블·인덱스의 생성 상태를 대조해 누락된 문장만 복구하고 완료를 확인한 후에만 적용 기록을 정리한다. 앱을 되돌릴 때는 두 테이블을 보존할 수 있다. 물리 복구가 꼭 필요하면 먼저 별도 백업과 삭제 합의를 거쳐 댓글 → 글 → 0006 적용 기록 순으로 처리한다. 기존 계정·트랙·학사 테이블은 복구 대상에서 제외한다.
