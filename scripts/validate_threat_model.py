#!/usr/bin/env python3
# validate_threat_model.py
#
# Minimal integrity validator for your YAML threat model:
# - YAML parse
# - required top-level sections exist
# - uniqueness: predicates.key, threats.threat_id, controls.control_id
# - references:
#     * threats[*].applicability.{any_of,all_of,none_of} -> predicates.key
#     * threats[*].required_controls -> controls.control_id
# - type sanity: applicability lists are lists, required_controls list, etc.
#
# Usage:
#   python3 validate_threat_model.py path/to/mcp_threat_model.yaml
#
# Exit codes:
#   0: OK
#   2: Validation errors found
#   3: Runtime/parse error

from __future__ import annotations

import sys
from dataclasses import dataclass
from typing import Any, Dict, List, Set, Tuple

try:
    import yaml  # pip install pyyaml
except Exception as e:
    print("ERROR: PyYAML is required. Install with: pip install pyyaml", file=sys.stderr)
    raise


@dataclass
class Issue:
    level: str  # "ERROR" | "WARN"
    path: str
    message: str


def _is_dict(x: Any) -> bool:
    return isinstance(x, dict)


def _is_list(x: Any) -> bool:
    return isinstance(x, list)


def _get(d: Dict[str, Any], key: str, default: Any = None) -> Any:
    return d.get(key, default)


def _require_dict(root: Any, path: str, issues: List[Issue]) -> Dict[str, Any]:
    if not _is_dict(root):
        issues.append(Issue("ERROR", path, f"Expected mapping/object, got {type(root).__name__}"))
        return {}
    return root


def _require_list(root: Any, path: str, issues: List[Issue]) -> List[Any]:
    if not _is_list(root):
        issues.append(Issue("ERROR", path, f"Expected list/array, got {type(root).__name__}"))
        return []
    return root


def _collect_unique_keys(items: List[Dict[str, Any]], key_name: str, base_path: str, issues: List[Issue]) -> Set[str]:
    seen: Set[str] = set()
    for i, it in enumerate(items):
        p = f"{base_path}[{i}]"
        if not _is_dict(it):
            issues.append(Issue("ERROR", p, f"Expected object, got {type(it).__name__}"))
            continue
        k = it.get(key_name)
        if not isinstance(k, str) or not k.strip():
            issues.append(Issue("ERROR", f"{p}.{key_name}", "Missing or non-string identifier"))
            continue
        if k in seen:
            issues.append(Issue("ERROR", f"{p}.{key_name}", f"Duplicate value '{k}'"))
        seen.add(k)
    return seen


def _validate_applicability(
    threat: Dict[str, Any],
    t_path: str,
    predicate_keys: Set[str],
    issues: List[Issue],
) -> None:
    app = threat.get("applicability")
    if app is None:
        issues.append(Issue("WARN", f"{t_path}.applicability", "Missing applicability block (threat will be always applicable?)"))
        return

    if not _is_dict(app):
        issues.append(Issue("ERROR", f"{t_path}.applicability", f"Expected object, got {type(app).__name__}"))
        return

    for field in ("any_of", "all_of", "none_of"):
        v = app.get(field, [])
        if v is None:
            v = []
        if not _is_list(v):
            issues.append(Issue("ERROR", f"{t_path}.applicability.{field}", f"Expected list, got {type(v).__name__}"))
            continue
        for j, pred in enumerate(v):
            if not isinstance(pred, str) or not pred.strip():
                issues.append(Issue("ERROR", f"{t_path}.applicability.{field}[{j}]", "Predicate key must be a non-empty string"))
                continue
            if pred not in predicate_keys:
                issues.append(Issue("ERROR", f"{t_path}.applicability.{field}[{j}]", f"Unknown predicate '{pred}' (not defined in predicates)"))


def _validate_required_controls(
    threat: Dict[str, Any],
    t_path: str,
    control_ids: Set[str],
    issues: List[Issue],
) -> None:
    req = threat.get("required_controls", [])
    if req is None:
        req = []
    if not _is_list(req):
        issues.append(Issue("ERROR", f"{t_path}.required_controls", f"Expected list, got {type(req).__name__}"))
        return
    for j, cid in enumerate(req):
        if not isinstance(cid, str) or not cid.strip():
            issues.append(Issue("ERROR", f"{t_path}.required_controls[{j}]", "Control id must be a non-empty string"))
            continue
        if cid not in control_ids:
            issues.append(Issue("ERROR", f"{t_path}.required_controls[{j}]", f"Unknown control_id '{cid}' (not defined in controls)"))


