// chapter-webs.js
// Dedicated interactive Relationship Web builder for RealmForge.
// Ported and enhanced from AdventureJournal's Mermaid.js Relationship Web:
// - Multiple named relationship webs per campaign stored in Firestore (`type: "relationship-webs"`)
// - Searchable Codex node picker + 1-click Quick Create into the matching campaign chapter
// - Collapsible Faction / Location / Deity group boundaries (subgraphs) with cycle protection
// - 5 color-coded relationship styles (Ally, Enemy, Affiliated, Debt/Boon, Family/Blood) + custom labels
// - Clickable graph nodes that open RealmForge's Codex Dossier Modal directly
// - Pan, zoom (+ / 1x / - / wheel), TD/LR layout toggle, Sync with Codex, and Full-Screen view
// - Full Stone, Parchment & Simple UI theme support

import { createEntity, updateEntity } from "./firebase-manager.js";
import { appState } from "./state.js";
import { getTheme } from "./theme-manager.js";
import {
  CODEX_CATEGORIES,
  buildCodexRegistry,
  openCodexDossierModal,
  createCodexEntryInChapter
} from "./codex-linker.js";

// ============================================================================
// 1. CONSTANTS & MODULE STATE
// ============================================================================

export const WEB_CONNECTION_TYPES = [
  {
    id: "ally",
    label: "Ally (Solid)",
    shortLabel: "Ally",
    strokeDark: "#34d399",
    strokeLight: "#15803d",
    strokeWidth: "2px",
    dasharray: "",
    legendClass: "border-b-2 border-emerald-400",
    iconColor: "text-emerald-400"
  },
  {
    id: "enemy",
    label: "Enemy / Rival (Crimson)",
    shortLabel: "Enemy",
    strokeDark: "#f43f5e",
    strokeLight: "#b91c1c",
    strokeWidth: "3px",
    dasharray: "",
    legendClass: "border-b-[3px] border-rose-500",
    iconColor: "text-rose-400"
  },
  {
    id: "affiliated",
    label: "Affiliated (Dotted)",
    shortLabel: "Affiliated",
    strokeDark: "#94a3b8",
    strokeLight: "#64748b",
    strokeWidth: "2px",
    dasharray: "5 4",
    legendClass: "border-b-2 border-dashed border-slate-400",
    iconColor: "text-slate-400"
  },
  {
    id: "debt",
    label: "Debt / Boon (Gold)",
    shortLabel: "Debt / Boon",
    strokeDark: "#fbbf24",
    strokeLight: "#b45309",
    strokeWidth: "2px",
    dasharray: "6 4",
    legendClass: "border-b-2 border-dashed border-amber-400",
    iconColor: "text-amber-400"
  },
  {
    id: "blood",
    label: "Family / Blood (Thick)",
    shortLabel: "Family / Blood",
    strokeDark: "#c084fc",
    strokeLight: "#7e22ce",
    strokeWidth: "3.5px",
    dasharray: "",
    legendClass: "border-b-[3px] border-purple-400",
    iconColor: "text-purple-400"
  }
];

const GROUPABLE_CATEGORIES = new Set(["faction", "town", "kingdom", "market", "deity"]);

const QUICK_CREATE_CATEGORIES = [
  { id: "key-npc", label: "Major NPC" },
  { id: "faction", label: "Faction / Guild" },
  { id: "town", label: "Town / Location" },
  { id: "kingdom", label: "Kingdom / Region" },
  { id: "enemy", label: "Villain / Threat" },
  { id: "pc", label: "PC / Hero" },
  { id: "deity", label: "Deity / Patron" },
  { id: "item", label: "Item / Relic" }
];

let activeWebId = null;
let isToolsOpen = false;
let isFullScreen = false;
let webZoom = 1.0;
let webScrollLeft = null;
let webScrollTop = null;
let pendingWebFocus = null;
let fullScreenEscHandler = null;
let themeObserver = null;
let mermaidEnginePromise = null;
let lastMermaidThemeMode = null;

// ============================================================================
// 2. DEEP-LINK & CODEX INTEGRATION HELPERS
// ============================================================================

export function setPendingWebTarget({ webId = null, codexId = null } = {}) {
  pendingWebFocus = { webId, codexId };
  if (webId) activeWebId = webId;
}

