# 집 PC 작업 인계서 (HANDOFF_HOME.md)

> **작성 시각**: 2026-11-20 16:30 KST  
> **브랜치**: `main` (`origin/main` 동기화 완료)  
> **집에서 시작할 프롬프트**:  
> `/goal HANDOFF_HOME.md 읽고 Step 2(KS X 1001 상용 2,350자 잔여 Critical 110자 추가 압축)와 Step 3(syllable_overrides.js 글자별 정밀 보정 레이어 및 음절 에디터 구축)을 이어서 진행해줘.`

---

## 1. 집 PC 환경 준비 (2줄)
```powershell
git pull origin main
node server.js   # localhost:8080 실행 (별도 터미널 또는 백그라운드)
```

---

## 2. 오늘(2026-11-20) 완료된 근본 수정 내역 (`index.html`, `warehouse_centerlines.js`)
1. **21개 모음 전체(11,172자) 3단계 계열별 근본 수정**:
   - **이중 곁점 세로모음(`ㅕ·ㅖ·ㅑ·ㅒ`)**: `horizTickIndices` 경사 곁점 허용(`sy2 < 4.5`), `forceShiftY` 클램프 확장(`±3.5 → ±14.0`) + `tickForceShiftX` 동기화, `stem1BotY` 기반 `yTickLimit` 확장.
   - **복합모음(`ㅞ·ㅝ·ㅙ·ㅘ·ㅚ·ㅟ·ㅢ`)**: `jung_h` 가로획의 `tickY_C` 오정렬 차단 및 `yBarC` 직결 패스 추가, `isU`(`ㅝ·ㅞ·ㅟ`) 기둥 검출을 `b.jongY1` 이후로 이동 + 연속 잉크 추적, `ㅙ` `tickY_C` 해상도 독립 패딩(`Math.max(2, Math.round(R * 0.022))`), `vType==='C'` `splitX` 쌍자음 보호.
   - **기본모음(`ㅗ·ㅜ·ㅏ·ㅓ·ㅐ·ㅔ·ㅡ·ㅣ`)**: `isVertJungTick` 경사 허용(`spanX < 6.0`) + `ㅗ` 전용 `stemX_O`/`yBar` 정렬 패스, 초성 가로획(`ㅋ·ㅁ·ㅂ·ㅃ`) `maxShiftY = 5.0` 확장.
   - **결과**: 11,172자 `JungInk2` **974건 → 30건(-96.9%)**, `strict_syllable_audit.js` **0 / 155 issues (100% 통과)**.
2. **Voronoi 번짐·미채움·쌍자음 일반화 수정**:
   - `쳰(6→7)`·`웮(4→5)` 번짐 해소: `pinchCheckLy`를 `jongY1` 기준으로 보정 + 좌측 곁점 대역 보호 + `isJungVertStem` 폭 제한 해제 + 좌측 곁점 `firstStemX - 1.2` 정밀 절단.
   - `진`·`절` 2번획 미채움 해소: 전 구간 이탈점 법선 방향 잉크 중심 자동 안착 + 경량 평활화 + Step 4 `(A2)/(A3)` 선행 사선 주간선 보호 및 후속 가지획 역방향 반공간 양보 규칙 추가.
   - `썰`·`쪌`·`찐` 쌍자음 압축 해소: `vType === 'V'` `splitX` 탐색창을 `isDoubleCho`에서 모음 직전 대역으로 고정.
   - `설`·`선`·`실` `ㅅ` 상단 미채움 해소: `choY1` 스캔에서 `rLeft > 0.45` 과잉 필터 제거.
3. **Step 1 공통 Critical 버그 일괄 수정**:
   - `vType === 'V'` `choHasConn`(`ㄴ·ㄷ·ㄸ·ㄹ·ㅌ·ㅍ`) 상한을 `stemX_V` → `stem1Left - 2`로 교체하고 `isOnLeftTick` 예외 추가 (`내·대·래·태·패·때·녀·년·련·편` 등 600자+ 즉시 해소).
   - `isChoBottomH` 우측 한계를 `tickLeftX_L` / `stem1Left`로 제한 (`럼·렉` 해소), `ㅎ+ㅗ` `isOverOStem` 확장, 잉크 안착 경계(`choY2`/`jongY1`) 보호.

