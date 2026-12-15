import { Link } from "react-router";
import { Button } from "@/components/ui/button";

export function NotFoundPage() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-start gap-4 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">Page not found</h1>
      <p className="text-muted-foreground">The address does not match any page of the dashboard.</p>
      <Button asChild>
        <Link to="/">Back to the overview</Link>
      </Button>
    </div>
  );
}
