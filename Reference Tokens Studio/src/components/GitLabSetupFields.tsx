import { Field, TextInput } from "./ui";
import type { GitLabSetup } from "../lib/sync/gitlabSetup";

export function GitLabSetupFields({
  value,
  onChange,
  token,
  onTokenChange,
  tokenRequired = false,
}: {
  value: GitLabSetup;
  onChange: (value: GitLabSetup) => void;
  token: string;
  onTokenChange: (value: string) => void;
  tokenRequired?: boolean;
}) {
  const update = (patch: Partial<GitLabSetup>) => onChange({ ...value, ...patch });
  const singleFile = /\.json$/i.test(value.tokenPath.trim());
  return (
    <div className="space-y-4">
      <Field label="Name" hint="A nickname to identify this connection.">
        <TextInput
          required
          value={value.name}
          onChange={(e) => update({ name: e.target.value })}
          placeholder="Design system tokens"
        />
      </Field>
      <Field
        label="Personal access token"
        hint="Use a GitLab token with the api scope for editing. The token stays in memory for this session."
      >
        <TextInput
          required={tokenRequired}
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={token}
          onChange={(e) => onTokenChange(e.target.value)}
          placeholder="Used only for this session"
        />
      </Field>
      <Field
        label="Repository (owner/repo)"
        hint="Use the project path from its URL. Nested groups are supported."
      >
        <TextInput
          required
          value={value.repository}
          onChange={(e) => update({ repository: e.target.value })}
          placeholder="group/subgroup/design-tokens"
        />
      </Field>
      <Field label="Branch">
        <TextInput
          required
          value={value.branch}
          onChange={(e) => update({ branch: e.target.value })}
          placeholder="main"
        />
      </Field>
      <Field
        label="Token storage location (file/folder path)"
        hint={
          singleFile
            ? "File — sync one JSON document at this path."
            : "Folder — sync JSON documents within this folder. Enter a .json path for single-file storage."
        }
      >
        <TextInput
          required
          value={value.tokenPath}
          onChange={(e) => update({ tokenPath: e.target.value })}
          placeholder="tokens or tokens.json"
        />
      </Field>
      <Field
        label="Base URL (Optional)"
        hint="Leave empty for GitLab.com. For self-hosted GitLab, enter its host or HTTPS base URL."
      >
        <TextInput
          value={value.baseUrl}
          onChange={(e) => update({ baseUrl: e.target.value })}
          placeholder="gitlab.example.com"
          spellCheck={false}
        />
      </Field>
      {!tokenRequired && (
        <p className="text-xs text-fg-subtle">
          Public repositories can be read without a personal access token. Private repositories and
          remote changes require access.
        </p>
      )}
    </div>
  );
}
