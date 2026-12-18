import type { ButtonHTMLAttributes } from "react";

/** Primary shopper button (gradient CTA, glass, ghost, danger). Re-exported by ui.tsx. */
export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "glass" | "ghost" | "danger" }) {
  const styles = {
    primary: "grad-cta text-white shadow-[0_10px_24px_-12px_rgba(122,48,20,.55)]",
    glass: "glass text-white",
    ghost: "text-txt/80 hover:text-txt",
    danger: "bg-red-600 text-white",
  }[variant];
  return (
    <button
      {...props}
      className={`press inline-flex min-h-12 items-center justify-center gap-2 whitespace-nowrap rounded-full px-5 font-semibold disabled:opacity-50 ${styles} ${className}`}
    />
  );
}
