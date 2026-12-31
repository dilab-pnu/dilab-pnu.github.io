# 부산대 공식 도메인(`dilab.pusan.ac.kr`) 신청 및 전환 가이드

> **운영 경고 (반드시 준수)**
> 1. PNU DNS 등록이 개통되기 전까지 저장소 루트 `CNAME` 파일은 생성하지 않습니다.
> 2. **Cloudflare 연구실 공용 계정 이전과 부산대 도메인 전환은 절대 동시에 진행하지 마세요.** 사이트 Origin이 `dilab-pnu.github.io`에서 `dilab.pusan.ac.kr`로 바뀌면 브라우저 `localStorage` 토큰, 180일 자동 로그인 세션, Web Push 구독, 설치된 모바일 PWA가 모두 초기화됩니다. 반드시 Cloudflare 계정 이전·안정화 완료 후 별도 작업으로 진행하세요.
> 3. 교내 워크스테이션(예: Mac Studio)을 통한 상시 리버스 프록시 방식은 단일 장애점(전원·네트워크·재부팅)이 되므로 권장하지 않습니다. 아래 **PNU DNS `CNAME` 직결** 방식을 표준으로 사용합니다.

## 1. PNU AX·정보화혁신본부 도메인 신청 정보

- 포털 URL: https://uitc.pusan.ac.kr/uitc/12149/subview.do
- 신청 도메인명: **`dilab.pusan.ac.kr`**
- 연구실명 / 용도: **Data Intelligence Lab (강준희 교수 연구실) 공식 연구실 홈페이지**
- 담당 교수(책임자): 강준희 교수 (`j.kang@pusan.ac.kr`, 나노에너지공학과 / 공동연구기기동 311동 410B호 · 삼성산학협력관 508동 101호)

PNU DNS 관리자에게 아래 `CNAME` 레코드 1줄 등록을 요청합니다:

```text
호스트(Subdomain): dilab.pusan.ac.kr
레코드 타입:       CNAME
대상(Target):      dilab-pnu.github.io
```

*(서브도메인 `dilab.pusan.ac.kr`은 GitHub Pages와 CNAME 직결 시 Let's Encrypt HTTPS 인증서가 자동 발급됩니다.)*

## 2. DNS 개통 확인 후 원커맨드 전환

```bash
python tools/domain/activate_pnu_domain.py --domain dilab.pusan.ac.kr
```

이 스크립트는:
1. `dilab.pusan.ac.kr` DNS가 실제로 응답하는지 먼저 검증합니다(미개통 시 중단하여 기존 사이트 보호).
2. 개통이 확인되면 저장소 루트 `CNAME`을 생성하고 `index.html`의 `canonical` / `og:url` / `og:image`를 `https://dilab.pusan.ac.kr`로 갱신합니다.
3. 이후 아래 3가지를 확인하면 전환이 완료됩니다:
   - `workers/dilab-oauth/src/lib/http.js`와 `workers/yhih-multiplayer/src/lib/constants.js`의 `ALLOWED_ORIGINS`에 `https://dilab.pusan.ac.kr`이 포함되어 있는지 확인(기본 포함됨).
   - `js/config.js`의 `siteOrigin`을 `https://dilab.pusan.ac.kr`로 갱신하고 `node tools/stamp.mjs --write` 실행.
   - GitHub Repo Settings → Pages에서 Custom domain 및 **Enforce HTTPS** 활성화, GitHub OAuth App의 Homepage URL을 `https://dilab.pusan.ac.kr/`로 갱신.
