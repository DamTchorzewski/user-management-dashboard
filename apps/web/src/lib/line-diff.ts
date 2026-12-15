export interface DiffLine {
  kind: "same" | "removed" | "added";
  text: string;
  /** Line number in the before text (same, removed) or the after text (added). */
  line: number;
}

/** Pretty JSON with the keys sorted, so the same record always prints the same lines. */
export function prettyJson(value: unknown): string[] {
  const sort = (item: unknown): unknown => {
    if (Array.isArray(item)) return item.map(sort);
    if (item && typeof item === "object") {
      return Object.fromEntries(
        Object.keys(item)
          .sort()
          .map((key) => [key, sort((item as Record<string, unknown>)[key])]),
      );
    }
    return item;
  };
  return value === null || value === undefined
    ? []
    : JSON.stringify(sort(value), null, 2).split("\n");
}

/** Line-by-line difference (longest common subsequence), removed lines before added ones. */
export function lineDiff(before: string[], after: string[]): DiffLine[] {
  const rows = before.length;
  const cols = after.length;
  const table = Array.from({ length: rows + 1 }, () => new Array<number>(cols + 1).fill(0));
  for (let i = rows - 1; i >= 0; i--) {
    for (let j = cols - 1; j >= 0; j--) {
      table[i]![j] =
        before[i] === after[j]
          ? table[i + 1]![j + 1]! + 1
          : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
    }
  }
  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < rows && j < cols) {
    if (before[i] === after[j]) {
      result.push({ kind: "same", text: before[i]!, line: i + 1 });
      i++;
      j++;
    } else if (table[i + 1]![j]! >= table[i]![j + 1]!) {
      result.push({ kind: "removed", text: before[i]!, line: i + 1 });
      i++;
    } else {
      result.push({ kind: "added", text: after[j]!, line: j + 1 });
      j++;
    }
  }
  for (; i < rows; i++) result.push({ kind: "removed", text: before[i]!, line: i + 1 });
  for (; j < cols; j++) result.push({ kind: "added", text: after[j]!, line: j + 1 });
  return result;
}
