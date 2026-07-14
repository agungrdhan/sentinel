/**
 * Inlined Lucide icons (https://lucide.dev, lucide-static v1.24.0, ISC).
 * Inlined because the plugin iframe's CSP forbids CDN loads; stroke uses
 * currentColor so the design tokens control icon color. Decorative by
 * default (aria-hidden) — pass a label via the parent control instead.
 */

interface IconProps {
  size?: number;
  className?: string;
}

function LucideIcon(props: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={props.size ?? 16}
      height={props.size ?? 16}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={props.className}
      aria-hidden="true"
      focusable="false"
    >
      {props.children}
    </svg>
  );
}

/** lucide: loader-circle */
export function LoaderCircleIcon(props: IconProps) {
  return (
    <LucideIcon {...props}>
      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
    </LucideIcon>
  );
}

/** lucide: settings */
export function SettingsIcon(props: IconProps) {
  return (
    <LucideIcon {...props}>
      <path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915" />
      <circle cx="12" cy="12" r="3" />
    </LucideIcon>
  );
}

/** lucide: eye */
export function EyeIcon(props: IconProps) {
  return (
    <LucideIcon {...props}>
      <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" />
      <circle cx="12" cy="12" r="3" />
    </LucideIcon>
  );
}

/** lucide: arrow-left */
export function ArrowLeftIcon(props: IconProps) {
  return (
    <LucideIcon {...props}>
      <path d="m12 19-7-7 7-7" />
      <path d="M19 12H5" />
    </LucideIcon>
  );
}

/** lucide: refresh-cw */
export function RefreshCwIcon(props: IconProps) {
  return (
    <LucideIcon {...props}>
      <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
      <path d="M21 3v5h-5" />
      <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
      <path d="M8 16H3v5" />
    </LucideIcon>
  );
}

/** lucide: eye-off */
export function EyeOffIcon(props: IconProps) {
  return (
    <LucideIcon {...props}>
      <path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49" />
      <path d="M14.084 14.158a3 3 0 0 1-4.242-4.242" />
      <path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143" />
      <path d="m2 2 20 20" />
    </LucideIcon>
  );
}
