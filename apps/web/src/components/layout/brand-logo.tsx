import { cn } from '@/lib/utils';

interface BrandLogoProps {
  appName: string;
  appLogo: string | null;
  className?: string;
}

/** The logo on the hub's green, or the name's first letter. Decorative: the name is always near. */
export function BrandLogo({ appName, appLogo, className }: BrandLogoProps) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl bg-hub bg-linear-to-br from-hub-from to-hub-to p-1.5 font-bold text-hub-foreground',
        className,
      )}
    >
      {appLogo ? (
        // next/image adds an inline style, which the content security policy blocks.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={appLogo} alt="" width={570} height={500} className="h-auto w-full" />
      ) : (
        Array.from(appName)[0]?.toUpperCase()
      )}
    </span>
  );
}
