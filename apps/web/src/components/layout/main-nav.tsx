'use client';

import { Activity, Cable, Mic, Unplug } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ProviderLogo } from '@/components/agents/provider-logo';
import { cn } from '@/lib/utils';

const ITEMS = [
  { href: '/agents', label: 'Agents', icon: Unplug },
  { href: '/meetings', label: 'Meetings', icon: Mic },
  { href: '/connections', label: 'Connections', icon: Cable },
  { href: '/integrations/muse', label: 'Muse AI', provider: 'meta_muse' },
  { href: '/integrations/claude', label: 'Claude', provider: 'anthropic_claude_duet' },
  { href: '/integrations/chatgpt', label: 'ChatGPT', provider: 'openai_chatgpt_dots' },
  { href: '/status', label: 'System status', icon: Activity },
] as const;

export function MainNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main">
      <ul className="flex flex-wrap gap-1 md:flex-col">
        {ITEMS.map((item) => {
          const { href, label } = item;
          const current = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={current ? 'page' : undefined}
                className={cn(
                  'flex min-h-11 items-center gap-2.5 rounded-md px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring',
                  current ? 'bg-secondary' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {'provider' in item ? (
                  <ProviderLogo provider={item.provider} className="size-4 shrink-0" />
                ) : (
                  <item.icon aria-hidden="true" className="size-4 max-sm:hidden" />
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
