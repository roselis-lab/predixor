/**
 * Zod schema for threat model YAML (threat_model.template).
 * Supports meta, predicates, threats, controls; optional dictionaries, agent_instructions.
 * Also supports new format with ThreatCase and ThreatTarget.
 */
import { z } from 'zod';

const metaSchema = z.object({
  model_id: z.string().optional(),
  version: z.union([z.string(), z.number()]).optional(),
  updated_at: z.string().optional(),
  scope: z.string().optional().default(''),
  changelog: z.string().optional(),
  description: z.string().optional(),
  predicate_scope: z.string().optional(),
  control_applicability_semantics: z.string().optional(),
}).passthrough().optional();

// Graph structure schemas
const nodeSchema = z.object({
  node_id: z.string(),
  node_type: z.string(),
  name: z.string().optional(),
  description: z.string().optional(),
}).passthrough();

const edgeSchema = z.object({
  edge_id: z.string(),
  from_node_id: z.string(),
  to_node_id: z.string(),
  edge_type: z.string().optional(),
  name: z.string().optional(),
  description: z.string().optional(),
}).passthrough();

// Old format: predicate with key field
const predicateSchemaOld = z.object({
  key: z.string(),
  type: z.enum(['boolean', 'enum']).optional().default('boolean'),
  allowed_values: z.array(z.string()).optional(),
  description: z.string().optional(),
  scope: z.enum(['node', 'edge']).optional().default('node'),
  applies_to_object_type_ids: z.array(z.string()).optional(),
  applies_to_edges_from_object_type_ids: z.array(z.string()).optional(),
  applies_to_edges_to_object_type_ids: z.array(z.string()).optional(),
}).passthrough();

// New format: predicates as Record<string, definition>
const predicateSchemaNew = z.object({
  type: z.enum(['boolean', 'enum']).optional().default('boolean'),
  allowed_values: z.array(z.string()).optional(),
  description: z.string().optional(),
  scope: z.enum(['node', 'edge']).optional().default('node'),
  applies_to_object_type_ids: z.array(z.string()).optional(),
  applies_to_edges_from_object_type_ids: z.array(z.string()).optional(),
  applies_to_edges_to_object_type_ids: z.array(z.string()).optional(),
}).passthrough();

// Support both array and Record formats
const predicatesSchema = z.union([
  z.array(predicateSchemaOld),
  z.record(z.string(), predicateSchemaNew),
]).optional().default({});

const applicabilityConditionEq = z.object({
  eq: z.object({ key: z.string(), value: z.string() }),
});
const applicabilityConditionIn = z.object({
  in: z.object({ key: z.string(), values: z.array(z.string()) }),
});
const applicabilityConditionRef = z.union([
  z.string(),
  applicabilityConditionEq,
  applicabilityConditionIn,
]);

const applicabilitySchema = z.object({
  all_of: z.array(applicabilityConditionRef).optional().default([]),
  any_of: z.array(applicabilityConditionRef).optional().default([]),
  none_of: z.array(applicabilityConditionRef).optional().default([]),
}).passthrough();

// New format: ThreatTarget
const threatTargetSchema = z.object({
  kind: z.enum(['node', 'edge']),
  object_type_ids: z.array(z.string()).optional(),
  edge_types: z.array(z.string()).optional(),
  from_object_type_ids: z.array(z.string()).optional(),
  to_object_type_ids: z.array(z.string()).optional(),
}).passthrough();

// New format: ThreatCase
const threatCaseSchema = z.object({
  case_id: z.string(),
  target: threatTargetSchema,
  applicability: applicabilitySchema,
  required_controls: z.array(z.string()).optional().default([]),
  notes: z.string().optional(),
}).passthrough();

// Support both old and new threat formats
const threatSchema = z.object({
  threat_id: z.string(),
  title: z.string(),
  description: z.string().optional(),
  examples: z.array(z.string()).optional(),
  impact: z.string().optional(),
  consequences: z.string().optional(),
  // Old format
  applicability: applicabilitySchema.optional(),
  required_controls: z.array(z.string()).optional(),
  references: z.array(z.string()).optional(),
  notes: z.string().optional(),
  // New format
  cases: z.array(threatCaseSchema).optional(),
}).passthrough();

const controlPrerequisiteRef = z.union([
  z.string(),
  z.object({ eq: z.object({ key: z.string(), value: z.string() }) }),
  z.object({ in: z.object({ key: z.string(), values: z.array(z.string()) }) }),
]);

const controlSchema = z.object({
  control_id: z.string(),
  title: z.string(),
  description: z.string().optional(),
  control_type: z.string(),
  enforce_class: z.string(),
  control_prerequisites: z.array(controlPrerequisiteRef).optional().default([]),
  enforcement_points: z.array(z.string()).optional().default([]),
  verification_artifacts: z.array(z.string()).optional().default([]),
  notes: z.string().optional(),
}).passthrough();

const dictionariesSchema = z.object({
  enforcement_points: z.array(z.string()).optional(),
  verification_artifacts: z.array(z.string()).optional(),
}).passthrough().optional();

const agentInstructionsSchema = z.any().optional();

export const threatModelSchema = z.object({
  meta: metaSchema,
  // Graph structure (optional)
  nodes: z.array(nodeSchema).optional(),
  edges: z.array(edgeSchema).optional(),
  predicates: predicatesSchema,
  threats: z.array(threatSchema).default([]),
  controls: z.array(controlSchema).default([]),
  dictionaries: dictionariesSchema,
  agent_instructions: agentInstructionsSchema,
}).passthrough();

/**
 * Parse and validate raw object against schema. Returns { success, data, error }.
 */
export function parseThreatModel(raw) {
  return threatModelSchema.safeParse(raw);
}

/**
 * Resolve impact/consequences to a single display value.
 */
export function getImpactDisplay(threat) {
  if (threat.impact) return threat.impact;
  if (threat.consequences) return threat.consequences;
  return '';
}
