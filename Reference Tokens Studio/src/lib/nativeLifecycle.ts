import {
  deleteNativeToken,
  editNativeToken,
  type NativeFiles,
  type NativeToken,
} from "./nativeDtcg";

export type NativeBulkAction = "deprecate" | "reactivate" | "delete";

/** Build the complete next draft before the caller saves it. Failed edits leave the source intact. */
export function bulkNativeTokens(
  files: NativeFiles,
  tokens: Pick<NativeToken, "file" | "path">[],
  action: NativeBulkAction,
  reason = "",
): NativeFiles {
  let next = files;
  for (const token of tokens) {
    next =
      action === "delete"
        ? deleteNativeToken(next, token.file, token.path)
        : editNativeToken(next, token.file, token.path, {
            deprecated: action === "deprecate" ? reason.trim() || true : false,
          });
  }
  return next;
}
