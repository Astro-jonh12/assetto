import React from "react";
import { cx } from "./styles";

export interface EmptyStateProps {
  /** One icon (24 px) */
  icon: React.ReactNode;
  /** One sentence: what will appear here and how to make it appear */
  children: React.ReactNode;
  /** The action that fills it, a `Button` */
  action?: React.ReactNode;
  className?: string;
}

/**
 * What an empty list shows: an icon in a quiet recessed disc, a short status line, and an optional action. It comes in
 * with the list's own reveal (`.lc-rise-in`), never on its own timer.
 */
export function EmptyState({ icon, children, action, className }: EmptyStateProps) {
  return (
    <div className={cx("lc-rise-in flex flex-col items-center gap-2.5 px-6 py-7 text-center", className)}>
      <span
        aria-hidden
        className="inline-flex size-12 items-center justify-center rounded-lc-knob bg-lc-well text-lc-slate inset-ring inset-ring-lc-line inset-shadow-lc-groove [&_svg]:size-6"
      >
        {icon}
      </span>
      <p className="lc-body m-0 max-w-[36ch] text-balance text-lc-slate">{children}</p>
      {action ? <div className="pt-1">{action}</div> : null}
    </div>
  );
}
