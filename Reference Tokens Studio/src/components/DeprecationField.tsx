import { Checkbox, TextInput } from "./ui";

export function DeprecationField({
  value,
  onChange,
}: {
  value: boolean | string;
  onChange: (value: boolean | string) => void;
}) {
  const enabled = value !== false;
  return (
    <div className="space-y-2 border-t border-line pt-3">
      <Checkbox
        checked={enabled}
        onChange={(checked) => onChange(checked)}
        label="Deprecated"
        description="Keep existing references working while guiding people to a replacement."
      />
      {enabled && (
        <TextInput
          aria-label="Deprecation reason"
          placeholder="Use color.text.default instead"
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value || true)}
        />
      )}
    </div>
  );
}
