import { SHARE_WORK_PROMPT } from '@platform/integration';
import { CopyBlock } from '@/components/integrations/copy-block';

/** Work arrives only when an agent sends it, so this says how to ask for that. */
export function HowToShare({ name }: { name: string }) {
  return (
    <div className="space-y-3 text-sm">
      <p className="max-w-prose text-muted-foreground">
        Work does not arrive by itself. When {name} has finished something for you, paste this in
        the same chat. It needs the permission to submit results.
      </p>
      <CopyBlock label="request to send work" text={SHARE_WORK_PROMPT.prompt} />
      <p className="max-w-prose text-muted-foreground">
        If {name} does not know share_work, start a new chat. In ChatGPT, first open Plugins, select
        your plugin and press Refresh.
      </p>
    </div>
  );
}
