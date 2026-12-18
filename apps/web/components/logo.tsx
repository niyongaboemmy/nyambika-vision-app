/** Nyambika logo, "One line": the N's last stroke runs on and draws its own circle. Masters: docs/design/logo/final. */
export function LogoMark({ className = "size-8" }: { className?: string }) {
  return (
    <svg viewBox="5 5 86 86" fill="none" aria-hidden="true" focusable="false" className={`shrink-0 text-brand ${className}`}>
      <path d="M29.5 65.5L40.6 35.5C43 29 50.4 29.6 50.8 36.500L52 59C52.4 66 59.500 66.600 62 60L71 35.500C74.500 26 67.87 13.79 57.19 11.13A38 38 0 1 0 84.87 57.19" stroke="currentColor" strokeWidth="8.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Mark + wordmark lockup for site headers and the footer. */
export function Logo({ mark = "size-8", text = "text-xl" }: { mark?: string; text?: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <LogoMark className={mark} />
      <span className={`font-brand font-extrabold leading-none tracking-tight ${text}`}>Nyambika</span>
    </span>
  );
}
