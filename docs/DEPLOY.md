# 공개 시험 URL 배포

화면은 Vercel, API 서버는 Render 무료 Web Service, DB는 OCI Autonomous Database(이하 ADB) Always Free에 둔다. 비밀 값(비밀번호, JWT_SECRET, DEMO_PASSWORD)은 이 문서와 저장소에 적지 않고 Render 환경 변수와 각자 PC의 `server/.env.render`(Git 제외)에만 둔다.

```text
브라우저 ──HTTPS──> Vercel(화면, client/dist)
   │
   └─HTTPS──> Render(API, Node 24) ──TLS──> ADB(허용한 IP 만 접속)
```

## 1. 환경 변수

**Render**(PC의 `server/.env.render`에 같은 값을 적어 두고 한 번에 가져온다)

| 이름 | 값 |
| --- | --- |
| NODE_VERSION | 24 |
| JWT_SECRET | 배포용으로 새로 만든 32자 이상 임의 값(로컬 값 재사용 금지) |
| DEMO_PASSWORD | 팀이 정한 시연 계정 비밀번호(저장소 밖에서 공유). 시드 실행 때도 사용 |
| CLIENT_ORIGIN | Vercel 운영 주소와 로컬 화면 주소를 쉼표로(예: `https://pathfolio.vercel.app,http://localhost:5173`, 끝에 `/` 없음) |
| ORACLE_USER | ADB 앱 계정 이름(`pathfolio`) |
| ORACLE_PASSWORD | ADB 앱 계정 비밀번호 |
| ORACLE_CONNECT_STRING | ADB의 TLS 접속 문자열 전체(`(description= ... )`, 따옴표 없이) |
| REFLECTION_RELEASED_TERMS | `2024/1,2024/2,2025/1,2025/2`(시연 예시, [SETUP.md](SETUP.md)) |

`PORT`는 Render가 정하므로 넣지 않는다. ADB의 ADMIN 비밀번호와 `ORACLE_ADMIN_PASSWORD`는 서버가 쓰지 않으므로 Render에 넣지 않는다.

**Vercel**

| 이름 | 값 |
| --- | --- |
| VITE_API_BASE_URL | `https://<API 주소>/api/v1` |

## 2. 처음 한 번 설정

### 2-1. ADB 만들기(OCI 콘솔)

1. Oracle AI Database, Autonomous AI Database, Create Autonomous AI Database
2. Workload type: Transaction Processing, Always Free 켜기, 데이터베이스 버전 26ai
3. ADMIN 비밀번호 입력(12~30자, 대문자, 소문자, 숫자 포함, 큰따옴표와 `admin` 제외)
4. Network access: Secure access from allowed IPs and VCNs only, Add my IP address로 작업 PC의 IP 추가
5. Require mutual TLS (mTLS) authentication 끄기(허용 IP를 먼저 넣어야 끌 수 있음)
6. 만든 뒤 Database connection에서 TLS authentication을 TLS로 바꾸고 `_tp` 줄의 접속 문자열을 복사해 `ORACLE_CONNECT_STRING`에 사용

### 2-2. 앱 계정 만들기(ADB의 Database actions, SQL)

ADMIN으로 접속해 한 번 실행한다. 비밀번호 규칙은 2-1과 같고 `pathfolio`를 넣을 수 없다.

```sql
CREATE USER pathfolio IDENTIFIED BY "<앱 계정 비밀번호>" DEFAULT TABLESPACE data QUOTA UNLIMITED ON data;
GRANT CREATE SESSION, CREATE TABLE, CREATE SEQUENCE, CREATE VIEW, CREATE PROCEDURE, CREATE TRIGGER TO pathfolio;
```

### 2-3. 스키마와 시연 데이터

2-4의 Start Command가 서버를 시작하기 전에 스키마와 시연 데이터를 넣으므로 따로 할 일은 없다. 무료 Render에는 셸이 없어, 직접 넣어야 할 때(예: `DEMO_PASSWORD`를 바꾼 뒤)만 PC에서 아래 명령을 실행한다. 시드는 DB의 모든 데이터를 지우고 다시 넣는다.

