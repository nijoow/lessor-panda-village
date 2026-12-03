import type { NextConfig } from "next";
import playerTransferFiles from "./src/constants/playerTransferFiles.json";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/api/player-model/*": [
      ".model-transfer/index.json",
      ...playerTransferFiles.map((file) => `.model-transfer/${file}.br`),
    ],
  },
  // 개발 도구 배지가 모바일 대화 버튼을 덮지 않게 한다.
  devIndicators: false,
  // 실행 터미널이 상위 폴더에 있어도 모듈을 이 프로젝트 안에서 해석한다.
  turbopack: {
    root: __dirname,
  },
};

export default nextConfig;
