interface HubPanelProps {
  appName: string;
  appLogo: string | null;
  connected: number;
  total: number;
}

/** The product itself: the point that every agent connects to. */
export function HubPanel({ appName, appLogo, connected, total }: HubPanelProps) {
  return (
    <div className="flex items-center gap-5 lg:w-56 lg:shrink-0 lg:flex-col lg:justify-center lg:text-center xl:w-72">
      {appLogo ? (
        // next/image adds an inline style, which the content security policy blocks.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={appLogo}
          alt=""
          width={570}
          height={500}
          fetchPriority="high"
          className="h-auto w-24 shrink-0 object-contain drop-shadow-2xl sm:w-28 lg:w-full"
        />
      ) : (
        <span
          aria-hidden="true"
          className="grid size-20 shrink-0 place-items-center rounded-2xl border border-hub-orbit/40 text-4xl font-bold lg:size-32 lg:text-6xl"
        >
          {Array.from(appName)[0]?.toUpperCase()}
        </span>
      )}
      <div className="min-w-0">
        <p className="text-xl leading-tight font-bold wrap-anywhere xl:text-2xl">{appName}</p>
        <p className="mt-1.5 text-hub-muted">
          {connected} of {total} connected
        </p>
      </div>
    </div>
  );
}
