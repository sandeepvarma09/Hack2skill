import { DatabaseZap } from "lucide-react";
import { Card } from "./card";
import { EmptyState, ErrorState } from "./states";

/** Friendly state for a failed server-side load. */
export function LoadError({ notConfigured, message }: { notConfigured: boolean; message: string }) {
  return (
    <Card>
      {notConfigured ? (
        <EmptyState
          icon={DatabaseZap}
          title="Supabase is not configured yet"
          description="Fill NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY in .env.local, run the SQL migration, then restart the dev server."
        />
      ) : (
        <ErrorState title="Could not load data from Supabase" description={message} />
      )}
    </Card>
  );
}
