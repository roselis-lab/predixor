import { useMemo, useEffect, useRef } from "react";
import type { PredicateDefinition } from "../../lib/types";
import {
  buildPredicateTree,
  isNodeVisible,
  type PredicateNode,
} from "../../lib/predicate-tree";
import { usePredicateDeltas } from "../../lib/predicate-delta";
import type { AlternativeImpact } from "../../lib/predicate-delta";
import { PredicateField } from "./PredicateField";

interface PredicateTreeRendererProps {
  predicates: PredicateDefinition[];
  getValue: (key: string) => boolean | string | undefined;
  onChange: (key: string, value: boolean | string | undefined) => void;
  targetId: string;
  targetType: "node" | "edge";
  getSource?: (key: string) => string | undefined;
  onSourceChange?: (key: string, source: string | undefined) => void;
  focusPredicate?: string;
  highlightValue?: boolean | string;
}

/**
 * Renders predicates as a tree with visual hierarchy.
 * Children are indented under their parent with a crimson connector line.
 * Conditional children animate in/out smoothly.
 */
export function PredicateTreeRenderer({
  predicates,
  getValue,
  onChange,
  targetId,
  targetType,
  getSource,
  onSourceChange,
  focusPredicate,
  highlightValue,
}: PredicateTreeRendererProps) {
  const impacts = usePredicateDeltas(targetId, targetType, predicates);

  const currentValues = useMemo(() => {
    const map: Record<string, boolean | string | undefined> = {};
    for (const pred of predicates) {
      map[pred.key] = getValue(pred.key);
    }
    return map;
  }, [predicates, getValue]);

  const tree = useMemo(
    () => buildPredicateTree(predicates, currentValues),
    [predicates, currentValues]
  );

  return (
    <div>
      {tree.map((node, i) => (
        <div
          key={node.predicate.key}
          className={
            i < tree.length - 1 ? "border-b border-navy-100" : ""
          }
        >
          <PredicateField
            predicate={node.predicate}
            value={getValue(node.predicate.key)}
            onChange={(value) => onChange(node.predicate.key, value)}
            impacts={impacts}
            source={getSource?.(node.predicate.key)}
            onSourceChange={
              onSourceChange
                ? (next) => onSourceChange(node.predicate.key, next)
                : undefined
            }
            highlightValue={
              focusPredicate === node.predicate.key ? highlightValue : undefined
            }
          />

          {node.children.map((child) => (
            <PredicateTreeChild
              key={child.predicate.key}
              node={child}
              currentValues={currentValues}
              getValue={getValue}
              onChange={onChange}
              impacts={impacts}
              getSource={getSource}
              onSourceChange={onSourceChange}
              focusPredicate={focusPredicate}
              highlightValue={highlightValue}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

interface TreeChildProps {
  node: PredicateNode;
  currentValues: Record<string, boolean | string | undefined>;
  getValue: (key: string) => boolean | string | undefined;
  onChange: (key: string, value: boolean | string | undefined) => void;
  impacts: AlternativeImpact[] | null;
  getSource?: (key: string) => string | undefined;
  onSourceChange?: (key: string, source: string | undefined) => void;
  focusPredicate?: string;
  highlightValue?: boolean | string;
}

function PredicateTreeChild({
  node,
  currentValues,
  getValue,
  onChange,
  impacts,
  getSource,
  onSourceChange,
  focusPredicate,
  highlightValue,
}: TreeChildProps) {
  const isVisible = isNodeVisible(node, currentValues);
  const prevVisibleRef = useRef(isVisible);
  const justAppeared = isVisible && !prevVisibleRef.current;

  useEffect(() => {
    prevVisibleRef.current = isVisible;
  }, [isVisible]);

  if (!isVisible) {
    return null;
  }

  return (
    <div className="ml-5 pl-3 border-l-2 border-crimson-300 bg-crimson-50/30">
      <div className={justAppeared ? "predicate-child-enter" : ""}>
        <PredicateField
          predicate={node.predicate}
          value={getValue(node.predicate.key)}
          onChange={(value) => onChange(node.predicate.key, value)}
          impacts={impacts}
          source={getSource?.(node.predicate.key)}
          onSourceChange={
            onSourceChange
              ? (next) => onSourceChange(node.predicate.key, next)
              : undefined
          }
          highlightValue={
            focusPredicate === node.predicate.key ? highlightValue : undefined
          }
        />
      </div>

      {node.children.map((child) => (
        <PredicateTreeChild
          key={child.predicate.key}
          node={child}
          currentValues={currentValues}
          getValue={getValue}
          onChange={onChange}
          impacts={impacts}
          getSource={getSource}
          onSourceChange={onSourceChange}
          focusPredicate={focusPredicate}
          highlightValue={highlightValue}
        />
      ))}
    </div>
  );
}