function generateId(prefix = "web") {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeMermaidLabel(str) {
  return String(str || "")
    .replace(/[<>]/g, "")
    .replace(/["']/g, "\u2019")
    .replace(/[`#;|]/g, " ")
    .replace(/[\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function getWebsEntity(state) {
  return (state.entities || []).find((e) => e.type === "relationship-webs") || null;
}

export function getWebsData(state) {
  const existing = getWebsEntity(state);
  const raw = existing?.systemData || {};
  const webs = Array.isArray(raw.webs)
    ? raw.webs.map((w) => ({
        id: w.id || generateId("web"),
        name: w.name || "Untitled Web",
        direction: w.direction === "LR" ? "LR" : "TD",
        nodes: Array.isArray(w.nodes) ? w.nodes : [],
        connections: Array.isArray(w.connections) ? w.connections : [],
        expandedGroups: Array.isArray(w.expandedGroups) ? w.expandedGroups : []
      }))
    : [];
  return { webs };
}

/**
 * Resolves a stored web node against the live RealmForge Codex registry.
 * Matches by exact ID first, then falls back to normalized name so deleting
 * an earlier item in a chapter list never breaks an existing web node.
 */
function resolveWebNode(node, registry) {
  if (!node) return null;
  let entry = registry.find((r) => r.id === node.id);
  if (!entry && node.name) {
    const norm = String(node.name).trim().toLowerCase();
    entry = registry.find((r) => r.normName === norm);
  }
  if (entry) {
    return {
      nodeId: node.id,
      codexId: entry.id,
      name: entry.name,
      categoryId: entry.categoryId,
      subtitle: entry.subtitle || "",
      imageUrl: entry.imageUrl || "",
      parent: node.parent || null,
      entry,
      isOrphan: false
    };
  }
  return {
    nodeId: node.id,
    codexId: node.id,
    name: node.name || "Unknown Entry",
    categoryId: node.categoryId || "event",
    subtitle: "Removed from Codex",
    imageUrl: "",
    parent: node.parent || null,
    entry: null,
    isOrphan: true
  };
}

/**
 * Returns all Relationship Web appearances and direct connections for a given Codex entry.
 * Used by codex-linker.js to display "View on Web" buttons & relationship summaries inside Dossiers.
 */
export function getCodexWebAppearances(entities = [], entry) {
  if (!entry) return [];
  const doc = (entities || []).find((e) => e.type === "relationship-webs")?.systemData || {};
  const webs = Array.isArray(doc.webs) ? doc.webs : [];
  if (webs.length === 0) return [];

  const registry = buildCodexRegistry(entities);
  const norm = String(entry.name || "").trim().toLowerCase();
  const appearances = [];

  webs.forEach((web) => {
    const nodes = Array.isArray(web.nodes) ? web.nodes : [];
    const matchedNode = nodes.find(
      (n) => n.id === entry.id || (n.name && String(n.name).trim().toLowerCase() === norm)
    );
    if (!matchedNode) return;

    const resolvedMap = new Map();
    nodes.forEach((n) => {
      const r = resolveWebNode(n, registry);
      if (r) resolvedMap.set(n.id, r);
    });

    const connections = (web.connections || [])
      .filter((c) => c.source === matchedNode.id || c.target === matchedNode.id)
      .map((c) => {
        const isOutgoing = c.source === matchedNode.id;
        const otherId = isOutgoing ? c.target : c.source;
        const other = resolvedMap.get(otherId);
        const styleMeta =
          WEB_CONNECTION_TYPES.find((t) => t.id === c.type) || WEB_CONNECTION_TYPES[0];
        return {
          id: c.id,
          direction: isOutgoing ? "outgoing" : "incoming",
          otherName: other?.name || "Unknown",
          otherEntry: other?.entry || null,
          type: c.type || "ally",
          typeLabel: styleMeta.shortLabel,
          iconColor: styleMeta.iconColor,
          label: c.label || ""
        };
      });

    const parentNode = matchedNode.parent ? resolvedMap.get(matchedNode.parent) : null;

    appearances.push({
      webId: web.id,
      webName: web.name || "Untitled Web",
      nodeId: matchedNode.id,
      parentName: parentNode?.name || "",
      connections
    });
  });

  return appearances;
}

async function persistWebsData(state, nextData) {
  const existing = getWebsEntity(state);
  const totalNodes = nextData.webs.reduce((acc, w) => acc + (w.nodes?.length || 0), 0);
  const totalConns = nextData.webs.reduce((acc, w) => acc + (w.connections?.length || 0), 0);
  const summary = `${nextData.webs.length} web(s) • ${totalNodes} node(s) • ${totalConns} connection(s)`;

  if (existing && existing.id) {
    await updateEntity(existing.id, {
      title: "Relationship Webs",
      content: summary,
      systemData: nextData
    });
  } else {
    await createEntity({
      type: "relationship-webs",
      title: "Relationship Webs",
      content: summary,
      systemData: nextData
    });
  }
}

function showWebToast(message, tone = "info") {
  const existing = document.getElementById("web-toast-banner");
  if (existing) existing.remove();

  const toneClasses =
    tone === "error"
      ? "bg-rose-950/95 border-rose-500/60 text-rose-100"
      : tone === "success"
      ? "bg-emerald-950/95 border-emerald-500/60 text-emerald-100"
      : "bg-slate-900/95 border-amber-400/60 text-amber-100";

  const toast = document.createElement("div");
  toast.id = "web-toast-banner";
  toast.className = `fixed bottom-5 right-5 z-[140] px-4 py-2.5 rounded-xl border text-xs font-semibold shadow-2xl ${toneClasses}`;
  toast.textContent = message;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 3200);
}

function getCategoryMeta(catId) {
  return (
    CODEX_CATEGORIES.find((c) => c.id === catId) || {
      id: catId || "event",
      label: "Codex Entry",
      shortLabel: "Lore",
      icon: "book-open",
      badgeClass: "bg-slate-800 text-amber-200 border-slate-700"
    }
  );
}

// ============================================================================
// 3. MERMAID LAZY LOADER & GRAPH RENDERING ENGINE
// ============================================================================

async function loadMermaidEngine(themeMode) {
  if (!mermaidEnginePromise) {
    mermaidEnginePromise = import(
      "https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.esm.min.mjs"
    ).then((mod) => mod.default || mod);
  }
  const mermaid = await mermaidEnginePromise;

  const isParchment = themeMode === "parchment";
  if (lastMermaidThemeMode !== themeMode) {
    mermaid.initialize({
      startOnLoad: false,
      theme: "base",
      themeVariables: isParchment
        ? {
            primaryColor: "#fffdf8",
            primaryTextColor: "#231409",
            primaryBorderColor: "#a17545",
            lineColor: "#6b4f35",
            secondaryColor: "#f3e4c6",
            tertiaryColor: "#fdf8ec",
            edgeLabelBackground: "#fdf8ec",
            clusterBkg: "rgba(234, 213, 174, 0.42)",
            clusterBorder: "#8b5a2b",
            fontFamily: "Inter, system-ui, sans-serif",
            fontSize: "13px"
          }
        : {
            primaryColor: "#1e293b",
            primaryTextColor: "#f8fafc",
            primaryBorderColor: "#64748b",
            lineColor: "#94a3b8",
            secondaryColor: "#0f172a",
            tertiaryColor: "#1e293b",
            edgeLabelBackground: "#0f172a",
            clusterBkg: "rgba(30, 41, 59, 0.45)",
            clusterBorder: "#fbbf24",
            fontFamily: "Inter, system-ui, sans-serif",
            fontSize: "13px"
          },
      securityLevel: "loose",
      flowchart: {
        curve: "basis",
        htmlLabels: true,
        padding: 16,
        nodeSpacing: 44,
        rankSpacing: 58
      }
    });
    lastMermaidThemeMode = themeMode;
  }

  return mermaid;
}

function getMermaidClassName(rn) {
  if (!rn || rn.isOrphan) return "orphan";
  if (rn.categoryId === "key-npc") return "keyNpc";
  if (rn.categoryId === "minor-npc") return "minorNpc";
  const allowed = new Set([
    "pc",
    "faction",
    "town",
    "kingdom",
    "market",
    "enemy",
    "deity",
    "item",
    "event"
  ]);
  return allowed.has(rn.categoryId) ? rn.categoryId : "event";
}

function getMermaidClassDefs(isParchment) {
  if (isParchment) {
    return [
      "classDef pc fill:#fef3c7,stroke:#b45309,stroke-width:2px,color:#78350f,font-weight:bold;",
      "classDef keyNpc fill:#fffdf8,stroke:#8b261d,stroke-width:2px,color:#231409,font-weight:600;",
      "classDef minorNpc fill:#f8f1e1,stroke:#8a6c4e,stroke-width:1.5px,color:#3a210d;",
      "classDef faction fill:#e8f0fe,stroke:#1d4ed8,stroke-width:2px,color:#1e3a8a,font-weight:bold;",
      "classDef town fill:#dcfce7,stroke:#15803d,stroke-width:2px,color:#14532d,font-weight:600;",
      "classDef kingdom fill:#d1fae5,stroke:#047857,stroke-width:2.5px,color:#064e3b,font-weight:bold;",
      "classDef market fill:#fef9c3,stroke:#a16207,stroke-width:1.5px,color:#713f12;",
      "classDef enemy fill:#fee2e2,stroke:#b91c1c,stroke-width:2.5px,color:#7f1d1d,font-weight:bold;",
      "classDef deity fill:#fef08a,stroke:#a16207,stroke-width:2.5px,color:#713f12,font-weight:bold;",
      "classDef item fill:#f3e8ff,stroke:#7e22ce,stroke-width:2px,color:#581c87;",
      "classDef event fill:#ffedd5,stroke:#c2410c,stroke-width:1.5px,color:#7c2d12;",
      "classDef orphan fill:#f1f5f9,stroke:#94a3b8,stroke-width:1.5px,stroke-dasharray:4 4,color:#475569;",
      "classDef groupRing fill:#f3e4c6,fill-opacity:0.45,stroke:#8b5a2b,stroke-width:2px,stroke-dasharray:6 4,color:#5c1610;"
    ].join("\n");
  }
  return [
    "classDef pc fill:#451a03,stroke:#fbbf24,stroke-width:2px,color:#fef3c7,font-weight:bold;",
    "classDef keyNpc fill:#1e293b,stroke:#f59e0b,stroke-width:2px,color:#fef3c7,font-weight:600;",
    "classDef minorNpc fill:#0f172a,stroke:#38bdf8,stroke-width:1.5px,color:#e0f2fe;",
    "classDef faction fill:#1e1b4b,stroke:#818cf8,stroke-width:2px,color:#e0e7ff,font-weight:bold;",
    "classDef town fill:#064e3b,stroke:#34d399,stroke-width:2px,color:#d1fae5,font-weight:600;",
    "classDef kingdom fill:#022c22,stroke:#10b981,stroke-width:2.5px,color:#a7f3d0,font-weight:bold;",
    "classDef market fill:#422006,stroke:#f59e0b,stroke-width:1.5px,color:#fde68a;",
    "classDef enemy fill:#4c0519,stroke:#fb7185,stroke-width:2.5px,color:#ffe4e6,font-weight:bold;",
    "classDef deity fill:#422006,stroke:#fde047,stroke-width:2.5px,color:#fef9c3,font-weight:bold;",
    "classDef item fill:#3b0764,stroke:#c084fc,stroke-width:2px,color:#f3e8ff;",
    "classDef event fill:#431407,stroke:#fb923c,stroke-width:1.5px,color:#ffedd5;",
    "classDef orphan fill:#1e293b,stroke:#64748b,stroke-width:1.5px,stroke-dasharray:4 4,color:#94a3b8;",
    "classDef groupRing fill:#0f172a,fill-opacity:0.55,stroke:#fbbf24,stroke-width:2px,stroke-dasharray:6 4,color:#fde68a;"
  ].join("\n");
}

function getNodeShapeDelimiters(categoryId) {
  switch (categoryId) {
    case "pc":
      return ['(["', '"])'];
    case "faction":
      return ['>"', '"]'];
    case "town":
    case "kingdom":
    case "market":
      return ['{{"', '"}}'];
    case "enemy":
      return ['[["', '"]]'];
    case "item":
      return ['{"', '"}'];
    case "deity":
      return ['(["', '"])'];
    default:
      return ['("', '")'];
  }
}

async function renderMermaidGraph({
  wrapperEl,
  containerEl,
  web,
  resolvedNodes,
  onToggleGroup,
  onClickNode
}) {
  if (!wrapperEl || !containerEl) return;

  containerEl.style.transform = `scale(${webZoom})`;
  containerEl.style.transformOrigin = "center center";

  if (!web || resolvedNodes.length === 0) {
    containerEl.innerHTML = `
      <div class="text-center py-14 px-6 max-w-md mx-auto space-y-2">
        <div class="w-12 h-12 rounded-2xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center mx-auto mb-2">
          <i data-lucide="network" class="w-6 h-6 text-amber-300"></i>
        </div>
        <p class="font-rpg-display text-sm font-bold text-amber-200">This Relationship Web is Quiet</p>
        <p class="text-xs text-slate-400 leading-relaxed">
          Open <strong>Web Tools</strong> above to add Heroes, NPCs, Factions, Villains, or Locations from your Codex and weave their alliances, rivalries, debts, and family ties.
        </p>
      </div>
    `;
    if (window.lucide) window.lucide.createIcons();
    return;
  }

  const themeMode = getTheme();
  const isParchment = themeMode === "parchment";

  let mermaid;
  try {
    mermaid = await loadMermaidEngine(themeMode);
  } catch (err) {
    console.error("Mermaid load error:", err);
    containerEl.innerHTML = `
      <div class="text-center py-10 px-6 text-xs text-rose-300">
        Unable to load the graph renderer right now. Please check your internet connection and refresh.
      </div>
    `;
    return;
  }

  // Assign safe Mermaid node IDs (n0, n1, ...) to prevent syntax breakage from special chars
  const nodeIdToSafe = new Map();
  const safeToResolved = new Map();
  resolvedNodes.forEach((rn, idx) => {
    const safeId = `n${idx}`;
    nodeIdToSafe.set(rn.nodeId, safeId);
    safeToResolved.set(safeId, rn);
  });

  const validNodeIds = new Set(resolvedNodes.map((rn) => rn.nodeId));
  const expandedGroups = new Set(web.expandedGroups || []);
  const renderedNodeIds = new Set();

  const direction = web.direction === "LR" ? "LR" : "TD";
  let graph = `flowchart ${direction}\n`;
  graph += getMermaidClassDefs(isParchment) + "\n";

  const renderEntityLine = (rn) => {
    if (renderedNodeIds.has(rn.nodeId)) return "";
    renderedNodeIds.add(rn.nodeId);

    const safeId = nodeIdToSafe.get(rn.nodeId);
    const safeName = sanitizeMermaidLabel(rn.name || "Unknown");
    const [shapeL, shapeR] = getNodeShapeDelimiters(rn.categoryId);
    const catMeta = getCategoryMeta(rn.categoryId);
    const shortCat = sanitizeMermaidLabel(catMeta.shortLabel);
    const isGroupable = GROUPABLE_CATEGORIES.has(rn.categoryId);
    const childCount = resolvedNodes.filter((c) => c.parent === rn.nodeId).length;
    const isExpanded = expandedGroups.has(rn.nodeId);

    // IMPORTANT: Keep Mermaid node HTML completely free of double quotes ("), colons (:), and semicolons (;)
    // For entries with Codex images, we reserve a fixed-size avatar slot and inject the <img> via DOM after Mermaid renders,
    // so image URLs (colons, query strings, etc.) can never break Mermaid's parser.
    const hasImage = Boolean(rn.imageUrl && String(rn.imageUrl).trim().length > 0);
    let innerHtml = `<div class='rf-web-node'>`;
    if (isGroupable && childCount > 0) {
      const toggleSymbol = isExpanded ? "−" : "+";
      innerHtml += `<div class='rf-web-node-row'><span>${safeName}</span><span class='web-group-toggle-btn' data-group-node='${safeId}' title='${
        isExpanded ? "Collapse Group" : "Expand Group"
      }'>${toggleSymbol}</span></div>`;
      if (!isExpanded) {
        innerHtml += `<span class='rf-web-node-cat'>${shortCat} • ${childCount} inside</span>`;
      } else {
        innerHtml += `<span class='rf-web-node-cat'>${shortCat}</span>`;
      }
    } else {
      innerHtml += `<span>${safeName}</span>`;
      innerHtml += `<span class='rf-web-node-cat'>${shortCat}</span>`;
    }
    innerHtml += `</div>`;

    const labelHtml = hasImage
      ? `<div class='rf-web-node-wrap'><span class='rf-web-node-avatar' data-avatar-node='${safeId}'></span>${innerHtml}</div>`
      : innerHtml;

    const cssClass = getMermaidClassName(rn);
    return `${safeId}${shapeL}${labelHtml}${shapeR}:::${cssClass}\n`;
  };

  const renderSubgraph = (rn) => {
    const children = resolvedNodes.filter((c) => c.parent === rn.nodeId);
    if (!expandedGroups.has(rn.nodeId) || children.length === 0) {
      return renderEntityLine(rn);
    }

    const safeId = nodeIdToSafe.get(rn.nodeId);
    const safeName = sanitizeMermaidLabel(rn.name || "Group");
    let out = `subgraph ${safeId}_sg ["${safeName}"]\n`;
    out += `direction TB\n`;
    out += renderEntityLine(rn);
    children.forEach((child) => {
      if (GROUPABLE_CATEGORIES.has(child.categoryId) && expandedGroups.has(child.nodeId)) {
        out += renderSubgraph(child);
      } else {
        out += renderEntityLine(child);
      }
    });
    out += `end\n`;
    out += `class ${safeId}_sg groupRing\n`;
    return out;
  };

  // Render top-level root nodes first
  const roots = resolvedNodes.filter((rn) => !rn.parent || !validNodeIds.has(rn.parent));
  roots.forEach((root) => {
    if (GROUPABLE_CATEGORIES.has(root.categoryId) && expandedGroups.has(root.nodeId)) {
      graph += renderSubgraph(root);
    } else {
      graph += renderEntityLine(root);
    }
  });

  // Catch-all for any unrendered visible nodes (skipping nodes inside collapsed parents)
  resolvedNodes.forEach((rn) => {
    if (renderedNodeIds.has(rn.nodeId)) return;
    let hiddenByCollapsed = false;
    let cursor = rn;
    const guard = new Set();
    while (cursor && cursor.parent && !guard.has(cursor.nodeId)) {
      guard.add(cursor.nodeId);
      if (!expandedGroups.has(cursor.parent)) {
        hiddenByCollapsed = true;
        break;
      }
      cursor = resolvedNodes.find((p) => p.nodeId === cursor.parent);
    }
    if (!hiddenByCollapsed) {
      if (GROUPABLE_CATEGORIES.has(rn.categoryId) && expandedGroups.has(rn.nodeId)) {
        graph += renderSubgraph(rn);
      } else {
        graph += renderEntityLine(rn);
      }
    }
  });

  // Render connections, re-routing edges from collapsed members up to their visible group container
  const getEffectiveNodeId = (nodeId) => {
    let cursor = resolvedNodes.find((r) => r.nodeId === nodeId);
    let highestCollapsed = nodeId;
    const guard = new Set();
    while (cursor && cursor.parent && validNodeIds.has(cursor.parent) && !guard.has(cursor.nodeId)) {
      guard.add(cursor.nodeId);
      if (!expandedGroups.has(cursor.parent)) {
        highestCollapsed = cursor.parent;
      }
      cursor = resolvedNodes.find((r) => r.nodeId === cursor.parent);
    }
    return highestCollapsed;
  };

  const linkStyleLines = [];
  let edgeIndex = 0;

  (web.connections || []).forEach((conn) => {
    if (!validNodeIds.has(conn.source) || !validNodeIds.has(conn.target)) return;
    const effSource = getEffectiveNodeId(conn.source);
    const effTarget = getEffectiveNodeId(conn.target);
    if (effSource === effTarget) return;

    const srcSafe = nodeIdToSafe.get(effSource);
    const tgtSafe = nodeIdToSafe.get(effTarget);
    if (!srcSafe || !tgtSafe) return;

    const cleanEdgeLabel = sanitizeMermaidLabel(conn.label || "").replace(/\|/g, "/");
    const connType = conn.type || "ally";
    const styleMeta =
      WEB_CONNECTION_TYPES.find((t) => t.id === connType) || WEB_CONNECTION_TYPES[0];

    const arrow =
      connType === "enemy" || connType === "blood"
        ? "==>"
        : connType === "affiliated" || connType === "debt"
        ? "-.->"
        : "-->";

    if (cleanEdgeLabel) {
      graph += `${srcSafe} ${arrow}|"${cleanEdgeLabel}"| ${tgtSafe}\n`;
    } else {
      graph += `${srcSafe} ${arrow} ${tgtSafe}\n`;
    }

    const strokeColor = isParchment ? styleMeta.strokeLight : styleMeta.strokeDark;
    const dashPart = styleMeta.dasharray ? `,stroke-dasharray:${styleMeta.dasharray}` : "";
    linkStyleLines.push(
      `linkStyle ${edgeIndex} stroke:${strokeColor},stroke-width:${styleMeta.strokeWidth}${dashPart};`
    );
    edgeIndex += 1;
  });

  if (linkStyleLines.length > 0) {
    graph += linkStyleLines.join("\n") + "\n";
  }

  try {
    const svgId = `rf-web-svg-${Date.now()}`;
    const { svg, bindFunctions } = await mermaid.render(svgId, graph);
    containerEl.innerHTML = svg;
    if (bindFunctions) bindFunctions(containerEl);

    // Hydrate fixed-size avatar placeholders with real Codex thumbnail images safely via DOM
    containerEl.querySelectorAll(".rf-web-node-avatar[data-avatar-node]").forEach((slot) => {
      const safeId = slot.getAttribute("data-avatar-node");
      const resolved = safeId ? safeToResolved.get(safeId) : null;
      if (!resolved?.imageUrl) {
        slot.remove();
        return;
      }
      const img = document.createElement("img");
      img.src = resolved.imageUrl;
      img.alt = resolved.name || "";
      img.referrerPolicy = "no-referrer";
      img.decoding = "async";
      img.className = "rf-web-node-avatar-img";
      img.onerror = () => slot.remove();
      slot.appendChild(img);
    });

    // Restore saved scroll position (or center the rendered diagram nicely on first load)
    requestAnimationFrame(() => {
      if (webScrollLeft !== null && webScrollTop !== null) {
        wrapperEl.scrollLeft = webScrollLeft;
        wrapperEl.scrollTop = webScrollTop;
      } else {
        const dx = Math.max(0, (wrapperEl.scrollWidth - wrapperEl.clientWidth) / 2);
        const dy = Math.max(0, (wrapperEl.scrollHeight - wrapperEl.clientHeight) / 2);
        wrapperEl.scrollLeft = dx;
        wrapperEl.scrollTop = dy;
      }
    });

    // Wire clickable nodes (open Codex Dossier or expand/collapse group)
    containerEl.querySelectorAll("g.node").forEach((nodeEl) => {
      const domId = nodeEl.id || "";
      // Mermaid formats node IDs like "flowchart-n0-12"
      const match = domId.match(/(?:^|-)((?:n)\d+)(?:-|$)/);
      const safeId = match ? match[1] : null;
      const resolved = safeId ? safeToResolved.get(safeId) : null;
      if (!resolved) return;

      nodeEl.style.cursor = "pointer";
      nodeEl.style.pointerEvents = "all";

      // Highlight focused node if jumped here from Codex Dossier
      if (
        pendingWebFocus?.codexId &&
        (resolved.codexId === pendingWebFocus.codexId ||
          resolved.nodeId === pendingWebFocus.codexId)
      ) {
        nodeEl.classList.add("rf-web-node-focused");
        setTimeout(() => {
          nodeEl.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
        }, 60);
      }

      nodeEl.addEventListener("click", (e) => {
        e.stopPropagation();
        e.preventDefault();
        if (e.target.closest(".web-group-toggle-btn")) {
          onToggleGroup(resolved.nodeId);
        } else {
          onClickNode(resolved);
        }
      });
    });

    // Clear one-shot focus highlight after rendering
    if (pendingWebFocus) {
      pendingWebFocus = null;
    }
  } catch (err) {
    console.warn("Mermaid Relationship Web render error:", err, "\nGraph:\n", graph);
    containerEl.innerHTML = `
      <div class="text-center py-10 px-6 space-y-2">
        <p class="text-xs font-semibold text-rose-300">Could not render this graph layout.</p>
        <p class="text-[11px] text-slate-400">Try clicking <strong>Sync Codex</strong> or removing any special characters from labels.</p>
      </div>
    `;
  }
}

// ============================================================================
// 4. MODAL HELPERS (NEW WEB, RENAME, EDIT CONNECTION, MOVE TO GROUP, DELETE)
// ============================================================================

function openWebModalOverlay(innerHtml) {
  document.getElementById("rf-web-modal-overlay")?.remove();
  const overlay = document.createElement("div");
  overlay.id = "rf-web-modal-overlay";
  overlay.className =
    "fixed inset-0 z-[120] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4";
  overlay.innerHTML = innerHtml;
  document.body.appendChild(overlay);
  if (window.lucide) window.lucide.createIcons();

  const close = () => overlay.remove();
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) close();
  });
  overlay.querySelectorAll("[data-close-web-modal]").forEach((btn) => {
    btn.addEventListener("click", close);
  });
  return { overlay, close };
}

