import type { RegionCode } from "@nyambika/contracts/region-data";
import type { ReactNode } from "react";

const bars = (...rows: [number, number, string][]) => rows.map(([y, h, fill]) => <path key={y} d={`M0 ${y}h24v${h}H0z`} fill={fill} />);
const ART: Record<RegionCode, ReactNode> = {
  RW: <>{bars([0, 9, "#20a0dc"], [9, 4.5, "#fad201"], [13.5, 4.5, "#20603d"])}<circle cx="18.6" cy="4.5" r="2" fill="#e5be01" /></>,
  KE: <>{bars([0, 5.4, "#111"], [5.4, 0.9, "#fff"], [6.3, 5.4, "#bb1e10"], [11.7, 0.9, "#fff"], [12.6, 5.4, "#006600"])}<ellipse cx="12" cy="9" rx="2.5" ry="5" fill="#bb1e10" /><path d="M12 4v10" stroke="#fff" strokeWidth="0.8" /></>,
  UG: <>{bars([0, 3, "#111"], [3, 3, "#fcdc04"], [6, 3, "#d90000"], [9, 3, "#111"], [12, 3, "#fcdc04"], [15, 3, "#d90000"])}<circle cx="12" cy="9" r="3" fill="#fff" /><circle cx="12" cy="9" r="1.3" fill="#8a8a8a" /></>,
  TZ: <><path d="M0 0h24L0 18z" fill="#1eb53a" /><path d="M24 18H0L24 0z" fill="#00a3dd" /><path d="M0 18 24 0" stroke="#fcd116" strokeWidth="7" /><path d="M0 18 24 0" stroke="#111" strokeWidth="4.6" /></>,
};

/** A country's flag, drawn (emoji flags don't show on every phone). */
export const Flag = ({ code, className = "" }: { code: RegionCode; className?: string }) => (
  <svg aria-hidden viewBox="0 0 24 18" className={`h-[18px] w-6 shrink-0 rounded-[4px] ring-1 ring-black/10 ${className}`}>{ART[code]}</svg>
);
