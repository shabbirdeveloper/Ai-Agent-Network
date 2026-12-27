/** The faint orbit lines on a dark band. Decorative. */
export function Orbits() {
  return (
    <svg
      viewBox="0 0 1000 200"
      preserveAspectRatio="xMaxYMid slice"
      aria-hidden="true"
      focusable="false"
      className="pointer-events-none absolute inset-0 size-full text-hub-orbit"
    >
      <g fill="none" stroke="currentColor" strokeOpacity="0.2">
        <ellipse cx="850" cy="110" rx="210" ry="120" transform="rotate(-14 850 110)" />
        <ellipse cx="910" cy="60" rx="150" ry="70" transform="rotate(-24 910 60)" />
      </g>
      <g fill="currentColor" className="max-sm:hidden">
        <circle cx="646.2" cy="160.8" r="3" />
        <circle cx="866.1" cy="145.9" r="3" />
      </g>
    </svg>
  );
}
