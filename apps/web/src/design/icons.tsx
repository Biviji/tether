import type { SVGProps } from "react";

/**
 * Line icons from the design boards (20 x 20 grid, 1.6 stroke, round caps).
 * They draw in currentColor, so the parent's `color` decides how they look.
 */
type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Icon({ size = 20, strokeWidth = 1.6, children, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  );
}

export const FolderIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3 6.5A1.8 1.8 0 0 1 4.8 4.7h3.2l1.6 2h5.6a1.8 1.8 0 0 1 1.8 1.8v5.7a1.8 1.8 0 0 1-1.8 1.8H4.8A1.8 1.8 0 0 1 3 14.2z" />
  </Icon>
);

export const CodeIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M7.5 6.5L4 10l3.5 3.5M12.5 6.5L16 10l-3.5 3.5M11 5l-2 10" />
  </Icon>
);

export const GitIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="6" cy="5.5" r="1.8" />
    <circle cx="6" cy="14.5" r="1.8" />
    <circle cx="14" cy="8.5" r="1.8" />
    <path d="M6 7.3v5.4M14 10.3c0 2.3-2.2 2.9-8 3.2" />
  </Icon>
);

export const RunIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M6.5 4.8v10.4a.6.6 0 0 0 .9.5l8-5.2a.6.6 0 0 0 0-1l-8-5.2a.6.6 0 0 0-.9.5z" />
  </Icon>
);

export const MonitorIcon = (p: IconProps) => (
  <Icon strokeWidth={1.7} {...p}>
    <rect x="2.5" y="3.5" width="15" height="10" rx="2" />
    <path d="M7 17h6M10 13.5V17" />
  </Icon>
);

export const ChevronDownIcon = (p: IconProps) => (
  <Icon strokeWidth={2.2} {...p}>
    <path d="M4.5 8l5.5 5 5.5-5" />
  </Icon>
);

export const RefreshIcon = (p: IconProps) => (
  <Icon strokeWidth={1.8} {...p}>
    <path d="M15.5 10a5.5 5.5 0 1 1-1.6-3.9M15.5 4v3.5H12" />
  </Icon>
);

export const LockIcon = (p: IconProps) => (
  <Icon strokeWidth={1.7} {...p}>
    <rect x="4.5" y="9" width="11" height="7.5" rx="2" />
    <path d="M7 9V6.5a3 3 0 0 1 6 0V9" />
  </Icon>
);
