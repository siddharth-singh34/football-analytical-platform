import type { ReactNode } from 'react'

export function FootballPitch({ label, children }: { label: string; children?: ReactNode }) {
  return (
    <svg viewBox="0 0 110 72" role="img" aria-label={label} className="block h-auto w-full rounded-lg bg-sidebar-accent text-primary-text">
      <g fill="none" stroke="currentColor" strokeOpacity=".58" strokeWidth=".38">
        <rect x="3" y="3" width="104" height="66" rx="0.5" />
        <path d="M55 3v66 M3 16h16v40H3 M107 16H91v40h16 M3 27h6v18H3 M107 27h-6v18h6" />
        <circle cx="55" cy="36" r="9" />
        <path d="M19 29a9 9 0 0 1 0 14 M91 29a9 9 0 0 0 0 14" />
      </g>
      <g fill="currentColor" fillOpacity=".65">
        <circle cx="55" cy="36" r=".55" />
        <circle cx="14" cy="36" r=".55" />
        <circle cx="96" cy="36" r=".55" />
      </g>
      {children}
    </svg>
  )
}
