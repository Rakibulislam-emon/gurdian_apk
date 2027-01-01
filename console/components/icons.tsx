import type { ReactNode, SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

function Icon({ children, className = "h-4 w-4", ...rest }: IconProps & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
      {...rest}
    >
      {children}
    </svg>
  );
}

/** Brand mark: a quiet radar/shield glyph inside a hairline tile. */
export function LogoMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" focusable="false" className={className}>
      <rect x="1" y="1" width="30" height="30" rx="9" fill="#0C121C" stroke="rgba(148,172,205,0.28)" />
      <path
        d="M9 20.5V13a7 7 0 0 1 14 0v7.5"
        fill="none"
        stroke="rgba(95,227,161,0.45)"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M12.5 20.5v-7a3.5 3.5 0 0 1 7 0v7"
        fill="none"
        stroke="#5FE3A1"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <circle cx="16" cy="17.4" r="1.9" fill="#5FE3A1" />
      <path d="M16 9.5V6.5" stroke="#5FE3A1" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export const IconBell = (p: IconProps) => (
  <Icon {...p}>
    <path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8" />
    <path d="M10.3 20a2 2 0 0 0 3.4 0" />
  </Icon>
);

export const IconImages = (p: IconProps) => (
  <Icon {...p}>
    <rect x="3" y="3" width="18" height="18" rx="3" />
    <circle cx="9" cy="9" r="1.6" />
    <path d="m21 15-4.5-4.5L7 20" />
  </Icon>
);

export const IconLogOut = (p: IconProps) => (
  <Icon {...p}>
    <path d="M9 21H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3" />
    <path d="m16 17 5-5-5-5" />
    <path d="M21 12H9" />
  </Icon>
);

export const IconSiren = (p: IconProps) => (
  <Icon {...p}>
    <path d="M7 18h10" />
    <path d="M6 21h12" />
    <path d="M8 18v-4a4 4 0 0 1 8 0v4" />
    <path d="M12 7V4.5" />
    <path d="m5.4 8.6-1.8-1.4" />
    <path d="m18.6 8.6 1.8-1.4" />
  </Icon>
);

export const IconStop = (p: IconProps) => (
  <Icon {...p}>
    <rect x="6.5" y="6.5" width="11" height="11" rx="2" />
  </Icon>
);

export const IconMapPin = (p: IconProps) => (
  <Icon {...p}>
    <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
    <circle cx="12" cy="10" r="2.8" />
  </Icon>
);

export const IconMapPinOff = (p: IconProps) => (
  <Icon {...p}>
    <path d="M8.6 3.5A8 8 0 0 1 20 10c0 2.2-1.2 4.4-2.7 6.3" />
    <path d="M15 15.6C13.4 17.7 12 19.4 12 19.4S6.2 14.9 4.5 10.9A7.9 7.9 0 0 1 6 5.9" />
    <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    <path d="m3 3 18 18" />
  </Icon>
);

export const IconBattery = (p: IconProps) => (
  <Icon {...p}>
    <rect x="2.5" y="7.5" width="16" height="9" rx="2.5" />
    <path d="M21.5 10.5v3" />
  </Icon>
);

export const IconWifi = (p: IconProps) => (
  <Icon {...p}>
    <path d="M2.5 9a15 15 0 0 1 19 0" />
    <path d="M5.5 12.5a10.5 10.5 0 0 1 13 0" />
    <path d="M8.6 16a6 6 0 0 1 6.8 0" />
    <circle cx="12" cy="19.2" r="0.9" fill="currentColor" stroke="none" />
  </Icon>
);

export const IconRadio = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="1.8" />
    <path d="M8.2 8.2a5.4 5.4 0 0 0 0 7.6" />
    <path d="M15.8 15.8a5.4 5.4 0 0 0 0-7.6" />
    <path d="M5.3 5.3a9.5 9.5 0 0 0 0 13.4" />
    <path d="M18.7 18.7a9.5 9.5 0 0 0 0-13.4" />
  </Icon>
);

export const IconCrosshair = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="7.5" />
    <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
    <path d="M12 2.5v4" />
    <path d="M12 17.5v4" />
    <path d="M2.5 12h4" />
    <path d="M17.5 12h4" />
  </Icon>
);

export const IconAlert = (p: IconProps) => (
  <Icon {...p}>
    <path d="M10.3 3.9 2.5 17.4A2 2 0 0 0 4.2 20.4h15.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
    <path d="M12 9v4.2" />
    <path d="M12 16.6h.01" />
  </Icon>
);

export const IconCheck = (p: IconProps) => (
  <Icon {...p}>
    <path d="m4.5 12.5 4.8 4.8L19.5 7" />
  </Icon>
);

export const IconX = (p: IconProps) => (
  <Icon {...p}>
    <path d="M6 6l12 12" />
    <path d="M18 6 6 18" />
  </Icon>
);

export const IconChevronDown = (p: IconProps) => (
  <Icon {...p}>
    <path d="m6 9 6 6 6-6" />
  </Icon>
);

export const IconUnlink = (p: IconProps) => (
  <Icon {...p}>
    <path d="M9 15 15 9" />
    <path d="M11 6.5 12.8 4.7a4 4 0 0 1 5.7 5.7L16.7 12" />
    <path d="M13 17.5l-1.8 1.8a4 4 0 0 1-5.7-5.7L7.3 12" />
  </Icon>
);

export const IconExternal = (p: IconProps) => (
  <Icon {...p}>
    <path d="M14 4h6v6" />
    <path d="M20 4 11 13" />
    <path d="M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10" />
  </Icon>
);

export const IconKey = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="8" cy="15" r="4" />
    <path d="m11 12 8.5-8.5" />
    <path d="m15.5 7.5 2.5 2.5" />
    <path d="M18 5l2 2" />
  </Icon>
);

export const IconMessage = (p: IconProps) => (
  <Icon {...p}>
    <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.5-4.9A8 8 0 1 1 21 12Z" />
    <path d="M8.5 10.5h7" />
    <path d="M8.5 13.5h4.5" />
  </Icon>
);

export const IconCamera = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 8.5h2.6L8 6h8l1.4 2.5H20a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9.5a1 1 0 0 1 1-1Z" />
    <circle cx="12" cy="13.5" r="3.2" />
  </Icon>
);

export const IconArrowLeft = (p: IconProps) => (
  <Icon {...p}>
    <path d="M19 12H5" />
    <path d="m11 6-6 6 6 6" />
  </Icon>
);

export const IconRadioTower = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="2" />
    <path d="M8 16a5.7 5.7 0 0 1 0-8" />
    <path d="M16 8a5.7 5.7 0 0 1 0 8" />
    <path d="M5 19a9.8 9.8 0 0 1 0-14" />
    <path d="M19 5a9.8 9.8 0 0 1 0 14" />
  </Icon>
);

export const IconPlus = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 5v14" />
    <path d="M5 12h14" />
  </Icon>
);

export const IconPencil = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
  </Icon>
);

export const IconLock = (p: IconProps) => (
  <Icon {...p}>
    <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" />
    <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
    <path d="M12 14.5v2.5" />
  </Icon>
);
