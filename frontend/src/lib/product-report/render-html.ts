import type { ReportModel } from "./types";
import { renderConfluence } from "./render-confluence";

export function renderHtml(model: ReportModel): string {
  const body = renderConfluence(model)
    .replace(/<ac:image><ri:url ri:value="([^"]+)"\/><\/ac:image>/g, '<img src="$1" style="max-width:100%;height:auto" alt="diagram">')
    .replace(/<\/?ac:[^>]*>/g, "")
    .replace(/<ri:[^>]*\/?>/g, "");

  const styles = `
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif; max-width: 860px; margin: 0 auto; padding: 32px; color: #1a1f2e; line-height: 1.5; }
    h1, h2, h3 { color: #0d1421; }
    h1 { border-bottom: 2px solid #d63b3b; padding-bottom: 8px; }
    h2 { margin-top: 32px; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; }
    table { border-collapse: collapse; margin: 12px 0; }
    th, td { border: 1px solid #e2e8f0; padding: 6px 12px; text-align: left; }
    th { background: #f8fafc; }
    code { background: #f1f5f9; padding: 1px 4px; border-radius: 3px; font-size: 90%; }
  `.trim();

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escTitle(model.productName)} — Threat model report</title>
<style>${styles}</style>
</head>
<body>
${body}
</body>
</html>`;
}

function escTitle(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
