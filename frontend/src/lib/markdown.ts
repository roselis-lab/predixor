/**
 * Simple inline markdown rendering.
 * Only supports `code` backticks for now.
 */

/**
 * Render inline code (backticks) in text.
 * Returns HTML string with <code> tags.
 */
export function renderInlineCode(text: string): string {
  if (!text) return "";
  return text.replace(/`([^`]+)`/g, '<code class="px-1 py-0.5 bg-slate-100 rounded text-sm font-mono">$1</code>');
}

