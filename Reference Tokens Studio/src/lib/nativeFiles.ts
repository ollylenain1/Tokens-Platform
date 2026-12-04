import type { NativeFiles } from "./nativeDtcg";
import { nativeThemeIssues } from "./nativeDelivery";

export type NativeFileAction = "create" | "copy" | "rename" | "delete";

export function changeNativeFile(
  files: NativeFiles,
  folder: string,
  source: string,
  action: NativeFileAction,
  relativePath = "",
): NativeFiles {
  if (action !== "create" && !Object.prototype.hasOwnProperty.call(files, source)) {
    throw new Error("The selected source file no longer exists.");
  }
  if (action === "delete") {
    const next = { ...files };
    delete next[source];
    const before = new Set(nativeThemeIssues(files));
    const newIssues = nativeThemeIssues(next).filter((issue) => !before.has(issue));
    if (newIssues.length)
      throw new Error(
        "This file is used by a theme. Update its references before deleting it. " + newIssues[0],
      );
    return next;
  }
  const path = relativePath.trim();
  if (
    !/\.json$/i.test(path) ||
    /[\\\x00-\x1f\x7f]/.test(path) ||
    path
      .split("/")
      .some((part) => !part || part === "." || part === ".." || part.toLowerCase() === ".git") ||
    path === "workspace.json"
  ) {
    throw new Error(
      "Enter a JSON file path inside the token folder. The workspace.json filename is reserved for versioned workspaces.",
    );
  }
  const destination = folder + "/" + path;
  if (action === "rename" && source === destination) return files;
  if (
    Object.keys(files).some(
      (existing) =>
        existing === destination ||
        existing.startsWith(destination + "/") ||
        destination.startsWith(existing + "/"),
    )
  ) {
    throw new Error("A source file already occupies this path.");
  }
  const next = { ...files, [destination]: action === "create" ? "{}\n" : files[source] };
  if (action === "rename") delete next[source];
  return next;
}
