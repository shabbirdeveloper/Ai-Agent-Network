import { REQUIRED_SCOPE, SCOPE_LABELS, type AgentScope } from '@platform/contracts';

interface ScopeChoicesProps {
  offered: readonly AgentScope[];
  /** Marked for information. Asking for a permission never ticks it. */
  requested?: readonly AgentScope[];
  /** Granted in any case, so named instead of offered. */
  always?: readonly AgentScope[];
}

/** Lets a person pick permissions. Nothing is ticked in advance. */
export function ScopeChoices({
  offered,
  requested = [],
  always = [REQUIRED_SCOPE],
}: ScopeChoicesProps) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">What may it do?</legend>
      <p className="text-sm text-muted-foreground">
        Always included: {always.map((scope) => SCOPE_LABELS[scope].toLowerCase()).join('; ')}. Tick
        anything else you want to allow.
      </p>
      <ul className="grid gap-x-4 sm:grid-cols-2">
        {offered
          .filter((scope) => !always.includes(scope))
          .map((scope) => (
            <li key={scope}>
              <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2 text-sm">
                <input
                  type="checkbox"
                  name="scopes"
                  value={scope}
                  className="mt-0.5 size-4 shrink-0 accent-primary"
                />
                <span className="min-w-0">
                  {SCOPE_LABELS[scope]}
                  {requested.includes(scope) ? (
                    <span className="block text-muted-foreground">The app asks for this</span>
                  ) : null}
                </span>
              </label>
            </li>
          ))}
      </ul>
    </fieldset>
  );
}
