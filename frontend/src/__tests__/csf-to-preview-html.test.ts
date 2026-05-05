import { describe, it, expect } from "vitest";
import { csfToPreviewHtml } from "../lib/product-report/csf-to-preview-html";

describe("csfToPreviewHtml", () => {
  it("converts ac:image with ri:url to plain img tag", () => {
    const csf = `<ac:image><ri:url ri:value="data:image/png;base64,xyz"/></ac:image>`;
    const out = csfToPreviewHtml(csf);
    expect(out).toContain('<img src="data:image/png;base64,xyz"');
    expect(out).not.toContain("<ac:");
    expect(out).not.toContain("<ri:");
  });

  it("preserves plain XHTML elements", () => {
    expect(csfToPreviewHtml("<h2>Title</h2><p>Body</p>")).toBe("<h2>Title</h2><p>Body</p>");
  });

  it("strips unknown ac:* macros without breaking surrounding content", () => {
    const csf = `<p>Before</p><ac:structured-macro ac:name="warning">ignored</ac:structured-macro><p>After</p>`;
    const out = csfToPreviewHtml(csf);
    expect(out).toContain("<p>Before</p>");
    expect(out).toContain("<p>After</p>");
    expect(out).not.toContain("<ac:");
  });

  it("converts ac:structured-macro name=info into a div.info-box", () => {
    const csf = `<ac:structured-macro ac:name="info">hello</ac:structured-macro>`;
    expect(csfToPreviewHtml(csf)).toContain('<div class="info-box">hello</div>');
  });
});
