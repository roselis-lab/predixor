import { describe, it, expect } from "vitest";
import { renderMarkdown } from "../lib/product-report/render-markdown";
import type { ReportModel } from "../lib/product-report/types";
import { DEFAULT_LABELS } from "../lib/product-report/types";
import { fixtureModel } from "./fixtures/report-model";

describe("renderMarkdown", () => {
  it("matches snapshot for full fixture model", () => {
    const out = renderMarkdown(fixtureModel);
    expect(out).toMatchSnapshot();
  });

  it("starts with H1 product name", () => {
    expect(renderMarkdown(fixtureModel)).toMatch(/^# AcmeBot\n/);
  });

  it("includes diagram placeholder for markdown format", () => {
    expect(renderMarkdown(fixtureModel)).toContain("<!-- ");
    expect(renderMarkdown(fixtureModel)).toContain("diagram.png");
  });

  it("does not include any mermaid code blocks", () => {
    expect(renderMarkdown(fixtureModel)).not.toContain("```mermaid");
  });

  it("escapes pipe characters in threat table cells", () => {
    const m: ReportModel = {
      productName: "Test",
      labels: DEFAULT_LABELS,
      sections: [
        {
          kind: "threats",
          detail: "summary",
          showApplicability: false,
          showExamples: false,
          threats: [
            {
              threatId: "T1",
              title: "SQL | NoSQL injection",
              description: null,
              examples: [],
              consequences: [],
              applicableCount: 0,
              caseRows: [],
            },
          ],
        },
      ],
    };
    const out = renderMarkdown(m);
    expect(out).toContain("SQL \\| NoSQL injection");
    expect(out).not.toContain("SQL | NoSQL injection |");
  });

  it("omits per-threat detail blocks when threat detail is 'summary'", () => {
    const m: ReportModel = {
      productName: "Test",
      labels: DEFAULT_LABELS,
      sections: [
        {
          kind: "threats",
          detail: "summary",
          showApplicability: true,
          showExamples: true,
          threats: [
            {
              threatId: "T1",
              title: "Sample",
              description: "Should not appear in output",
              examples: ["should not appear either"],
              consequences: [],
              applicableCount: 0,
              caseRows: [],
            },
          ],
        },
      ],
    };
    const out = renderMarkdown(m);
    expect(out).toContain("| T1 | Sample | 0 |");
    expect(out).not.toContain("Should not appear in output");
    expect(out).not.toContain("should not appear either");
  });
});
