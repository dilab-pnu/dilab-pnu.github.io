# PEER_LOG — Antigravity × Claude 결정 기록

## [2026-12-19] YHIH 개편 R1 — 진단과 방향

| 항목 | 내용 |
| :--- | :--- |
| **제시 (Proposed)** | `Claude:` 권한 결함 B1~B4(cid로 신원 혼동, cid·표시 이름으로 소유권 판정, 확인·백업 없는 초기화)부터 수정 → 모바일·정리 → 다시 찾아올 이유. 코인 폐기 후 "연구 노트" 도장, 콘텐츠 C1~C10 제안 · `Gemini:` 독립 분석에서 경제 데이터를 클라이언트가 그대로 저장하는 문제와 JSON 절단 버그 확인 |
| **수용 (Accepted)** | Slice 1은 신뢰(권한 매트릭스 테스트를 먼저 작성). 프레임워크 재작성·맵 확장·레이드·LLM NPC 안 함. 번들러 없는 점진 모듈화 |
| **거절·수정 (Rejected / Modified)** | 없음(R2에서 일부 조정) |
| **합의 (Agreed)** | B1·B2·B3·B9를 코드에서 교차 확인. 신뢰 문제를 최우선으로 |

## [2026-12-19] YHIH 개편 R2 — 역제안(M1~M8)과 그래픽

| 항목 | 내용 |
| :--- | :--- |
| **제시 (Proposed)** | `Gemini:` 연구 노트·events 테이블 축소, 콘텐츠는 data.js에서 자동 연동, 랩 캘린더 게시판, 그래픽 G-A~G-D, 흡연 리스킨, 넷코드 후순위, 손대는 모듈만 분리, 방 관리 · `Claude:` 그래픽 진단 정정(실제 알베도 128px, 그림자 꺼져 있음, 노멀 Y 반전 의심, 지형 컬링 없음) |
| **수용 (Accepted)** | M1·M3·M6·M7 수용, M2·M4·M8은 수정 수용. Slice 0(G-A)~4 로드맵, G-A·G-B 수치 명세, 프리셋(모바일 Clean, 데스크톱 Shader) |
| **거절·수정 (Rejected / Modified)** | "안개 밖 노멀 끄기" 기각(밉맵이 이미 처리). 방 자동 해제 보류(휴학·파견자 위험) |
| **합의 (Agreed)** | 그래픽은 G-A를 즉시, G-B는 Slice 3, AO·그림자는 Slice 4. events 테이블 없이 guestbook 하나로 시작 |

## [2026-12-19] YHIH 개편 R3 — 흡연 확장(사용자 결정)

| 항목 | 내용 |
| :--- | :--- |
| **제시 (Proposed)** | `사용자:` 흡연은 유지하고 더 발전시킨다 · `Gemini:` 근거리 대화, 연기 고리, 외형, 분위기, 게시판 배치 · `Claude:` F1~F10(점화 세션, 좌표 통일, 연기 시스템 통합, 2인석, 연기 고리, 불 나누기, 외형 3종, 공용 재떨이, 조명 연동) |
| **수용 (Accepted)** | 담배 재고 대신 점화 세션. 신규 `smoke_fx`·`smoke_end` 메시지(구 클라이언트 호환). 일정 게시판은 흡연장에 설치 |
| **거절·수정 (Rejected / Modified)** | 근거리 대화 제외(동시 접속이 적어 대화가 끊김), 함께 앉기 효과는 불 나누기로 대체, 외형 해금 제외, 비·날씨 보류 |
| **합의 (Agreed)** | 공통 완료 조건: "코인 0인 신규 계정으로 흡연장에 앉아 E를 누르면 피울 수 있다" |

## [2026-12-19] YHIH 개편 R4 — 건축 권한과 311동

