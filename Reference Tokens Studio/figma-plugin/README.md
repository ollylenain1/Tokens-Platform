# Internal Figma plugin

Live Figma setup is deferred for the current foundation phase. The plugin code and export contract are implemented and covered by automated tests using a fake Figma API. A Figma plugin ID and pilot file are only needed when starting the steps below; they are not required to build or use the token editor.

1. In Figma desktop, create a new development plugin with a UI. Keep the numeric `id` Figma assigns in its manifest.
2. From the app folder run `npm run build:plugin -- YOUR_NUMERIC_PLUGIN_ID`.
3. In Figma, import this folder's generated `manifest.json` as a development plugin. Use the same plugin ID for subsequent versions so private identity metadata remains accessible.
4. Download `figma-import.json` from the app, run the plugin in the target file, load the JSON, inspect the summary, then Apply variables.
5. Review and publish the library in Figma. Applying variables is separate from library publishing.

The plugin has no network access. Stable repository, collection and token identities are stored as private plugin data. Renames update existing variables. Missing variables and modes are retained, and type changes are rejected to protect bindings. If Figma rejects an operation (for example due to a plan's mode limit), the UI reports that updates may be partial; Undo or correct the problem and retry. Creation is idempotent through persisted identities.

Shadows remain in DTCG/code output and are reported as unsupported variables. Figma colours use sRGB. Validate colour conversion and the required mode count in a pilot file before using this on a production library.
