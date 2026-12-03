"use client";

import { Component, type ReactNode } from "react";
import Image from "next/image";

export function WorldFallback({ onRetry }: { onRetry: () => void }) {
  return (
    <section className="absolute inset-0 z-[110] flex items-center justify-center overflow-y-auto bg-[#fdfaf6]/65 p-4 backdrop-blur-xl">
      <div className="glass-premium max-h-[calc(100dvh-2rem)] w-full max-w-xl overflow-y-auto overscroll-contain rounded-3xl">
        <Image
          src="/images/village/riverbank.webp"
          alt="나무다리 너머 파란 지붕집이 보이는 강가"
          width={1536}
          height={1024}
          sizes="(max-width: 600px) 94vw, 576px"
          className="aspect-video w-full object-cover"
          preload
        />
        <div className="space-y-3 p-6 text-[#493b32]">
          <h1 className="text-xl">마을 화면을 열지 못했어</h1>
          <p className="text-sm leading-relaxed">
            3D 장면을 불러오지 못했어. 연결 상태를 확인하고 다시 열어봐.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={onRetry}
              className="min-h-11 rounded-lg bg-[#8b4935] px-5 text-white hover:bg-[#773d2b]"
            >
              다시 열기
            </button>
            <a
              href="/images/readme/village-walk.gif"
              className="glass-card flex min-h-11 items-center rounded-full border-white/50 px-5 text-[#493b32] hover:bg-white/40"
            >
              이전 마을 산책 보기
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}

export class WorldErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed)
      return <WorldFallback onRetry={() => window.location.reload()} />;
    return this.props.children;
  }
}
