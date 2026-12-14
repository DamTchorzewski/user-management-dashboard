import { useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";

interface Toast {
  id: number;
  text: string;
  tone: "success" | "error";
}

let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

/** A short message in the corner for 5 seconds, read out by screen readers. */
export function toast(text: string, tone: Toast["tone"] = "success"): void {
  const id = nextId++;
  toasts = [...toasts, { id, text, tone }];
  emit();
  setTimeout(() => {
    toasts = toasts.filter((item) => item.id !== id);
    emit();
  }, 5000);
}

export function Toaster() {
  const items = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => toasts,
  );
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-4 z-50 flex flex-col gap-2"
    >
      {items.map((item) => (
        <p
          key={item.id}
          className={cn(
            "rounded-md border bg-card px-4 py-2 text-sm shadow-lg",
            item.tone === "error" ? "border-destructive/50 text-destructive" : "text-foreground",
          )}
        >
          {item.text}
        </p>
      ))}
    </div>
  );
}
