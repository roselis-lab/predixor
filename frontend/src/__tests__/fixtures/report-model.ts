import type { ReportModel } from "../../lib/product-report/types";
import { DEFAULT_LABELS } from "../../lib/product-report/types";

export const fixtureModel: ReportModel = {
  productName: "AcmeBot",
  labels: DEFAULT_LABELS,
  sections: [
    {
      kind: "metadata",
      data: {
        name: "AcmeBot",
        version: "v2.1",
        description: "Customer-support agent that talks to CRM.",
        comment: "Scope: MVP only.",
        repositoryUrl: "https://github.com/acme/acmebot",
        contact: "platform@acme.com",
        assessor: "Alice",
        assessedAt: "2026-05-01",
        createdAt: "2026-04-15T10:00:00Z",
        generatedAt: "2026-05-04",
        productId: "prod-acme-1",
      },
    },
    {
      kind: "architecture",
      showSources: true,
      nodeGroups: [
        {
          objectTypeId: "agent",
          typeLabel: "Agents",
          nodes: [
            {
              nodeId: "n1",
              name: "Support Agent",
              objectTypeId: "agent",
              description: "Customer-facing",
              comment: "Owned by squad-x",
              predicates: [
                { label: "User Input", value: "DIRECT", valueDescription: "accepts free-text", source: "config inspection", type: "enum" },
                { label: "Uses RAG", value: "Yes", valueDescription: null, source: null, type: "boolean" },
              ],
              outgoingEdges: [
                {
                  toObjectTypeId: "info_system",
                  toTypeLabel: "Information systems",
                  edges: [
                    {
                      edgeId: "e1",
                      toName: "CRM",
                      description: null,
                      comment: null,
                      predicates: [
                        { label: "Channel", value: "API", valueDescription: null, source: null, type: "enum" },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          objectTypeId: "info_system",
          typeLabel: "Information systems",
          nodes: [
            {
              nodeId: "n2",
              name: "CRM",
              objectTypeId: "info_system",
              description: null,
              comment: null,
              predicates: [],
              outgoingEdges: [],
            },
          ],
        },
      ],
    },
    {
      kind: "diagram",
      pngDataUrl: "data:image/png;base64,IGNOREDFORTEST",
    },
    {
      kind: "threats",
      detail: "full",
      showApplicability: true,
      showExamples: true,
      threats: [
        {
          threatId: "T-001",
          title: "Prompt injection",
          description: "Untrusted input alters agent behavior.",
          examples: ["DAN-style jailbreak", "Hidden instructions"],
          consequences: ["Data leakage", "Unauthorized action"],
          applicableCount: 1,
          caseRows: [
            {
              caseId: "T-001::direct",
              caseTitle: "Direct user prompt",
              targetLabel: "Support Agent",
              applicability: ["user input = DIRECT"],
              controlIds: ["C-001"],
            },
          ],
        },
      ],
    },
    {
      kind: "controls",
      groups: [
        {
          level: "mandatory",
          levelLabel: "Mandatory",
          controls: [
            {
              controlId: "C-001",
              title: "Input filter",
              description: "Strip known jailbreak patterns.",
              type: "preventive",
              requirementLevel: "mandatory",
              status: "gap",
              usageCount: 1,
            },
          ],
        },
      ],
    },
    {
      kind: "coverage",
      rows: [
        { level: "critical", covered: 0, total: 0 },
        { level: "high", covered: 0, total: 1 },
        { level: "medium", covered: 0, total: 0 },
        { level: "low", covered: 0, total: 0 },
      ],
    },
    {
      kind: "matrix",
      rows: [{ threatId: "T-001", threatTitle: "Prompt injection", controlIds: ["C-001"] }],
    },
  ],
};
