import { type AuditEntry } from "@umd/schemas";
import { Badge } from "@/components/ui/badge";
import { lineDiff, prettyJson } from "@/lib/line-diff";
import { cn } from "@/lib/utils";

const marks = { same: " ", removed: "−", added: "+" } as const;
const labels = { same: "unchanged", removed: "removed", added: "added" } as const;

/** Red/green line diff of the before and after records of an audit entry. */
export function DiffViewer({ entry }: { entry: AuditEntry }) {
  const lines = lineDiff(prettyJson(entry.before), prettyJson(entry.after));
  if (lines.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">This entry records no before or after state.</p>
    );
  }
  const removed = lines.filter((line) => line.kind === "removed").length;
  const added = lines.filter((line) => line.kind === "added").length;
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="flex items-center gap-2 text-sm font-medium">
        Before → after
        <Badge tone="danger">−{removed}</Badge>
        <Badge tone="success">+{added}</Badge>
      </figcaption>
      <div
        className="overflow-x-auto rounded-lg border bg-background font-mono text-xs"
        role="region"
        aria-label="Line diff"
        tabIndex={0}
      >
        <table className="w-full border-collapse">
          <caption className="sr-only">
            Each line of the record, marked unchanged, removed (before) or added (after).
          </caption>
          <tbody>
            {lines.map((line, index) => (
              <tr
                key={index}
                className={cn(
                  line.kind === "removed" && "bg-diff-removed text-diff-removed-foreground",
                  line.kind === "added" && "bg-diff-added text-diff-added-foreground",
                )}
              >
                <td className="w-10 px-2 py-0.5 text-right text-muted-foreground select-none">
                  {line.line}
                </td>
                <td className="w-5 py-0.5 text-center select-none" aria-hidden>
                  {marks[line.kind]}
                </td>
                <td className="py-0.5 pr-3 whitespace-pre">
                  <span className="sr-only">{labels[line.kind]}: </span>
                  {line.text}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
