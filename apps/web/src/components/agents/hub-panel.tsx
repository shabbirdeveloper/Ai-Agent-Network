interface HubPanelProps {
  appName: string;
  appLogo: string | null;
  connected: number;
  total: number;
}

const Orbits = () => (
  <svg
    viewBox="0 0 320 820"
    preserveAspectRatio="xMidYMid slice"
    aria-hidden="true"
    focusable="false"
    className="absolute inset-0 size-full text-hub-orbit"
  >
    <g fill="none" stroke="currentColor" strokeOpacity="0.2">
      <ellipse cx="150" cy="250" rx="185" ry="120" transform="rotate(-38 150 250)" />
      <ellipse cx="170" cy="520" rx="260" ry="150" transform="rotate(-28 170 520)" />
    </g>
    <g fill="currentColor">
      <circle cx="116" cy="129" r="3.5" />
      <circle cx="236" cy="334" r="3.5" />
      <circle cx="76" cy="700" r="3.5" />
    </g>
  </svg>
);

/** The product itself: the point that every agent connects to. */
export function HubPanel({ appName, appLogo, connected, total }: HubPanelProps) {
  return (
    <div className="relative isolate flex items-center gap-5 overflow-hidden rounded-2xl bg-hub bg-linear-to-br from-hub-from to-hub-to p-5 text-hub-foreground shadow-raised lg:w-56 lg:shrink-0 lg:flex-col lg:justify-center lg:text-center xl:w-64">
      <Orbits />
      {appLogo ? (
        // next/image adds an inline style, which the content security policy blocks.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={appLogo}
          alt=""
          width={570}
          height={500}
          fetchPriority="high"
          className="relative h-auto w-24 shrink-0 object-contain sm:w-28 lg:w-full"
        />
      ) : (
        <span
          aria-hidden="true"
          className="relative grid size-20 shrink-0 place-items-center rounded-2xl border border-hub-orbit/40 text-4xl font-bold lg:size-32 lg:text-6xl"
        >
          {Array.from(appName)[0]?.toUpperCase()}
        </span>
      )}
      <div className="relative min-w-0">
        <p className="text-xl leading-tight font-bold wrap-anywhere">{appName}</p>
        <p className="mt-1.5 text-hub-muted">
          {connected} of {total} connected
        </p>
      </div>
    </div>
  );
}
