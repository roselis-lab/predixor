// predixor/src/lib/style-guide-api.ts
/**
 * API client for the methodology style guide.
 *
 * The style guide lives in Postgres and is managed via REST + MCP.
 * This client matches the backend at /api/v1/style-guide/*.
 */

const API_BASE_URL: string =
  (import.meta as unknown as { env: Record<string, string> }).env?.VITE_API_URL ||
  "http://localhost:8000/api/v1";

const STYLE_GUIDE_BASE = `${API_BASE_URL}/style-guide`;

export type StyleGuideField = {
  entity_type: string;
  field_name: string;
  purpose: string | null;
  content_requirements: string[] | null;
  instructions: string[] | null;
  avoid: string[] | null;
  examples: string[] | null;
  subfields: Record<string, unknown> | null;
  allowed_values: Record<string, unknown> | null;
  is_orphan: boolean;
  updated_by: string | null;
};

export type StyleGuideEntity = {
  entity_type: string;
  fields: Record<string, StyleGuideField>;
};

export type StyleGuideFull = {
  version: string;
  entities: Record<string, StyleGuideEntity>;
};

export type FieldCoverage = {
  field_name: string;
  completeness: number;
  is_orphan: boolean;
};

export type EntityCoverage = {
  entity_type: string;
  fields: FieldCoverage[];
  overall: number;
};

export type CoverageReport = {
  overall: number;
  entities: EntityCoverage[];
};

export type StyleGuideFieldUpdate = Partial<{
  purpose: string | null;
  content_requirements: string[] | null;
  instructions: string[] | null;
  avoid: string[] | null;
  examples: string[] | null;
  subfields: Record<string, unknown> | null;
  allowed_values: Record<string, unknown> | null;
}>;

export type ImportResult = {
  inserted: number;
  updated: number;
  skipped: number;
  mode: string;
};

export type SyncResult = {
  inserted: number;
  orphaned: number;
  unorphaned: number;
};

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(url, init);
  if (!resp.ok) {
    const text = await resp.text().catch(() => "");
    throw new Error(`${resp.status} ${resp.statusText}${text ? `: ${text}` : ""}`);
  }
  return resp.json() as Promise<T>;
}

export const styleGuideApi = {
  getFull: () => jsonFetch<StyleGuideFull>(STYLE_GUIDE_BASE),

  getEntity: (entity_type: string) =>
    jsonFetch<StyleGuideEntity>(`${STYLE_GUIDE_BASE}/${entity_type}`),

  getField: (entity_type: string, field_name: string) =>
    jsonFetch<StyleGuideField>(`${STYLE_GUIDE_BASE}/${entity_type}/${field_name}`),

  updateField: (entity_type: string, field_name: string, patch: StyleGuideFieldUpdate) =>
    jsonFetch<StyleGuideField>(`${STYLE_GUIDE_BASE}/${entity_type}/${field_name}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    }),

  coverage: () => jsonFetch<CoverageReport>(`${STYLE_GUIDE_BASE}/coverage`),

  sync: () =>
    jsonFetch<SyncResult>(`${STYLE_GUIDE_BASE}/sync`, { method: "POST" }),

  async importYaml(text: string, mode: "merge" | "replace" = "merge"): Promise<ImportResult> {
    const resp = await fetch(`${STYLE_GUIDE_BASE}/import?mode=${mode}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-yaml" },
      body: text,
    });
    if (!resp.ok) {
      const detail = await resp.text().catch(() => "");
      throw new Error(`Import failed: ${resp.status} ${detail}`);
    }
    return resp.json();
  },

  async exportYaml(): Promise<string> {
    const resp = await fetch(`${STYLE_GUIDE_BASE}/export`);
    if (!resp.ok) throw new Error(`Export failed: ${resp.status}`);
    return resp.text();
  },
};
