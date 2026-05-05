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

const cell = (s: string): string => s.replace(/\|/g, "\\|").replace(/\n/g, " ");

export function renderMarkdown(model: ReportModel): string {
  const out: string[] = [`# ${model.productName}`];
  for (const s of model.sections) out.push(...renderSection(s, model.labels));
  return out.join("\n").trimEnd() + "\n";
}

function renderSection(s: ReportSection, L: ReportLabels): string[] {
  switch (s.kind) {
    case "metadata":
      return renderMetadata(s.data, L);
    case "architecture":
      return renderArchitecture(s.nodeGroups, s.showSources, L);
    case "diagram":
      return [
        `## ${L.diagram}`,
        "<!-- Diagram: paste diagram.png here (downloaded separately from the Export tab) -->",
        "",
      ];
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

function renderMetadata(m: MetadataView, L: ReportLabels): string[] {
  const out = [`## ${L.metadata}`];
  out.push(`- **${L.product}:** ${m.name}`);
  if (m.version) out.push(`- **${L.version}:** ${m.version}`);
  if (m.description && !m.description.includes("\n")) {
    out.push(`- **${L.description}:** ${m.description}`);
  }
  if (m.repositoryUrl) out.push(`- **${L.repositoryUrl}:** [${m.repositoryUrl}](${m.repositoryUrl})`);
  if (m.contact) out.push(`- **${L.contact}:** ${m.contact}`);
  if (m.assessor) out.push(`- **${L.assessor}:** ${m.assessor}`);
  if (m.assessedAt) out.push(`- **${L.assessedAt}:** ${m.assessedAt}`);
  if (m.createdAt) out.push(`- **${L.createdAt}:** ${m.createdAt.split("T")[0]}`);
  out.push(`- **${L.generatedAt}:** ${m.generatedAt}`);
  if (m.productId) out.push(`- **${L.productId}:** \`${m.productId}\``);

  if (m.description && m.description.includes("\n")) {
    out.push("", `**${L.description}:**`, "", m.description);
  }
  if (m.comment) {
    out.push("", `**${L.comment}:**`, "", m.comment);
  }
  out.push("");
  return out;
}

function renderArchitecture(groups: NodeGroupView[], showSources: boolean, L: ReportLabels): string[] {
  const out = [`## ${L.architecture}`];
  for (const g of groups) {
    out.push(`### ${g.typeLabel} (${g.nodes.length})`);
    for (const n of g.nodes) out.push(...renderNode(n, showSources, L));
  }
  return out;
}

function renderNode(n: NodeView, showSources: boolean, L: ReportLabels): string[] {
  const out: string[] = [`#### ${n.name}`];
  if (showSources) {
    out.push(`| ${L.field} | ${L.value} | ${L.description} | ${L.source} |`);
    out.push(`|---|---|---|---|`);
    out.push(`| ${L.description} | ${cell(n.description ?? "—")} | | ${cell(n.comment ?? "")} |`);
    for (const p of n.predicates) {
      out.push(`| ${cell(p.label)} | ${cell(p.value)} | ${cell(p.valueDescription ?? "")} | ${cell(p.source ?? "")} |`);
    }
  } else {
    out.push(`| ${L.field} | ${L.value} | ${L.description} |`);
    out.push(`|---|---|---|`);
    out.push(`| ${L.description} | ${cell(n.description ?? "—")} | |`);
    for (const p of n.predicates) {
      out.push(`| ${cell(p.label)} | ${cell(p.value)} | ${cell(p.valueDescription ?? "")} |`);
    }
  }
  out.push("");
  if (n.outgoingEdges.length > 0) {
    out.push(`**${L.outgoingEdges}:**`);
    for (const eg of n.outgoingEdges) out.push(...renderEdgeGroup(eg, showSources, L));
  }
  return out;
}

function renderEdgeGroup(eg: EdgeGroupView, showSources: boolean, L: ReportLabels): string[] {
  const out: string[] = [`*${L.toGroupHeader} ${eg.toTypeLabel} (${eg.edges.length}):*`];
  const allLabels = Array.from(new Set(eg.edges.flatMap((e) => e.predicates.map((p) => p.label))));
  const hasAnySource = showSources && eg.edges.some(
    (e) => e.comment || e.predicates.some((p) => p.source),
  );
  const headers = [L.target, ...allLabels, ...(hasAnySource ? [L.source] : [])];
  out.push("| " + headers.join(" | ") + " |");
  out.push("|" + headers.map(() => "---").join("|") + "|");
  for (const e of eg.edges) {
    const predValues = allLabels.map((label) => {
      const p = e.predicates.find((pp) => pp.label === label);
      return p ? cell(p.value) : "—";
    });
    const row = [cell(e.toName), ...predValues];
    if (hasAnySource) {
      const parts: string[] = [];
      if (e.comment) parts.push(e.comment);
      for (const p of e.predicates) {
        if (p.source) parts.push(`${p.label}: ${p.source}`);
      }
      row.push(cell(parts.join("; ")));
    }
    out.push("| " + row.join(" | ") + " |");
  }
  out.push("");
  return out;
}

function renderThreats(
  threats: ThreatView[],
  detail: "summary" | "full",
  _showApp: boolean,
  showEx: boolean,
  L: ReportLabels,
): string[] {
  const applicableTotal = threats.filter((t) => t.applicableCount > 0).length;
  const out = [`## ${L.threats}`, `${L.total}: ${threats.length}, ${L.applicable}: ${applicableTotal}`, ""];
  out.push(`| ID | ${L.title} | ${L.applicableCases} |`, "|---|---|---|");
  for (const t of threats) out.push(`| ${cell(t.threatId)} | ${cell(t.title)} | ${t.applicableCount} |`);
  out.push("");
  if (detail === "summary") return out;
  for (const t of threats) {
    out.push(`### ${cell(t.threatId)} — ${cell(t.title)}`);
    if (t.description) out.push(t.description, "");
    if (showEx && t.examples.length > 0) {
      out.push(`**${L.examples}:**`);
      for (const e of t.examples) out.push(`- ${e}`);
      out.push("");
    }
    if (t.consequences.length > 0) {
      out.push(`**${L.consequences}:**`);
      for (const c of t.consequences) out.push(`- ${c}`);
      out.push("");
    }
    if (t.caseRows.length > 0) {
      out.push(`**${L.applicableCases} (${t.caseRows.length}):**`);
      out.push(`| ${L.case} | ${L.target} | ${L.conditions} | ${L.controls} |`, "|---|---|---|---|");
      for (const r of t.caseRows) {
        const conds = r.applicability.length ? r.applicability.join("; ") : "—";
        const ctrls = r.controlIds.length ? r.controlIds.join(", ") : "—";
        out.push(`| ${cell(r.caseId)} | ${cell(r.targetLabel)} | ${cell(conds)} | ${cell(ctrls)} |`);
      }
      out.push("");
    }
  }
  return out;
}

function statusCheckbox(s: ControlView["status"]): string {
  switch (s) {
    case "implemented":
      return "`[x]`";
    case "neglected":
      return "`[~]`";
    case "gap":
      return "`[ ]`";
    case "not-applicable":
      return "`[—]`";
  }
}

function renderControls(groups: ControlGroup[], L: ReportLabels): string[] {
  const total = groups.reduce((acc, g) => acc + g.controls.length, 0);
  const out: string[] = [
    `## ${L.controls} (${total})`,
    `> ${L.statusLegend}: \`[x]\` ${L.statusImplemented} · \`[ ]\` ${L.statusGap} · \`[~]\` ${L.statusNeglected} · \`[—]\` ${L.statusNotApplicable}`,
  ];
  // Type legend — only types actually present in data, with translation if known
  const typesPresent = Array.from(
    new Set(groups.flatMap((g) => g.controls.map((c) => c.type)).filter(Boolean)),
  );
  if (typesPresent.length > 0) {
    const typeLegend = typesPresent
      .map((t) => {
        const desc = L.controlTypeNames[t];
        return desc ? `\`${t}\` — ${desc}` : `\`${t}\``;
      })
      .join(" · ");
    out.push(`> ${L.controlType}: ${typeLegend}`);
  }
  out.push("");
  for (const g of groups) {
    out.push(`### ${g.levelLabel} — ${g.controls.length}`);
    out.push(
      `| ${L.status} | ID | ${L.title} | ${L.description} | ${L.usageCount} | ${L.controlType} |`,
      "|---|---|---|---|---|---|",
    );
    for (const c of g.controls) {
      out.push(
        `| ${statusCheckbox(c.status)} | ${cell(c.controlId)} | ${cell(c.title)} | ${cell(c.description ?? "")} | ${c.usageCount} | ${cell(c.type)} |`,
      );
    }
    out.push("");
  }
  return out;
}

function renderCoverage(rows: CoverageRow[], L: ReportLabels): string[] {
  const out = [`## ${L.coverage}`, `| ${L.riskLevel} | ${L.covered} | ${L.total} |`, "|---|---|---|"];
  for (const r of rows) out.push(`| ${L.riskLevelNames[r.level]} | ${r.covered} | ${r.total} |`);
  out.push("");
  return out;
}

function renderMatrix(rows: MatrixRow[], L: ReportLabels): string[] {
  const out = [`## ${L.matrix}`, `| ${L.threat} | ${L.controls} |`, "|---|---|"];
  for (const r of rows) {
    out.push(
      `| ${cell(r.threatId)} — ${cell(r.threatTitle)} | ${cell(r.controlIds.join(", ")) || "—"} |`,
    );
  }
  out.push("");
  return out;
}
