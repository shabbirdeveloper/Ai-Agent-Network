'use client';

import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';

interface CopyBlockProps {
  /** Names the text for people who do not see it next to its heading. */
  label: string;
  text: string;
}

/** Text to use somewhere else, with a copy button. It can also be selected by hand. */
export function CopyBlock({ label, text }: CopyBlockProps) {
  const [result, setResult] = useState<'copied' | 'failed' | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setResult('copied');
    } catch {
      setResult('failed');
    }
  };
  const Icon = result === 'copied' ? Check : Copy;
  return (
    <div className="space-y-2">
      <code className="block rounded-md bg-muted px-3 py-2 wrap-anywhere whitespace-pre-wrap">
        {text}
      </code>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={`Copy ${label}`}
          onClick={() => {
            void copy();
          }}
        >
          <Icon aria-hidden="true" />
          Copy
        </Button>
        <span role="status" className="text-sm text-muted-foreground">
          {result === 'copied' ? 'Copied.' : null}
          {result === 'failed' ? 'Copying is blocked. Select the text instead.' : null}
        </span>
      </div>
    </div>
  );
}