```powershell
node --env-file=server/.env.render server/db/migrate.js
```

```powershell
node --env-file=server/.env.render server/db/seed.js
```

### 2-4. API 서버(Render)

1. dashboard.render.com에서 New, Web Service, Public Git Repository에 `https://github.com/juheunee/Pathfolio` 입력, Connect
2. 아래 표대로 입력하고 환경 변수는 `server/.env.render` 내용을 가져온다.

| 항목 | 값 |
| --- | --- |
| Region | Singapore(만든 뒤에는 바꿀 수 없음) |
| Branch | `main` |
| Root Directory | 비워 둠 |
| Build Command | `npx --yes pnpm@12 install --frozen-lockfile --filter server` |
| Start Command | `node server/db/migrate.js && node server/db/seed.js --if-changed && node server/src/index.js`(새 마이그레이션, 바뀐 시드 적용 후 서버 시작) |
| Instance Type | Free |
| Health Check Path | `/api/v1/health` |

3. 첫 배포는 ADB가 Render의 접속을 막아 실패한다. 서비스 화면 오른쪽 위 Connect, Outbound의 IP 대역을 ADB의 Access control list에 CIDR block으로 추가한다. 이 대역은 같은 리전의 다른 Render 서비스와 함께 쓰므로 앱 계정 비밀번호를 길게 정한다.
4. Manual Deploy, Deploy latest commit으로 다시 배포하고 `https://<API 주소>/api/v1/health` 200 확인

5. 자동 배포 연결: Render 서비스 Settings의 Deploy Hook 주소를 GitHub 저장소 비밀 값 `RENDER_DEPLOY_HOOK_URL`로 등록한다. 주소를 아는 사람은 누구나 배포를 요청할 수 있으므로 문서, 채팅, 커밋에 적지 않고, 유출되면 Render에서 Regenerate hook으로 바꾼 뒤 다시 등록한다. 아래 명령을 실행하고 나오는 입력란에 주소를 붙여넣는다.

```powershell
gh secret set RENDER_DEPLOY_HOOK_URL --repo juheunee/Pathfolio
```

### 2-5. 화면(Vercel, 저장소 소유자 계정)

개인 계정 저장소는 소유자만 Vercel에 연결할 수 있다.

1. vercel.com에 GitHub로 로그인, Add New, Project, `Pathfolio` Import
2. Root Directory: `client`(설치, 빌드 명령은 `client/vercel.json`이 pnpm 12로 지정)
3. Environment Variables: `VITE_API_BASE_URL` = `https://<API 주소>/api/v1`
4. Deploy, 끝나면 운영 주소(Domains)를 Render의 `CLIENT_ORIGIN`에 추가하고 Save and deploy
5. Settings, Node.js Version: 24.x

`client/vercel.json`의 rewrites가 `/roadmaps` 같은 하위 주소 새로고침을 `index.html`로 보낸다. PR 미리보기 주소는 `CLIENT_ORIGIN`과 달라 API 호출이 CORS로 막힌다(화면만 확인).

## 3. 확인

- `https://<운영 주소>/roadmaps` 새로고침 시 404 없음
- `https://<API 주소>/api/v1/health` 200
- `https://<API 주소>/api/v1/health/db` 200(DB까지 확인. 멈췄으면 503)
- 운영 주소에서 시연 계정 4개 로그인, 홈 표시
- 다른 주소의 요청은 CORS 차단: `curl.exe -s -o NUL -D - -H "Origin: https://example.com" https://<API 주소>/api/v1/health`에 `Access-Control-Allow-Origin` 줄 없음
- 15분 넘게 두었다가 다시 접속해도 약 1분 뒤 정상 응답

## 4. 화면 개발에서 시험 API 쓰기

