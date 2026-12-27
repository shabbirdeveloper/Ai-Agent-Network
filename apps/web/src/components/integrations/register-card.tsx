import type { AgentProvider, Organization } from '@platform/contracts';
import { CreateOrganizationForm } from '@/components/agents/registration-forms';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { RegisterForm } from './forms';

interface RegisterCardProps {
  provider: AgentProvider;
  title: string;
  defaultName: string;
  organizations: Organization[];
}

/** Starts a guided connection, or asks for the organization that it needs first. */
export function RegisterCard({ provider, title, defaultName, organizations }: RegisterCardProps) {
  return (
    <Card className="max-w-xl">
      <CardHeader>
        <CardTitle>{organizations.length > 0 ? title : 'Create an organization first'}</CardTitle>
      </CardHeader>
      <CardContent>
        {organizations.length > 0 ? (
          <RegisterForm
            provider={provider}
            defaultName={defaultName}
            organizations={organizations.map(({ id, name }) => ({ id, name }))}
          />
        ) : (
          <CreateOrganizationForm />
        )}
      </CardContent>
    </Card>
  );
}
