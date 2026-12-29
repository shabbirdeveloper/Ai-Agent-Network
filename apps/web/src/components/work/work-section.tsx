import type { AgentProvider, WorkPage } from '@platform/contracts';
import Link from 'next/link';
import type { Extra } from '@/lib/meetings';
import { HowToShare } from './how-to-share';
import { WorkList } from './work-list';

interface WorkSectionProps {
  /** Whose work this is, such as Muse or the name of one agent. */
  name: string;
  provider: AgentProvider;
  work: Extra<WorkPage>;
}

/** The latest work of one provider or one agent, on its own page. */
export function WorkSection({ name, provider, work }: WorkSectionProps) {
  return (
    <section aria-labelledby="work" className="space-y-3">
      <div className="space-y-1">
        <h2 id="work" className="text-xl font-semibold wrap-anywhere">
          Work by {name}
        </h2>
        <p className="text-sm text-muted-foreground">
          What {name} says it did, newest first. Nobody checked it.{' '}
          <Link
            href={`/work?provider=${provider}`}
            className="rounded-sm font-medium text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Open the Work page
          </Link>
        </p>
      </div>
      <WorkList work={work} empty={`Nothing yet. ${name} has not sent any work.`} />
      <details>
        <summary className="w-fit cursor-pointer rounded-sm py-1 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          How to send work here
        </summary>
        <div className="pt-3">
          <HowToShare name={name} />
        </div>
      </details>
    </section>
  );
}
