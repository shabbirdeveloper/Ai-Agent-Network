'use client';

import { Activity, Cable, FileCheck2, Mic, Unplug } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { ProviderLogo } from '@/components/agents/provider-logo';
import { cn } from '@/lib/utils';

const ITEMS = [
  { href: '/agents', label: 'Agents', icon: Unplug },
  { href: '/work', label: 'Work', icon: FileCheck2 },
  { href: '/meetings', label: 'Meetings', icon: Mic },
  { href: '/connections', label: 'Connections', icon: Cable },
  { href: '/integrations/muse', label: 'Muse AI', provider: 'meta_muse', startsGroup: true },
  { href: '/integrations/claude', label: 'Claude', provider: 'anthropic_claude_duet' },
  { href: '/integrations/chatgpt', label: 'ChatGPT', provider: 'openai_chatgpt_dots' },
  { href: '/status', label: 'System status', icon: Activity, startsGroup: true },
] as const;

/** A column on wide screens. On a phone one row that scrolls sideways, to leave room for the page. */
export function MainNav() {
  const pathname = usePathname();
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const row = list.current;
    const current = row?.querySelector<HTMLElement>('[aria-current]');
    if (!row || !current) return;
    // Only this row moves. scrollIntoView could also move the page.
    row.scrollLeft = current.offsetLeft - (row.clientWidth - current.offsetWidth) / 2;
  }, [pathname]);
  return (
    <nav aria-label="Main">
      <ul
        ref={list}
        className="relative flex [scrollbar-width:none] gap-1 overflow-x-auto px-4 md:flex-col md:overflow-visible md:px-0"
      >
        {ITEMS.map((item) => {
          const { href, label } = item;
          const current = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <li key={href} className={cn('shrink-0', 'startsGroup' in item && 'md:mt-5')}>
              <Link
                href={href}
                aria-current={current ? 'page' : undefined}
                className={cn(
                  'relative flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-gold',
                  current
                    ? 'bg-hub-foreground/12 before:absolute before:inset-x-3 before:bottom-0 before:h-0.75 before:rounded-full before:bg-gold md:before:inset-x-auto md:before:inset-y-2.5 md:before:left-0 md:before:h-auto md:before:w-0.75'
                    : 'text-hub-muted hover:bg-hub-foreground/6 hover:text-hub-foreground',
                )}
              >
                {'provider' in item ? (
                  // On white, because the marks may not be recoloured for a dark surface.
                  <span className="grid size-6 shrink-0 place-items-center rounded-md bg-card">
                    <ProviderLogo provider={item.provider} className="size-4" />
                  </span>
                ) : (
                  <span className="grid shrink-0 place-items-center max-md:hidden md:size-6">
                    <item.icon aria-hidden="true" className="size-4.5" />
                  </span>
                )}
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
