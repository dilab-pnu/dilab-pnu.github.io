# DI Lab @ PNU — 에셋·그림·MetaLab 오브젝트 도구 모음

웹사이트에 사용하는 고해상도 3D 결정 구조 렌더, 논문/연구 피규어, 구성원 스튜디오 프로필·3D 아바타 얼굴 UV, MetaLab 3D 오브젝트를 수정하거나 재사용하기 위한 스크립트 모음입니다.

## 폴더 구조

```text
tools/
├── figures/                    # 홈 Hero·Research·Software·행사 사진 생성/동기화 스크립트
│   ├── render_hero_li2mno3.py      # Blender Cycles: 단사정계 Li2MnO3 (assets/home_q3.webp)
│   ├── render_hero_argyrodite.py   # Blender Cycles: Li6PS5Cl 고체전해질 (assets/home_argyrodite.webp)
│   ├── render_hero_sac_con4.py     # Blender Cycles: Co-N4 단일원자 촉매 (assets/home_sac.webp)
│   ├── render_research_3d.py       # Research 탭 및 서브피규어용 3D 서브렌더 일괄 생성
│   ├── compose_research_figures.py # Matplotlib + 3D 합성 (research_p1..p4.webp, research_sub1..3.webp)
│   ├── build_software_assets.py    # Atomic Blender Studio 에셋 변환 (assets/abs_*.webp)
│   └── sync_event_photos.py        # Google Sites #photo 32개 행사 · 95장 전체 슬라이드 동기화
├── portraits/                  # 구성원 증명사진 · 3D 얼굴 UV 생성기
│   ├── unify_backgrounds.py        # 연구실 구성원 직급별 스튜디오 배경 톤 통일
│   └── bake_member_face_uv.py      # 신규 멤버 4:4.4 프로필 + 512x256 3D 아바타 얼굴 UV 생성
├── metalab/                    # MetaLab 3D 가상연구실 오프라인 텍스처 보조 스크립트
│   ├── build_kg_textures.py        # 지식그래프 텍스처 생성
│   └── render_floor_gi.py          # Blender Cycles 바닥 GI 베이킹 (assets/pg_floor_gi.jpg)
├── icons/                      # PWA 홈 화면 아이콘·favicon·manifest 생성기
│   └── build_pwa_assets.py         # apple-touch-icon.png, favicon.ico, manifest.webmanifest
└── domain/                     # 부산대 공식 도메인(dilab.pusan.ac.kr) DNS 확인 및 CNAME 전환 키트
    ├── activate_pnu_domain.py      # DNS 확인 후 CNAME + index.html canonical/OG URL 일괄 전환
    └── README.md                   # AX·정보화혁신본부 신청 입력값 · CNAME/역프록시 · GitHub Pages 가이드
```

## 자주 쓰는 작업 안내

### 1. MetaLab 3D 가구·연구존·아바타 수정/추가
- 모든 MetaLab 3D 오브젝트 빌더(`addDesk`, `addChair`, `addMonitor`, `addBookshelf`, `buildCobotStation`, `buildAmbientWestHpcCluster`, `buildResearchZones`, `createAvatar3D`, `buildAlumniHallOfFame`, `buildLabWorld`)는 [`js/metalab_objects.js`](../js/metalab_objects.js) 한 파일에 정리되어 있습니다.
- 새 가구나 장비를 추가할 때는 `js/metalab_objects.js`의 해당 빌더 함수를 수정하거나 `DILabMetaLabObjects` 네임스페이스로 노출된 공용 함수(`addDesk`, `addMonitor` 등)를 재사용하세요.

### 2. 신규 구성원 사진 + MetaLab 3D 아바타 얼굴 UV 생성
```bash
python tools/portraits/bake_member_face_uv.py --input path/to/portrait.jpg --id 15
```
- `assets/members_15.webp` (`582×640`)와 `assets/face_uv_15.jpg` (`512×256`, 상단 스튜디오 배경 제거)를 한 번에 생성합니다.

### 3. Hero / Research 3D 피규어 재렌더링 (Blender 5.2)
```bash
"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" -b -P tools/figures/render_research_3d.py
python tools/figures/compose_research_figures.py
```
- 중간 렌더 산출물은 `tools/_build/`에 저장되며 `.gitignore`로 Git 추적에서 제외됩니다.

### 4. PWA 아이콘·매니페스트 갱신
```bash
python tools/icons/build_pwa_assets.py
```
