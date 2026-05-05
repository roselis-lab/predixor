import type {
  ReportModel,
  ReportSection,
  NodeGroupView,
  NodeView,
  EdgeGroupView,
  ThreatView,
  ControlGroup,
  ControlView,
  CoverageRow,
  MatrixRow,
  MetadataView,
  ReportLabels,
} from "./types";

const esc = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function renderConfluence(model: ReportModel): string {
  const out: string[] = [`<h1>${esc(model.productName)}</h1>`];
  for (const s of model.sections) out.push(renderSection(s, model.labels));
  return out.join("\n");
}

function renderSection(s: ReportSection, L: ReportLabels): string {
  switch (s.kind) {
    case "metadata":
      return renderMetadata(s.data, L);
    case "architecture":
      return renderArchitecture(s.nodeGroups, s.showSources, L);
    case "diagram":
      return s.pngDataUrl
        ? `<h2>${esc(L.diagram)}</h2><ac:image><ri:url ri:value="${esc(s.pngDataUrl)}"/></ac:image>`
        : `<h2>${esc(L.diagram)}</h2><p><em>(diagram unavailable)</em></p>`;
    case "threats":
      return renderThreats(s.threats, s.detail, s.showApplicability, s.showExamples, L);
    case "controls":
      return renderControls(s.groups, L);
    case "coverage":
      return renderCoverage(s.rows, L);
    case "matrix":
      return renderMatrix(s.rows, L);
  }
}

function renderMetadata(m: MetadataView, L: ReportLabels): string {
  const items: string[] = [`<li><strong>${esc(L.product)}:</strong> ${esc(m.name)}</li>`];
  if (m.version) items.push(`<li><strong>${esc(L.version)}:</strong> ${esc(m.version)}</li>`);
  if (m.description && !m.description.includes("\n")) {
    items.push(`<li><strong>${esc(L.description)}:</strong> ${esc(m.description)}</li>`);
  }
  if (m.repositoryUrl) {
    items.push(
      `<li><strong>${esc(L.repositoryUrl)}:</strong> <a href="${esc(m.repositoryUrl)}">${esc(m.repositoryUrl)}</a></li>`,
    );
  }
  if (m.contact) items.push(`<li><strong>${esc(L.contact)}:</strong> ${esc(m.contact)}</li>`);
  if (m.assessor) items.push(`<li><strong>${esc(L.assessor)}:</strong> ${esc(m.assessor)}</li>`);
  if (m.assessedAt) items.push(`<li><strong>${esc(L.assessedAt)}:</strong> ${esc(m.assessedAt)}</li>`);
  if (m.createdAt) {
    items.push(`<li><strong>${esc(L.createdAt)}:</strong> ${esc(m.createdAt.split("T")[0])}</li>`);
  }
  items.push(`<li><strong>${esc(L.generatedAt)}:</strong> ${esc(m.generatedAt)}</li>`);
  if (m.productId) items.push(`<li><strong>${esc(L.productId)}:</strong> <code>${esc(m.productId)}</code></li>`);

  let out = `<h2>${esc(L.metadata)}</h2><ul>${items.join("")}</ul>`;
  if (m.description && m.description.includes("\n")) {
    out += `<p><strong>${esc(L.description)}:</strong></p><p>${esc(m.description).replace(/\n/g, "<br/>")}</p>`;
  }
  if (m.comment) {
    out += `<p><strong>${esc(L.comment)}:</strong></p><p>${esc(m.comment).replace(/\n/g, "<br/>")}</p>`;
  }
  return out;
}

function renderArchitecture(groups: NodeGroupView[], showSources: boolean, L: ReportLabels): string {
  let out = `<h2>${esc(L.architecture)}</h2>`;
  for (const g of groups) {
    out += `<h3>${esc(g.typeLabel)} (${g.nodes.length})</h3>`;
    for (const n of g.nodes) out += renderNode(n, showSources, L);
  }
  return out;
}

