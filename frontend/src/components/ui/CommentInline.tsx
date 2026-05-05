import { useState } from "react";

interface CommentInlineProps {
  comment: string;
  /** Wrapper element. Use "span" when parent is inline (PredicatePanel),
   *  "p" when parent is block (PredicateField). Defaults to "p". */
  as?: "p" | "span";
}

const COMMENT_TRUNCATE_AT = 80;

export function CommentInline({ comment, as = "p" }: CommentInlineProps) {
  const [expanded, setExpanded] = useState(false);
  const truncated = comment.length > COMMENT_TRUNCATE_AT;
  const display = truncated && !expanded ? comment.slice(0, COMMENT_TRUNCATE_AT) + "…" : comment;
  const className = as === "span"
    ? "text-xs text-navy-500 block mt-1 leading-relaxed border-l-2 border-navy-200 pl-2"
    : "text-xs text-navy-500 mt-1 leading-relaxed border-l-2 border-navy-200 pl-2";
  const button = (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); setExpanded(!expanded); }}
      className="ml-1 text-navy-500 hover:text-navy-700"
    >
      {expanded ? "▲" : "▾"}
    </button>
  );
  return as === "span" ? (
    <span className={className}>
      {display}
      {truncated && button}
    </span>
  ) : (
    <p className={className}>
      {display}
      {truncated && button}
    </p>
  );
}
