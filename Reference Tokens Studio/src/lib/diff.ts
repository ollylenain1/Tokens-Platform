import type { ExportFile } from "./exporters";

export interface DiffLine {
  type: "context" | "add" | "del";
  text: string;
  oldNo?: number;
  newNo?: number;
}

export interface DiffHunk {
  header: string;
  lines: DiffLine[];
}

export interface FileDiff {
  path: string;
  status: "added" | "removed" | "modified";
  additions: number;
  deletions: number;
  hunks: DiffHunk[];
}

/** LCS line diff with common prefix/suffix trimming; token files are small enough for O(n·m). */
export function diffLines(a: string[], b: string[]): DiffLine[] {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);
  const cols = midB.length + 1;
  const table = new Uint32Array((midA.length + 1) * cols);
  for (let i = midA.length - 1; i >= 0; i--) {
    for (let j = midB.length - 1; j >= 0; j--) {
      table[i * cols + j] =
        midA[i] === midB[j]
          ? table[(i + 1) * cols + j + 1] + 1
          : Math.max(table[(i + 1) * cols + j], table[i * cols + j + 1]);
    }
  }

  const out: DiffLine[] = [];
  let oldNo = 1;
  let newNo = 1;
  for (let k = 0; k < start; k++)
    out.push({ type: "context", text: a[k], oldNo: oldNo++, newNo: newNo++ });
  let i = 0;
  let j = 0;
  while (i < midA.length && j < midB.length) {
    if (midA[i] === midB[j]) {
      out.push({ type: "context", text: midA[i], oldNo: oldNo++, newNo: newNo++ });
      i++;
      j++;
    } else if (table[(i + 1) * cols + j] >= table[i * cols + j + 1]) {
      out.push({ type: "del", text: midA[i++], oldNo: oldNo++ });
    } else {
      out.push({ type: "add", text: midB[j++], newNo: newNo++ });
    }
  }
  while (i < midA.length) out.push({ type: "del", text: midA[i++], oldNo: oldNo++ });
  while (j < midB.length) out.push({ type: "add", text: midB[j++], newNo: newNo++ });
  for (let k = endA; k < a.length; k++)
    out.push({ type: "context", text: a[k], oldNo: oldNo++, newNo: newNo++ });
  return out;
}

export function toHunks(lines: DiffLine[], context = 3): DiffHunk[] {
  const changed = lines.flatMap((line, index) => (line.type === "context" ? [] : [index]));
  if (!changed.length) return [];
  const ranges: [number, number][] = [];
  let start = Math.max(0, changed[0] - context);
  let end = Math.min(lines.length - 1, changed[0] + context);
  for (const index of changed.slice(1)) {
    if (index - context <= end + 1) end = Math.min(lines.length - 1, index + context);
    else {
      ranges.push([start, end]);
      start = Math.max(0, index - context);
      end = Math.min(lines.length - 1, index + context);
    }
  }
  ranges.push([start, end]);
  return ranges.map(([from, to]) => {
    const slice = lines.slice(from, to + 1);
    const firstOld = slice.find((l) => l.oldNo)?.oldNo ?? 0;
    const firstNew = slice.find((l) => l.newNo)?.newNo ?? 0;
    const oldCount = slice.filter((l) => l.type !== "add").length;
    const newCount = slice.filter((l) => l.type !== "del").length;
    return { header: `@@ -${firstOld},${oldCount} +${firstNew},${newCount} @@`, lines: slice };
  });
}

export function diffFiles(before: ExportFile[], after: ExportFile[]): FileDiff[] {
  const beforeMap = new Map(before.map((f) => [f.path, f.content]));
  const afterMap = new Map(after.map((f) => [f.path, f.content]));
  const paths = [...new Set([...before.map((f) => f.path), ...after.map((f) => f.path)])];
  const diffs: FileDiff[] = [];
  for (const path of paths) {
    const a = beforeMap.get(path);
    const b = afterMap.get(path);
    if (a === b) continue;
    const lines = diffLines(a ? a.split("\n") : [], b ? b.split("\n") : []);
    diffs.push({
      path,
      status: a === undefined ? "added" : b === undefined ? "removed" : "modified",
      additions: lines.filter((l) => l.type === "add").length,
      deletions: lines.filter((l) => l.type === "del").length,
      hunks: toHunks(lines),
    });
  }
  return diffs;
}
