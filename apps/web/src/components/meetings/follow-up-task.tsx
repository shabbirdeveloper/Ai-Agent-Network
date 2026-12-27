'use client';

import type { Meeting } from '@platform/contracts';
import { useState } from 'react';
import { TaskForm } from '@/components/integrations/forms';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';

/** Turns a decision into a task. A person writes it, because no agent decides on its own here. */
export function FollowUpTask({ meeting }: { meeting: Meeting }) {
  const [agentId, setAgentId] = useState(meeting.participants[0]?.agentId);
  if (!meeting.canSpeak || !agentId) return null;
  return (
    <Card className="min-w-0">
      <CardHeader className="block space-y-1.5">
        <CardTitle>Make a task</CardTitle>
        <CardDescription>The agent sees it the next time it reads its tasks.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="space-y-1.5">
          <Label htmlFor="task-agent">Who does it?</Label>
          <Select
            id="task-agent"
            value={agentId}
            onChange={({ target }) => {
              setAgentId(target.value);
            }}
          >
            {meeting.participants.map((participant) => (
              <option key={participant.agentId} value={participant.agentId}>
                {participant.name}
              </option>
            ))}
          </Select>
        </div>
        <TaskForm agent={{ organizationId: meeting.organizationId, agentId }} />
      </CardContent>
    </Card>
  );
}
