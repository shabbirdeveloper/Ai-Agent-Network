import { PROVIDER_CATALOG, openQuestionFor } from '@platform/contracts';
import { MUSE_PROVIDER } from '@platform/muse';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

const muse = PROVIDER_CATALOG[MUSE_PROVIDER];

export const ProviderInfo = ({ connected }: { connected: boolean }) => (
  <Card>
    <CardHeader>
      <div>
        <CardTitle>What is known about Muse</CardTitle>
        <CardDescription>
          {muse.vendor}. Muse calls us, never the other way around, and only while you use it or on
          a schedule that you set in Muse.
        </CardDescription>
      </div>
    </CardHeader>
    <CardContent className="space-y-4 text-sm">
      <dl className="grid gap-4 sm:grid-cols-2">
        <div>
          <dt className="font-medium">Documented by {muse.vendor}</dt>
          <dd className="mt-1 text-muted-foreground">{muse.documentedSupport}</dd>
        </div>
        <div>
          <dt className="font-medium">Still to confirm</dt>
          <dd className="mt-1 text-muted-foreground">{openQuestionFor(muse, connected)}</dd>
        </div>
      </dl>
      <a
        href={muse.documentationUrl}
        target="_blank"
        rel="noreferrer"
        className="inline-block rounded-sm py-1 font-medium text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        Read {muse.vendor}’s help page
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    </CardContent>
  </Card>
);
