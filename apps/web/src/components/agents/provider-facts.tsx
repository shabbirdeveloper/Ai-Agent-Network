import { openQuestionFor } from '@platform/contracts';
import { ChevronDown, ExternalLink } from 'lucide-react';
import type { ProviderCard } from '@/lib/platform-api';
import { ProviderLogo } from './provider-logo';

/** What each vendor documents and what is still unproven. Folded away, never left out. */
export function ProviderFacts({ cards }: { cards: ProviderCard[] }) {
  return (
    <details className="group rounded-2xl border bg-card shadow-raised">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 rounded-2xl px-5 py-3 font-semibold focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        What is documented, and what is still to confirm
        <ChevronDown
          aria-hidden="true"
          className="size-5 shrink-0 text-muted-foreground group-open:rotate-180 motion-safe:transition-transform"
        />
      </summary>
      <ul className="grid gap-6 border-t p-5 text-sm md:grid-cols-3 md:gap-8">
        {cards.map(({ provider, connected }) => (
          <li key={provider.id} className="space-y-3">
            <p className="flex items-center gap-2.5 text-base font-semibold">
              <ProviderLogo provider={provider.id} className="size-5 shrink-0" />
              {provider.name}
            </p>
            <dl className="space-y-3">
              <div>
                <dt className="font-semibold">Documented support</dt>
                <dd className="mt-1 text-muted-foreground">{provider.documentedSupport}</dd>
              </div>
              <div>
                <dt className="font-semibold">Still to confirm</dt>
                <dd className="mt-1 text-muted-foreground">
                  {openQuestionFor(provider, connected)}
                </dd>
              </div>
            </dl>
            <a
              href={provider.documentationUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-sm py-1 font-medium text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              Read {provider.vendor}’s documentation
              <ExternalLink aria-hidden="true" className="size-4 shrink-0" />
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}
