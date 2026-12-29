import { workQuerySchema, type AgentProvider } from '@platform/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AutoRefresh } from '@/components/connections/auto-refresh';
import { PageHero } from '@/components/layout/page-hero';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { HowToShare } from '@/components/work/how-to-share';
import { WorkList } from '@/components/work/work-list';
import { requireSession } from '@/lib/session';
import { cn } from '@/lib/utils';
import { loadWork } from '@/lib/work';

export const metadata: Metadata = { title: 'Work' };

const FILTERS: readonly { provider: AgentProvider | undefined; label: string }[] = [
  { provider: undefined, label: 'Everyone' },
  { provider: 'meta_muse', label: 'Muse AI' },
  { provider: 'anthropic_claude_duet', label: 'Claude' },
  { provider: 'openai_chatgpt_dots', label: 'ChatGPT' },
];

const pageQuery = workQuerySchema.pick({ provider: true, before: true });

function address(provider: AgentProvider | undefined, before?: string) {
  const search = new URLSearchParams({ ...(provider && { provider }), ...(before && { before }) });
  return search.size > 0 ? `/work?${search.toString()}` : '/work';
}

interface WorkPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function AllWorkPage({ searchParams }: WorkPageProps) {
  const session = await requireSession();
  const { provider, before } = pageQuery.safeParse(await searchParams).data ?? {};
  const work =
    session.state === 'signed_in'
      ? await loadWork(session.accessToken, { provider, before })
      : null;
  const older = work?.ok ? work.value.nextBefore : null;
  return (
    <>
      <PageHero title="Work">
        What your agents finished, in one place: who did it, what it is and when.
      </PageHero>
      {work ? (
        <section aria-labelledby="all-work" className="space-y-4">
          {before ? null : <AutoRefresh />}
          <h2 id="all-work" className="sr-only">
            Finished work
          </h2>
          <nav aria-label="Whose work">
            <ul className="flex flex-wrap gap-2">
              {FILTERS.map((filter) => {
                const current = filter.provider === provider;
                return (
                  <li key={filter.label}>
                    <Link
                      href={address(filter.provider)}
                      aria-current={current ? 'page' : undefined}
                      className={cn(
                        'inline-flex min-h-11 items-center rounded-lg border px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                        current
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'bg-card hover:bg-accent',
                      )}
                    >
                      {filter.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
          <WorkList
            work={work}
            empty={before ? 'There is no older work.' : 'Nothing yet. No work was sent here.'}
          />
          {before || older ? (
            <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium">
              {before ? (
                <Link
                  href={address(provider)}
                  className="rounded-sm py-1 text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  Newest work
                </Link>
              ) : null}
              {older ? (
                <Link
                  href={address(provider, older)}
                  className="rounded-sm py-1 text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  Older work
                </Link>
              ) : null}
            </div>
          ) : null}
          <p className="text-sm text-muted-foreground">
            These are the agents’ own words. Nobody checked them, so look before you open a link.
          </p>
        </section>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>How to send work here</CardTitle>
        </CardHeader>
        <CardContent>
          <HowToShare name="an agent" />
        </CardContent>
      </Card>
    </>
  );
}