---

## 3. 현재 최신 전수 감사 현황 (`tools/full_11172_voronoi_audit.json`)
- **전체 11,172자 Critical**: `1,160자 → 565자 (-51.3%)`
  - `ZERO_OR_TINY_PIX`: `538자 → 92자 (-82.9%)`
  - `CROSS_PART_BLEED`: `677자 → 190자 (-71.9%)`
- **KS X 1001 상용 2,350자 Critical**: `220자 → 110자 (-50.0%)`
  - `ZERO_OR_TINY_PIX`: **8자** (`빰, 뺨, 뻠, 뼘, 삠, 쩌, 컬, 횰`)
  - `CROSS_PART_BLEED`: **47자** (`결, 꾜, 논, 돨, 떨, 똥, 똴, 로, 호, 혼, 홀` 등)
  - `OFF_INK_STROKE`: **35자** (`깔, 깜, 깟, 깡, 깥, 꺌, 낯, 덴` 등)
  - `DOUBLE_CHO_SQUASHED`: **22자** (`깨, 깬, 께, 껜, 때, 땍, 땔, 땜` 등 — 이중 세로모음 앞 폭 기준 `38` 재검토 필요)

---

## 4. 다음 작업 지시 (Step 2 & Step 3)

### Step 2: KS X 1001 상용 2,350자 잔여 Critical 110자 추가 일괄 압축
1. `tools/full_11172_voronoi_audit.json`의 `ksxDefectRows`에서 `sev === 'critical'` 110자를 클러스터링하여 공통 원인 수정:
   - `ZERO_OR_TINY_PIX` 8자 (`빰·뺨·뻠·뼘·삠`의 `ㅃ` 8번획, `쩌` 3번획, `컬` 3번획, `횰` 5번획) → **0자 목표**
   - `CROSS_PART_BLEED` 47자 (`결·돨·똴·밀·왈` `ㄹ`받침, `호·혼·홀·로` `ㅗ`기둥, `떨·똥·논` 등) → **10자 이하 목표**
   - `OFF_INK_STROKE` 35자 (`깔·깜·썩` `Cho_T3_ㄲ`/`Cho_T3_ㅆ`, `덴` `ㄴ`받침 등) → **10자 이하 목표**
2. 수정 후 `node tools/audit_full_11172_precision.js` 및 `node tools/strict_syllable_audit.js` 재실행 + 대표 수정 음절 컨택트 시트 육안 검증.

### Step 3: `syllable_overrides.js` 글자별 정밀 보정 레이어 & 음절 에디터 구축
1. `syllable_overrides.js` 파일 도입 (`window.SYLLABLE_OVERRIDES = { '음절': { strokes: [...] } }`) 및 `index.html`의 `Engine` 로드 파이프라인에 연동 (오버라이드가 존재하면 동적 변형을 건너뛰고 잠금 적용 → 다른 11,171자에 회귀 0%).
2. 기존 `view_150_warehouse_gallery_final.html`의 중심선 편집 UI를 참고해 **음절 전용 정밀 보정 에디터** (`syllable_override_editor.html`)를 구축하고, Step 2 이후에도 남는 상용 2,350자 잔여 불량 글자 목록을 자동으로 불러와 1클릭으로 확인·보정·저장할 수 있게 구성.

---

## 5. 주요 검증 명령어
- `node tools/strict_syllable_audit.js` (155자 실제 잉크 커버리지 — 현재 **0 issues**)
- `node tools/audit_voronoi_and_double_cho.js` (135자 Voronoi 소유권·쌍자음 빠른 하네스)
- `node tools/audit_full_11172_precision.js` (6워커 병렬 전체 11,172자 + 상용 2,350자 R=360 Voronoi 전수 감사, 약 4분)
- `node tools/record_vowel_verify.js <출력폴더> <글자1,글자2,...>` (라이브 애니메이션 `.webp` 영상 + `contact_sheet.png` 생성)
