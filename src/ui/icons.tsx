/**
 * Inlined Lucide icons (https://lucide.dev, lucide-static v1.24.0, ISC).
 * Inlined because the plugin iframe's CSP forbids CDN loads; stroke uses
 * currentColor so the design tokens control icon color. Decorative by
 * default (aria-hidden) - pass a label via the parent control instead.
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

/** lucide: check */
export function CheckIcon(props: IconProps) {
  return (
    <LucideIcon {...props}>
      <path d="M20 6 9 17l-5-5" />
    </LucideIcon>
  );
}

/** lucide: link */
export function LinkIcon(props: IconProps) {
  return (
    <LucideIcon {...props}>
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </LucideIcon>
  );
}

/** lucide: search */
export function SearchIcon(props: IconProps) {
  return (
    <LucideIcon {...props}>
      <path d="m21 21-4.34-4.34" />
      <circle cx="11" cy="11" r="8" />
    </LucideIcon>
  );
}

/** lucide: list-checks */
export function ListChecksIcon(props: IconProps) {
  return (
    <LucideIcon {...props}>
      <path d="M13 5h8" />
      <path d="M13 12h8" />
      <path d="M13 19h8" />
      <path d="m3 17 2 2 4-4" />
      <path d="m3 7 2 2 4-4" />
    </LucideIcon>
  );
}

/** lucide: layout-grid */
export function LayoutGridIcon(props: IconProps) {
  return (
    <LucideIcon {...props}>
      <rect width="7" height="7" x="3" y="3" rx="1" />
      <rect width="7" height="7" x="14" y="3" rx="1" />
      <rect width="7" height="7" x="14" y="14" rx="1" />
      <rect width="7" height="7" x="3" y="14" rx="1" />
    </LucideIcon>
  );
}

/** lucide: activity */
export function ActivityIcon(props: IconProps) {
  return (
    <LucideIcon {...props}>
      <path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2" />
    </LucideIcon>
  );
}

/** lucide: gauge */
export function GaugeIcon(props: IconProps) {
  return (
    <LucideIcon {...props}>
      <path d="m12 14 4-4" />
      <path d="M3.34 19a10 10 0 1 1 17.32 0" />
    </LucideIcon>
  );
}

/** lucide: image */
export function ImageIcon(props: IconProps) {
  return (
    <LucideIcon {...props}>
      <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
      <circle cx="9" cy="9" r="2" />
      <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
    </LucideIcon>
  );
}

/** lucide: arrow-right */
export function ArrowRightIcon(props: IconProps) {
  return (
    <LucideIcon {...props}>
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </LucideIcon>
  );
}

/** lucide: circle-x */
export function CircleXIcon(props: IconProps) {
  return (
    <LucideIcon {...props}>
      <circle cx="12" cy="12" r="10" />
      <path d="m15 9-6 6" />
      <path d="m9 9 6 6" />
    </LucideIcon>
  );
}

/** lucide: clipboard */
export function ClipboardIcon(props: IconProps) {
  return (
    <LucideIcon {...props}>
      <rect width="8" height="4" x="8" y="2" rx="1" ry="1" />
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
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

/** lucide: maximize-2 */
export function Maximize2Icon(props: IconProps) {
  return (
    <LucideIcon {...props}>
      <path d="M15 3h6v6" />
      <path d="m21 3-7 7" />
      <path d="m3 21 7-7" />
      <path d="M9 21H3v-6" />
    </LucideIcon>
  );
}

/** lucide: minimize-2 */
export function Minimize2Icon(props: IconProps) {
  return (
    <LucideIcon {...props}>
      <path d="m14 10 7-7" />
      <path d="M20 10h-6V4" />
      <path d="m3 21 7-7" />
      <path d="M10 20v-6H4" />
    </LucideIcon>
  );
}

/** lucide: circle-minus */
export function CircleMinusIcon(props: IconProps) {
  return (
    <LucideIcon {...props}>
      <circle cx="12" cy="12" r="10" />
      <path d="M8 12h8" />
    </LucideIcon>
  );
}

/** lucide: circle-plus */
export function CirclePlusIcon(props: IconProps) {
  return (
    <LucideIcon {...props}>
      <circle cx="12" cy="12" r="10" />
      <path d="M8 12h8" />
      <path d="M12 8v8" />
    </LucideIcon>
  );
}
