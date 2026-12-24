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
| ORACLE_CONNECT_STRING | ADB의 TLS 접속 문자열 전체(`"(description= ... )"`, 파일에서는 큰따옴표로 감쌈) |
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

### 2-3. 스키마와 시연 데이터(작업 PC)

무료 Render에는 셸이 없어 PC에서 ADB로 직접 실행한다. 시드는 DB의 모든 데이터를 지우고 다시 넣으므로 처음 한 번만 실행한다.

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
| Start Command | `node server/src/index.js` |
| Instance Type | Free |
| Health Check Path | `/api/v1/health` |

3. 첫 배포는 ADB가 Render의 접속을 막아 실패한다. 서비스 화면 오른쪽 위 Connect, Outbound의 IP 대역을 ADB의 Access control list에 CIDR block으로 추가한다. 이 대역은 같은 리전의 다른 Render 서비스와 함께 쓰므로 앱 계정 비밀번호를 길게 정한다.
4. Manual Deploy, Deploy latest commit으로 다시 배포하고 `https://<API 주소>/api/v1/health` 200 확인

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
- 운영 주소에서 시연 계정 4개 로그인, 홈 표시
- 다른 주소의 요청은 CORS 차단: `curl.exe -s -o NUL -D - -H "Origin: https://example.com" https://<API 주소>/api/v1/health`에 `Access-Control-Allow-Origin` 줄 없음
- 15분 넘게 두었다가 다시 접속해도 약 1분 뒤 정상 응답

## 4. 화면 개발에서 시험 API 쓰기

화면만 개발하면 로컬 Oracle 없이 시험 API를 부를 수 있다(Render의 `CLIENT_ORIGIN`에 `http://localhost:5173`이 있어야 함). 저장소 맨 위 폴더에서 PowerShell로 실행한다. 시험 DB는 팀이 함께 쓰므로 시연 계정 데이터를 지우는 작업은 하지 않는다.

```powershell
$env:VITE_API_BASE_URL = "https://<API 주소>/api/v1"; pnpm dev:client
```

## 5. main 변경 반영

화면은 main에 병합되면 Vercel이 자동 배포한다. API 서버는 저장소 주소로 연결해 자동 배포되지 않으므로 직접 반영한다.

1. 새 마이그레이션이 있으면 최신 `main`에서 2-3의 migrate 명령만 실행(시드는 사용자 데이터를 지우므로 실행하지 않음)
2. Render에서 Manual Deploy, Deploy latest commit

## 6. 문제 해결

- 서버 로그: Render 서비스 화면의 Logs
- `[DB 연결 오류]`: ADB가 정지됐는지(7일 동안 쓰지 않으면 정지, 콘솔에서 Start), Access control list에 Render IP 대역이 있는지, 접속 문자열이 전부 들어갔는지 확인
- PC에서 migrate가 접속하지 못함: 인터넷이 바뀌면 PC IP도 바뀌므로 Access control list에 현재 IP를 다시 추가
- 첫 접속이 느림: 무료 서비스는 15분 동안 요청이 없으면 잠들고 다시 켜지는 데 약 1분. 시연 직전에 미리 접속
