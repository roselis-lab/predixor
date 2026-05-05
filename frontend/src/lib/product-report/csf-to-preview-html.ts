export function csfToPreviewHtml(csf: string): string {
  return csf
    .replace(
      /<ac:image><ri:url ri:value="([^"]+)"\/><\/ac:image>/g,
      '<img src="$1" style="max-width:100%;height:auto" alt="diagram">',
    )
    .replace(
      /<ac:structured-macro\s+ac:name="info"[^>]*>([\s\S]*?)<\/ac:structured-macro>/g,
      '<div class="info-box">$1</div>',
    )
    .replace(/<\/?ac:[^>]*>/g, "")
    .replace(/<ri:[^>]*\/?>/g, "");
}