function renderNode(n: NodeView, showSources: boolean, L: ReportLabels): string {
  let out = `<h4>${esc(n.name)}</h4>`;
  if (showSources) {
    out += `<table><thead><tr><th>${esc(L.field)}</th><th>${esc(L.value)}</th><th>${esc(L.description)}</th><th>${esc(L.source)}</th></tr></thead><tbody>`;
    out += `<tr><td>${esc(L.description)}</td><td>${esc(n.description ?? "—")}</td><td></td><td>${esc(n.comment ?? "")}</td></tr>`;
    for (const p of n.predicates) {
      out += `<tr><td>${esc(p.label)}</td><td>${esc(p.value)}</td><td>${esc(p.valueDescription ?? "")}</td><td>${esc(p.source ?? "")}</td></tr>`;
    }
  } else {
    out += `<table><thead><tr><th>${esc(L.field)}</th><th>${esc(L.value)}</th><th>${esc(L.description)}</th></tr></thead><tbody>`;
    out += `<tr><td>${esc(L.description)}</td><td>${esc(n.description ?? "—")}</td><td></td></tr>`;
    for (const p of n.predicates) {
      out += `<tr><td>${esc(p.label)}</td><td>${esc(p.value)}</td><td>${esc(p.valueDescription ?? "")}</td></tr>`;
    }
  }
  out += `</tbody></table>`;
  if (n.outgoingEdges.length > 0) {
    out += `<p><strong>${esc(L.outgoingEdges)}:</strong></p>`;
    for (const eg of n.outgoingEdges) out += renderEdgeGroup(eg, showSources, L);
  }
  return out;
}

function renderEdgeGroup(eg: EdgeGroupView, showSources: boolean, L: ReportLabels): string {
  const allLabels = Array.from(new Set(eg.edges.flatMap((e) => e.predicates.map((p) => p.label))));
  const hasAnySource = showSources && eg.edges.some((e) => e.comment || e.predicates.some((p) => p.source));
  let out = `<p><em>${esc(L.toGroupHeader)} ${esc(eg.toTypeLabel)} (${eg.edges.length}):</em></p>`;
  out += `<table><thead><tr><th>${esc(L.target)}</th>${allLabels.map((l) => `<th>${esc(l)}</th>`).join("")}${hasAnySource ? `<th>${esc(L.source)}</th>` : ""}</tr></thead><tbody>`;
  for (const e of eg.edges) {
    out += `<tr><td>${esc(e.toName)}</td>`;
    for (const label of allLabels) {
      const p = e.predicates.find((pp) => pp.label === label);
      out += `<td>${p ? esc(p.value) : "—"}</td>`;
    }
    if (hasAnySource) {
      const parts: string[] = [];
      if (e.comment) parts.push(e.comment);
      for (const p of e.predicates) {
        if (p.source) parts.push(`${p.label}: ${p.source}`);
      }
      out += `<td>${esc(parts.join("; "))}</td>`;
    }
    out += `</tr>`;
  }
  out += `</tbody></table>`;
  return out;
}

function renderThreats(
  threats: ThreatView[],
  detail: "summary" | "full",
  _showApp: boolean,
  showEx: boolean,
  L: ReportLabels,
): string {
  const applicable = threats.filter((t) => t.applicableCount > 0).length;
  let out = `<h2>${esc(L.threats)}</h2><p>${esc(L.total)}: ${threats.length}, ${esc(L.applicable)}: ${applicable}</p>`;
  out += `<table><thead><tr><th>ID</th><th>${esc(L.title)}</th><th>${esc(L.applicableCases)}</th></tr></thead><tbody>`;
  for (const t of threats)
    out += `<tr><td>${esc(t.threatId)}</td><td>${esc(t.title)}</td><td>${t.applicableCount}</td></tr>`;
  out += `</tbody></table>`;
  if (detail === "summary") return out;
  for (const t of threats) {
    out += `<h3>${esc(t.threatId)} — ${esc(t.title)}</h3>`;
    if (t.description) out += `<p>${esc(t.description)}</p>`;
    if (showEx && t.examples.length > 0) {
      out += `<p><strong>${esc(L.examples)}:</strong></p><ul>${t.examples.map((e) => `<li>${esc(e)}</li>`).join("")}</ul>`;
    }
    if (t.consequences.length > 0) {
      out += `<p><strong>${esc(L.consequences)}:</strong></p><ul>${t.consequences.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>`;
    }
    if (t.caseRows.length > 0) {
      out += `<p><strong>${esc(L.applicableCases)} (${t.caseRows.length}):</strong></p>`;
      out += `<table><thead><tr><th>${esc(L.case)}</th><th>${esc(L.target)}</th><th>${esc(L.conditions)}</th><th>${esc(L.controls)}</th></tr></thead><tbody>`;
      for (const r of t.caseRows) {
        const conds = r.applicability.length ? r.applicability.join("; ") : "—";
        const ctrls = r.controlIds.length ? r.controlIds.join(", ") : "—";
        out += `<tr><td>${esc(r.caseId)}</td><td>${esc(r.targetLabel)}</td><td>${esc(conds)}</td><td>${esc(ctrls)}</td></tr>`;
      }
      out += `</tbody></table>`;
    }
  }
  return out;
}

