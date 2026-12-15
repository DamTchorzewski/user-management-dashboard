import { Alert } from "@/components/ui/alert";
import { PageHeader } from "@/components/ui/page-header";
import { can, useSession } from "@/features/auth/session";
import { TokensCard } from "./api-keys";
import { WebhooksCard } from "./webhooks-card";

export function IntegrationsPage() {
  const session = useSession();
  if (session.status !== "signed_in") return null;
  const { me } = session;
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-5">
      <PageHeader
        title="API keys & webhooks"
        description="Connect scripts and other systems: scoped keys that expire, and signed webhooks."
      />
      {me.impersonator ? (
        <Alert tone="warning">
          You are acting as someone else. Their keys are theirs to manage.
        </Alert>
      ) : (
        <TokensCard me={me} />
      )}
      {can(me, "webhooks:manage") && <WebhooksCard />}
    </div>
  );
}