| 항목 | 내용 |
| :--- | :--- |
| **제시 (Proposed)** | `Gemini:` 복구 수단 먼저, 구역별 권한 단계, 3층 추가 검토 · `Claude:` 추가 구멍 확인(빈 방은 게스트도 편집 가능, 길에 set 후 del하면 영구 삭제, 멤버 블록에 작성자 기록 없음, 미니맵 예외) |
| **수용 (Accepted)** | 구획 분양 대신 멤버 공동 편집 + 작성자 기록 + 편집 저널 + 특정인 되돌리기. 개인 월드 64×64. 룸메이트(8실×2=16석). 2층 홀을 세미나실·라운지로 |
| **거절·수정 (Rejected / Modified)** | 3층 추가 보류(옥상 작품 이전 비용), 방 물리 분할 기각. 메인 월드 비행은 관리자만이라는 Claude 안 → **사용자 결정(전원 비행)으로 뒤집힘**(R5에서 반영) |
| **합의 (Agreed)** | 구멍 1(cid 권한 탈취)을 단독으로 즉시 수정. 서버가 신원·구역·점유·작성자·상한을 강제하고, 구역 정의는 `world-layout.js`로 공유 |

## [2026-12-19] YHIH 개편 R5 — 가구·블록·비행(사용자 결정)

| 항목 | 내용 |
| :--- | :--- |
| **제시 (Proposed)** | `사용자:` 모두 크리에이티브, 코인 없음, 비행 전원 허용, 자연 대신 현대적 블록·가구, 조잡한 가구 개선 · `Gemini:` 비행이 코드상 관리자 전용임을 확인(G:7710/7923/8892) · `Claude:` 블록 14종 숨김 + 18종 추가, 조잡 가구 6종 개선, 신규 22종, 성능 예산, 비행 개방 6단계 |
| **수용 (Accepted)** | 숨김은 ID·텍스처·서버 허용을 유지하고 인벤토리에서만 뺌. 가구는 ID·충돌 박스 유지. 광원·투명 플래그 일반화. 가구 지오메트리 병합을 신규 추가보다 먼저 |
| **거절·수정 (Rejected / Modified)** | R4 "메인 비행은 관리자만" → 사용자 결정으로 전원 허용. 남의 블록 삭제 규칙은 R4(허용 + 되돌리기)와 R5(금지)가 충돌 → 사용자 질문 1로 이관 |
| **합의 (Agreed)** | 최종 제안서를 `yhih_redesign_proposal.md`로 작성(Slice 0~4, 사용자 질문 8개). 구현은 Claude가 리드(primary가 만료되면 alt로 자동 전환) |

## [2026-12-19] YHIH Slice 0 구현·검수·배포 (보안 P0 + 그래픽 G-A + 전원 비행 + 미니맵)

| 항목 | 내용 |
| :--- | :--- |
| **제시 (Proposed)** | `Claude(primary):` Worker `cid` 권한 탈취 차단·소유권 검증(`matchesOwner`/`isSameVerifiedIdentity`)·빈 방 잠금·게스트 400블록 상한·흡연장 남쪽 보호 확장 + `yhih_core.js` 노이즈/노멀/거칠기/환경반사 1차 조정 + `game.js` 소유권·기본 구조 구현 후 5h 한도(16:50 리셋) 도달 · `Antigravity:` 나머지 비행 개방·모바일 하강 버튼·원격 부유 자세·미니맵 `bx1` 수정·14번 권한 매트릭스 테스트 마무리 + 독립 `research` 리뷰 |
| **수용 (Accepted)** | 독립 리뷰 Must 3건(`startHoldDeleteProp` 빈 방 잠금, 게스트 400블록 초과 시 클라이언트 롤백+토스트, `guardrail` 금속 처리 복구)과 Should 3건(월드 전환/착지 시 하강 버튼·입력 리셋, `prop_upsert` 중복 SQL 통합, `isMyOwnerKey`·쉼터 HUD 좌표 동기화) 전부 반영 |
| **거절·수정 (Rejected / Modified)** | 없음 (Naming Cleanup 0건 위반 확인) |
| **합의 (Agreed)** | `audit_smoke.test.mjs` 14/14 PASS, `yhih-multiplayer` Worker 라이브 배포(`105,256` bytes, SHA-256 일치), PR 머지 후 4.5시간 타이머(`~17:13 KST`)로 Slice 1 재개 |

## [2026-12-19] YHIH Slice 1A 구현·검수·배포 (신뢰·복구·스냅샷·룸메이트)

