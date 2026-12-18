/** Where to stand: one head-to-feet outline shared by the photo step and both cameras. */
export function BodyGuide({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 300" className={className} fill="none" stroke="#fff" strokeOpacity=".8" strokeWidth="1.4" strokeLinecap="round" strokeDasharray="5 5" aria-hidden>
      <path d="M60 6c-10 0-16 8-16 19 0 9 4 16 9 20v9c-3 4-11 6-19 9-8 3-12 9-13 18l-6 45c-1 10-1 20 0 31 0 5 2 9 5 9s4-4 4-9l3-34 6-27c1 14 0 25-2 37-2 14-1 30 1 46l3 34c1 13 0 26 1 39l1 26c0 6-7 8-7 12 0 3 4 4 10 4 7 0 10-3 10-8l1-35 5-44 4-42 4 42 5 44 1 35c0 5 3 8 10 8 6 0 10-1 10-4 0-4-7-6-7-12l1-26c1-13 0-26 1-39l3-34c2-16 3-32 1-46-2-12-3-23-2-37l6 27 3 34c0 5 1 9 4 9s5-4 5-9c1-11 1-21 0-31l-6-45c-1-9-5-15-13-18-8-3-16-5-19-9v-9c5-4 9-11 9-20 0-11-6-19-16-19z" />
    </svg>
  );
}

/** Empty studio with the outline, for screens shown before there is a photo. */
export function GuideStage({ className = "", children }: { className?: string; children?: React.ReactNode }) {
  return (
    <div className={`theme-media relative grid place-items-center overflow-hidden rounded-[28px] bg-[radial-gradient(70%_60%_at_50%_38%,#3a322c,#171310)] shadow-e2 ${className}`}>
      <BodyGuide className="h-[84%]" />
      <div className="absolute inset-x-[16%] h-px animate-[scan_3.2s_ease-in-out_infinite] bg-[#fff]/70 shadow-[0_0_18px_2px_rgba(255,255,255,.45)] motion-reduce:hidden" aria-hidden />
      {children}
    </div>
  );
}

/** Photo left, controls right, from tablet up. Shared by MyTwin and Try on so switching never jumps. */
export const TWIN_LAYOUT = "grid gap-5 px-4 pb-10 md:grid-cols-2 md:items-center md:gap-8 md:px-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-10 lg:px-0";
export const TWIN_STAGE = "relative h-[min(60dvh,560px)] w-full md:h-[min(68dvh,680px)] lg:h-[clamp(460px,calc(100dvh-220px),760px)]";
export const TWIN_HEADING = "text-balance font-display text-[28px] font-bold leading-[1.15] tracking-[-0.02em] text-txt lg:text-[34px]";
