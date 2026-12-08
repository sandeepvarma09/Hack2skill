"use client";

import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/states";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <Card>
      <ErrorState
        title="This page failed to load"
        description={error.digest ? `Reference: ${error.digest}` : "An unexpected error occurred. Try again."}
        action={<Button onClick={reset}>Try again</Button>}
      />
    </Card>
  );
}
