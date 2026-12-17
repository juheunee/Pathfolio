# 공개 시험 URL 배포

화면은 Vercel, API 서버는 OCI Compute VM, DB는 OCI Autonomous Database(이하 ADB)에 둔다. 비밀 값(비밀번호, JWT_SECRET, DEMO_PASSWORD)은 이 문서와 저장소에 적지 않고 VM의 `server/.env`와 Vercel 설정에만 둔다.

```text
브라우저 ──HTTPS──> Vercel(화면, client/dist)
   │
   └─HTTPS──> VM: Caddy(443, 인증서 자동) ──> Node API(localhost:4000) ──TLS──> ADB
```

## 1. 환경 변수

**VM `server/.env`** (`chmod 600`으로 본인만 읽기)

| 이름 | 값 |
| --- | --- |
| PORT | 4000 |
| JWT_SECRET | VM에서 `openssl rand -base64 32`로 새로 만든 값(로컬 값 재사용 금지) |
| DEMO_PASSWORD | 팀이 정한 시연 계정 비밀번호(단톡방 등 저장소 밖으로 공유) |
| CLIENT_ORIGIN | Vercel 운영 주소와 로컬 화면 주소를 쉼표로(예: `https://pathfolio.vercel.app,http://localhost:5173`, 끝에 `/` 없음) |
| ORACLE_USER | ADB 앱 계정 이름(`pathfolio`) |
| ORACLE_PASSWORD | ADB 앱 계정 비밀번호 |
| ORACLE_CONNECT_STRING | ADB 콘솔의 TLS 접속 문자열 전체(`"(description= ... )"`, 큰따옴표로 감쌈) |

`ORACLE_ADMIN_PASSWORD`는 로컬 컨테이너 전용이라 넣지 않는다.

**Vercel 환경 변수**

| 이름 | 값 |
| --- | --- |
| VITE_API_BASE_URL | `https://<API 주소>/api/v1` |

## 2. 처음 한 번 설정

### 2-1. ADB 만들기(OCI 콘솔)

1. Oracle Database, Autonomous Database, Create Autonomous Database
2. Workload type: Transaction Processing, Always Free 켜기, 데이터베이스 버전은 23ai 이상(콘솔 표기 26ai 포함)
3. ADMIN 비밀번호 입력(12~30자, 대문자, 소문자, 숫자 포함)
4. Network access: Secure access from allowed IPs and VCNs only, 접근 허용 목록(ACL)에 VM 공인 IP(2-3에서 확인) 추가
5. Require mutual TLS(mTLS) authentication 끄기(ACL을 먼저 넣어야 끌 수 있음)
6. 만든 뒤 Database connection, TLS authentication: TLS 선택, `_low` 줄의 접속 문자열을 복사해 `ORACLE_CONNECT_STRING`에 사용

### 2-2. 앱 계정 만들기(ADB의 Database Actions, SQL)

ADMIN으로 접속해 한 번 실행한다. 비밀번호는 2-1 규칙을 따르고 큰따옴표 안에 넣는다.

```sql
CREATE USER pathfolio IDENTIFIED BY "<앱 계정 비밀번호>" DEFAULT TABLESPACE data QUOTA UNLIMITED ON data;
GRANT CREATE SESSION, CREATE TABLE, CREATE SEQUENCE, CREATE VIEW, CREATE PROCEDURE, CREATE TRIGGER TO pathfolio;
```

### 2-3. VM 만들기(OCI 콘솔)

1. Compute, Instances, Create instance
2. Image: Canonical Ubuntu 24.04, Shape: Always Free 대상(VM.Standard.A1.Flex 또는 VM.Standard.E2.1.Micro)
3. SSH 키: Generate a key pair for me, 개인 키 저장(분실 시 접속 불가)
4. 만든 뒤 인스턴스 화면의 Public IP 확인
5. 인스턴스의 Subnet, Security List, Add Ingress Rules: Source CIDR `0.0.0.0/0`, TCP, 대상 포트 `80`, 같은 방법으로 `443` 추가

### 2-4. VM에 서버 설치

SSH로 접속한다(`ssh -i <개인 키 파일> ubuntu@<Public IP>`).

