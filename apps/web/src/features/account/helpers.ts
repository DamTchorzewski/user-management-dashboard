import { ApiError } from "@/lib/api";
import { toast } from "@/components/ui/toast";
import { type FormEvent } from "react";

export const dateTime = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

export function formatWhen(value: string | null, empty = "Never"): string {
  return value ? dateTime.format(new Date(value)) : empty;
}

export function fieldError(error: unknown, path: string): string | undefined {
  return error instanceof ApiError
    ? error.fieldErrors.find((item) => item.path === path)?.message
    : undefined;
}

export function formValue(event: FormEvent<HTMLFormElement>, name: string): string {
  return String(new FormData(event.currentTarget).get(name) ?? "");
}

export async function copy(text: string): Promise<void> {
  await navigator.clipboard.writeText(text);
  toast("Copied to the clipboard.");
}
