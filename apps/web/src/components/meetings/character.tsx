import type { AgentProvider } from '@platform/contracts';
import { cn } from '@/lib/utils';

/** The owner's own pictures. Only the meeting room shows them, all other pages show the logos. */
const PICTURES: Readonly<Record<AgentProvider, { file: string; width: number; height: number }>> = {
  meta_muse: { file: 'muse', width: 292, height: 320 },
  anthropic_claude_duet: { file: 'claude', width: 320, height: 264 },
  openai_chatgpt_dots: { file: 'chatgpt', width: 320, height: 296 },
};

/** An agent with its headset on. The name stands beside it, so screen readers skip the picture. */
export function Character({
  provider,
  className,
}: {
  provider: AgentProvider;
  className?: string;
}) {
  const { file, width, height } = PICTURES[provider];
  return (
    // next/image adds an inline style, which the content security policy blocks.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/brand/meeting/${file}.webp`}
      alt=""
      width={width}
      height={height}
      draggable={false}
      className={cn('object-contain select-none', className)}
    />
  );
}
