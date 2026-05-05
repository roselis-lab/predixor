// Display label for an object type. Resolution order:
//
//   1. i18n override at threatLibrary.nodeType.<camelCaseId> — lets translators
//      ship localised labels for the canonical seed types without putting the
//      label in the database.
//   2. `display_name` on the ObjectType row — the source of truth for any
//      type added at runtime via the API.
//   3. First sentence of `description` (legacy data without display_name).
//   4. Humanised id ("info_system" → "Info System").
//
// Description resolution mirrors this with a separate `Desc` i18n suffix and
// the long `description` column as fallback.

import type { TFunction } from "i18next";
import type { ObjectTypeBrief } from "./types";

function snakeToCamel(id: string): string {
  return id.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
}

function humanize(id: string): string {
  return id
    .split(/[_\s-]+/)
    .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1) : part))
    .join(" ");
}

export function getObjectTypeLabel(
  nodeTypeId: string,
  metaOrDescription: ObjectTypeBrief | string | undefined,
  t: TFunction
): string {
  const meta: ObjectTypeBrief | undefined =
    typeof metaOrDescription === "string"
      ? { id: nodeTypeId, description: metaOrDescription }
      : metaOrDescription;

  const key = `threatLibrary.nodeType.${snakeToCamel(nodeTypeId)}`;
  const translated = t(key);
  if (translated && translated !== key) return translated;

  const displayName = meta?.display_name?.trim();
  if (displayName) return displayName;

  const desc = meta?.description?.trim();
  if (desc) return desc.split(/[.\n]/)[0].trim() || humanize(nodeTypeId);

  return humanize(nodeTypeId);
}

export function getObjectTypeDescription(
  nodeTypeId: string,
  metaOrDescription: ObjectTypeBrief | string | undefined,
  t: TFunction
): string {
  const meta: ObjectTypeBrief | undefined =
    typeof metaOrDescription === "string"
      ? { id: nodeTypeId, description: metaOrDescription }
      : metaOrDescription;

  const key = `threatLibrary.nodeType.${snakeToCamel(nodeTypeId)}Desc`;
  const translated = t(key);
  if (translated && translated !== key) return translated;
  return meta?.description?.trim() || "";
}
