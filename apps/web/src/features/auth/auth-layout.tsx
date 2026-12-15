import { ShieldHalf } from "lucide-react";
import { type ReactNode } from "react";
import { ThemeToggle } from "@/components/theme-toggle";
import { PRODUCT_SHORT_NAME } from "@/lib/product";

/** The frame of the signed-out pages: a centred card. */
export function AuthLayout({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex items-center justify-between px-4 py-4">
        <span className="flex items-center gap-2 font-semibold">
          <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
            <ShieldHalf className="size-4" aria-hidden />
          </span>
          {PRODUCT_SHORT_NAME}
        </span>
        <ThemeToggle />
      </header>
      <main id="main" className="grid flex-1 place-items-center px-4 pb-16">
        <div className="flex w-full max-w-sm flex-col gap-6 rounded-xl border bg-card p-6 shadow-xs">
          <div className="flex flex-col gap-1">
            <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
            {description && <p className="text-sm text-muted-foreground">{description}</p>}
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
