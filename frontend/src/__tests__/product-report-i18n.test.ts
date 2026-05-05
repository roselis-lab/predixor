import { describe, it, expect } from "vitest";
import { renderMarkdown } from "../lib/product-report";
import { fixtureModel } from "./fixtures/report-model";

describe("language-aware rendering", () => {
  it("uses labels.architecture in section heading (English by default)", () => {
    const out = renderMarkdown(fixtureModel);
    expect(out).toContain("## Architecture");
  });

  it("respects custom labels (Russian)", () => {
    const ruModel = {
      ...fixtureModel,
      labels: {
        ...fixtureModel.labels,
        architecture: "Архитектура",
        threats: "Угрозы",
        controls: "Контроли",
        yes: "Да",
        no: "Нет",
      },
    };
    const out = renderMarkdown(ruModel);
    expect(out).toContain("## Архитектура");
    expect(out).toContain("## Угрозы");
    expect(out).toContain("## Контроли");
    expect(out).not.toMatch(/^## Architecture$/m);
  });
});