def validate_model(doc: Dict[str, Any]) -> List[Issue]:
    issues: List[Issue] = []

    doc = _require_dict(doc, "$", issues)

    # Top-level presence
    for section in ("meta", "predicates", "threats", "controls"):
        if section not in doc:
            issues.append(Issue("ERROR", f"$.{section}", "Missing top-level section"))

    predicates = _require_list(doc.get("predicates", []), "$.predicates", issues)
    threats = _require_list(doc.get("threats", []), "$.threats", issues)
    controls = _require_list(doc.get("controls", []), "$.controls", issues)

    # Uniqueness
    predicate_keys = _collect_unique_keys(predicates, "key", "$.predicates", issues)
    threat_ids = _collect_unique_keys(threats, "threat_id", "$.threats", issues)
    control_ids = _collect_unique_keys(controls, "control_id", "$.controls", issues)

    # Basic meta sanity (soft)
    meta = doc.get("meta", {})
    if not _is_dict(meta):
        issues.append(Issue("ERROR", "$.meta", f"Expected object, got {type(meta).__name__}"))
    else:
        for k in ("model_id", "version", "updated_at"):
            if k not in meta:
                issues.append(Issue("WARN", f"$.meta.{k}", "Missing recommended meta field"))

    # Threat checks
    for i, th in enumerate(threats):
        t_path = f"$.threats[{i}]"
        if not _is_dict(th):
            issues.append(Issue("ERROR", t_path, f"Expected object, got {type(th).__name__}"))
            continue

        # Ensure ID exists (already checked for uniqueness), still validate presence for clearer messages
        tid = th.get("threat_id")
        if not isinstance(tid, str) or not tid.strip():
            issues.append(Issue("ERROR", f"{t_path}.threat_id", "Missing or non-string threat_id"))

        _validate_applicability(th, t_path, predicate_keys, issues)
        _validate_required_controls(th, t_path, control_ids, issues)

        # Optional shape checks
        ex = th.get("examples", [])
        if ex is not None and not _is_list(ex):
            issues.append(Issue("ERROR", f"{t_path}.examples", f"Expected list, got {type(ex).__name__}"))

        refs = th.get("references", [])
        if refs is not None and not _is_list(refs):
            issues.append(Issue("ERROR", f"{t_path}.references", f"Expected list, got {type(refs).__name__}"))

    # Controls checks (soft)
    for i, c in enumerate(controls):
        c_path = f"$.controls[{i}]"
        if not _is_dict(c):
            issues.append(Issue("ERROR", c_path, f"Expected object, got {type(c).__name__}"))
            continue
        for k in ("control_id", "title", "description"):
            if k not in c:
                issues.append(Issue("WARN", f"{c_path}.{k}", "Missing recommended control field"))

    # Predicates checks (soft)
    for i, p in enumerate(predicates):
        p_path = f"$.predicates[{i}]"
        if not _is_dict(p):
            continue
        if "description" not in p:
            issues.append(Issue("WARN", f"{p_path}.description", "Missing predicate description"))

    # Cross-check counts (sanity)
    if threat_ids and len(threat_ids) != len(threats):
        # duplicates already reported; this is just a hint
        issues.append(Issue("WARN", "$.threats", "Threat list contains duplicates or invalid entries"))

    return issues


def main(argv: List[str]) -> int:
    if len(argv) != 2:
        print("Usage: python3 validate_threat_model.py path/to/model.yaml", file=sys.stderr)
        return 3

    path = argv[1]
    try:
        with open(path, "r", encoding="utf-8") as f:
            doc = yaml.safe_load(f)
    except Exception as e:
        print(f"ERROR: Failed to read/parse YAML: {e}", file=sys.stderr)
        return 3

    issues = validate_model(doc if doc is not None else {})

    errors = [x for x in issues if x.level == "ERROR"]
    warns = [x for x in issues if x.level == "WARN"]

    for x in issues:
        print(f"{x.level}: {x.path}: {x.message}")

    if errors:
        print(f"\nFAILED: {len(errors)} error(s), {len(warns)} warning(s).", file=sys.stderr)
        return 2

    print(f"\nOK: no errors, {len(warns)} warning(s).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))