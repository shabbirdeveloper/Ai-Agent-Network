/** The faint orbit lines on every dark hub surface. Decorative. */
export function Orbits({ wide = false }: { wide?: boolean }) {
  return (
    <svg
      viewBox={wide ? '0 0 1000 200' : '0 0 320 820'}
      preserveAspectRatio={wide ? 'xMaxYMid slice' : 'xMidYMid slice'}
      aria-hidden="true"
      focusable="false"
      className="pointer-events-none absolute inset-0 size-full text-hub-orbit"
    >
      {wide ? (
        <>
          <g fill="none" stroke="currentColor" strokeOpacity="0.2">
            <ellipse cx="850" cy="110" rx="210" ry="120" transform="rotate(-14 850 110)" />
            <ellipse cx="910" cy="60" rx="150" ry="70" transform="rotate(-24 910 60)" />
          </g>
          <g fill="currentColor" className="max-sm:hidden">
            <circle cx="646.2" cy="160.8" r="3" />
            <circle cx="866.1" cy="145.9" r="3" />
          </g>
        </>
      ) : (
        <>
          <g fill="none" stroke="currentColor" strokeOpacity="0.2">
            <ellipse cx="150" cy="250" rx="185" ry="120" transform="rotate(-38 150 250)" />
            <ellipse cx="170" cy="520" rx="260" ry="150" transform="rotate(-28 170 520)" />
          </g>
          <g fill="currentColor">
            <circle cx="116" cy="129" r="3.5" />
            <circle cx="236" cy="334" r="3.5" />
            <circle cx="76" cy="700" r="3.5" />
          </g>
        </>
      )}
    </svg>
  );
}
