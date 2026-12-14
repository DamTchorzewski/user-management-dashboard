import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import { type ReactNode } from "react";
import { cn } from "@/lib/utils";

const tones = {
  error: {
    icon: CircleAlert,
    className: "border-destructive/40 bg-destructive/5 text-destructive",
  },
  success: { icon: CircleCheck, className: "border-success/40 bg-success/5 text-success" },
  warning: {
    icon: TriangleAlert,
    className: "border-amber-600/40 bg-amber-500/10 text-amber-900 dark:text-amber-200",
  },
  info: { icon: Info, className: "border-border bg-muted text-foreground" },
};

export function Alert({
  tone = "info",
  children,
  className,
}: {
  tone?: keyof typeof tones;
  children: ReactNode;
  className?: string;
}) {
  const { icon: Icon, className: toneClass } = tones[tone];
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2 rounded-md border px-3 py-2 text-sm",
        toneClass,
        className,
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
