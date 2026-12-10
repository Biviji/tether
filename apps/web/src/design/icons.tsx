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

export const FileOutlineIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M5 2.5h6l4 4v11H5z" />
    <path d="M11 2.5v4h4" />
  </Icon>
);

export const PlusIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M10 4v12M4 10h12" />
  </Icon>
);

export const NewFileIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M5 3h7l3 3v11H5zM10 9v5M7.5 11.5h5" />
  </Icon>
);

export const NewFolderIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3 6.5A1.8 1.8 0 0 1 4.8 4.7h3.2l1.6 2h5.6a1.8 1.8 0 0 1 1.8 1.8v5.7a1.8 1.8 0 0 1-1.8 1.8H4.8A1.8 1.8 0 0 1 3 14.2zM10 8.8v4.4M7.8 11h4.4" />
  </Icon>
);

/** A pencil writing on a line: edit the name. */
export const RenameIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12.6 3.6a1.6 1.6 0 0 1 2.3 0l1.5 1.5a1.6 1.6 0 0 1 0 2.3L8.3 15.5 4.5 16.5l1-3.8z" />
    <path d="M11.2 5l3.8 3.8M11 16.5h5.5" />
  </Icon>
);

export const LinkIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M8.5 11.5a3 3 0 0 0 4.2 0l2.3-2.3a3 3 0 0 0-4.2-4.2l-.8.8M11.5 8.5a3 3 0 0 0-4.2 0L5 10.8a3 3 0 0 0 4.2 4.2l.8-.8" />
  </Icon>
);

export const TrashIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 5.5h12M8 5.5V4h4v1.5M5.5 5.5l.7 10.5h7.6l.7-10.5" />
  </Icon>
);

export const TargetIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="10" cy="10" r="4" />
    <path d="M10 2v3M10 15v3M2 10h3M15 10h3" />
  </Icon>
);

export const CollapseIcon = (p: IconProps) => (
  <Icon {...p}>
    {/* The board's chevrons met in the middle and read as an X; a gap and a centre line fix that. */}
    <path d="M6.5 3.5L10 6.5l3.5-3M6.5 16.5L10 13.5l3.5 3M4 10h12" />
  </Icon>
);

export const ExpandIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M6.5 6.5L10 3.5l3.5 3M6.5 13.5L10 16.5l3.5-3M4 10h12" />
  </Icon>
);

export const MoreIcon = (p: IconProps) => (
  <Icon strokeWidth={2.4} {...p}>
    <path d="M5 10h.01M10 10h.01M15 10h.01" />
  </Icon>
);

export const SearchIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="9" cy="9" r="5" />
    <path d="M13 13l3.5 3.5" />
  </Icon>
);

export const CloseIcon = (p: IconProps) => (
  <Icon strokeWidth={2} {...p}>
    <path d="M5 5l10 10M15 5L5 15" />
  </Icon>
);

export const ChevronUpIcon = (p: IconProps) => (
  <Icon strokeWidth={2.2} {...p}>
    <path d="M4.5 12.5l5.5-5 5.5 5" />
  </Icon>
);

export const ArrowUpIcon = (p: IconProps) => (
  <Icon strokeWidth={1.8} {...p}>
    <path d="M10 15.5v-11M5.5 9L10 4.5 14.5 9" />
  </Icon>
);

export const WarningIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M10 3.5l7 12.5H3z" />
    <path d="M10 8.5v3.2M10 14v.1" />
  </Icon>
);

export const CheckIcon = (p: IconProps) => (
  <Icon strokeWidth={2} {...p}>
    <path d="M4.5 10.5l3.5 3.5 7.5-8" />
  </Icon>
);

export const ChevronRightIcon = (p: IconProps) => (
  <Icon strokeWidth={2} {...p}>
    <path d="M8 4.5l5.5 5.5L8 15.5" />
  </Icon>
);

export const ChevronLeftIcon = (p: IconProps) => (
  <Icon strokeWidth={2} {...p}>
    <path d="M12 4.5L6.5 10l5.5 5.5" />
  </Icon>
);
