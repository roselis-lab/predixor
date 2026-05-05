import { describe, it, expect } from "vitest";
import { renderHtml } from "../lib/product-report/render-html";
import { fixtureModel } from "./fixtures/report-model";

describe("renderHtml", () => {
  it("matches snapshot for full fixture model", () => {
    expect(renderHtml(fixtureModel)).toMatchSnapshot();
  });

  it("wraps output in self-contained HTML5 document", () => {
    const out = renderHtml(fixtureModel);
    expect(out).toMatch(/^<!doctype html>/i);
    expect(out).toContain("<title>AcmeBot");
    expect(out).toContain("</html>");
  });

  it("embeds diagram as inline base64 img", () => {
    const out = renderHtml(fixtureModel);
    expect(out).toContain("<img");
    expect(out).toContain("data:image/png;base64,");
  });

  it("does not contain ac: or ri: namespace tags", () => {
    const out = renderHtml(fixtureModel);
    expect(out).not.toContain("<ac:");
    expect(out).not.toContain("<ri:");
  });
});
