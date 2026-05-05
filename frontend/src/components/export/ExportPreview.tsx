import { useEffect, useRef, useMemo } from "react";
import DOMPurify from "dompurify";
import { marked } from "marked";
import { useTranslation } from "react-i18next";
import { csfToPreviewHtml, type ExportFormat } from "../../lib/product-report";

interface Props {
  format: ExportFormat;
  content: string;
}

export function ExportPreview({ format, content }: Props) {
  const { t } = useTranslation();
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const html = useMemo(() => {
    if (!content) return "";
    let bodyHtml: string;
    if (format === "markdown") {
      bodyHtml = marked.parse(content, { async: false }) as string;
    } else if (format === "confluence") {
      bodyHtml = csfToPreviewHtml(content);
    } else {
      // For HTML format, content already is a full document; render as-is into iframe.
      return content;
    }
    const safe = DOMPurify.sanitize(bodyHtml, { ADD_TAGS: ["img"], ADD_ATTR: ["src", "style", "alt"] });
    const styles = `body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;max-width:860px;margin:0 auto;padding:32px;color:#1a1f2e;line-height:1.5}h1,h2,h3{color:#0d1421}h1{border-bottom:2px solid #d63b3b;padding-bottom:8px}h2{margin-top:28px;border-bottom:1px solid #e2e8f0;padding-bottom:4px}table{border-collapse:collapse;margin:12px 0}th,td{border:1px solid #e2e8f0;padding:6px 12px;text-align:left}th{background:#f8fafc}code{background:#f1f5f9;padding:1px 4px;border-radius:3px}`;
    return `<!doctype html><html><head><meta charset="utf-8"><style>${styles}</style></head><body>${safe}</body></html>`;
  }, [format, content]);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    const doc = iframe.contentDocument;
    if (!doc) return;
    doc.open();
    doc.write(html || `<p style="font-family:sans-serif;color:#94a3b8;padding:32px">${t("exportPage.preview.empty")}</p>`);
    doc.close();
  }, [html, t]);

  return (
    <iframe
      ref={iframeRef}
      sandbox="allow-same-origin"
      title="Export preview"
      className="w-full h-full border-0"
    />
  );
}