| 항목 | 내용 |
| :--- | :--- |
| **제시 (Proposed)** | `Claude(primary):` `diff_add` 작성자·시각 컬럼 및 `edit_log`(90일 보관)·`undo_actor`, 기본 구조물 보호·게스트/멤버 상한·타인 수정 보호, 가구 타입 허용 목록·상한·`nature_trophy` 관리자 전용, 청크 기반 `world_snapshots`/`world_snapshot_chunks`(리셋 전 자동 백업·목록·복원), `room_members`(룸메이트 최대 1명·16석), 클라이언트 초기화 텍스트 확인·4xx 롤백·`isRoomMember` 구현 + `node:sqlite` 테스트 7종 추가 |
| **수용 (Accepted)** | 독립 `research` 리뷰 Must 2건(`sinceTs`/`snapshotId` 엄격 숫자 파싱 `parseStrictNum`, 중도 `init` 수신 시 로컬 편집·앉기·게스트 블록 상태 초기화)과 Should 4건(`undoLastBlockEdit`·`prop_del` 4xx 롤백, 개인 월드 방문 게스트 TTL 기준 통일 `authState.isGuest && !isMyPersonalWorld()`, `edit_log` 90일 정리 테스트 순서 수정) 전부 반영 |
| **거절·수정 (Rejected / Modified)** | 없음 (Naming Cleanup 0건 위반 확인) |
| **합의 (Agreed)** | `audit_smoke.test.mjs` 21/21 PASS, `yhih-multiplayer` Worker 라이브 배포(`129,086` bytes, SHA-256 일치), PR 머지 후 즉시 Slice 1B(흡연 F1~F3 + `?perf=1` HUD) 진행 |

## [2026-12-19] YHIH Slice 1B 구현·검수·배포 (흡연 세션·통합 연기 풀·16m 컬링·`?perf=1` HUD)

| 항목 | 내용 |
| :--- | :--- |
| **제시 (Proposed)** | `Claude(primary->alt):` 코인 0 무료 점화 세션(`smokeSession`, 3분 연소·311동 실내 금지·서쪽 계단실 포함·`X` 끄기), `yhih_registry.js` 담배 가격 제거, `yhih_core.js` `createFxSystem` 스프라이트 풀 통합(2인자 `race.js`/`playground3d.js` 호환 유지·데스크톱 96/모바일 48), 원격 흡연 16m 컬링, Worker `smoke_puff` 참가자(403)·6회/10초 레이트 리밋(429) 및 `join` 흡연 플래그 정합, `?perf=1` 프레임 통계 오버레이 + 단위 테스트 5종 추가 |
| **수용 (Accepted)** | 독립 `research` 리뷰 Must 3건(3인칭 오른팔 포즈 갱신 후 불씨 좌표 읽기 + `applyLocalCameraAndAvatar` 흡연 시 오른팔 덮어쓰기 방지, `shouldShowHeldMesh()`로 맨손 슬롯 유령 블록 표시 수정, 데스크톱 포인터락 야외 `E` 흡연·버튼 힌트)과 Should 4건(일시정지 시 연소·연기 중단, `#perf-hud` `z-index: 5`로 도구 메뉴 가림 해소, `toggleSit` 시 `selectedProp` 해제, 리스폰 시 자동 소화·원격 `rocket_chair` 16m 컬링·미사용 필드 정리) 전부 반영 |
| **거절·수정 (Rejected / Modified)** | 없음 (Naming Cleanup 0건 위반 확인) |
| **합의 (Agreed)** | `audit_smoke.test.mjs` 26/26 PASS, `yhih-multiplayer` Worker 라이브 배포(`129,313` bytes, SHA-256 일치), PR 머지 후 Slice 1 완료 보고 및 Slice 2 진행 여부 확인 |

## [2026-12-19] YHIH Slice 2A 구현·검수·배포 (크리에이티브 정리·현대 블록 팔레트·모바일 가구 탭·게스트 가구 저장)

