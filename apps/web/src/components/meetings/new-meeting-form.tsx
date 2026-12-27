'use client';

import { MEETING_LANGUAGES, type AgentProvider, type MeetingLanguage } from '@platform/contracts';
import { useActionState, useState } from 'react';
import { createMeetingAction } from '@/app/(dashboard)/meetings/actions';
import { ProviderLogo } from '@/components/agents/provider-logo';
import { FormError } from '@/components/integrations/forms';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { submitKeepingValues } from '@/lib/keep-form';
import { voicesFor } from '@/lib/speech/speaker';
import { useVoices } from '@/lib/speech/use-voices';
import { LANGUAGE_NAMES } from './labels';

export interface MeetingAgent {
  id: string;
  name: string;
  provider: AgentProvider;
  organizationId: string;
  organizationName: string;
  mayJoin: boolean;
}

function VoiceHint({ language }: { language: MeetingLanguage }) {
  const voices = useVoices();
  if (voices.length === 0) return null;
  const found = voicesFor(voices, language).length;
  return (
    <p id="language-hint" className="text-sm text-muted-foreground">
      {found > 0
        ? 'This browser can read this language aloud.'
        : 'This browser has no voice for this language, so answers would only be written. Try Microsoft Edge, or choose another language.'}
    </p>
  );
}

export function NewMeetingForm({ agents }: { agents: MeetingAgent[] }) {
  const [state, action, pending] = useActionState(createMeetingAction, { error: null });
  const [language, setLanguage] = useState<MeetingLanguage>('ur-PK');
  const organizations = [
    ...new Map(agents.map((agent) => [agent.organizationId, agent.organizationName])),
  ];
  const [chosen, setChosen] = useState(organizations[0]?.[0]);
  if (agents.length === 0) {
    return <p className="text-sm">Connect an agent first. Then you can invite it here.</p>;
  }
  return (
    <form action={action} onSubmit={submitKeepingValues(action)} className="space-y-5">
      {organizations.length > 1 ? (
        <div className="space-y-1.5">
          <Label htmlFor="meeting-organization">Organization</Label>
          <Select
            id="meeting-organization"
            name="organizationId"
            value={chosen}
            onChange={({ target }) => {
              setChosen(target.value);
            }}
          >
            {organizations.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        </div>
      ) : (
        <input type="hidden" name="organizationId" value={chosen} />
      )}
      <div className="space-y-1.5">
        <Label htmlFor="topic">Topic</Label>
        <Input id="topic" name="topic" maxLength={200} required autoComplete="off" dir="auto" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="language">Language</Label>
        <Select
          id="language"
          name="language"
          value={language}
          onChange={({ target }) => {
            const next = MEETING_LANGUAGES.find((known) => known === target.value);
            if (next) setLanguage(next);
          }}
        >
          {MEETING_LANGUAGES.map((known) => (
            <option key={known} value={known}>
              {LANGUAGE_NAMES[known]}
            </option>
          ))}
        </Select>
        <VoiceHint language={language} />
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Who takes part?</legend>
        <ul className="space-y-1">
          {agents
            .filter(({ organizationId }) => organizationId === chosen)
            .map(({ id, name, provider, mayJoin }) => (
              <li key={id}>
                <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
                  <input
                    type="checkbox"
                    name="agentIds"
                    value={id}
                    disabled={!mayJoin}
                    className="size-4 shrink-0 accent-primary"
                  />
                  <ProviderLogo provider={provider} className="size-5 shrink-0" />
                  <span className="min-w-0 wrap-anywhere">
                    {name}
                    {mayJoin ? null : (
                      <span className="block text-muted-foreground">
                        Cannot join yet. Connect it again and tick “Join meetings”.
                      </span>
                    )}
                  </span>
                </label>
              </li>
            ))}
        </ul>
      </fieldset>
      <FormError message={state.error} />
      <Button type="submit" disabled={pending}>
        {pending ? 'Starting…' : 'Start meeting'}
      </Button>
    </form>
  );
}
