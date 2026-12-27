'use client';

import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { ProviderView } from '@/lib/provider-views';
import { AgentChips, DocsLink, Facts, LogoTile, StatusPill, TokenNote } from './parts';

/** Details of one agent over the dimmed map. The browser keeps the focus inside while it is open. */
export function AgentDialog({ view, onClose }: { view: ProviderView; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => {
      element?.close();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby="agent-details"
      onClose={onClose}
      onClick={(event) => {
        // Only the area around the panel belongs to the dialog itself.
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-3xl bg-card text-foreground shadow-lifted backdrop:bg-[#010f0d]/75 motion-safe:animate-open"
    >
      <div className="relative space-y-5 p-6 sm:p-9">
        <button
          type="button"
          onClick={() => dialog.current?.close()}
          aria-label="Close"
          className="absolute top-5 right-5 grid size-10 place-items-center rounded-full bg-muted transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <X aria-hidden="true" className="size-4.5" />
        </button>
        <div className="flex items-center gap-4 pr-12">
          <LogoTile view={view} className="border" />
          <div className="min-w-0">
            <h2 id="agent-details" className="text-2xl leading-tight font-bold">
              {view.name}
            </h2>
            <p className="text-muted-foreground">{view.vendor}</p>
          </div>
        </div>
        <StatusPill status={view.status} />
        <AgentChips view={view} />
        <TokenNote view={view} />
        <hr />
        <Facts view={view} />
        <DocsLink view={view} className="bg-hub-to text-hub-foreground hover:bg-hub" />
      </div>
    </dialog>
  );
}