// ============================================================================
// 5. MAIN CHAPTER WORKBOOK RENDERER
// ============================================================================

export function renderRelationshipWebChapter(paneContainer, state) {
  if (!paneContainer) return;

  // Clean up previous fullscreen Escape listener & theme observer before re-rendering
  if (fullScreenEscHandler) {
    document.removeEventListener("keydown", fullScreenEscHandler);
    fullScreenEscHandler = null;
  }
  if (themeObserver) {
    themeObserver.disconnect();
    themeObserver = null;
  }

  const websData = getWebsData(state);
  const registry = buildCodexRegistry(state.entities || []);

  // Resolve pending deep-link target from Codex Dossier
  if (pendingWebFocus?.webId) {
    if (websData.webs.some((w) => w.id === pendingWebFocus.webId)) {
      activeWebId = pendingWebFocus.webId;
    }
  } else if (pendingWebFocus?.codexId && websData.webs.length > 0) {
    const matchWeb = websData.webs.find((w) =>
      (w.nodes || []).some((n) => n.id === pendingWebFocus.codexId)
    );
    if (matchWeb) activeWebId = matchWeb.id;
  }

  let activeWeb = websData.webs.find((w) => w.id === activeWebId) || websData.webs[0] || null;
  activeWebId = activeWeb ? activeWeb.id : null;

  // Auto-open Web Tools when an active web has 0 nodes so GMs see controls immediately
  if (activeWeb && activeWeb.nodes.length === 0) {
    isToolsOpen = true;
  }

  const resolvedNodes = activeWeb
    ? activeWeb.nodes
        .map((n) => resolveWebNode(n, registry))
        .filter(Boolean)
        .sort((a, b) => a.name.localeCompare(b.name))
    : [];

  const rerenderSelf = () => {
    renderRelationshipWebChapter(paneContainer, appState);
    if (window.lucide) window.lucide.createIcons();
  };

  const saveWebsAndRefresh = async (mutator, toastMsg = "") => {
    const nextData = JSON.parse(JSON.stringify(getWebsData(appState)));
    const ok = mutator(nextData);
    if (ok === false) return;
    await persistWebsData(appState, nextData);
    if (toastMsg) showWebToast(toastMsg, "success");
    rerenderSelf();
  };

  const openCreateWebModal = () => {
    const { overlay, close } = openWebModalOverlay(`
      <div class="rpg-panel-ornate rounded-2xl max-w-md w-full p-5 space-y-4">
        <div class="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-800">
          <h3 class="font-rpg-display text-base font-bold text-amber-200 inline-flex items-center gap-2">
            <i data-lucide="network" class="w-4 h-4 text-amber-300"></i>
            New Relationship Web
          </h3>
          <button type="button" data-close-web-modal class="text-slate-400 hover:text-white p-1">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>
        <div class="space-y-3">
          <div>
            <label class="block text-xs font-semibold text-slate-300 mb-1">Web Name</label>
            <input type="text" id="rf-new-web-name" placeholder="e.g. Royal Court Intrigue, Faction Rivalries..."
              class="w-full px-3 py-2 rounded-lg text-sm focus:outline-none" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-300 mb-1">Initial Layout Direction</label>
            <select id="rf-new-web-dir" class="w-full px-3 py-2 rounded-lg text-xs focus:outline-none">
              <option value="TD">Top → Down (Hierarchy / Tree)</option>
              <option value="LR">Left → Right (Timeline / Flow)</option>
            </select>
          </div>
        </div>
        <div class="flex justify-end gap-2 pt-2 border-t border-slate-800">
          <button type="button" data-close-web-modal class="rpg-btn-secondary px-3.5 py-1.5 rounded-lg text-xs">Cancel</button>
          <button type="button" id="rf-confirm-new-web" class="rpg-btn-primary px-4 py-1.5 rounded-lg text-xs font-semibold">Create Web</button>
        </div>
      </div>
    `);

    const nameInput = overlay.querySelector("#rf-new-web-name");
    nameInput?.focus();

    const submit = async () => {
      const name = nameInput?.value.trim() || "";
      const direction = overlay.querySelector("#rf-new-web-dir")?.value === "LR" ? "LR" : "TD";
      if (!name) {
        showWebToast("Please enter a name for the Relationship Web.", "error");
        nameInput?.focus();
        return;
      }
      const newId = generateId("web");
      close();
      activeWebId = newId;
      isToolsOpen = true;
      webZoom = 1.0;
      webScrollLeft = null;
      webScrollTop = null;
      await saveWebsAndRefresh((d) => {
        d.webs.push({
          id: newId,
          name,
          direction,
          nodes: [],
          connections: [],
          expandedGroups: []
        });
      }, `Created "${name}".`);
    };

    overlay.querySelector("#rf-confirm-new-web")?.addEventListener("click", submit);
    nameInput?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") submit();
    });
  };

  // --- EMPTY STATE (NO WEBS YET) ---
  if (!activeWeb) {
    paneContainer.innerHTML = `
      <div id="web-root-wrapper" class="flex flex-col flex-1 space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800">
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center shrink-0">
              <i data-lucide="network" class="w-5 h-5 text-amber-300"></i>
            </div>
            <div>
              <h1 class="font-rpg-display text-xl font-bold text-amber-100">Relationship Web</h1>
              <p class="text-xs text-slate-400">
                Map alliances, rivalries, faction hierarchies, debts, and family ties across your Campaign Codex.
              </p>
            </div>
          </div>
        </div>

        <div class="flex-1 flex flex-col items-center justify-center text-center py-12 px-5 rounded-2xl bg-slate-950/60 border border-slate-800/80 space-y-4">
          <div class="w-16 h-16 rounded-2xl bg-indigo-600/20 border border-amber-500/35 flex items-center justify-center">
            <i data-lucide="network" class="w-8 h-8 text-amber-300"></i>
          </div>
          <div class="max-w-md space-y-1.5">
            <h2 class="font-rpg-display text-lg font-bold text-amber-100">No Relationship Webs Forged Yet</h2>
            <p class="text-xs sm:text-sm text-slate-400 leading-relaxed">
              Create one or more interactive webs (such as <em>Royal Court Intrigue</em>, <em>Faction Rivalries</em>, or <em>Party Connections</em>) and link them directly to your Heroes, NPCs, Factions, Villains, and Locations.
            </p>
          </div>
          <div class="flex items-center justify-center gap-2.5 flex-wrap pt-2">
            <button type="button" id="web-create-first-btn"
              class="rpg-btn-primary px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2">
              <i data-lucide="plus" class="w-4 h-4"></i>
              <span>Create First Relationship Web</span>
            </button>
          </div>
        </div>
      </div>
    `;

    paneContainer.querySelector("#web-create-first-btn")?.addEventListener("click", () => {
      openCreateWebModal();
    });
    if (window.lucide) window.lucide.createIcons();
    return;
  }

  // --- BUILD NODE & CONNECTION OPTIONS / LISTS ---
  const nodeSelectOptionsHtml = [
    `<option value="">-- Select Entity --</option>`,
    ...resolvedNodes.map(
      (n) =>
        `<option value="${escapeHtml(n.nodeId)}">${escapeHtml(n.name)} (${escapeHtml(
          getCategoryMeta(n.categoryId).shortLabel
        )})</option>`
    )
  ].join("");

  const manageNodesHtml =
    resolvedNodes.length === 0
      ? `<li class="text-xs text-slate-400 italic py-4 text-center">No entities added yet. Search your Codex above to add nodes.</li>`
      : resolvedNodes
          .map((n) => {
            const catMeta = getCategoryMeta(n.categoryId);
            const parentObj = n.parent
              ? resolvedNodes.find((p) => p.nodeId === n.parent)
              : null;
            const isGroupable = GROUPABLE_CATEGORIES.has(n.categoryId);
            const childCount = resolvedNodes.filter((c) => c.parent === n.nodeId).length;
            const isExpanded = (activeWeb.expandedGroups || []).includes(n.nodeId);

            return `
              <li class="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-slate-950/75 border border-slate-800 hover:border-amber-500/40 transition text-xs">
                <div class="flex items-center gap-2 min-w-0 flex-wrap">
                  ${
                    n.imageUrl
                      ? `<img src="${escapeHtml(n.imageUrl)}" alt="${escapeHtml(n.name)}" loading="lazy" referrerpolicy="no-referrer"
                          class="w-6 h-6 rounded-full object-cover object-top border border-amber-400/50 bg-slate-900 shrink-0"
                          onerror="this.style.display='none'" />`
                      : ""
                  }
                  <button type="button" data-web-open-dossier="${escapeHtml(n.nodeId)}"
                    class="font-semibold text-amber-100 hover:underline truncate max-w-[150px] text-left"
                    title="Open Codex Dossier">
                    ${escapeHtml(n.name)}
                  </button>
                  <span class="px-1.5 py-0.5 rounded-full text-[10px] font-semibold border ${catMeta.badgeClass} shrink-0">
                    ${escapeHtml(catMeta.shortLabel)}
                  </span>
                  ${
                    parentObj
                      ? `<span class="px-1.5 py-0.5 rounded text-[10px] bg-indigo-950/80 border border-indigo-500/35 text-indigo-200 truncate max-w-[120px]" title="Inside group: ${escapeHtml(
                          parentObj.name
                        )}">↳ ${escapeHtml(parentObj.name)}</span>`
                      : ""
                  }
                  ${
                    n.isOrphan
                      ? `<span class="px-1.5 py-0.5 rounded text-[10px] bg-rose-950/80 border border-rose-500/40 text-rose-200">Orphan</span>`
                      : ""
                  }
                </div>
                <div class="flex items-center gap-1 shrink-0">
                  ${
                    isGroupable && childCount > 0
                      ? `<button type="button" data-web-toggle-group="${escapeHtml(n.nodeId)}"
                          class="p-1.5 rounded-md bg-slate-900 border border-slate-700 hover:border-amber-400 text-amber-300 transition"
                          title="${isExpanded ? "Collapse Group" : "Expand Group"} (${childCount} inside)">
                          <i data-lucide="${isExpanded ? "minimize-2" : "maximize-2"}" class="w-3.5 h-3.5"></i>
                        </button>`
                      : ""
                  }
                  <button type="button" data-web-move-node="${escapeHtml(n.nodeId)}"
                    class="p-1.5 rounded-md bg-slate-900 border border-slate-700 hover:border-amber-400 text-slate-300 hover:text-amber-200 transition"
                    title="Move inside a Faction, Location, or Deity group">
                    <i data-lucide="folder-tree" class="w-3.5 h-3.5"></i>
                  </button>
                  <button type="button" data-web-remove-node="${escapeHtml(n.nodeId)}"
                    class="p-1.5 rounded-md bg-slate-900 border border-slate-700 hover:border-rose-500 text-slate-400 hover:text-rose-300 transition"
                    title="Remove from this Web (keeps Codex entry)">
                    <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                  </button>
                </div>
              </li>
            `;
          })
          .join("");

  const manageConnsHtml =
    (activeWeb.connections || []).length === 0
      ? `<li class="text-xs text-slate-400 italic py-4 text-center">No connections forged yet. Link two nodes above to build your web.</li>`
      : activeWeb.connections
          .map((c) => {
            const src = resolvedNodes.find((n) => n.nodeId === c.source);
            const tgt = resolvedNodes.find((n) => n.nodeId === c.target);
            const styleMeta =
              WEB_CONNECTION_TYPES.find((t) => t.id === c.type) || WEB_CONNECTION_TYPES[0];
            return `
              <li class="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-slate-950/75 border border-slate-800 hover:border-amber-500/40 transition text-xs">
                <div class="flex items-center gap-1.5 min-w-0 flex-wrap">
                  <span class="font-semibold text-amber-100 truncate max-w-[105px]" title="${escapeHtml(
                    src?.name || "Unknown"
                  )}">${escapeHtml(src?.name || "Unknown")}</span>
                  <span class="inline-flex items-center gap-1 text-[10px] font-bold ${styleMeta.iconColor} shrink-0">
                    → ${escapeHtml(styleMeta.shortLabel)} →
                  </span>
                  <span class="font-semibold text-amber-100 truncate max-w-[105px]" title="${escapeHtml(
                    tgt?.name || "Unknown"
                  )}">${escapeHtml(tgt?.name || "Unknown")}</span>
                  ${
                    c.label
                      ? `<span class="italic text-slate-400 text-[11px] truncate max-w-[130px]" title="${escapeHtml(
                          c.label
                        )}">“${escapeHtml(c.label)}”</span>`
                      : ""
                  }
                </div>
                <div class="flex items-center gap-1 shrink-0">
                  <button type="button" data-web-edit-conn="${escapeHtml(c.id)}"
                    class="p-1.5 rounded-md bg-slate-900 border border-slate-700 hover:border-amber-400 text-slate-300 hover:text-amber-200 transition"
                    title="Edit Connection">
                    <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                  </button>
                  <button type="button" data-web-delete-conn="${escapeHtml(c.id)}"
                    class="p-1.5 rounded-md bg-slate-900 border border-slate-700 hover:border-rose-500 text-slate-400 hover:text-rose-300 transition"
                    title="Delete Connection">
                    <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                  </button>
                </div>
              </li>
            `;
          })
          .join("");

  const wrapperClass = isFullScreen
    ? "fixed inset-0 z-[70] bg-slate-950 flex flex-col pt-16 sm:pt-20 p-2.5 sm:p-4 h-[100dvh] w-screen"
    : "flex flex-col flex-1 space-y-3";

  const stageStyle = isFullScreen
    ? "flex: 1 1 0%; min-height: 0;"
    : "height: clamp(420px, 60dvh, 660px); min-height: 380px;";

  paneContainer.innerHTML = `
    <div id="web-root-wrapper" class="${wrapperClass}">
      <!-- Header & Web Switcher Toolbar -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-slate-800 shrink-0">
        <div class="flex items-center gap-2.5 min-w-0">
          <div class="w-9 h-9 rounded-xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center shrink-0">
            <i data-lucide="network" class="w-5 h-5 text-amber-300"></i>
          </div>
          <div class="min-w-0">
            <h1 class="font-rpg-display text-lg font-bold text-amber-100 truncate">Relationship Web</h1>
            <p class="text-[11px] text-slate-400 truncate">
              Click any node to open its Codex Dossier • Drag canvas to pan • Group members inside Factions or Locations
            </p>
          </div>
        </div>

        <div class="flex items-center gap-1.5 sm:gap-2 flex-wrap shrink-0">
          <div id="web-switcher-group" class="inline-flex items-center gap-1.5">
            <select id="web-selector"
              class="max-w-[175px] sm:max-w-[230px] px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs font-semibold text-amber-200 focus:outline-none focus:border-amber-400">
              ${websData.webs
                .map(
                  (w) =>
                    `<option value="${escapeHtml(w.id)}" ${
                      w.id === activeWeb.id ? "selected" : ""
                    }>${escapeHtml(w.name)} (${w.nodes.length})</option>`
                )
                .join("")}
            </select>
            <button type="button" id="web-new-btn" class="rpg-btn-secondary text-xs px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1" title="Create New Relationship Web">
              <i data-lucide="plus" class="w-3.5 h-3.5"></i>
              <span class="hidden sm:inline">New Web</span>
            </button>
            <button type="button" id="web-rename-btn" class="rpg-btn-secondary text-xs p-1.5 rounded-lg" title="Rename Active Web">
              <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
            </button>
            <button type="button" id="web-delete-btn" class="rpg-btn-secondary text-xs p-1.5 rounded-lg text-rose-300" title="Delete Active Web">
              <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
            </button>
          </div>

          <button type="button" id="web-direction-btn"
            class="rpg-btn-secondary text-xs px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1"
            title="Switch layout between Top-Down and Left-Right">
            <i data-lucide="${activeWeb.direction === "LR" ? "arrow-right-from-line" : "arrow-down-from-line"}" class="w-3.5 h-3.5"></i>
            <span class="hidden md:inline">${activeWeb.direction === "LR" ? "Left → Right" : "Top → Down"}</span>
          </button>

          <button type="button" id="web-sync-btn"
            class="rpg-btn-secondary text-xs p-1.5 rounded-lg"
            title="Sync Web with Codex (updates renamed IDs & removes deleted orphans)">
            <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
          </button>

          <button type="button" id="web-toggle-tools-btn"
            class="${isToolsOpen ? "rpg-btn-primary" : "rpg-btn-secondary"} text-xs px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 font-semibold">
            <i data-lucide="sliders-horizontal" class="w-3.5 h-3.5"></i>
            <span>Web Tools</span>
          </button>

          <button type="button" id="web-fullscreen-btn"
            class="rpg-btn-secondary text-xs p-1.5 rounded-lg"
            title="${isFullScreen ? "Exit Full-Screen (Esc)" : "Full-Screen Web View"}">
            <i data-lucide="${isFullScreen ? "minimize" : "maximize"}" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      </div>

      <!-- Collapsible Web Tools Drawer -->
      <div id="web-tools-drawer"
        class="${isToolsOpen ? "" : "hidden"} rounded-xl bg-slate-950/75 border border-slate-800 p-3.5 sm:p-4 space-y-4 shrink-0 max-h-[56vh] overflow-y-auto">
        <!-- Row 1: Add Node & Create Connection -->
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          <!-- Add / Search Node -->
          <div class="p-3 rounded-xl bg-slate-900/75 border border-slate-800 space-y-2 relative">
            <div class="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-800">
              <h3 class="text-[11px] font-bold uppercase tracking-wider text-amber-300 inline-flex items-center gap-1.5">
                <i data-lucide="user-plus" class="w-3.5 h-3.5"></i>
                Add Entity from Codex
              </h3>
              <span class="text-[10px] text-slate-400">${registry.length} in Codex</span>
            </div>
            <div class="relative">
              <div class="flex items-center gap-2">
                <input type="text" id="web-node-search"
                  placeholder="Search Heroes, NPCs, Factions, Towns, Villains..."
                  autocomplete="off"
                  class="flex-1 px-3 py-1.5 rounded-lg text-xs focus:outline-none" />
                <input type="hidden" id="web-node-selected-id" value="" />
                <button type="button" id="web-add-node-btn"
                  class="rpg-btn-primary text-xs px-3 py-1.5 rounded-lg font-semibold shrink-0">
                  + Add
                </button>
              </div>
              <div id="web-node-search-results"
                class="hidden absolute left-0 right-0 top-full mt-1 z-50 rounded-xl bg-slate-950 border border-amber-500/45 shadow-2xl max-h-56 overflow-y-auto divide-y divide-slate-800/80">
              </div>
            </div>
            <p class="text-[11px] text-slate-400">
              Tip: Type a brand-new name to create a Codex entry and drop it onto this web in one click.
            </p>
          </div>

          <!-- Create Connection -->
          <div class="p-3 rounded-xl bg-slate-900/75 border border-slate-800 space-y-2">
            <div class="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-800">
              <h3 class="text-[11px] font-bold uppercase tracking-wider text-amber-300 inline-flex items-center gap-1.5">
                <i data-lucide="link-2" class="w-3.5 h-3.5"></i>
                Forge Connection
              </h3>
              <span class="text-[10px] text-slate-400">${activeWeb.connections.length} link(s)</span>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-2">
              <select id="web-conn-source" class="w-full px-2.5 py-1.5 rounded-lg text-xs focus:outline-none">
                ${nodeSelectOptionsHtml}
              </select>
              <i data-lucide="arrow-right" class="w-4 h-4 text-slate-400 hidden sm:block mx-auto"></i>
              <select id="web-conn-target" class="w-full px-2.5 py-1.5 rounded-lg text-xs focus:outline-none">
                ${nodeSelectOptionsHtml}
              </select>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select id="web-conn-style" class="w-full px-2.5 py-1.5 rounded-lg text-xs focus:outline-none">
                ${WEB_CONNECTION_TYPES.map(
                  (t) => `<option value="${t.id}">${escapeHtml(t.label)}</option>`
                ).join("")}
              </select>
              <input type="text" id="web-conn-label" placeholder="Label (e.g. secret spy)"
                class="w-full px-2.5 py-1.5 rounded-lg text-xs focus:outline-none" />
              <button type="button" id="web-add-conn-btn"
                class="rpg-btn-primary text-xs px-3 py-1.5 rounded-lg font-semibold">
                Connect
              </button>
            </div>
          </div>
        </div>

        <!-- Row 2: Manage Nodes & Manage Connections -->
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-3.5 pt-2 border-t border-slate-800/80">
          <!-- Node Manager -->
          <div class="p-3 rounded-xl bg-slate-900/60 border border-slate-800 flex flex-col max-h-60">
            <div class="flex items-center justify-between gap-2 pb-1.5 mb-2 border-b border-slate-800 shrink-0">
              <h4 class="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                Entities on Web (${resolvedNodes.length})
              </h4>
              <span class="text-[10px] text-amber-300/90">Factions, Locations &amp; Deities act as Groups</span>
            </div>
            <ul class="space-y-1.5 overflow-y-auto flex-1 pr-0.5">
              ${manageNodesHtml}
            </ul>
          </div>

          <!-- Connection Manager -->
          <div class="p-3 rounded-xl bg-slate-900/60 border border-slate-800 flex flex-col max-h-60">
            <div class="flex items-center justify-between gap-2 pb-1.5 mb-2 border-b border-slate-800 shrink-0">
              <h4 class="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                Active Connections (${activeWeb.connections.length})
              </h4>
            </div>
            <ul class="space-y-1.5 overflow-y-auto flex-1 pr-0.5">
              ${manageConnsHtml}
            </ul>
          </div>
        </div>
      </div>

      <!-- Interactive Mermaid Graph Canvas -->
      <div id="web-stage-canvas"
        class="relative w-full rounded-xl overflow-hidden border border-slate-800 shadow-inner flex flex-col"
        style="${stageStyle}">
        <div id="web-mermaid-wrapper"
          class="w-full h-full overflow-auto cursor-grab active:cursor-grabbing flex items-center justify-center">
          <div id="web-mermaid-container" class="w-max h-max p-10 min-w-full min-h-full flex items-center justify-center transition-transform duration-150">
            <div class="text-xs text-slate-400 italic">Weaving relationship web...</div>
          </div>
        </div>

        <!-- Floating Legend & Zoom Controls -->
        <div class="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2 pointer-events-none">
          <div id="web-legend-card"
            class="pointer-events-auto px-3 py-1.5 rounded-xl bg-slate-950/90 border border-slate-700/80 shadow-xl backdrop-blur-sm text-[10px] font-semibold uppercase tracking-wider text-slate-200 flex flex-wrap items-center gap-x-3 gap-y-1 max-w-[calc(100%-3.5rem)]">
            ${WEB_CONNECTION_TYPES.map(
              (t) => `
                <div class="flex items-center gap-1.5 shrink-0">
                  <span class="inline-block w-4 ${t.legendClass}"></span>
                  <span>${escapeHtml(t.shortLabel)}</span>
                </div>
              `
            ).join("")}
          </div>

          <div id="web-zoom-controls" class="pointer-events-auto flex flex-col gap-1.5">
            <button type="button" id="web-zoom-in-btn"
              class="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-slate-950/90 border border-slate-700 hover:border-amber-400 text-slate-200 hover:text-amber-300 shadow-lg flex items-center justify-center transition"
              title="Zoom In">
              <i data-lucide="plus" class="w-4 h-4"></i>
            </button>
            <button type="button" id="web-zoom-reset-btn"
              class="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-slate-950/90 border border-slate-700 hover:border-amber-400 text-slate-200 hover:text-amber-300 shadow-lg flex items-center justify-center text-[11px] font-bold transition"
              title="Reset Zoom to 100%">
              ${Math.round(webZoom * 100)}%
            </button>
            <button type="button" id="web-zoom-out-btn"
              class="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-slate-950/90 border border-slate-700 hover:border-amber-400 text-slate-200 hover:text-amber-300 shadow-lg flex items-center justify-center transition"
              title="Zoom Out">
              <i data-lucide="minus" class="w-4 h-4"></i>
            </button>
          </div>
        </div>
      </div>
    </div>
  `;

  if (window.lucide) window.lucide.createIcons();

  // --- MODAL HELPERS FOR ACTIVE WEB ---
  const openRenameWebModal = () => {
    const { overlay, close } = openWebModalOverlay(`
      <div class="rpg-panel-ornate rounded-2xl max-w-sm w-full p-5 space-y-4">
        <div class="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-800">
          <h3 class="font-rpg-display text-base font-bold text-amber-200">Rename Relationship Web</h3>
          <button type="button" data-close-web-modal class="text-slate-400 hover:text-white p-1">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-300 mb-1">Web Name</label>
          <input type="text" id="rf-rename-web-input" value="${escapeHtml(activeWeb.name)}"
            class="w-full px-3 py-2 rounded-lg text-sm focus:outline-none" />
        </div>
        <div class="flex justify-end gap-2 pt-2 border-t border-slate-800">
          <button type="button" data-close-web-modal class="rpg-btn-secondary px-3.5 py-1.5 rounded-lg text-xs">Cancel</button>
          <button type="button" id="rf-confirm-rename-web" class="rpg-btn-primary px-4 py-1.5 rounded-lg text-xs font-semibold">Save Name</button>
        </div>
      </div>
    `);
    const input = overlay.querySelector("#rf-rename-web-input");
    input?.focus();
    input?.select();

    const submit = async () => {
      const nextName = input?.value.trim() || "";
      if (!nextName) return;
      close();
      await saveWebsAndRefresh((d) => {
        const w = d.webs.find((x) => x.id === activeWeb.id);
        if (w) w.name = nextName;
      }, `Renamed web to "${nextName}".`);
    };

    overlay.querySelector("#rf-confirm-rename-web")?.addEventListener("click", submit);
    input?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") submit();
    });
  };

  const openDeleteWebModal = () => {
    const { overlay, close } = openWebModalOverlay(`
      <div class="rpg-panel-ornate rounded-2xl max-w-sm w-full p-5 space-y-4">
        <h3 class="font-rpg-display text-base font-bold text-rose-300">Delete Relationship Web?</h3>
        <p class="text-xs text-slate-300 leading-relaxed">
          Permanently remove <strong>${escapeHtml(activeWeb.name)}</strong>? Your Codex entries (NPCs, Factions, Locations) will remain completely safe.
        </p>
        <div class="flex justify-end gap-2 pt-2 border-t border-slate-800">
          <button type="button" data-close-web-modal class="rpg-btn-secondary px-3.5 py-1.5 rounded-lg text-xs">Cancel</button>
          <button type="button" id="rf-confirm-delete-web" class="px-4 py-1.5 rounded-lg text-xs font-semibold bg-rose-700 hover:bg-rose-600 text-white">Delete Web</button>
        </div>
      </div>
    `);
    overlay.querySelector("#rf-confirm-delete-web")?.addEventListener("click", async () => {
      close();
      webZoom = 1.0;
      webScrollLeft = null;
      webScrollTop = null;
      await saveWebsAndRefresh((d) => {
        d.webs = d.webs.filter((x) => x.id !== activeWeb.id);
        activeWebId = d.webs[0]?.id || null;
      }, "Relationship Web deleted.");
    });
  };

  const openMoveToGroupModal = (targetNodeId) => {
    const target = resolvedNodes.find((n) => n.nodeId === targetNodeId);
    if (!target) return;

    const validParents = resolvedNodes.filter(
      (n) => n.nodeId !== targetNodeId && GROUPABLE_CATEGORIES.has(n.categoryId)
    );

    const { overlay, close } = openWebModalOverlay(`
      <div class="rpg-panel-ornate rounded-2xl max-w-sm w-full p-5 space-y-4">
        <div class="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-800">
          <h3 class="font-rpg-display text-base font-bold text-amber-200 inline-flex items-center gap-1.5">
            <i data-lucide="folder-tree" class="w-4 h-4 text-amber-300"></i>
            Move to Group
          </h3>
          <button type="button" data-close-web-modal class="text-slate-400 hover:text-white p-1">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>
        <p class="text-xs text-slate-300 leading-relaxed">
          Place <strong>${escapeHtml(target.name)}</strong> inside a Faction, Location, or Deity group boundary on this web.
        </p>
        <select id="rf-move-group-select" class="w-full px-3 py-2 rounded-lg text-xs focus:outline-none">
          <option value="">-- Top Level (No Parent Group) --</option>
          ${validParents
            .map(
              (p) =>
                `<option value="${escapeHtml(p.nodeId)}" ${
                  target.parent === p.nodeId ? "selected" : ""
                }>${escapeHtml(p.name)} (${escapeHtml(
                  getCategoryMeta(p.categoryId).shortLabel
                )})</option>`
            )
            .join("")}
        </select>
        ${
          validParents.length === 0
            ? `<p class="text-[11px] text-amber-300/90">Add a Faction, Town, Kingdom, or Deity to this web first so it can act as a group container.</p>`
            : ""
        }
        <div class="flex justify-end gap-2 pt-2 border-t border-slate-800">
          <button type="button" data-close-web-modal class="rpg-btn-secondary px-3.5 py-1.5 rounded-lg text-xs">Cancel</button>
          <button type="button" id="rf-confirm-move-group" class="rpg-btn-primary px-4 py-1.5 rounded-lg text-xs font-semibold">Move</button>
        </div>
      </div>
    `);

    overlay.querySelector("#rf-confirm-move-group")?.addEventListener("click", async () => {
      const nextParent = overlay.querySelector("#rf-move-group-select")?.value || null;

      // Cycle detection: ensure nextParent is not a descendant of targetNodeId
      if (nextParent) {
        let cursor = nextParent;
        const visited = new Set();
        while (cursor && !visited.has(cursor)) {
          if (cursor === targetNodeId) {
            showWebToast("Cannot place a group inside itself or one of its own members.", "error");
            return;
          }
          visited.add(cursor);
          const pNode = activeWeb.nodes.find((n) => n.id === cursor);
          cursor = pNode?.parent || null;
        }
      }

      close();
      await saveWebsAndRefresh((d) => {
        const w = d.webs.find((x) => x.id === activeWeb.id);
        if (!w) return false;
        const n = w.nodes.find((x) => x.id === targetNodeId);
        if (n) n.parent = nextParent;
        // Auto-expand the chosen parent group so the user immediately sees the member inside it
        if (nextParent) {
          if (!Array.isArray(w.expandedGroups)) w.expandedGroups = [];
          if (!w.expandedGroups.includes(nextParent)) w.expandedGroups.push(nextParent);
        }
      }, nextParent ? "Moved entity into group." : "Moved entity to top level.");
    });
  };

  const openEditConnectionModal = (connId) => {
    const conn = (activeWeb.connections || []).find((c) => c.id === connId);
    if (!conn) return;
    const src = resolvedNodes.find((n) => n.nodeId === conn.source)?.name || "Unknown";
    const tgt = resolvedNodes.find((n) => n.nodeId === conn.target)?.name || "Unknown";

    const { overlay, close } = openWebModalOverlay(`
      <div class="rpg-panel-ornate rounded-2xl max-w-sm w-full p-5 space-y-4">
        <div class="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-800">
          <h3 class="font-rpg-display text-base font-bold text-amber-200">Edit Connection</h3>
          <button type="button" data-close-web-modal class="text-slate-400 hover:text-white p-1">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>
        <p class="text-xs text-slate-300">
          <strong>${escapeHtml(src)}</strong> → <strong>${escapeHtml(tgt)}</strong>
        </p>
        <div class="space-y-3">
          <div>
            <label class="block text-xs font-semibold text-slate-300 mb-1">Relationship Style</label>
            <select id="rf-edit-conn-style" class="w-full px-3 py-2 rounded-lg text-xs focus:outline-none">
              ${WEB_CONNECTION_TYPES.map(
                (t) =>
                  `<option value="${t.id}" ${t.id === (conn.type || "ally") ? "selected" : ""}>${escapeHtml(
                    t.label
                  )}</option>`
              ).join("")}
            </select>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-300 mb-1">Label (Optional)</label>
            <input type="text" id="rf-edit-conn-label" value="${escapeHtml(conn.label || "")}"
              placeholder="e.g. secret informant, blood oath..."
              class="w-full px-3 py-2 rounded-lg text-xs focus:outline-none" />
          </div>
        </div>
        <div class="flex justify-end gap-2 pt-2 border-t border-slate-800">
          <button type="button" data-close-web-modal class="rpg-btn-secondary px-3.5 py-1.5 rounded-lg text-xs">Cancel</button>
          <button type="button" id="rf-confirm-edit-conn" class="rpg-btn-primary px-4 py-1.5 rounded-lg text-xs font-semibold">Save</button>
        </div>
      </div>
    `);

    const labelInput = overlay.querySelector("#rf-edit-conn-label");
    labelInput?.focus();

    const submit = async () => {
      const nextStyle = overlay.querySelector("#rf-edit-conn-style")?.value || "ally";
      const nextLabel = labelInput?.value.trim() || "";
      close();
      await saveWebsAndRefresh((d) => {
        const w = d.webs.find((x) => x.id === activeWeb.id);
        const c = w?.connections?.find((x) => x.id === connId);
        if (c) {
          c.type = nextStyle;
          c.label = nextLabel;
        }
      }, "Connection updated.");
    };

    overlay.querySelector("#rf-confirm-edit-conn")?.addEventListener("click", submit);
    labelInput?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") submit();
    });
  };

  // --- WIRE HEADER TOOLBAR CONTROLS ---
  paneContainer.querySelector("#web-selector")?.addEventListener("change", (e) => {
    activeWebId = e.target.value;
    webZoom = 1.0;
    webScrollLeft = null;
    webScrollTop = null;
    rerenderSelf();
  });

  paneContainer.querySelector("#web-new-btn")?.addEventListener("click", openCreateWebModal);
  paneContainer.querySelector("#web-rename-btn")?.addEventListener("click", openRenameWebModal);
  paneContainer.querySelector("#web-delete-btn")?.addEventListener("click", openDeleteWebModal);

  paneContainer.querySelector("#web-direction-btn")?.addEventListener("click", async () => {
    webScrollLeft = null;
    webScrollTop = null;
    await saveWebsAndRefresh((d) => {
      const w = d.webs.find((x) => x.id === activeWeb.id);
      if (w) w.direction = w.direction === "LR" ? "TD" : "LR";
    });
  });

  paneContainer.querySelector("#web-toggle-tools-btn")?.addEventListener("click", () => {
    isToolsOpen = !isToolsOpen;
    rerenderSelf();
  });

  paneContainer.querySelector("#web-fullscreen-btn")?.addEventListener("click", () => {
    isFullScreen = !isFullScreen;
    rerenderSelf();
  });

  if (isFullScreen) {
    fullScreenEscHandler = (e) => {
      if (e.key === "Escape" && !document.getElementById("rf-web-modal-overlay")) {
        isFullScreen = false;
        rerenderSelf();
      }
    };
    document.addEventListener("keydown", fullScreenEscHandler);
  }

  paneContainer.querySelector("#web-sync-btn")?.addEventListener("click", async () => {
    const liveRegistry = buildCodexRegistry(appState.entities || []);
    let removedOrphans = 0;
    let reSynced = 0;

    await saveWebsAndRefresh((d) => {
      d.webs.forEach((w) => {
        const idRemap = new Map();
        const nextNodes = [];
        const seenIds = new Set();

        (w.nodes || []).forEach((n) => {
          const resolved = resolveWebNode(n, liveRegistry);
          if (!resolved || resolved.isOrphan) {
            removedOrphans += 1;
            return;
          }
          if (resolved.codexId !== n.id) {
            idRemap.set(n.id, resolved.codexId);
            reSynced += 1;
          }
          if (!seenIds.has(resolved.codexId)) {
            seenIds.add(resolved.codexId);
            nextNodes.push({
              id: resolved.codexId,
              name: resolved.name,
              categoryId: resolved.categoryId,
              parent: n.parent || null
            });
          }
        });

        const validIds = new Set(nextNodes.map((n) => n.id));
        nextNodes.forEach((n) => {
          if (n.parent) {
            const mappedParent = idRemap.get(n.parent) || n.parent;
            n.parent = validIds.has(mappedParent) ? mappedParent : null;
          }
        });

        w.nodes = nextNodes;
        w.expandedGroups = (w.expandedGroups || [])
          .map((gid) => idRemap.get(gid) || gid)
          .filter((gid) => validIds.has(gid));

        w.connections = (w.connections || [])
          .map((c) => ({
            ...c,
            source: idRemap.get(c.source) || c.source,
            target: idRemap.get(c.target) || c.target
          }))
          .filter((c) => validIds.has(c.source) && validIds.has(c.target) && c.source !== c.target);
      });
    }, removedOrphans > 0 || reSynced > 0
      ? `Synced with Codex (${reSynced} updated, ${removedOrphans} orphan(s) removed).`
      : "Relationship Web is already up to date with your Codex.");
  });

  // --- WIRE ADD / SEARCH NODE ---
  const searchInput = paneContainer.querySelector("#web-node-search");
  const selectedIdInput = paneContainer.querySelector("#web-node-selected-id");
  const resultsEl = paneContainer.querySelector("#web-node-search-results");
  let quickCreateCategory = "key-npc";

  const addEntryToWeb = async (entry) => {
    if (!entry) return;
    const alreadyOnWeb = activeWeb.nodes.some(
      (n) =>
        n.id === entry.id ||
        (n.name && n.name.trim().toLowerCase() === entry.normName)
    );
    if (alreadyOnWeb) {
      showWebToast(`"${entry.name}" is already on this web.`, "error");
      return;
    }
    if (resultsEl) resultsEl.classList.add("hidden");
    if (searchInput) searchInput.value = "";
    if (selectedIdInput) selectedIdInput.value = "";

    await saveWebsAndRefresh((d) => {
      const w = d.webs.find((x) => x.id === activeWeb.id);
      if (!w) return false;
      w.nodes.push({
        id: entry.id,
        name: entry.name,
        categoryId: entry.categoryId,
        parent: null
      });
    }, `Added "${entry.name}" to the web.`);
  };

  const quickCreateAndAddNode = async (rawName, catId) => {
    const cleanName = String(rawName || "").trim();
    if (cleanName.length < 2) {
      showWebToast("Enter at least 2 characters for a new Codex entry.", "error");
      return;
    }
    try {
      await createCodexEntryInChapter(
        appState,
        catId,
        cleanName,
        `Added via Relationship Web "${activeWeb.name}".`
      );
      const refreshedRegistry = buildCodexRegistry(appState.entities || []);
      const created = refreshedRegistry.find(
        (r) => r.normName === cleanName.toLowerCase()
      );
      if (created) {
        await addEntryToWeb(created);
      } else {
        rerenderSelf();
      }
    } catch (err) {
      console.error("Quick-create Codex node error:", err);
      showWebToast("Could not create Codex entry.", "error");
    }
  };

  const renderSearchResults = (query) => {
    if (!resultsEl) return;
    const q = String(query || "").trim().toLowerCase();
    const onWebSet = new Set(resolvedNodes.map((n) => n.codexId));

    const matches = q
      ? registry.filter(
          (r) =>
            r.normName.includes(q) ||
            (r.aliases || []).some((a) => a.toLowerCase().includes(q)) ||
            getCategoryMeta(r.categoryId).label.toLowerCase().includes(q)
        )
      : registry.slice(0, 14);

    const existingItemsHtml = matches
      .slice(0, 18)
      .map((item) => {
        const catMeta = getCategoryMeta(item.categoryId);
        const already = onWebSet.has(item.id);
        return `
          <button type="button" data-pick-codex-node="${escapeHtml(item.id)}"
            class="w-full px-3 py-2 text-left hover:bg-slate-800/80 transition flex items-center justify-between gap-2 text-xs ${
              already ? "opacity-55" : ""
            }">
            <div class="flex items-center gap-2 min-w-0">
              ${
                item.imageUrl
                  ? `<img src="${escapeHtml(item.imageUrl)}" alt="${escapeHtml(item.name)}" loading="lazy" referrerpolicy="no-referrer"
                      class="w-6 h-6 rounded-full object-cover object-top border border-amber-400/50 bg-slate-900 shrink-0"
                      onerror="this.style.display='none'" />`
                  : ""
              }
              <div class="min-w-0 truncate">
                <span class="font-semibold text-amber-100">${escapeHtml(item.name)}</span>
                ${
                  item.subtitle
                    ? `<span class="text-[10px] text-slate-400 ml-1.5">${escapeHtml(item.subtitle)}</span>`
                    : ""
                }
              </div>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              ${
                already
                  ? `<span class="text-[9px] uppercase font-bold text-emerald-300">On Web</span>`
                  : ""
              }
              <span class="px-1.5 py-0.5 rounded-full text-[9px] font-semibold border ${catMeta.badgeClass}">
                ${escapeHtml(catMeta.shortLabel)}
              </span>
            </div>
          </button>
        `;
      })
      .join("");

    const exactExists = q && registry.some((r) => r.normName === q);
    const quickCreateHtml =
      q.length >= 2 && !exactExists
        ? `
          <div class="p-2.5 bg-slate-900/95 space-y-2">
            <div class="text-[11px] font-semibold text-amber-200">
              Create new Codex entry “${escapeHtml(query.trim())}” &amp; add to Web:
            </div>
            <div class="flex items-center gap-1.5">
              <select id="web-quick-create-cat" class="flex-1 px-2 py-1 rounded-md text-[11px] focus:outline-none">
                ${QUICK_CREATE_CATEGORIES.map(
                  (c) =>
                    `<option value="${c.id}" ${
                      c.id === quickCreateCategory ? "selected" : ""
                    }>${escapeHtml(c.label)}</option>`
                ).join("")}
              </select>
              <button type="button" id="web-quick-create-btn"
                class="rpg-btn-primary text-[11px] px-2.5 py-1 rounded-md font-semibold shrink-0">
                Create &amp; Add
              </button>
            </div>
          </div>
        `
        : "";

    resultsEl.innerHTML =
      existingItemsHtml +
      quickCreateHtml +
      (!existingItemsHtml && !quickCreateHtml
        ? `<div class="p-3 text-xs text-slate-400 italic">No Codex entries found. Type a new name to create one!</div>`
        : "");
    resultsEl.classList.remove("hidden");

    resultsEl.querySelectorAll("[data-pick-codex-node]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pickedId = btn.getAttribute("data-pick-codex-node");
        const entry = registry.find((r) => r.id === pickedId);
        if (entry) addEntryToWeb(entry);
      });
    });

    const quickCatSel = resultsEl.querySelector("#web-quick-create-cat");
    quickCatSel?.addEventListener("change", (e) => {
      quickCreateCategory = e.target.value;
    });

    resultsEl.querySelector("#web-quick-create-btn")?.addEventListener("click", () => {
      quickCreateAndAddNode(searchInput?.value || "", quickCreateCategory);
    });
  };

  searchInput?.addEventListener("focus", () => renderSearchResults(searchInput.value));
  searchInput?.addEventListener("input", () => {
    if (selectedIdInput) selectedIdInput.value = "";
    renderSearchResults(searchInput.value);
  });

  // Dismiss search dropdown on outside click
  const onDocClick = (e) => {
    if (!paneContainer.contains(e.target)) {
      document.removeEventListener("click", onDocClick);
      return;
    }
    if (!e.target.closest("#web-node-search") && !e.target.closest("#web-node-search-results")) {
      resultsEl?.classList.add("hidden");
    }
  };
  document.addEventListener("click", onDocClick);

  paneContainer.querySelector("#web-add-node-btn")?.addEventListener("click", async () => {
    const rawText = searchInput?.value.trim() || "";
    if (!rawText) {
      renderSearchResults("");
      searchInput?.focus();
      return;
    }
    const exact = registry.find((r) => r.normName === rawText.toLowerCase());
    if (exact) {
      await addEntryToWeb(exact);
    } else {
      await quickCreateAndAddNode(rawText, quickCreateCategory);
    }
  });

  // --- WIRE CREATE CONNECTION ---
  paneContainer.querySelector("#web-add-conn-btn")?.addEventListener("click", async () => {
    const sourceId = paneContainer.querySelector("#web-conn-source")?.value || "";
    const targetId = paneContainer.querySelector("#web-conn-target")?.value || "";
    const connType = paneContainer.querySelector("#web-conn-style")?.value || "ally";
    const label = paneContainer.querySelector("#web-conn-label")?.value.trim() || "";

    if (!sourceId || !targetId) {
      showWebToast("Select both a Source and Target entity first.", "error");
      return;
    }
    if (sourceId === targetId) {
      showWebToast("An entity cannot connect to itself.", "error");
      return;
    }
    const duplicate = (activeWeb.connections || []).some(
      (c) =>
        c.source === sourceId &&
        c.target === targetId &&
        c.type === connType &&
        (c.label || "").trim().toLowerCase() === label.toLowerCase()
    );
    if (duplicate) {
      showWebToast("That exact connection already exists.", "error");
      return;
    }

    await saveWebsAndRefresh((d) => {
      const w = d.webs.find((x) => x.id === activeWeb.id);
      if (!w) return false;
      w.connections.push({
        id: generateId("conn"),
        source: sourceId,
        target: targetId,
        type: connType,
        label
      });
    }, "Connection forged.");
  });

  // --- WIRE NODE MANAGER ACTIONS ---
  paneContainer.querySelectorAll("[data-web-open-dossier]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nid = btn.getAttribute("data-web-open-dossier");
      const target = resolvedNodes.find((n) => n.nodeId === nid);
      if (target?.entry) {
        openCodexDossierModal(target.entry);
      } else {
        showWebToast("This entity was removed from the Codex. Click Sync Codex to clean up.", "error");
      }
    });
  });

  const handleToggleGroup = async (nodeId) => {
    await saveWebsAndRefresh((d) => {
      const w = d.webs.find((x) => x.id === activeWeb.id);
      if (!w) return false;
      if (!Array.isArray(w.expandedGroups)) w.expandedGroups = [];
      if (w.expandedGroups.includes(nodeId)) {
        w.expandedGroups = w.expandedGroups.filter((id) => id !== nodeId);
      } else {
        w.expandedGroups.push(nodeId);
      }
    });
  };

  paneContainer.querySelectorAll("[data-web-toggle-group]").forEach((btn) => {
    btn.addEventListener("click", () => {
      handleToggleGroup(btn.getAttribute("data-web-toggle-group"));
    });
  });

  paneContainer.querySelectorAll("[data-web-move-node]").forEach((btn) => {
    btn.addEventListener("click", () => {
      openMoveToGroupModal(btn.getAttribute("data-web-move-node"));
    });
  });

  paneContainer.querySelectorAll("[data-web-remove-node]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const nid = btn.getAttribute("data-web-remove-node");
      await saveWebsAndRefresh((d) => {
        const w = d.webs.find((x) => x.id === activeWeb.id);
        if (!w) return false;
        w.nodes = (w.nodes || []).filter((n) => n.id !== nid);
        w.nodes.forEach((n) => {
          if (n.parent === nid) n.parent = null;
        });
        w.expandedGroups = (w.expandedGroups || []).filter((id) => id !== nid);
        w.connections = (w.connections || []).filter(
          (c) => c.source !== nid && c.target !== nid
        );
      }, "Removed entity from web (Codex entry kept safe).");
    });
  });

  // --- WIRE CONNECTION MANAGER ACTIONS ---
  paneContainer.querySelectorAll("[data-web-edit-conn]").forEach((btn) => {
    btn.addEventListener("click", () => {
      openEditConnectionModal(btn.getAttribute("data-web-edit-conn"));
    });
  });

  paneContainer.querySelectorAll("[data-web-delete-conn]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const cid = btn.getAttribute("data-web-delete-conn");
      await saveWebsAndRefresh((d) => {
        const w = d.webs.find((x) => x.id === activeWeb.id);
        if (!w) return false;
        w.connections = (w.connections || []).filter((c) => c.id !== cid);
      }, "Connection removed.");
    });
  });

  // --- WIRE ZOOM & PAN CONTROLS ---
  const wrapperEl = paneContainer.querySelector("#web-mermaid-wrapper");
  const containerEl = paneContainer.querySelector("#web-mermaid-container");
  const zoomResetBtn = paneContainer.querySelector("#web-zoom-reset-btn");

  const applyZoom = (nextZoom) => {
    webZoom = Math.max(0.45, Math.min(2.6, Math.round(nextZoom * 100) / 100));
    if (containerEl) {
      containerEl.style.transform = `scale(${webZoom})`;
      containerEl.style.transformOrigin = "center center";
    }
    if (zoomResetBtn) zoomResetBtn.textContent = `${Math.round(webZoom * 100)}%`;
  };

  paneContainer.querySelector("#web-zoom-in-btn")?.addEventListener("click", () => {
    applyZoom(webZoom + 0.15);
  });
  paneContainer.querySelector("#web-zoom-out-btn")?.addEventListener("click", () => {
    applyZoom(webZoom - 0.15);
  });
  zoomResetBtn?.addEventListener("click", () => {
    applyZoom(1.0);
  });

  if (wrapperEl) {
    wrapperEl.addEventListener("scroll", () => {
      webScrollLeft = wrapperEl.scrollLeft;
      webScrollTop = wrapperEl.scrollTop;
    });

    wrapperEl.addEventListener(
      "wheel",
      (e) => {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          applyZoom(webZoom + (e.deltaY < 0 ? 0.12 : -0.12));
        }
      },
      { passive: false }
    );

    let isPanning = false;
    let panStartX = 0;
    let panStartY = 0;
    let panScrollLeft = 0;
    let panScrollTop = 0;

    wrapperEl.addEventListener("mousedown", (e) => {
      if (e.button !== 0 || e.target.closest("g.node") || e.target.closest(".edgeLabel")) return;
      isPanning = true;
      panStartX = e.pageX;
      panStartY = e.pageY;
      panScrollLeft = wrapperEl.scrollLeft;
      panScrollTop = wrapperEl.scrollTop;
      wrapperEl.style.cursor = "grabbing";
    });

    const stopPan = () => {
      if (!isPanning) return;
      isPanning = false;
      wrapperEl.style.cursor = "grab";
    };

    wrapperEl.addEventListener("mouseup", stopPan);
    wrapperEl.addEventListener("mouseleave", stopPan);
    wrapperEl.addEventListener("mousemove", (e) => {
      if (!isPanning) return;
      e.preventDefault();
      wrapperEl.scrollLeft = panScrollLeft - (e.pageX - panStartX);
      wrapperEl.scrollTop = panScrollTop - (e.pageY - panStartY);
      webScrollLeft = wrapperEl.scrollLeft;
      webScrollTop = wrapperEl.scrollTop;
    });
  }

  // --- RENDER MERMAID GRAPH ---
  const triggerGraphRender = () =>
    renderMermaidGraph({
      wrapperEl,
      containerEl,
      web: activeWeb,
      resolvedNodes,
      onToggleGroup: handleToggleGroup,
      onClickNode: (resolved) => {
        if (resolved?.entry) {
          openCodexDossierModal(resolved.entry);
        } else {
          showWebToast("This entity is no longer in the Codex. Use Sync Codex to clean up.", "error");
        }
      }
    });

  triggerGraphRender();

  // Re-render Mermaid colors live whenever the user switches themes (Stone / Parchment / Simple UI)
  themeObserver = new MutationObserver((mutations) => {
    if (!document.body.contains(paneContainer)) {
      themeObserver?.disconnect();
      return;
    }
    if (mutations.some((m) => m.attributeName === "data-theme")) {
      triggerGraphRender();
    }
  });
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"]
  });
}