```sh
# OCI Ubuntu 이미지는 22번 외 포트를 VM 방화벽이 막아 80, 443 허용
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo netfilter-persistent save

# Node.js 24, pnpm 12, git
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs git
sudo npm install -g pnpm@12

# 저장소와 서버 의존성
git clone https://github.com/juheunee/Pathfolio.git
cd Pathfolio
pnpm install --frozen-lockfile --filter server...
cp server/.env.example server/.env
nano server/.env   # 1장 표대로 채움
chmod 600 server/.env

# 스키마, 시연 데이터(시드는 모든 데이터를 지우고 다시 넣으므로 처음 한 번만)
pnpm db:migrate
pnpm db:seed

# API 서버 상시 실행
sudo cp deploy/pathfolio-api.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now pathfolio-api
curl http://localhost:4000/api/v1/health
```

### 2-5. HTTPS(Caddy)

API 주소는 도메인이 없으면 `<Public IP의 점을 하이픈으로>.sslip.io`(예: `1-2-3-4.sslip.io`)를 쓴다. 이 주소는 VM IP로 연결되고, Caddy가 Let's Encrypt 인증서를 자동으로 받는다.

```sh
sudo apt install -y debian-keyring debian-archive-keyring apt-transport-https curl
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo apt update && sudo apt install -y caddy

API_DOMAIN=1-2-3-4.sslip.io   # 실제 주소로 바꿈
sed "s/API_DOMAIN/$API_DOMAIN/" deploy/Caddyfile | sudo tee /etc/caddy/Caddyfile
sudo systemctl reload caddy
curl https://$API_DOMAIN/api/v1/health
```

### 2-6. 화면(Vercel, 저장소 소유자 계정)

개인 계정 저장소는 소유자만 Vercel에 연결할 수 있다. Hobby 요금제는 프로젝트 멤버를 둘 수 없어 설정 변경도 소유자 계정에서 한다.

1. vercel.com에 GitHub로 로그인, Add New, Project, `Pathfolio` Import
2. Root Directory: `client`(설치, 빌드 명령은 `client/vercel.json`이 pnpm 12로 지정)
3. Environment Variables: `VITE_API_BASE_URL` = `https://<API 주소>/api/v1`
4. Deploy, 끝나면 운영 주소(Domains)를 VM `server/.env`의 `CLIENT_ORIGIN`에 넣고 `sudo systemctl restart pathfolio-api`
5. Settings, General, Node.js Version: 24.x

`client/vercel.json`의 rewrites가 `/roadmaps` 같은 하위 주소 새로고침을 `index.html`로 보낸다. PR 미리보기 주소는 `CLIENT_ORIGIN`과 달라 API 호출이 CORS로 막힌다(화면만 확인).

## 3. 확인

- `https://<운영 주소>/roadmaps` 새로고침 시 404 없음
- `https://<API 주소>/api/v1/health` 200
- 운영 주소에서 시연 계정 로그인, 홈 표시
- 다른 주소의 요청은 CORS 차단: `curl -s -o /dev/null -D - -H "Origin: https://example.com" https://<API 주소>/api/v1/health`에 `Access-Control-Allow-Origin` 줄 없음
- VM 재시작(`sudo reboot`) 뒤 health 200

## 4. 화면 개발에서 시험 API 쓰기

화면만 개발하면 로컬 Oracle 없이 시험 API를 부를 수 있다(VM의 `CLIENT_ORIGIN`에 `http://localhost:5173`이 있어야 함). 저장소 맨 위 폴더에서 PowerShell로 실행한다. 시험 DB는 팀이 함께 쓰므로 시연 계정 데이터를 지우는 작업은 하지 않는다.

```powershell
$env:VITE_API_BASE_URL = "https://<API 주소>/api/v1"; pnpm dev:client
```

## 5. main 변경 반영

화면은 main에 병합되면 Vercel이 자동 배포한다. API 서버는 VM에서 아래를 실행한다. 새 마이그레이션이 있으면 `db:migrate`가 적용하고, 시드는 다시 실행하지 않는다(사용자 데이터 삭제).

```sh
cd ~/Pathfolio
git pull --ff-only
pnpm install --frozen-lockfile --filter server...
pnpm db:migrate
sudo systemctl restart pathfolio-api
```

## 6. 문제 해결

- 서버 로그: `journalctl -u pathfolio-api -n 50`, Caddy 로그: `journalctl -u caddy -n 50`
- `[DB 연결 오류]`: ADB가 정지됐는지(Always Free ADB는 7일 동안 쓰지 않으면 정지, 콘솔에서 Start), ACL에 VM IP가 있는지, 접속 문자열을 큰따옴표로 감쌌는지 확인
- 인증서 발급 실패: 보안 목록과 iptables의 80, 443 허용 확인
