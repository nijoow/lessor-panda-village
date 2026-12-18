# 레파빌리지

- 레파와 레미가 일상을 보내는 강가 마을을 산책하는 3D 웹 게임
- 방문자가 남긴 쪽지와 실시간 채팅으로 소통

[마을 둘러보기](https://lessor-panda-village.vercel.app)

![마을의 낮](public/images/readme/village-day.png)

<p align="center">
  <img src="public/images/readme/village-night.png" width="49%" alt="마을의 밤" />
  <img src="public/images/readme/village-walk.gif" width="49%" alt="산책하는 모습" />
</p>

## 주요 기능

- 추천 이름을 고르거나 직접 지은 닉네임으로 입장하는 빨간 목수건의 래서판다 방문객
- 걷기·달리기·점프·벤치 앉기
- 레파·레미의 일상과 인사, 강 건너 대잎 쉼터 산책
- 산책하며 찾은 기념품 4종은 이 브라우저의 가방에 보관
- 대나무 숲에서 죽순 수확
- 방명록·실시간 채팅
- 그래픽 품질 자동·수동 조절
- 서버 연결이 끊겨도 불러온 마을 산책

## 기술

Next.js · React · TypeScript · React Three Fiber · Three.js · Zustand · Supabase · Tailwind CSS

## 실행

```sh
pnpm install
pnpm dev
```

- Node.js 22 이상
- 채팅과 쪽지를 사용하려면 `.env.local`에 `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`를 설정하고 Supabase 익명 로그인을 활성화
- 환경변수 없이 마을 화면만 실행 가능
- DB 변경은 `supabase/migrations`에 추가하고 클라이언트보다 먼저 적용

## 개발

- `pnpm lint`, `pnpm test:client`, `pnpm build`로 코드와 빌드를 검증한다.
- `pnpm test:world-db`는 격리 DB에서 권한을 검사한다. `pnpm world:verify`는 실제 계정을 생성하므로 테스트용 Supabase 프로젝트에서 실행한다.
- `pnpm visitor:rebuild`는 방문객의 원본 리그에서 근거리·중거리·원거리 모델을 다시 만든다. `pnpm scenery:optimize`는 경관 모델을 생성하고 검증한다.

### 레파·레미 주민 모델

- Blender 원본: `assets/player/source/canon-stride-v9.4/Atelier*.blend`
- 게임 GLB: `public/models/player/canon-stride-v9.4/`. 모바일은 `distance/`의 경량본을 사용한다.
- 재출력: `scripts/canon-player/export_atelier.py`의 사용법을 따라 새 파일로 출력하고, 교체 시 `atelierModelProfiles.ts`의 해시도 갱신한다.
- 방문자 조작 모델은 주민과 별도로 관리한다.