function statusBox(s: ControlView["status"]): string {
  switch (s) {
    case "implemented":
      return "[x]";
    case "neglected":
      return "[~]";
    case "gap":
      return "[ ]";
    case "not-applicable":
      return "[—]";
  }
}

function renderControls(groups: ControlGroup[], L: ReportLabels): string {
  const total = groups.reduce((acc, g) => acc + g.controls.length, 0);
  let out = `<h2>${esc(L.controls)} (${total})</h2>`;
  out += `<blockquote><strong>${esc(L.statusLegend)}:</strong> <code>[x]</code> ${esc(L.statusImplemented)} · <code>[ ]</code> ${esc(L.statusGap)} · <code>[~]</code> ${esc(L.statusNeglected)} · <code>[—]</code> ${esc(L.statusNotApplicable)}</blockquote>`;
  const typesPresent = Array.from(
    new Set(groups.flatMap((g) => g.controls.map((c) => c.type)).filter(Boolean)),
  );
  if (typesPresent.length > 0) {
    const typeLegend = typesPresent
      .map((t) => {
        const desc = L.controlTypeNames[t];
        return desc ? `<code>${esc(t)}</code> — ${esc(desc)}` : `<code>${esc(t)}</code>`;
      })
      .join(" · ");
    out += `<blockquote><strong>${esc(L.controlType)}:</strong> ${typeLegend}</blockquote>`;
  }
  for (const g of groups) {
    out += `<h3>${esc(g.levelLabel)} — ${g.controls.length}</h3>`;
    out += `<table><thead><tr><th>${esc(L.status)}</th><th>ID</th><th>${esc(L.title)}</th><th>${esc(L.description)}</th><th>${esc(L.usageCount)}</th><th>${esc(L.controlType)}</th></tr></thead><tbody>`;
    for (const c of g.controls) {
      out += `<tr><td><code>${esc(statusBox(c.status))}</code></td><td>${esc(c.controlId)}</td><td>${esc(c.title)}</td><td>${esc(c.description ?? "")}</td><td>${c.usageCount}</td><td>${esc(c.type)}</td></tr>`;
    }
    out += `</tbody></table>`;
  }
  return out;
}

function renderCoverage(rows: CoverageRow[], L: ReportLabels): string {
  let out = `<h2>${esc(L.coverage)}</h2><table><thead><tr><th>${esc(L.riskLevel)}</th><th>${esc(L.covered)}</th><th>${esc(L.total)}</th></tr></thead><tbody>`;
  for (const r of rows)
    out += `<tr><td>${esc(L.riskLevelNames[r.level])}</td><td>${r.covered}</td><td>${r.total}</td></tr>`;
  out += `</tbody></table>`;
  return out;
}

function renderMatrix(rows: MatrixRow[], L: ReportLabels): string {
  let out = `<h2>${esc(L.matrix)}</h2><table><thead><tr><th>${esc(L.threat)}</th><th>${esc(L.controls)}</th></tr></thead><tbody>`;
  for (const r of rows) {
    out += `<tr><td>${esc(r.threatId)} — ${esc(r.threatTitle)}</td><td>${r.controlIds.length ? r.controlIds.map(esc).join(", ") : "—"}</td></tr>`;
  }
  out += `</tbody></table>`;
  return out;
}
