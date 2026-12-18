# 레파빌리지

- 레파와 레미가 일상을 보내는 강가 마을을 산책하는 3D 웹 게임
- 방문자가 남긴 쪽지와 실시간 채팅으로 소통

[운영 마을 둘러보기](https://lessor-panda-village.vercel.app)

![마을의 낮](public/images/readme/village-day.png)

<p align="center">
  <img src="public/images/readme/village-night.png" width="49%" alt="마을의 밤" />
  <img src="public/images/readme/village-walk.gif" width="49%" alt="산책하는 모습" />
</p>

## 주요 기능

- 추천 이름을 고르거나 직접 지은 닉네임으로 입장하는 빨간 목수건의 래서판다 방문객
- 걷기·달리기·점프·벤치 앉기
- 레파·레미의 일상과 인사, 강 건너 대잎 쉼터 산책
- 산책 기념품 6종은 이 브라우저의 가방에 보관
- 꽃잎 배 나루, 저녁 나루와 반딧불 습지, 작은 작업실, 대숲 바람길, 처마 바람종
- 강가 벤치에서 두 구도로 촬영하고 PNG로 저장
- 대나무 숲에서 죽순 수확
- 방명록·실시간 채팅
- 그래픽 품질 자동·수동 조절
- 서버 연결이 끊겨도 불러온 마을 산책

## 기술

Next.js · React · TypeScript · React Three Fiber · Three.js · Zustand · Supabase · Tailwind CSS

## 실행과 조작

Node.js 22 이상과 pnpm을 사용한다.

```sh
pnpm install --frozen-lockfile
pnpm dev --hostname 127.0.0.1 --port 3000
```

- [레파빌리지 입장](http://127.0.0.1:3000/)에서 추천 이름을 고르거나 닉네임을 입력한다. 제목과 입장 버튼에는 로컬 메이플스토리체를 쓴다.
- WASD·방향키 또는 바닥 우클릭으로 이동하고 Shift로 달린다. Space는 점프, E는 상호작용이다. 터치 화면에서는 바닥이나 가까운 대상의 행동 버튼을 누른다.
- 지도에서 **길 안내**를 열어 목적지를 고른다. 강가 벤치에서 사진을 찍고 저녁 나루에서 습지로 왕복할 수 있다. 꽃잎 배는 물살이 셀수록 상류에서 띄운다.
- 로컬 브랜치와 운영 배포는 기능이 다를 수 있다. 개발 서버가 포트 바인딩 문제로 시작하지 않으면 포트 점유와 실행 권한을 확인한다. Turbopack 문제는 `pnpm dev --webpack`으로 구분한다.

## 연결 설정

환경변수가 없으면 혼자 산책할 수 있다. 기존 설정을 읽지 않고 실행하려면 아래처럼 프로세스에만 빈 값을 지정한다.

```sh
NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= pnpm dev --hostname 127.0.0.1 --port 3000
```

- 온라인 플레이에는 `.env.local`의 `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`(publishable key)와 Supabase 익명 로그인이 필요하다. 닉네임으로 입장하면 연결된 프로젝트에서 계정 생성과 프로필 저장이 일어날 수 있다. 검증에는 별도 테스트 프로젝트를 사용한다.
- 바람종은 `NEXT_PUBLIC_WIND_CHIME_SHARING=true`로 시작한 환경에서 최근 장식 5개를 읽고, 인증된 방문자가 고른 장식을 공유한다. 오프라인이거나 공유를 끈 환경에서는 기기에만 저장한다. 새 DB에는 `supabase/migrations/20261218091155_create_wind_chime_leaves.sql`을 적용하고 RLS와 권한을 확인한 뒤 공유를 켠다.
- 환경변수와 비밀 키는 Git에 넣지 않는다. 클라이언트용 변수에는 서버 권한 키를 사용하지 않는다.

## 검증

```sh
pnpm exec tsc --noEmit
pnpm lint
pnpm test:client
pnpm test:world-db
pnpm player:validate
pnpm scenery:validate
pnpm build
pnpm start --hostname 127.0.0.1 --port 3128
```

- Turbopack의 로컬 포트 바인딩이 제한된 환경에서는 `pnpm build --webpack`을 사용한다. 두 빌드 모두 모델의 Brotli 전송 파일을 준비한다.
- 별도 터미널에서 `PLAYER_TRANSFER_TEST_URL=http://127.0.0.1:3128 pnpm test:client`로 압축·바이트 범위 응답까지 확인한다. 주소가 없으면 HTTP 검사 하나는 건너뛴다.
- `test:world-db`는 메모리의 PGlite에서 SQL과 권한을 검사한다. `world:verify`는 실제 계정을 생성하므로 운영 프로젝트에서 실행하지 않는다.
- 브라우저에서는 닉네임 입력, 이동, 길 안내, 공간 왕복, 촬영, 재입장을 확인한다. 그래픽 통계는 설정과 `window.__PANDA_GRAPHICS__?.()`에서 본다. 터치 에뮬레이션과 실기기, 모의 채널과 실제 비공개 Realtime 접속은 따로 검증한다.

## 캐릭터와 경관

- 주민은 `assets/player/source/canon-stride-v9.4/Atelier*.blend`와 `public/models/player/canon-stride-v9.4/`의 GLB를 쓴다. 폭 740px 이하 또는 주 입력이 터치인 기기는 `distance/`만 쓴다. 데스크톱은 카메라 거리 38 초과에서 경량본으로, 30 미만에서 상세본으로 바꾼다.
- 재출력은 `scripts/canon-player/export_atelier.py`의 안내에 따라 새 파일로 한다. GLB를 교체하면 `src/lib/player/atelierModelProfiles.ts`의 SHA-256 앞 12자리, 전송 목록과 실제 요청을 확인한다. 주민 리그·접지·표정 검사는 `scripts/tests/resident-*.test.mjs`에 있다.
- 방문자는 `visitor-classic*.glb`와 `src/constants/visitorLods.json`을 쓴다. `pnpm visitor:rebuild`가 참조하는 `assets/player/source/repa-quality.glb`와 `scripts/visitor/head-*.bin`은 제작에 필요하다. `pnpm player:validate`는 공개 GLB 7개와 제작 입력을 대조한다. 원본·출처 기록은 `assets/player/originals`와 `assets/scenery/originals`에 로컬로만 보관한다.
- 경관 원본은 `assets/scenery/source`에 있다. `pnpm scenery:optimize`와 모델 재생성 명령은 파일을 바꾸므로 검사만 할 때는 실행하지 않는다.