| 항목 | 내용 |
| :--- | :--- |
| **제시 (Proposed)** | `Claude:` 코인·상점·알바·송금·한정판·옥상이용권·광산/괴물 잔재 제거(`/api/econ`·`coin_send` 410), 쌍방 옵트인 PvP(기본 OFF), 패치노트 버전당 1회, 자연·광석 14종 숨김 + 현대 블록 18종 PBR 프리셋·11칸 핫바·`isLightBlock`/`isTransparentBlock` 일반화, 7개 현대 가구 분류, 모바일 캔버스 탭 가구 선택(7.5m·블록 차폐 검사), 게스트 개인 월드 가구 저장, 비행 착지 보정 + 단위 테스트 4종 추가 |
| **수용 (Accepted)** | 독립 `research` 리뷰 Must 5건(3인칭 `actVeh` ReferenceError 복구, 비관리자 `gun_shot` 403·`player_attack` 52m 사거리 수정, `setPropMenuOpen`에서 `renderPropMenu()` 재호출해 관리자 트로피 표시, 개인 월드 주인의 방문자 가구 이동·회전·삭제 허용, `wall_slate_blue`/`wall_teal`/`acoustic_ceiling` 높이맵 화이트 노이즈 제거)과 Should 5건(PBR 거칠기 하한 대비 복구, `specialAct`와 `selectedProp` 동시 표시, 멀티터치 탭 가드, `.hotbar-name` 말줄임, 메인 월드 게스트 가구 클라이언트 차단) 전부 반영 |
| **거절·수정 (Rejected / Modified)** | 없음 (Naming Cleanup 0건 위반 확인; vm 테스트 cross-realm 배열 비교 `Array.from` 보정) |
| **합의 (Agreed)** | `audit_smoke.test.mjs` 30/30 PASS, `yhih-multiplayer` Worker 라이브 배포(`124,077` bytes, SHA-256 일치), PR 머지 후 즉시 Slice 2B(흡연 F4~F7·개인 월드 64×64/3단계·311동 공용공간) 진행 |

## [2026-12-19] YHIH Slice 2B 구현·검수·배포 (흡연 F4~F7·개인 월드 64×64/3단계·311동 공용공간)

| 항목 | 내용 |
| :--- | :--- |
| **제시 (Proposed)** | `Claude:` 흡연장 2인석 18석 + 원격 겹쳐 앉기 방지, 연기 고리 타이밍 미니 스킬(`smoke_fx`·8회/10초 제한), 2m 내 불 나누기, 자판기 무료 스타일 3종(클래식·슬림·전자담배 + `smokeStyle` 동기화), 개인 월드 64×64(`-32..31`) + 방문자 3단계(`view`/`members`/`all`, 구 `allowVisitors` 호환), 공용 도로·광장·흡연장·포탈 13개 구역 1칸 보호 버퍼, 311동 1F 로비 안내판·방 문패 8개·서문→흡연장 지붕 연결로·2F 라운지·HPC 서버 코너·닫힌 문 충돌·56m 가구 거리 컬링 + 단위 테스트 7종 추가 |
| **수용 (Accepted)** | 독립 `research` 리뷰 Must 2건(빈 방 문패 초기 `sig: null`로 즉시 렌더, 3인칭 `localPlayerAvatar` `smokeStyle` 동기화)과 Should 5건(자판기 `KeyF`/`KeyE` 우선순위 분리 및 연기 고리 타이밍 보호, 원격 연기 고리 수신 시 일반 연기 억제·1.45s 지연, 닫히는 문 안 플레이어 탈출 허용, 가구 레이캐스터 숨겨진 원거리 가구 필터링·`init` 직후 컬링, `smoke_fx` 전역 `RATE_LIMITED_ACTIONS` 추가) 전부 반영 |
| **거절·수정 (Rejected / Modified)** | 없음 (Naming Cleanup 0건 위반 확인) |
| **합의 (Agreed)** | `audit_smoke.test.mjs` 37/37 PASS, `yhih-multiplayer` Worker 라이브 배포(`130,046` bytes, SHA-256 일치), PR 머지 후 Slice 2 전체 완료 보고 및 Slice 3 착수 여부 확인 |

## [2026-12-20] YHIH Slice 3A 구현·검수·배포 (교대 실험 1회차: Gemini 리드 / Claude 독립 리뷰 — 커뮤니티·콘텐츠·이미지 스토리지 B8)