화면만 개발하면 로컬 Oracle 없이 시험 API를 부를 수 있다(Render의 `CLIENT_ORIGIN`에 `http://localhost:5173`이 있어야 함). 저장소 맨 위 폴더에서 PowerShell로 실행한다. 시험 DB는 팀이 함께 쓰므로 시연 계정 데이터를 지우는 작업은 하지 않는다.

```powershell
$env:VITE_API_BASE_URL = "https://<API 주소>/api/v1"; pnpm dev:client
```

## 5. main 변경 반영

main에 병합되면 화면은 Vercel이, API 서버는 GitHub Actions의 `deploy-api` 작업이 자동 배포한다. `deploy-api`는 CI 검사를 모두 통과했을 때만 Render에 배포를 요청하므로 화면보다 몇 분 늦게 반영된다.

- 새 마이그레이션은 Render가 서버를 시작하기 전에 적용한다. 이미 적용한 파일은 건너뛴다.
- 마이그레이션이 실패하면 새 서버를 시작하지 않아 배포가 실패로 끝나고 이전 버전이 계속 응답한다.
- 이전 버전이 잠시 새 스키마로 동작하므로 마이그레이션은 칸, 테이블 추가처럼 기존 코드가 깨지지 않는 변경으로 작성한다.
- 시드 파일(`server/db`의 `.js`, `.json`. `migrate.js`, `community-fixture.js` 제외)이 바뀐 배포에서는 **DB의 모든 데이터를 지우고** 새 시드로 다시 채운다. 사이트에서 만든 로드맵, 글도 지워지고 로그인이 풀린다. 주석만 바꿔도 바뀐 것으로 본다.
- 시드 파일이 그대로면 배포하거나 서버가 잠들었다 깨어나도 데이터를 유지한다. 마지막으로 넣은 시드의 지문은 `schema_migrations`의 `seed:` 행에 있다.
- 시드는 한 트랜잭션이라 중간에 실패하면 기존 데이터가 그대로 남고, 배포가 실패로 끝나 이전 버전이 계속 응답한다.
- 사이트에서 만든 데이터를 지켜야 하는 기간(심사, 시연)에는 Start Command에서 `node server/db/seed.js --if-changed && ` 부분을 뺀다. 그동안 바뀐 시드는 다시 넣은 뒤 첫 배포에서 반영된다.
- 자동 배포가 안 되면 Render에서 Manual Deploy, Deploy latest commit을 실행한다.

## 6. 문제 해결

- 서버 로그: Render 서비스 화면의 Logs. 서버 오류, 로그인 제한, 2초 넘게 걸린 요청은 `[요청] GET /api/v1/roadmaps/:id 500 120ms`처럼 주소 종류, 결과, 걸린 시간만 남는다.
- Render의 Health Check Path는 `/api/v1/health`로 둔다. DB 확인 주소로 바꾸면 DB가 잠시 멈췄을 때 Render가 서버까지 계속 다시 시작한다.
- `[DB 연결 오류]`: ADB가 정지됐는지(7일 동안 쓰지 않으면 정지, 콘솔에서 Start), Access control list에 Render IP 대역이 있는지, 접속 문자열이 전부 들어갔는지 확인
- 배포 기록에 `마이그레이션 완료` 없이 `ORA-` 오류: 마이그레이션 실패. Oracle은 DDL을 문장마다 확정하므로 앞 문장이 남아 있을 수 있어, 적용된 문장을 확인해 DB를 정리한 뒤 다시 배포
- 배포 기록에 `마이그레이션 완료` 뒤 `시드 완료`나 `시드 변경 없음`이 없이 오류: 시드 실패. 기존 데이터는 그대로이므로 원인을 고쳐 다시 배포
- `deploy-api` 작업 실패: `RENDER_DEPLOY_HOOK_URL` 등록 여부와 주소 확인
- PC에서 migrate가 접속하지 못함: 인터넷이 바뀌면 PC IP도 바뀌므로 Access control list에 현재 IP를 다시 추가
- 첫 접속이 느림: 무료 서비스는 15분 동안 요청이 없으면 잠들고 다시 켜지는 데 약 1분. 시연 직전에 미리 접속
