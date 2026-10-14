// SPDX-License-Identifier: EUPL-1.2
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 512 512" className={className} aria-hidden>
      <rect x="16" y="16" width="480" height="480" rx="112" fill="var(--primary)" />
      <circle cx="256" cy="168" r="56" fill="#FFF7EE" />
      <circle cx="160" cy="320" r="56" fill="#FFF7EE" opacity="0.92" />
      <circle cx="352" cy="320" r="56" fill="#FFF7EE" opacity="0.92" />
      <path
        d="M256 224 L176 286 M256 224 L336 286 M216 320 L296 320"
        stroke="#FFF7EE"
        strokeWidth="22"
        strokeLinecap="round"
      />
    </svg>
  );
}