| 항목 | 내용 |
| :--- | :--- |
| **제시 (Proposed)** | `Gemini(Antigravity):` 흡연장 랩 캘린더 게시판(`F8`, 멤버 전용 `dilab-oauth /calendar` 연동·건의 게시판 미노출) & 2F 세미나 스크린, 공용 일일 KST 재떨이(`F9` + `smoke_end` + 12개 꽁초 표시), 캠퍼스/개인 월드 방명록(`C1` + `guestbook_add`/`guestbook_del` + 개인 월드 방명록 스팟), "마지막 방문 이후" 카드, 1F 논문 포스터 홀(`C2`) & 최신 논문 축하 프레임(`C3`, `../js/data.js` 자동 연동), `prop_images` 콘텐츠 주소 해시 분리·`/api/prop-image` 불변 캐시·`imgRef=1` 지연 로딩(`B8`) + 단위 테스트 5종 추가 (`+1,664 / -91`, 9개 파일) |
| **수용 (Accepted)** | 독립 `Claude(opus/high)` 리뷰 Must 7건(`btnHudGuestbook` 미존재 `setToolsMenuOpen` 크래시 수정, 개인 월드 방명록 좌표 `z=9.0` 분리 및 최근접 우선/포스터 시선 판정, `/calendar` `credentials: "include"` 제거해 CORS 일치, 무인증 `GET /api/guestbook` 삭제, 삼탠바이미 지연 로딩 중 텍스트 편집 시 `activeSamtanImgTouched`/`activeSamtanImgHash`로 이미지 유실 방지, 흡연장 일정판 자판기 상단 오버헤드 `y=5.65` 배치로 통로 차단 해소, `/calendar` 비동기 로그아웃 레이스 가드)과 Should 12건(SHA-256 128-bit 해시, `smoke_end` 개인 월드·전자담배 제외 및 연소 `>=0.5`·작성자 레이트 리밋, KST 자정 롤오버 주기 갱신, `switchWorld` 상태 초기화, 7일 누적 편집 라벨 정정, `since-visit-card` 플레이 진입 후 표시·모바일 상단 배치, 로비 포스터 벽면 `x=1.96` 밀착, `guestbook` 작성자당 20건 상한 및 스냅샷 백업/복원 포함, 회귀 테스트 4종 보강) 전부 반영 |
| **거절·수정 (Rejected / Modified)** | 없음 (Naming Cleanup 0건 위반 확인; 1차 테스트 실행 시 38/42 → 테스트 3건 및 `guestbook_add` 빈 메시지 레이트 리밋 소모 버그 1건 수정 → 42/42 PASS) |
| **합의 (Agreed)** | `audit_smoke.test.mjs` 42/42 PASS, `yhih-multiplayer` Worker 라이브 배포(`142,880` bytes, SHA-256 일치, `/health` 200·`/api/prop-image?hash=bad` 400·`/api/guestbook` 404 확인), PR 머지 후 Slice 3B(`G-B` 32px PBR + 가구 병합/개편)는 다시 Claude 리드로 교대 예정 |

## [2026-12-20] YHIH Slice 3B 구현·검수·배포 (교대 실험 2회차: Gemini 리드 / Claude 독립 리뷰 — 그래픽 G-B 32px PBR + 가구 병합·개편 + 현대 가구 14종)

