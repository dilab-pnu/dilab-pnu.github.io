# 부산대 공식 도메인(`dilab.pusan.ac.kr`) 신청 및 전환 가이드

> **중요**: PNU DNS 등록이 완료되기 전까지 저장소 루트 `CNAME` 파일은 생성하지 않습니다. 현재 `https://dilab-pnu.github.io/` 서비스가 중단 없이 유지됩니다.

## 0. 공인 IP(NAT) 먼저 신청하기 (학생 신청 가능 · Mac Studio 유선 연결)

1. **맥 스튜디오 유선 랜선(Ethernet) 연결**: 와이파이(사설 대역·MAC 고정 어려움) 대신 연구실(공동연구기기동 311동 410B호) 벽면 유선 랜 포트로 연결합니다.
2. **사설 IP / 유선 MAC 주소 확인 (macOS 터미널)**:
   ```bash
   ipconfig getifaddr en0
   networksetup -listallhardwareports | grep -A2 "Ethernet"
   ```
3. **PNU AX·정보화혁신본부 → 서비스 신청 → 공인 IP(NAT) 신청** (학생 계정 신청 가능):
   - 장소: **공동연구기기동(311동) 410B호** (Data Intelligence Lab)
   - 개방 요청 포트: **`TCP 80` (HTTP), `TCP 443` (HTTPS)**
   - 사유: Data Intelligence Lab 공식 연구실 홈페이지 (`dilab.pusan.ac.kr`) 리버스 프록시 운영
4. **맥 스튜디오 상시 운영 및 자동 HTTPS 프록시 (`Caddy`)**:
   ```bash
   brew install caddy
   sudo pmset -a sleep 0 displaysleep 10 disablesleep 1 autorestart 1
   ```
   `/opt/homebrew/etc/Caddyfile`:
   ```caddyfile
   dilab.pusan.ac.kr {
       reverse_proxy https://dilab-pnu.github.io {
           header_up Host dilab-pnu.github.io
       }
   }
   ```
   `brew services start caddy` 실행 후 발급받은 공인 IP로 도메인 신청을 진행합니다.

## 1. PNU AX·정보화혁신본부 도메인 신청 정보

- 포털 URL: https://uitc.pusan.ac.kr/uitc/12149/subview.do
- 권장 신청 도메인명: **`dilab.pusan.ac.kr`** (약칭 `dilab.pnu.edu` 동시 요청 가능 시 추가)
- 연구실명 / 용도: **Data Intelligence Lab (강준희 교수 연구실) 공식 연구실 홈페이지**
- 담당 교수(책임자): 강준희 교수 (`j.kang@pusan.ac.kr`, 나노에너지공학과 / 공동연구기기동 311동 410B호 · 삼성산학협력관 508동 101호)

### Case A — 외부 호스팅(CNAME) 등록을 허용해 주는 경우 (가장 간단)
PNU DNS 관리자에게 아래 레코드 1줄 등록을 요청합니다:

```text
호스트(Subdomain): dilab.pusan.ac.kr
레코드 타입:       CNAME
대상(Target):      dilab-pnu.github.io
```

*(루트/APEX 호스트가 아닌 서브도메인 `dilab.pusan.ac.kr`이므로 GitHub Pages는 CNAME만으로 바로 연동되며 Let's Encrypt HTTPS 인증서가 자동 발급됩니다.)*

### Case B — 교내 공인 IP 등록만 허용하는 경우 (학내 서버/역프록시 경유)
학교 정책상 외부 `CNAME` 대신 부산대 교내 서버 IP(예: 연구실 워크스테이션/서버 공인 IP)만 등록해야 할 때는 해당 학내 서버(Nginx / Caddy)에서 HTTPS 리버스 프록시로 연결할 수 있습니다:

```nginx
server {
    listen 443 ssl http2;
    server_name dilab.pusan.ac.kr;

    # Certbot / PNU 인증서 경로 지정
    location / {
        proxy_pass https://dilab-pnu.github.io;
        proxy_ssl_server_name on;
        proxy_set_header Host dilab-pnu.github.io;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```
> Case B(학내 IP 리버스 프록시)를 쓸 때는 `dilab-pnu.github.io`로 프록시할 경우 저장소 루트에 `CNAME`을 두지 않거나(프록시가 `Host: dilab-pnu.github.io` 전달), 프록시가 `Host: dilab.pusan.ac.kr`을 전달할 때만 GitHub Pages `CNAME`을 설정하세요.

## 2. DNS 개통 확인 후 원커맨드 전환 (Case A / GitHub Pages 직결 시)

```bash
python tools/domain/activate_pnu_domain.py --domain dilab.pusan.ac.kr
```

이 스크립트는:
1. `dilab.pusan.ac.kr` DNS가 실제로 응답하는지 먼저 검증합니다(미개통 시 중단하여 기존 사이트 보호).
2. 개통이 확인되면 저장소 루트 `CNAME`을 생성하고 `index.html`의 `canonical` / `og:url` / `og:image`를 `https://dilab.pusan.ac.kr`로 갱신합니다.
3. 이후 `dilab-oauth-worker/worker.js`(이미 `https://dilab.pusan.ac.kr`, `https://dilab.pnu.edu` 허용 origin 추가 완료)가 Cloudflare Worker에 배포되어 있는지 확인하고, GitHub Repo Settings -> Pages에서 **Enforce HTTPS**를 활성화하면 전환이 끝납니다.
