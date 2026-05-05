import { describe, it, expect } from "vitest";
import { renderConfluence } from "../lib/product-report/render-confluence";
import { fixtureModel } from "./fixtures/report-model";
import type { ReportModel } from "../lib/product-report/types";

describe("renderConfluence", () => {
  it("matches snapshot for full fixture model", () => {
    expect(renderConfluence(fixtureModel)).toMatchSnapshot();
  });

  it("emits ac:image macro for diagram with base64 data URL", () => {
    const out = renderConfluence(fixtureModel);
    expect(out).toContain("<ac:image>");
    expect(out).toContain("ri:value=\"data:image/png;base64,");
  });

  it("uses h1 for product name and h2 for sections", () => {
    const out = renderConfluence(fixtureModel);
    expect(out).toMatch(/<h1>AcmeBot<\/h1>/);
    expect(out).toContain("<h2>Threats</h2>");
  });

  it("escapes HTML special characters in node descriptions", () => {
    const malicious: ReportModel = {
      ...fixtureModel,
      sections: fixtureModel.sections.map((s) =>
        s.kind === "architecture"
          ? {
              ...s,
              nodeGroups: [
                {
                  ...s.nodeGroups[0],
                  nodes: [{ ...s.nodeGroups[0].nodes[0], description: "<script>alert(1)</script>" }],
                },
                ...s.nodeGroups.slice(1),
              ],
            }
          : s,
      ),
    };
    const out = renderConfluence(malicious);
    expect(out).not.toContain("<script>alert");
    expect(out).toContain("&lt;script&gt;");
  });
});