| 항목 | 내용 |
| :--- | :--- |
| **제시 (Proposed)** | `Gemini(Antigravity):` `yhih_core.js` 128px→32px 4×4 박스 평균 픽셀 정렬 PBR + 4단계 높이 양자화·최대 35° 노멀 클램프·선택적 맵(단순 매트 알베도 전용 / 대리석·금속 노멀 생략 / `race.js` 트랙 256px 유지) + 모바일 Clean(DPR 1.5)/데스크톱 Shader(DPR 1.75) 기본 프리셋, `props.js` 재질별 지오메트리 병합(`mergeGroupByMaterial`)·정적 가구 GPU 지오메트리 공유 캐시(`sharedPropGeo`)·스탠드 조명 `PointLight` 제거(발광 재질 전환), 조잡 가구 6종 리모델링(자판기·에스프레소·아케이드·트리플 데스크·Nature 트로피·화분 + 소파/의자 베벨), 현대 연구실 가구 14종 추가(작성 가능 화이트보드 포함), Worker `ALLOWED_PROP_TYPES` 동기화 + 실 Three.js r149 VM 기반 28종 전수 드로우콜·삼각형·바운딩박스 테스트 3종 추가 (`+1,448 / -358`, 9개 파일) |
| **수용 (Accepted)** | 독립 `Claude(opus/high)` 리뷰 Must 2건(빈백 시트 높이·숨겨진 쿠션 수정: `base.scale.y=0.50`·`seatDimple y=0.415`·`seatHeight=0.45`, `steel_grating` 컷아웃 임계값 25%→50%로 상향해 고체 비율 62.5%→~34% 복원)과 Should/Lean/Naming 9건(바 스툴 등받이 지지대 추가, 금속 난간 유리 2분할로 중앙 기둥 관통 해소, Nature 트로피 컵 바닥 `(0.0, 1.10)` 폐합, 화이트보드 모달 `aria-label`/`alt`/`placeholder` 동기화, 미사용 자판기·화분·물고기 재질 105줄 제거, `mergeGroupByMaterial` dispose 순서 이동, 회의 테이블 케이블 채널 flush, 병합 후 법선 단위 길이 및 흡연장 `noMerge` 24개 꽁초 회귀 테스트 추가, 마일스톤 주석/테스트명 정리) 전량 반영 |
| **거절·수정 (Rejected / Modified)** | Clean 프리셋 DPR 1.5(#7)는 승인된 제안서 §3 사양 그대로 유지 확인. `updateSamtanbymeScreen`은 기존 호출자 호환을 위해 `updatePropScreen` 별칭과 병행 유지 |
| **합의 (Agreed)** | `audit_smoke.test.mjs` 45/45 PASS (1차 실행부터 100% PASS), `yhih-multiplayer` Worker 라이브 배포(`143,103` bytes, SHA-256 일치, `/health` 200 확인), PR 머지로 Slice 3 전체 완료 |

## [2026-12-20] YHIH Slice 4A 구현·검수·머지 (최적 조합: Gemini 리드 / Claude 독립 리뷰 — 청크 면 병합·컬링·정점 AO·`diff` 공간 색인·데스크톱 그림자·흡연장 연기 색 F10)

| 항목 | 내용 |
| :--- | :--- |
| **제시 (Proposed)** | `Gemini(Antigravity):` `game.js` 청크 재질별 노출 면 컬링·균일 AO 그리디 병합·부드러운 모서리 정점 AO(`AO_CURVE=[1.0,0.86,0.72,0.56]`, 대각선 플립), 비청크 `blockMaterials` 백색 정점색(`ensureWhiteVertexColors`), `diffChunkIndex` 공간 색인(O(1) 3×3 청크 조회·대각선 코너 청크 무효화), 데스크톱 전용 실시간 태양 그림자(`PCFSoftShadowMap` 1024px, 모바일/Clean 꺼짐), `yhih_core.js` `spawnSmokePuff` 색 전달 + `getSmokeTint`(낮/노을/새벽/밤 및 흡연장 램프 연동 연기 색 `F10`) + 실 Three.js r149 VM 테스트 2종 추가 (`+781 / -137`, 7개 파일, Worker 변경 없음) |
| **수용 (Accepted)** | 독립 `Claude(opus/high)` 리뷰 Must 1건(`mainWorldOnlyGroup` 기본 가구 일괄 `applyPropShadowFlags` 적용)과 Should/Nice/Naming 8건(태양각 0.5° 양자화 + 라이트 공간 텍셀 스냅 + 지평선 페이드, 데스크톱 그림자 ON 시 `isBlobShadow` 자동 숨김, 패딩 `Uint8Array` `opaquePad` + 인라인 좌표 계산, 만료 게스트 블록 청크 일괄 재빌드, 원격 아바타·발광 블록 그림자, 잔디 다중 재질·음수 좌표 테스트, `FACE_AXES`·`getSmokeTint` 정리) 전량 반영 |
| **거절·수정 (Rejected / Modified)** | 없음 (메셔·AO·UV·와인딩·메모리·diff 색인 결함 0건) |
| **합의 (Agreed)** | `audit_smoke.test.mjs` 47/47 PASS (1차 실행 100% PASS), PR #151(`25fc3d9`) 머지 완료 → 즉시 Slice 4B 진행 |

## [2026-12-20] YHIH Slice 4B 구현·검수·배포 (최적 조합: Gemini 리드 / Claude 독립 리뷰 — 현대 가구 웨이브 2–3 9종·러그 통행·다인석·벽/천장 부착)

| 항목 | 내용 |
| :--- | :--- |
| **제시 (Proposed)** | `Gemini(Antigravity):` `props.js` 현대 가구 9종 추가(흄후드·현미경·3D 프린터·냉장고·정수기·흡연 유리 칸막이·통행 가능 러그[`walkable`]·천장 발광등[`mount:"ceiling"`, `PointLight` 0개]·벽걸이 TV[`mount:"wall"`, `isDisplay`, 3 드로우콜] — 총 37종), 소파/공원 벤치 2인석 `seatOffsets`, `walkable`/`mount` 가구 바닥 블롭 그림자 생략; `game.js` 러그 충돌·착지 제외, `getPropSeatCandidates` 회전 다인석·좌석별 점유 분리, 벽/천장 부착 미리보기·모달 분기, `CLIENT_VERSION="0.5.9"` + 캐시 버전 `20261220d`/`ed66`; Worker `ALLOWED_PROP_TYPES` 37종 동기화 + 테스트 48번 추가 (`+610 / -107`, 8개 파일) |
| **수용 (Accepted)** | 독립 `Claude(opus/high)` 리뷰 Must 4건(벽걸이 TV `rotateActiveProp` 45° 회전 및 회전 버튼 차단, 벽/천장 미조준 공중 배치 차단 `mountOk`+거부 토스트, 3D 프린터 빌드 플레이트 후면 밀착·측면 Y레일 2개 추가, 현미경 재물대 암 결합)과 Should/Nice/Naming 14건(좌석 정면 바라보기 `yaw: rotY + Math.PI` 및 `toggleSit` 적용·중복 `facing` 제거, 벽걸이 TV `currentHit.py` 데드코드 제거 및 낮은 벽 공중 이탈 방지, 안쪽 모서리 직교 벽 겹침 검사, 빈 벽걸이 TV `DI LAB · WALL TV` 브랜딩, 흄후드/냉장고/칸막이 세부 간극·치수 보정, 러그 `noCastShadow` 실그림자 제외, 실제 `SEAT_TAKEN` 상수 주입·전 카탈로그 바운딩박스·벽/천장/회전/모서리 VM 동작 테스트 보강, 마일스톤 식별자·주석 정리) 전량 반영 |
| **거절·수정 (Rejected / Modified)** | 냉장고 디스펜서 패널은 불투명 문(z=0.26..0.32) 내부 매립 대신 전면 패널(z=0.315) 유지하고 주석 정정. 기존 카탈로그 식물 잎 돌출(4~6cm)을 고려해 전체 루프는 +0.07m, 신규 9종은 +0.01m 엄격 바운딩박스 검증 적용 |
| **합의 (Agreed)** | `audit_smoke.test.mjs` 48/48 PASS (1차 실행 100% PASS), `yhih-multiplayer` Worker 선배포(`143,239` bytes, SHA-256 일치, `/health` 200 확인), PR 머지로 승인된 YHIH 개편 제안서 Slice 0~4 전 과정 완료 |

## [최종 수치 비교] Gemini vs. Claude 4 vs. 4 슬라이스 교대 스코어보드 (Slices 0–4B)

> **공정성 조건 메모**: Claude 리드(1A–2B, 4회)는 셸 실행 없는 `-Mode write` 작성 후 Gemini `research` 리뷰, Gemini 리드(3A–4B, 4회)는 직접 편집+즉시 셸/Three.js VM 테스트 작성 후 `Claude(opus/high)` 리뷰. 리뷰어 강도 차이(`Claude(opus/high)`가 mm~cm 단위 3D 부품 간극까지 전수 수계산)가 수치에 반영되어 있음.

| 슬라이스 | 리드 구현 | 독립 리뷰어 | Diff (`+ins/-del`, 파일) | 1차 테스트 통과율 | 리뷰 적발 (Must / Should / Naming) | 1k 변경줄당 Must | 주요 적발 버그 유형 |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| 0 (`v0.5.1`) | Claude + Gemini | Gemini | 혼합 | 14/14 (100%) | 3 / 3 / 0 | — | 빈 방 가구 잠금 누락, 게스트 400 롤백, 금속 플래그 |
| 1A (`v0.5.2`) | **Claude** | Gemini | +1,159 / -185 (7) | 20/21 (95.2%) | **2 / 4 / 0** | 1.49 | `Number("")===0` 강제 변환, 중도 `init` 잔여 상태 |
| 1B (`v0.5.3`) | **Claude** | Gemini | +661 / -287 (10) | 26/26 (100%) | **3 / 4 / 0** | 3.16 | 3인칭 팔 포즈 순서, 맨손 유령 블록, 포인터락 `E` |
| 2A (`v0.5.4`) | **Claude** | Gemini | +1,090 / -1,467 (10) | 29/30 (96.7%) | **5 / 5 / 0** | 1.96 | `ReferenceError: actVeh`, `gun_shot` 403/사거리, PBR 노이즈 |
| 2B (`v0.5.5`) | **Claude** | Gemini | +1,493 / -147 (9) | 37/37 (100%) | **2 / 5 / 0** | 1.22 | 빈 방 문패 `sig:""`, 3인칭 스타일 동기화, `E`/`F` 충돌 |
| 3A (`v0.5.6`) | **Gemini** | **Claude** (`opus/high`) | +1,664 / -91 (9) | 38/42 (90.5%) | **7 / 12 / 0** | 3.99 | 미존재 함수 호출, 교차 Worker CORS, 무인증 GET, 통로 충돌, 비동기 로그아웃 레이스, 이미지 덮어쓰기 |
| 3B (`v0.5.7`) | **Gemini** | **Claude** (`opus/high`) | +1,448 / -358 (9) | **45/45 (100%)** | **2 / 9 / 0(런타임)** | **1.11** | 빈백 좌석 침몰(14cm), 스틸 그레이팅 컷아웃 임계값(62.5%) — 크래시·누수 **0건** |
| 4A (`v0.5.8`) | **Gemini** | **Claude** (`opus/high`) | +781 / -137 (7) | **47/47 (100%)** | **1 / 5 / 2** | **1.09** | `mainWorldOnlyGroup` 기본 가구 그림자 누락 1건 — 메셔·AO·와인딩·메모리·색인 결함 **0건** |
| **4B (`v0.5.9`)** | **Gemini** | **Claude** (`opus/high`) | +610 / -107 (8) | **48/48 (100%)** | **4 / 7(+1) / 6(테스트·주석)** | 5.58 | 벽걸이 TV 회전/공중 배치 2건 + 3D 부품 공중 간극 2건(프린터 베드·레일, 현미경 재물대) — 크래시·보안 결함 **0건** |

### 최종 4 vs. 4 집계 요약
- **Claude 리드 (1A–2B, 4회)**: 총 `6,489줄`, Must 12건 (**1.85 / 1k줄**), Should 18건 (**2.77 / 1k줄**), 1차 테스트 평균 **98.0%**.
- **Gemini 리드 (3A–4B, 4회)**: 총 `5,196줄`, Must 14건 (**2.69 / 1k줄**, 3D cm 단위 부품 간극 3건 제외 시 기능/로직 **2.12 / 1k줄**), Should 33건 (**6.35 / 1k줄**), 1차 테스트 평균 **97.6%** (3B·4A·4B **3연속 100%**).
- **역할별 강점 결론**:
  - **Gemini 리드 강점**: 실시간 셸/Three.js VM 검증·Cloudflare/GitHub 배포 파이프라인 일괄 처리, 그래픽/메셔/성능 최적화(3B·4A 결함률 1.09~1.11/1k줄), 빠른 반복 속도.
  - **Claude 독립 리뷰 강점**: 실행 없이도 좌표 수계산으로 1cm 부품 공중 부유·회전/모서리 경계 조건·비동기 레이스·보안 노출을 정밀 적발.
  - **확정 최적 조합**: **Gemini 리드 구현(+실행 검증·배포) × Claude(`opus/high`) 독립 정적 리뷰** — 단, **Slice 4A 사후 장애 교훈(핫픽스)**: 리뷰 반영 2차 수정 시 추가한 `syncShadowSettings()` 조기 호출(`typeof const` TDZ `ReferenceError`)과 `updateDayNightCycle`의 `sunAngle` 오타(`theta`) 2건이 함수 단위 VM 테스트를 통과해 라이브 부팅 크래시로 이어짐 → **리뷰 반영 수정 후에는 반드시 실브라우저 부팅/콘솔 0오류 검증을 최종 게이트로 필수화**해야 함을 확인.
