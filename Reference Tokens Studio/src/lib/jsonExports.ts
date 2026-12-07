import { contextExport, figmaExport } from "./exporters";
import { expandedThemes } from "./themes";
import { brandSetIds } from "./sets";
import { exportProject } from "./exportConfigurations";
import { validateProject } from "./resolve";
import { encodeWorkspace } from "./sync/document";
import {
  collectThemes,
  emptyOutput,
  insertTree,
  json,
  slug,
  type ExportOutput,
  type PreviewFile,
} from "./exportModel";
import type { PrimitiveToken, ProjectData } from "./types";

export function rawJsonExport(data: ProjectData): ExportOutput {
  const files: PreviewFile[] = [],
    used = new Set<string>(),
    setNames = new Map<string, string>();
  const backup = { path: "workspace.json", content: encodeWorkspace(data), group: "Configuration" };
  try {
    const add = (path: string, value: unknown, tokenCount?: number, group = "Token sets") => {
      if (used.has(path)) throw new Error(`File name collision: ${path}`);
      used.add(path);
      files.push({ path, content: json(value), group, tokenCount });
    };
    const document = (tokens: PrimitiveToken[]) => {
      const root = Object.create(null);
      for (const token of tokens)
        insertTree(root, token.path.split("."), {
          $type: token.type,
          $value: token.value,
          ...(token.description ? { $description: token.description } : {}),
          ...(token.deprecated !== undefined ? { $deprecated: token.deprecated } : {}),
          ...(token.extensions ? { $extensions: token.extensions } : {}),
        });
      return root;
    };
    for (const set of data.primitiveSets) {
      const name = set.name.split("/").map(slug).filter(Boolean).join("/") || slug(set.id);
      setNames.set(set.id, name);
      add(`${name}.json`, document(set.tokens), set.tokens.length);
    }
    const semanticNames = new Map<string, string[]>();
    for (const brand of data.brands) {
      const folder = `theme/${slug(brand.name) || slug(brand.id)}`;
      const name = `${folder}/base`;
      add(
        `${name}.json`,
        document(
          data.semantic.map((token) => ({
            ...token,
            value: data.mappings[brand.id]?.[token.id] ?? "",
          })),
        ),
        data.semantic.length,
      );
      semanticNames.set(brand.id, [name]);
      for (const mode of data.modes ?? []) {
        const modeName = `${folder}/${slug(mode.name) || slug(mode.id)}`;
        const tokens = data.semantic
          .filter((token) =>
            Object.prototype.hasOwnProperty.call(mode.mappings[brand.id] ?? {}, token.id),
          )
          .map((token) => ({ ...token, value: mode.mappings[brand.id][token.id] }));
        add(`${modeName}.json`, document(tokens), tokens.length);
        semanticNames.set(`${brand.id}--${mode.id}`, [name, modeName]);
      }
    }
    add(
      "$themes.json",
      expandedThemes(data).brands.map((brand) => ({
        id: brand.id,
        name: brand.name,
        group: "Themes",
        selectedTokenSets: Object.fromEntries([
          ...brandSetIds(brand).map((id) => {
            const name = setNames.get(id);
            if (!name) throw new Error(`Missing token set: ${id}`);
            return [name, "source"];
          }),
          ...(semanticNames.get(brand.id) ?? []).map((name) => [name, "enabled"]),
        ]),
      })),
      undefined,
      "Configuration",
    );
    add(
      "$metadata.json",
      {
        tokenSetOrder: files
          .filter((file) => file.group === "Token sets")
          .map((file) => file.path.replace(/\.json$/, "")),
      },
      undefined,
      "Configuration",
    );
    if (used.has(backup.path))
      throw new Error("The token set name workspace conflicts with the workspace backup.");
    files.push(backup);
    return {
      files,
      problems: [],
      warnings: [],
      tokenCount: files.reduce((sum, file) => sum + (file.tokenCount ?? 0), 0),
    };
  } catch (error) {
    return {
      files: [backup],
      tokenCount: 0,
      warnings: [],
      problems: [error instanceof Error ? error.message : "Could not split the raw token files."],
    };
  }
}

export function dtcgJsonExport(data: ProjectData, themeId: string): ExportOutput {
  const output = emptyOutput();
  try {
    const { themes, problems } = collectThemes(data, themeId);
    output.problems = problems;
    const project = exportProject(data, themeId);
    for (const theme of themes) {
      const context = contextExport(
        project,
        project.brands.find((brand) => brand.id === theme.id)!,
        [],
      );
      output.files.push({
        path: `${theme.folder}/${theme.mode}.json`,
        content: json(context.document),
        tokenCount: context.tokenCount,
      });
      output.tokenCount += context.tokenCount;
    }
  } catch (error) {
    output.problems.push(error instanceof Error ? error.message : "DTCG export failed.");
  }
  return output;
}

export interface FigmaOutput extends ExportOutput {
  summary?: {
    collections: number;
    variables: number;
    permutations: number;
    creationOrder: { collection: string; name: string }[];
  };
}
export function figmaJsonExport(
  data: ProjectData,
  themeId: string,
  source: string,
  revision: string,
): FigmaOutput {
  try {
    const project = exportProject(data, themeId),
      issues = validateProject(project);
    const result = figmaExport(project, issues, "modes");
    const fileNames = new Set<string>();
    const collectionFiles = result.files.slice(1).map((file, index) => {
      const stem = slug(result.collections[index].name) || "collection";
      let path = `collections/${stem}.json`,
        suffix = 2;
      while (fileNames.has(path)) path = `collections/${stem}-${suffix++}.json`;
      fileNames.add(path);
      return { ...file, path };
    });
    const problems = issues.map((issue) => `${issue.path}: ${issue.message}`);
    if (!project.brands.length)
      problems.push("Add a brand in Themes before exporting Figma variables.");
    return {
      files: [
        {
          path: "figma-variables.json",
          group: "Output",
          content: json({
            format: "tokens-platform-figma",
            schemaVersion: 1,
            source,
            revision,
            collections: result.collections,
            modeLabels: Object.fromEntries(project.brands.map((brand) => [brand.id, brand.name])),
            excluded: result.excluded,
          }),
        },
        ...collectionFiles,
      ],
      problems: [...new Set(problems)],
      warnings: result.excluded.map((item) => `${item.collection} · ${item.path}: ${item.reason}`),
      tokenCount: result.variableCount,
      summary: {
        collections: result.collections.length,
        variables: result.variableCount,
        permutations: project.brands.length,
        creationOrder: result.creationOrder,
      },
    };
  } catch (error) {
    return {
      ...emptyOutput(),
      problems: [error instanceof Error ? error.message : "Figma export failed."],
    };
  }
}
