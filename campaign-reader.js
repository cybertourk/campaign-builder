// campaign-reader.js
// Distraction-free Read-Only Campaign Tome ("Campaign Bible") that compiles all
// populated chapters, hero sheets (5e, PF1e & Daggerheart), NPCs, factions,
// monster/adversary statblocks, world lore, maps, session logs, and travel tables
// into a formatted book view with direct multi-page PDF export.

import {
  isDnd5e,
  isPf1e,
  isDaggerheart,
  getRulesetLabel,
  parseAbilityScore,
  PF1E_SKILLS,
  PF1E_BODY_SLOTS
} from "./system-rulesets.js";
import { applyThemeToImages } from "./theme-manager.js";
import { linkifyHtmlWithCodex } from "./codex-linker.js";
import { getUserSettings } from "./ui-user-settings.js";
import {
  normalizeSettingHierarchy,
  formatLocationPathString
} from "./chapter-setting.js";
import { getAllTimelineEntries, getEventsInAge } from "./timeline-utils.js";

let includeMediaInReader = null;

/**
 * Renders the complete Read-Only Campaign Tome view inside `container`.
 * @param {HTMLElement} container - Main workspace container.
 * @param {Object} state - Current application state.
 * @param {Function} onExitReader - Callback to return to the interactive editor.
 */
export function renderCampaignReaderView(container, state, onExitReader) {
  const sys = state.activeSystem;
  const camp = state.activeCampaign;
  if (!sys || !camp) return;

  if (includeMediaInReader === null) {
    includeMediaInReader = Boolean(getUserSettings().pdfIncludeMedia);
  }

  const dndMode = isDnd5e(state);
  const pf1eMode = isPf1e(state);
  const dhMode = isDaggerheart(state);
  const entities = Array.isArray(state.entities) ? state.entities : [];

  const getData = (type) => entities.find((e) => e.type === type)?.systemData || {};

  const setting = getData("campaign-setting");
  const atlas = getData("interactive-atlas");
  const websDoc = getData("relationship-webs");
  const plot = getData("plot-adventures");
  const { entries: timelineEntries } = getAllTimelineEntries(entities);
  const chars = getData("character-sheets");
  const npc = getData("npc");
  const factions = getData("faction");
  const enemies = getData("enemies");
  const deities = getData("deities");
  const items = getData("item-list");
  const sessions = getData("session-log");
  const initiative = getData("initiative-tracker");
  const encounters = getData("random-encounters");
  const travel = getData("overland-travel");

  const miscNotesList = collectAllMiscNotes(entities);
  const sections = [];

  if (dhMode && hasCampaignFrameContent(plot, setting)) {
    sections.push({
      id: "reader-campaign-frame",
      phase: "Phase I • The Spark & Story",
      title: plot.frameName ? `Campaign Frame: ${plot.frameName}` : "Daggerheart Campaign Frame",
      html: renderCampaignFrameSection(plot, setting)
    });
  }

  if (hasPlotContent(plot)) {
    sections.push({
      id: "reader-plot",
      phase: "Phase I • The Spark & Story",
      title: "Premise, Core Conflict & Quests",
      html: renderPlotSection(plot)
    });
  }

  if (timelineEntries.length > 0) {
    sections.push({
      id: "reader-timeline",
      phase: "Phase I • The Spark & Story",
      title: "Campaign Timeline (Ages & Events)",
      html: renderTimelineSection(timelineEntries)
    });
  }

  if (Array.isArray(chars.characters) && chars.characters.length > 0) {
    sections.push({
      id: "reader-heroes",
      phase: "Phase I • The Spark & Story",
      title: "Heroes & Party Roster",
      html: renderCharactersSection(chars.characters, dndMode, pf1eMode, dhMode)
    });
  }

  if (hasNpcContent(npc)) {
    sections.push({
      id: "reader-npcs",
      phase: "Phase II • Cast & Factions",
      title: "Cast of Characters",
      html: renderNpcSection(npc, dhMode)
    });
  }

  if (hasFactionContent(factions)) {
    sections.push({
      id: "reader-factions",
      phase: "Phase II • Cast & Factions",
      title: "Factions & Rivalries",
      html: renderFactionsSection(factions)
    });
  }

  if (hasWebsContent(websDoc)) {
    sections.push({
      id: "reader-webs",
      phase: "Phase II • Cast & Factions",
      title: "Relationship Webs",
      html: renderRelationshipWebsSection(websDoc)
    });
  }

  if (hasEnemiesContent(enemies)) {
    sections.push({
      id: "reader-enemies",
      phase: "Phase II • Cast & Factions",
      title: "Villains & Threats",
      html: renderEnemiesSection(enemies, dndMode, pf1eMode, dhMode)
    });
  }

  if (hasSettingContent(setting)) {
    sections.push({
      id: "reader-setting",
      phase: "Phase III • The Living World",
      title: setting.worldName ? `Atlas & Realms: ${setting.worldName}` : "Atlas & Realms",
      html: renderSettingSection(setting, atlas)
    });
  }

  if (hasAtlasContent(atlas)) {
    sections.push({
      id: "reader-interactive-atlas",
      phase: "Phase III • The Living World",
      title: "Interactive Atlas & Travel Routes",
      html: renderInteractiveAtlasSection(atlas, setting)
    });
  }

  if (hasDeitiesContent(deities)) {
    sections.push({
      id: "reader-deities",
      phase: "Phase III • The Living World",
      title: "Pantheons & Mythos",
      html: renderDeitiesSection(deities)
    });
  }

  if (hasItemsContent(items)) {
    sections.push({
      id: "reader-items",
      phase: "Phase III • The Living World",
      title: dhMode ? "Vault of Treasures & Domain Cards" : "Vault of Treasures & Spells",
      html: renderItemsSection(items, dndMode, pf1eMode, dhMode)
    });
  }

  if (Array.isArray(sessions.sessions) && sessions.sessions.length > 0) {
    sections.push({
      id: "reader-sessions",
      phase: "Phase IV • At the Table",
      title: "Chronicle & Session Recaps",
      html: renderSessionsSection(sessions.sessions)
    });
  }

  if (hasInitiativeContent(initiative)) {
    sections.push({
      id: "reader-encounter-board",
      phase: "Phase IV • At the Table",
      title: dhMode ? "Encounter & Spotlight Board" : "Encounter & Initiative Roster",
      html: renderInitiativeSection(initiative, pf1eMode, dhMode)
    });
  }

  if (hasEncountersContent(encounters)) {
    sections.push({
      id: "reader-random-encounters",
      phase: "Phase IV • At the Table",
      title: "Journeys & Encounters — Random Tables",
      html: renderRandomEncountersSection(encounters)
    });
  }

  if (hasTravelContent(travel)) {
    sections.push({
      id: "reader-travel",
      phase: "Phase IV • At the Table",
      title: "Journeys & Encounters — Weather & Biomes",
      html: renderTravelSection(travel)
    });
  }

  if (miscNotesList.length > 0) {
    sections.push({
      id: "reader-misc-notes",
      phase: "Appendix",
      title: "GM Scratchpads & Miscellaneous Notes",
      html: renderMiscNotesSection(miscNotesList)
    });
  }

  const todayFormatted = new Date().toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric"
  });

  container.innerHTML = `
    <!-- Sticky Reader & Export Control Bar (Hidden when printing / exporting PDF) -->
    <div class="no-print rpg-panel rounded-xl p-3.5 sm:p-4 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div class="flex items-center gap-2.5 flex-wrap">
        <button type="button" id="exit-reader-mode-btn"
          class="rpg-btn-secondary px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5">
          <i data-lucide="arrow-left" class="w-4 h-4"></i>
          <span>Back to Editor</span>
        </button>
        <span class="rpg-slot-long text-xs px-3 py-1 rounded-full font-semibold">
          Read-Only Campaign Tome
        </span>
      </div>

      <div class="flex items-center gap-3 flex-wrap">
        <label class="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer select-none">
          <input type="checkbox" id="reader-toggle-media" ${includeMediaInReader ? "checked" : ""}
            class="rounded border-slate-700 bg-slate-900 text-amber-500 focus:ring-amber-500" />
          <span>Include Maps &amp; Portraits</span>
        </label>

        <button type="button" id="export-campaign-pdf-btn"
          class="rpg-btn-primary px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5">
          <i data-lucide="file-down" class="w-4 h-4"></i>
          <span>Export as PDF</span>
        </button>
      </div>
    </div>

    <!-- Printable / Readable Campaign Tome Document -->
    <article id="campaign-tome-printable" class="rpg-panel-ornate rounded-2xl p-5 sm:p-8 lg:p-12 space-y-8">
      <!-- Tome Title Page / Banner -->
      <header class="text-center border-b border-slate-800 pb-7 space-y-3">
        <div class="flex items-center justify-center gap-2 flex-wrap">
          <span class="rpg-slot-long text-xs uppercase tracking-widest px-3 py-0.5 rounded-full font-bold">
            ${escapeHtml(sys.name)} • ${escapeHtml(getRulesetLabel(sys.templateType))}
          </span>
          ${
            camp.status
              ? `<span class="text-xs px-2.5 py-0.5 rounded-full bg-slate-900/80 border border-slate-700 text-slate-300 font-semibold">${escapeHtml(camp.status)}</span>`
              : ""
          }
        </div>

        <h1 class="font-rpg-display text-2xl sm:text-4xl font-extrabold text-amber-100 tracking-wide">
          ${escapeHtml(camp.title)}
        </h1>

        ${
          camp.summary
            ? `<p class="max-w-3xl mx-auto text-sm sm:text-base text-slate-300 leading-relaxed italic">
                "${escapeHtml(camp.summary)}"
              </p>`
            : ""
        }

        <p class="text-[11px] text-slate-400 pt-1">
          Compiled in RealmForge • ${escapeHtml(todayFormatted)} • ${sections.length} Populated Section${sections.length === 1 ? "" : "s"}
        </p>
      </header>

      ${
        sections.length === 0
          ? `
            <div class="text-center py-16 space-y-3">
              <i data-lucide="book-open" class="w-10 h-10 text-slate-500 mx-auto"></i>
              <h2 class="font-rpg-display text-lg font-bold text-amber-100">This Campaign Tome Is Still Blank</h2>
              <p class="text-xs sm:text-sm text-slate-300 max-w-md mx-auto">
                Head back to the editor or launch <strong>Guide Me (Prompts)</strong> to start filling out your world, characters, and story—everything you save will automatically appear here in readable form!
              </p>
            </div>
          `
          : `
            <!-- Table of Contents -->
            <nav class="reader-toc bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
              <div class="text-xs font-bold uppercase tracking-widest text-amber-300">
                Table of Contents
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                ${sections
                  .map(
                    (sec, idx) => `
                  <a href="#${sec.id}" class="reader-toc-link flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-900/75 border border-slate-800 hover:border-amber-400/50 text-xs transition">
                    <span class="font-bold text-amber-300">${idx + 1}.</span>
                    <span class="font-semibold text-white truncate">${escapeHtml(sec.title)}</span>
                  </a>
                `
                  )
                  .join("")}
              </div>
            </nav>

            <!-- Populated Campaign Sections -->
            <div class="space-y-10">
              ${sections
                .map(
                  (sec, idx) => `
                <section id="${sec.id}" class="reader-chapter-section space-y-4 pt-2">
                  <div class="border-b-2 border-amber-500/35 pb-2.5">
                    <div class="text-[10px] font-bold uppercase tracking-widest text-amber-300/90">
                      ${escapeHtml(sec.phase)}
                    </div>
                    <h2 class="font-rpg-display text-xl sm:text-2xl font-bold text-amber-100 mt-0.5">
                      ${idx + 1}. ${escapeHtml(sec.title)}
                    </h2>
                  </div>
                  <div class="space-y-4">
                    ${linkifyHtmlWithCodex(sec.html, entities)}
                  </div>
                </section>
              `
                )
                .join("")}
            </div>
          `
      }
    </article>
  `;

  if (window.lucide) window.lucide.createIcons();
  applyThemeToImages(container);

  container.querySelector("#exit-reader-mode-btn")?.addEventListener("click", () => {
    if (typeof onExitReader === "function") onExitReader();
  });

  container.querySelector("#reader-toggle-media")?.addEventListener("change", (e) => {
    includeMediaInReader = Boolean(e.target.checked);
    renderCampaignReaderView(container, state, onExitReader);
  });

  container.querySelector("#export-campaign-pdf-btn")?.addEventListener("click", async () => {
    const btn = container.querySelector("#export-campaign-pdf-btn");
    await exportCampaignToDirectPdf(state, btn);
  });
}

// ============================================================================
// DIRECT CLIENT-SIDE PDF GENERATOR
// ============================================================================

let jsPdfLoadPromise = null;

async function ensureJsPdfLoaded() {
  if (window.jspdf && typeof window.jspdf.jsPDF === "function") {
    return window.jspdf.jsPDF;
  }

  if (!jsPdfLoadPromise) {
    jsPdfLoadPromise = new Promise((resolve, reject) => {
      document.querySelectorAll('script[data-realmforge-jspdf="true"]').forEach((el) => el.remove());

      const script = document.createElement("script");
      script.src = "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js";
      script.dataset.realmforgeJspdf = "true";
      script.onload = () => {
        if (window.jspdf && typeof window.jspdf.jsPDF === "function") {
          resolve(window.jspdf.jsPDF);
        } else {
          script.remove();
          jsPdfLoadPromise = null;
          reject(new Error("PDF generator failed to initialize."));
        }
      };
      script.onerror = () => {
        script.remove();
        jsPdfLoadPromise = null;
        reject(new Error("Could not load PDF generator library. Check your internet connection."));
      };
      document.head.appendChild(script);
    });
  }

  return jsPdfLoadPromise;
}

class CampaignPdfBuilder {
  constructor(JsPDFCtor, campaignTitle, rulesetLabel) {
    this.doc = new JsPDFCtor({ orientation: "portrait", unit: "pt", format: "letter" });
    this.pageWidth = this.doc.internal.pageSize.getWidth();
    this.pageHeight = this.doc.internal.pageSize.getHeight();
    this.marginX = 46;
    this.topY = 54;
    this.bottomY = this.pageHeight - 50;
    this.contentWidth = this.pageWidth - this.marginX * 2;
    this.y = this.topY;
    this.pageNumber = 1;
    this.campaignTitle = campaignTitle || "Campaign Tome";
    this.rulesetLabel = rulesetLabel || "";
  }

  drawRunningChrome() {
    this.doc.setFont("helvetica", "normal");
    this.doc.setFontSize(8.5);
    this.doc.setTextColor(120, 113, 108);
    if (this.pageNumber > 1) {
      this.doc.text(`${this.campaignTitle}  •  ${this.rulesetLabel}`, this.marginX, 32);
      this.doc.setDrawColor(214, 211, 209);
      this.doc.setLineWidth(0.5);
      this.doc.line(this.marginX, 38, this.pageWidth - this.marginX, 38);
    }
    this.doc.text(`Page ${this.pageNumber}`, this.pageWidth - this.marginX, this.pageHeight - 26, {
      align: "right"
    });
    this.doc.text("Compiled with RealmForge", this.marginX, this.pageHeight - 26);
  }

  addNewPage() {
    this.doc.addPage();
    this.pageNumber += 1;
    this.y = this.topY;
    this.drawRunningChrome();
  }

  ensureSpace(heightNeeded) {
    if (this.y + heightNeeded > this.bottomY) {
      this.addNewPage();
    }
  }

  writeTitleBanner(camp, sys, dateStr, sectionCount) {
    this.drawRunningChrome();

    this.doc.setDrawColor(139, 38, 29);
    this.doc.setLineWidth(2);
    this.doc.line(this.marginX, this.y, this.pageWidth - this.marginX, this.y);
    this.y += 18;

    this.doc.setFont("helvetica", "bold");
    this.doc.setFontSize(9.5);
    this.doc.setTextColor(139, 38, 29);
    const kicker = [sys.name, getRulesetLabel(sys.templateType), camp.status].filter(Boolean).join("  •  ").toUpperCase();
    this.doc.text(kicker, this.pageWidth / 2, this.y, { align: "center" });
    this.y += 26;

    this.doc.setFont("times", "bold");
    this.doc.setFontSize(24);
    this.doc.setTextColor(28, 25, 23);
    const titleLines = this.doc.splitTextToSize(camp.title || "Campaign Tome", this.contentWidth);
    titleLines.forEach((line) => {
      this.doc.text(line, this.pageWidth / 2, this.y, { align: "center" });
      this.y += 28;
    });

    if (hasText(camp.summary)) {
      this.doc.setFont("times", "italic");
      this.doc.setFontSize(11);
      this.doc.setTextColor(68, 64, 60);
      const sumLines = this.doc.splitTextToSize(`"${camp.summary.trim()}"`, this.contentWidth - 36);
      sumLines.forEach((line) => {
        this.doc.text(line, this.pageWidth / 2, this.y, { align: "center" });
        this.y += 15;
      });
      this.y += 4;
    }

    this.doc.setFont("helvetica", "normal");
    this.doc.setFontSize(8.5);
    this.doc.setTextColor(120, 113, 108);
    this.doc.text(
      `Compiled ${dateStr}  •  ${sectionCount} Populated Chapter${sectionCount === 1 ? "" : "s"}`,
      this.pageWidth / 2,
      this.y,
      { align: "center" }
    );
    this.y += 14;

    this.doc.setDrawColor(139, 38, 29);
    this.doc.setLineWidth(1.2);
    this.doc.line(this.marginX, this.y, this.pageWidth - this.marginX, this.y);
    this.y += 22;
  }

  writeSectionHeader(indexNum, phase, title) {
    this.ensureSpace(52);
    this.y += 6;

    this.doc.setFont("helvetica", "bold");
    this.doc.setFontSize(8);
    this.doc.setTextColor(139, 38, 29);
    this.doc.text(phase.toUpperCase(), this.marginX, this.y);
    this.y += 16;

    this.doc.setFont("times", "bold");
    this.doc.setFontSize(16);
    this.doc.setTextColor(28, 25, 23);
    const lines = this.doc.splitTextToSize(`${indexNum}. ${title}`, this.contentWidth);
    lines.forEach((line) => {
      this.doc.text(line, this.marginX, this.y);
      this.y += 19;
    });

    this.doc.setDrawColor(214, 211, 209);
    this.doc.setLineWidth(0.9);
    this.doc.line(this.marginX, this.y - 4, this.pageWidth - this.marginX, this.y - 4);
    this.y += 10;
  }

  writeEntryBanner(title, subtitle = "") {
    this.ensureSpace(34);
    const boxHeight = subtitle ? 30 : 21;
    this.doc.setFillColor(245, 240, 230);
    this.doc.setDrawColor(214, 203, 184);
    this.doc.setLineWidth(0.6);
    this.doc.roundedRect(this.marginX, this.y - 12, this.contentWidth, boxHeight, 3, 3, "FD");

    this.doc.setFont("helvetica", "bold");
    this.doc.setFontSize(11);
    this.doc.setTextColor(38, 23, 12);
    this.doc.text(String(title || ""), this.marginX + 8, this.y + 2);

    if (subtitle) {
      this.doc.setFont("helvetica", "normal");
      this.doc.setFontSize(8.5);
      this.doc.setTextColor(124, 34, 24);
      const subLines = this.doc.splitTextToSize(String(subtitle), this.contentWidth - 16);
      this.doc.text(subLines[0] || "", this.marginX + 8, this.y + 13);
    }

    this.y += boxHeight + 4;
  }

  writeField(label, value) {
    if (!hasText(value)) return;
    const cleanVal = String(value).trim();
    this.ensureSpace(28);

    this.doc.setFont("helvetica", "bold");
    this.doc.setFontSize(8.5);
    this.doc.setTextColor(124, 34, 24);
    this.doc.text(String(label).toUpperCase(), this.marginX, this.y);
    this.y += 12;

    this.doc.setFont("helvetica", "normal");
    this.doc.setFontSize(10);
    this.doc.setTextColor(31, 41, 55);
    const wrapped = this.doc.splitTextToSize(cleanVal, this.contentWidth);
    wrapped.forEach((line) => {
      this.ensureSpace(14);
      this.doc.text(line, this.marginX, this.y);
      this.y += 13.5;
    });
    this.y += 5;
  }

  writeStatBoxes(pairs) {
    if (!Array.isArray(pairs) || pairs.length === 0) return;
    this.ensureSpace(40);
    const cols = pairs.length;
    const gap = 6;
    const boxW = (this.contentWidth - gap * (cols - 1)) / cols;
    const boxH = 32;

    pairs.forEach(([lbl, val], idx) => {
      const x = this.marginX + idx * (boxW + gap);
      this.doc.setFillColor(248, 250, 252);
      this.doc.setDrawColor(203, 213, 225);
      this.doc.setLineWidth(0.5);
      this.doc.roundedRect(x, this.y - 10, boxW, boxH, 3, 3, "FD");

      this.doc.setFont("helvetica", "bold");
      this.doc.setFontSize(7.5);
      this.doc.setTextColor(100, 116, 139);
      this.doc.text(String(lbl).toUpperCase(), x + boxW / 2, this.y, { align: "center" });

      this.doc.setFont("helvetica", "bold");
      this.doc.setFontSize(10);
      this.doc.setTextColor(15, 23, 42);
      this.doc.text(String(val || "—"), x + boxW / 2, this.y + 14, { align: "center" });
    });

    this.y += boxH + 4;
  }

  writeBulletList(label, items) {
    const valid = (items || []).filter((item) => hasText(item));
    if (valid.length === 0) return;
    this.ensureSpace(26);

    if (label) {
      this.doc.setFont("helvetica", "bold");
      this.doc.setFontSize(8.5);
      this.doc.setTextColor(124, 34, 24);
      this.doc.text(String(label).toUpperCase(), this.marginX, this.y);
      this.y += 12;
    }

    this.doc.setFont("helvetica", "normal");
    this.doc.setFontSize(9.5);
    this.doc.setTextColor(31, 41, 55);

    valid.forEach((item) => {
      const lines = this.doc.splitTextToSize(`•  ${String(item).trim()}`, this.contentWidth - 8);
      lines.forEach((line, lIdx) => {
        this.ensureSpace(13);
        this.doc.text(line, this.marginX + (lIdx === 0 ? 4 : 14), this.y);
        this.y += 13;
      });
    });
    this.y += 5;
  }

  async tryEmbedImage(url) {
    if (!includeMediaInReader || !hasText(url)) return;
    try {
      const dataUrl = await loadImageAsDataUrl(url.trim());
      if (!dataUrl) return;
      const imgProps = this.doc.getImageProperties(dataUrl);
      const maxW = Math.min(this.contentWidth, 380);
      const maxH = 210;
      const ratio = Math.min(maxW / imgProps.width, maxH / imgProps.height, 1);
      const drawW = imgProps.width * ratio;
      const drawH = imgProps.height * ratio;

      this.ensureSpace(drawH + 14);
      const x = this.marginX + (this.contentWidth - drawW) / 2;
      this.doc.addImage(dataUrl, "JPEG", x, this.y - 6, drawW, drawH);
      this.y += drawH + 10;
    } catch (_err) {
      // Skip external images blocked by CORS
    }
  }
}

function loadImageAsDataUrl(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "Anonymous";
    const timer = setTimeout(() => resolve(null), 3500);
    img.onload = () => {
      clearTimeout(timer);
      try {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL("image/jpeg", 0.85));
      } catch (_e) {
        resolve(null);
      }
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

async function exportCampaignToDirectPdf(state, triggerBtn) {
  const sys = state.activeSystem;
  const camp = state.activeCampaign;
  if (!sys || !camp) return;

  const originalHtml = triggerBtn ? triggerBtn.innerHTML : "";
  if (triggerBtn) {
    triggerBtn.disabled = true;
    triggerBtn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>Building PDF...</span>`;
    if (window.lucide) window.lucide.createIcons();
  }

  try {
    const JsPDFCtor = await ensureJsPdfLoaded();
    const dndMode = isDnd5e(state);
    const pf1eMode = isPf1e(state);
    const dhMode = isDaggerheart(state);
    const entities = Array.isArray(state.entities) ? state.entities : [];
    const getData = (type) => entities.find((e) => e.type === type)?.systemData || {};

    const setting = getData("campaign-setting");
    const atlas = getData("interactive-atlas");
    const websDoc = getData("relationship-webs");
    const plot = getData("plot-adventures");
    const chars = getData("character-sheets");
    const npc = getData("npc");
    const factions = getData("faction");
    const enemies = getData("enemies");
    const deities = getData("deities");
    const items = getData("item-list");
    const sessions = getData("session-log");
    const initiative = getData("initiative-tracker");
    const encounters = getData("random-encounters");
    const travel = getData("overland-travel");
    const miscNotesList = collectAllMiscNotes(entities);

    const populatedCount = [
      dhMode && hasCampaignFrameContent(plot, setting),
      hasPlotContent(plot),
      Array.isArray(chars.characters) && chars.characters.length > 0,
      hasNpcContent(npc),
      hasFactionContent(factions),
      hasWebsContent(websDoc),
      hasEnemiesContent(enemies),
      hasSettingContent(setting),
      hasAtlasContent(atlas),
      hasDeitiesContent(deities),
      hasItemsContent(items),
      Array.isArray(sessions.sessions) && sessions.sessions.length > 0,
      hasInitiativeContent(initiative),
      hasEncountersContent(encounters),
      hasTravelContent(travel),
      miscNotesList.length > 0
    ].filter(Boolean).length;

    const todayFormatted = new Date().toLocaleDateString(undefined, {
      year: "numeric",
      month: "long",
      day: "numeric"
    });

    const pdf = new CampaignPdfBuilder(JsPDFCtor, camp.title, getRulesetLabel(sys.templateType));
    pdf.writeTitleBanner(camp, sys, todayFormatted, populatedCount);

    let chapterNum = 0;

    if (dhMode && hasCampaignFrameContent(plot, setting)) {
      chapterNum += 1;
      const complexity = Math.max(1, Math.min(4, Number(plot.frameComplexity) || 1));
      pdf.writeSectionHeader(
        chapterNum,
        "Phase I • The Spark & Story",
        plot.frameName ? `Campaign Frame: ${plot.frameName}` : "Daggerheart Campaign Frame"
      );
      pdf.writeEntryBanner(
        plot.frameName || "Custom Campaign Frame",
        `Complexity Rating: ${complexity} / 4`
      );
      pdf.writeField("The Pitch", plot.framePitch || setting.dhFramePitch);
      pdf.writeField("Tone & Feel", plot.frameToneFeel || setting.dhFrameToneFeel);
      pdf.writeField("Core Themes", plot.frameThemes || setting.dhFrameThemes);
      pdf.writeField("Touchstones", plot.frameTouchstones || setting.dhFrameTouchstones);
      pdf.writeField("Player Principles", plot.framePlayerPrinciples);
      pdf.writeField("GM Principles", plot.frameGmPrinciples);
      pdf.writeField("Communities & Ancestries in This Frame", plot.frameHeritageGuidance);
      pdf.writeField("World Distinctions & Truths", plot.frameDistinctions || setting.dhFrameDistinctions);
      pdf.writeField("The Inciting Incident", plot.frameIncitingIncident || setting.dhFrameIncitingIncident);
      pdf.writeField("Custom Frame Mechanics", plot.frameCustomMechanics || setting.dhFrameMechanics);

      const clocks = Array.isArray(plot.frameClocks) ? plot.frameClocks : [];
      if (clocks.length > 0) {
        pdf.writeBulletList(
          "Countdown Clocks",
          clocks.map(
            (c) => `${c.name || "Clock"} (${Number(c.filled) || 0}/${Number(c.segments) || 6})${c.notes ? ` — ${c.notes}` : ""}`
          )
        );
      }

      const s0 = Array.isArray(plot.frameSessionZero)
        ? plot.frameSessionZero.filter((q) => hasText(q.question) || hasText(q.answer))
        : [];
      if (s0.length > 0) {
        pdf.writeBulletList(
          "Session Zero Q&A",
          s0.map(
            (q) => `Q: ${q.question}${q.heroName ? ` (${q.heroName})` : ""}${q.answer ? `  |  A: ${q.answer}` : ""}`
          )
        );
      }

      await pdf.tryEmbedImage(plot.frameMapUrl);
      pdf.writeField("Map Legend & Discovered Landmarks", plot.frameMapLandmarks);
    }

    if (hasPlotContent(plot)) {
      chapterNum += 1;
      pdf.writeSectionHeader(chapterNum, "Phase I • The Spark & Story", "Premise, Core Conflict & Quests");
      pdf.writeField("Overarching Crisis / Threat", plot.apocalypticEvent);
      pdf.writeField("Driving Force / Culprit", plot.eventCause);
      pdf.writeField("Motivation & Endgame", plot.eventMotivation);
      pdf.writeField("How the Party Can Turn the Tide", plot.howToStop);
      pdf.writeField("Escalation Beats", plot.escalationPlotPoints);
      pdf.writeField("Story Arc Overview", plot.centralTensionSynopsis);

      for (let i = 0; i < (plot.adventures || []).length; i++) {
        const adv = plot.adventures[i];
        pdf.writeEntryBanner(
          `Quest #${i + 1}: ${adv.title || "Untitled Adventure"}`,
          [adv.startLocation && `Start: ${adv.startLocation}`, adv.playerLevel, adv.experiencePts].filter(Boolean).join(" • ")
        );
        pdf.writeField("Plot Hook", adv.plotHook);
        pdf.writeField("Key NPCs", adv.keyNpcs);
        pdf.writeField("Encounters & Adversaries", adv.battlesEnemiesXp);
        pdf.writeField("Rewards & Loot", adv.loot);
        pdf.writeField("Walkthrough & Scene Notes", adv.description);
        await pdf.tryEmbedImage(adv.battleMapUrl);
      }
    }

    const { entries: pdfTimelineEntries } = getAllTimelineEntries(entities);
    if (pdfTimelineEntries.length > 0) {
      chapterNum += 1;
      pdf.writeSectionHeader(chapterNum, "Phase I • The Spark & Story", "Campaign Timeline (Ages & Events)");
      for (const ev of pdfTimelineEntries) {
        pdf.writeEntryBanner(
          `${ev.isAge ? "[AGE] " : ""}${ev.title}`,
          [ev.catMeta.shortLabel, ev.chronology.dateRangeLabel, ev.location].filter(Boolean).join(" • ")
        );
        pdf.writeField("Key Figures", ev.keyFigures);
        pdf.writeField("Factions Involved", ev.factionsInvolved);
        pdf.writeField(ev.isAge ? "Dawn & Catalysts" : "Causes & Triggers", ev.causes);
        pdf.writeField(ev.isAge ? "Age Overview" : "Summary", ev.summary);
        pdf.writeField(ev.isAge ? "End of Age & Legacy" : "Outcomes & Legacy", ev.outcomes);
        pdf.writeField("Hidden Truths & GM Secrets", ev.secrets);
        pdf.writeField("Notes", ev.notes);
        if (ev.isAge) {
          const kids = getEventsInAge(ev, pdfTimelineEntries);
          if (kids.length > 0) {
            pdf.writeBulletList(
              "Events in This Age",
              kids.map((k) => `${k.title} (${k.chronology.dateRangeLabel})`)
            );
          }
        }
        await pdf.tryEmbedImage(ev.imageUrl);
      }
    }

    if (Array.isArray(chars.characters) && chars.characters.length > 0) {
      chapterNum += 1;
      pdf.writeSectionHeader(chapterNum, "Phase I • The Spark & Story", "Heroes & Party Roster");
      for (const ch of chars.characters) {
        if (dhMode) {
          const tr = ch.dhTraits || {};
          pdf.writeEntryBanner(
            ch.characterName || "Hero",
            [
              ch.dhLevel && `Level ${ch.dhLevel}`,
              ch.dhClass,
              ch.dhSubclass && `(${ch.dhSubclass})`,
              [ch.dhCommunity, ch.dhAncestry].filter(Boolean).join(" "),
              ch.dhPronouns
            ]
              .filter(Boolean)
              .join(" • ")
          );
          await pdf.tryEmbedImage(ch.imageUrl);
          pdf.writeStatBoxes([
            ["Agility", tr.agility || "+0"],
            ["Strength", tr.strength || "+0"],
            ["Finesse", tr.finesse || "+0"],
            ["Instinct", tr.instinct || "+0"],
            ["Presence", tr.presence || "+0"],
            ["Knowledge", tr.knowledge || "+0"]
          ]);
          pdf.writeStatBoxes([
            ["Evasion", ch.dhEvasion || "10"],
            ["Armor", ch.dhArmorScore || "0"],
            ["Hit Points", ch.dhHpTotal || "6"],
            ["Stress", ch.dhStressTotal || "6"],
            ["Thresholds", `${ch.dhThresholdMajor || "5"} / ${ch.dhThresholdSevere || "10"}`],
            ["Hope", `${Number(ch.dhHopeCount) ?? 2} / 6`]
          ]);

          const exps = (ch.dhExperiences || []).filter((e) => hasText(e.name));
          if (exps.length > 0) {
            pdf.writeField(
              "Experiences",
              exps.map((e) => `${e.name} (${e.modifier || "+2"})`).join("  •  ")
            );
          }

          const gearLines = [
            hasText(ch.dhPrimaryWeapon?.name) &&
              `Primary Weapon: ${ch.dhPrimaryWeapon.name} (${[ch.dhPrimaryWeapon.traitRange, ch.dhPrimaryWeapon.damageDice, ch.dhPrimaryWeapon.feature].filter(Boolean).join(" • ")})`,
            hasText(ch.dhSecondaryWeapon?.name) &&
              `Secondary Weapon: ${ch.dhSecondaryWeapon.name} (${[ch.dhSecondaryWeapon.traitRange, ch.dhSecondaryWeapon.damageDice, ch.dhSecondaryWeapon.feature].filter(Boolean).join(" • ")})`,
            hasText(ch.dhActiveArmor?.name) &&
              `Active Armor: ${ch.dhActiveArmor.name} (${[ch.dhActiveArmor.baseThresholds && `Thresholds ${ch.dhActiveArmor.baseThresholds}`, ch.dhActiveArmor.baseScore && `Score ${ch.dhActiveArmor.baseScore}`, ch.dhActiveArmor.feature].filter(Boolean).join(" • ")})`,
            `Gold: ${ch.dhGoldHandfuls || "0"} Handfuls, ${ch.dhGoldBags || "0"} Bags, ${ch.dhGoldChests || "0"} Chests`
          ].filter(Boolean);
          pdf.writeBulletList("Weapons, Armor & Gold", gearLines);

          if (Array.isArray(ch.dhDomainCards) && ch.dhDomainCards.length > 0) {
            pdf.writeBulletList(
              "Domain Cards",
              ch.dhDomainCards.map(
                (card) => `${card.name || "Card"} (${[card.domain, card.level, card.zone || "Loadout"].filter(Boolean).join(" • ")})${card.effect ? `: ${card.effect}` : ""}`
              )
            );
          }

          pdf.writeField("Class & Hope Features", ch.dhClassHopeFeature);
          pdf.writeField("Community & Ancestry Features", ch.dhHeritageFeatures);
          pdf.writeField("Party Connections & Session Zero", ch.dhConnectionsNotes);
          pdf.writeField("Inventory & Class Items", ch.equipment);
        } else if (pf1eMode) {
          pdf.writeEntryBanner(
            ch.characterName || "Hero",
            [
              ch.classAndLevel,
              ch.pf1eArchetype && `(${ch.pf1eArchetype})`,
              ch.pf1eSize,
              ch.race,
              ch.alignment,
              ch.pf1eDeity && `Deity: ${ch.pf1eDeity}`,
              ch.playerName && `Player: ${ch.playerName}`
            ]
              .filter(Boolean)
              .join(" • ")
          );
          await pdf.tryEmbedImage(ch.imageUrl);
          pdf.writeStatBoxes(
            [
              ["STR", ch.strength],
              ["DEX", ch.dexterity],
              ["CON", ch.constitution],
              ["INT", ch.intelligence],
              ["WIS", ch.wisdom],
              ["CHA", ch.charisma]
            ].map(([lbl, val]) => {
              const p = parseAbilityScore(val);
              return [lbl, p ? `${val} (${p.modStr})` : val || "10"];
            })
          );
          pdf.writeStatBoxes([
            ["AC / Touch / FF", `${ch.armorClass || "10"} / ${ch.pf1eTouchAc || "10"} / ${ch.pf1eFlatFootedAc || "10"}`],
            ["Hit Points", ch.hpMax ? `${ch.hpCurrent || ch.hpMax}/${ch.hpMax}` : "—"],
            ["Fort / Ref / Will", `${ch.pf1eFort || "+0"} / ${ch.pf1eRef || "+0"} / ${ch.pf1eWill || "+0"}`],
            ["BAB / CMB / CMD", `${ch.pf1eBab || "+0"} / ${ch.pf1eCmb || "+0"} / ${ch.pf1eCmd || "10"}`],
            ["Init / Speed", `${ch.initiative || "+0"} / ${ch.speed || "30 ft."}`]
          ]);

          const trainedSkills = PF1E_SKILLS.map((sk) => {
            const row = ch.pf1eSkills?.[sk.key];
            if (row && (parseFloat(row.ranks) > 0 || hasText(row.val))) {
              return `${sk.label} ${row.val || ""}${row.ranks ? ` (${row.ranks} rk)` : ""}`.trim();
            }
            return null;
          }).filter(Boolean);
          if (trainedSkills.length > 0) {
            pdf.writeField("Trained & Key Skills", trainedSkills.join(", "));
          }

          const attacks = (ch.attacks || []).filter((a) => hasText(a.name));
          if (attacks.length > 0) {
            pdf.writeBulletList(
              "Weapons & Iterative Attacks",
              attacks.map(
                (a) => `${a.name} (${a.atkBonus || "+0"}, ${a.damageType || ""}${a.critRange ? `, crit ${a.critRange}` : ""})`
              )
            );
          }

          const equippedSlots = PF1E_BODY_SLOTS.map((slotName) => {
            const itemVal = ch.pf1eBodySlots?.[slotName];
            return hasText(itemVal) ? `${slotName}: ${itemVal}` : null;
          }).filter(Boolean);
          if (equippedSlots.length > 0) {
            pdf.writeBulletList("Magic Item Body Slots", equippedSlots);
          }

          pdf.writeField("Class Features & Archetype Abilities", ch.classFeatures);
          pdf.writeField("Feats & Starting Traits", [ch.feats, ch.pf1eTrait1, ch.pf1eTrait2].filter(Boolean).join("\n"));
          pdf.writeField("Racial Traits", ch.racialTraits);
          pdf.writeField("Spellcasting & Spells", ch.spellNotes);
          pdf.writeField("Backpack, Gear & Coinage", [ch.equipment, `Coin: ${ch.cp || 0} CP, ${ch.sp || 0} SP, ${ch.gp || 0} GP, ${ch.pp || 0} PP`].filter(Boolean).join("\n"));
        } else {
          pdf.writeEntryBanner(
            ch.characterName || "Hero",
            [ch.classAndLevel, ch.race, ch.background, ch.alignment, ch.playerName && `Player: ${ch.playerName}`]
              .filter(Boolean)
              .join(" • ")
          );
          await pdf.tryEmbedImage(ch.imageUrl);
          pdf.writeStatBoxes(
            [
              ["STR", ch.strength],
              ["DEX", ch.dexterity],
              ["CON", ch.constitution],
              ["INT", ch.intelligence],
              ["WIS", ch.wisdom],
              ["CHA", ch.charisma]
            ].map(([lbl, val]) => {
              const p = parseAbilityScore(val);
              return [lbl, p ? `${val} (${p.modStr})` : val || "10"];
            })
          );
          pdf.writeStatBoxes([
            ["Armor Class", ch.armorClass || "—"],
            ["Hit Points", ch.hpMax ? `${ch.hpCurrent || ch.hpMax}/${ch.hpMax}` : "—"],
            ["Speed", ch.speed || "—"],
            ["Proficiency", ch.proficiencyBonus || "+2"],
            ["Passive Perc.", ch.passiveWisdom || "—"]
          ]);

          const attacks = (ch.attacks || []).filter((a) => hasText(a.name));
          if (attacks.length > 0) {
            pdf.writeBulletList(
              "Attacks & Cantrips",
              attacks.map((a) => `${a.name} (${a.atkBonus || "+0"}, ${a.damageType || ""})`)
            );
          }
          pdf.writeField("Class Features & Abilities", ch.classFeatures);
          pdf.writeField("Racial Traits & Feats", ch.racialTraits);
          pdf.writeField("Spellcasting Notes", ch.spellNotes);
          pdf.writeField("Equipment & Treasure", ch.equipment);
          pdf.writeField("Personality, Ideals, Bonds & Flaws", [ch.personalityTraits, ch.ideals, ch.bonds, ch.flaws].filter(Boolean).join("\n"));
        }
      }
    }

    if (hasNpcContent(npc)) {
      chapterNum += 1;
      pdf.writeSectionHeader(chapterNum, "Phase II • Cast & Factions", "Cast of Characters");
      pdf.writeField("Main Plot Cast Notes", npc.mainPlotNpcsNeeded);
      pdf.writeField("Town & Local Cast Notes", npc.townNpcsNeeded);
      pdf.writeField("Key vs. Supporting Roles", npc.importantVsMinorNpcs);

      const allNpcs = [
        ...(npc.keyNpcs || []).map((k) => ({ ...k, _role: "Major Ally / Rival" })),
        ...(npc.minorNpcs || []).map((m) => ({ ...m, _role: "Townsfolk / Contact" }))
      ];
      for (const person of allNpcs) {
        pdf.writeEntryBanner(
          person.name || person._role,
          [
            person._role,
            dhMode ? [person.dhCommunity, person.dhAncestry || person.race].filter(Boolean).join(" ") : person.race,
            person.profession,
            person.location
          ]
            .filter(Boolean)
            .join(" • ")
        );
        await pdf.tryEmbedImage(person.imageUrl);
        pdf.writeField("Appearance", person.appearance);
        pdf.writeField("Personality", person.personality);
        pdf.writeField("Motivation", person.motivation);
        pdf.writeField("Plot Hook", person.plotHook);
        pdf.writeField(dhMode ? "Experiences & Tactics" : "Languages", dhMode ? person.dhExperiences : person.languages);
        pdf.writeField("Equipment & Items", person.equipmentItems);
        pdf.writeField("Backstory", person.backstory);
      }
    }

    if (hasFactionContent(factions)) {
      chapterNum += 1;
      pdf.writeSectionHeader(chapterNum, "Phase II • Cast & Factions", "Factions & Rivalries");
      pdf.writeField("Faction Landscape", factions.opposingFactionsCount);
      pdf.writeField("Party Allegiances", factions.playersAlliedOrAgainst);
      pdf.writeField("Power Hierarchy", factions.factionsHierarchy);
      pdf.writeField("Main Plot Involvement", factions.mainQuestInteraction);
      pdf.writeField("Factions Summary", factions.factionsSummaryList);

      for (const f of factions.factions || []) {
        pdf.writeEntryBanner(
          f.factionName || "Faction",
          [f.leader && `Leader: ${f.leader}`, f.location, f.alignment].filter(Boolean).join(" • ")
        );
        await pdf.tryEmbedImage(f.imageUrl);
        pdf.writeField("Goal & Motivation", f.motivationGoal);
        pdf.writeField("Description & Methods", f.description);
        pdf.writeField("Allies", f.allies);
        pdf.writeField("Enemies", f.enemies);
        pdf.writeField("Characteristics & Symbols", f.characteristics);
        pdf.writeField("Key Members & Roles", f.keyMembersRoles);
      }
    }

    if (hasWebsContent(websDoc)) {
      chapterNum += 1;
      pdf.writeSectionHeader(chapterNum, "Phase II • Cast & Factions", "Relationship Webs");
      for (const web of websDoc.webs || []) {
        const wNodes = Array.isArray(web.nodes) ? web.nodes : [];
        const wConns = Array.isArray(web.connections) ? web.connections : [];
        if (wNodes.length === 0 && wConns.length === 0) continue;
        const nameById = new Map(wNodes.map((n) => [n.id, n.name || "Unknown"]));
        pdf.writeEntryBanner(
          web.name || "Relationship Web",
          `${wNodes.length} entity node(s) • ${wConns.length} connection(s)`
        );
        if (wNodes.length > 0) {
          pdf.writeField(
            "Entities",
            wNodes
              .map((n) => {
                const parentName = n.parent ? nameById.get(n.parent) : "";
                return parentName ? `${n.name || "Unknown"} (inside ${parentName})` : n.name || "Unknown";
              })
              .join(", ")
          );
        }
        if (wConns.length > 0) {
          pdf.writeField(
            "Connections",
            wConns
              .map((c) => {
                const s = nameById.get(c.source) || "Unknown";
                const t = nameById.get(c.target) || "Unknown";
                const lbl = c.label ? ` "${c.label}"` : "";
                return `${s} → [${c.type || "ally"}]${lbl} → ${t}`;
              })
              .join("\n")
          );
        }
      }
    }

    if (hasEnemiesContent(enemies)) {
      chapterNum += 1;
      pdf.writeSectionHeader(chapterNum, "Phase II • Cast & Factions", "Villains & Threats");
      pdf.writeField("Primary Antagonist / Mastermind", enemies.mainVillain);
      pdf.writeField("Motivation & Endgame", enemies.villainMotivation);
      pdf.writeField("Chain of Command", enemies.enemyHierarchy);
      pdf.writeField("Allied Threats", enemies.alliedEnemiesList);

      for (const en of enemies.enemies || []) {
        if (dhMode) {
          pdf.writeEntryBanner(
            en.name || "Adversary",
            [en.tier, en.adversaryType, en.battlePoints && `${en.battlePoints} BP`].filter(Boolean).join(" • ")
          );
          await pdf.tryEmbedImage(en.imageUrl);
          pdf.writeStatBoxes([
            ["Difficulty", en.difficulty || "12"],
            ["Thresholds", `${en.thresholdMajor || "6"} / ${en.thresholdSevere || "12"}`],
            ["Hit Points", en.hitPoints || "5"],
            ["Stress", en.stress || "3"],
            ["Attack", `${en.attackMod || "+1"} (${en.rangeBand || "Melee"})`]
          ]);
          pdf.writeField("Weapon & Damage", [en.weaponName, en.damageDice].filter(Boolean).join(" — "));
          pdf.writeField("Motives & Tactics", en.motivesTactics);
          pdf.writeField("Experiences", en.experiences);
          pdf.writeField("Features & Fear Moves", en.traitsDescription);
          pdf.writeField("Loot & Salvage", en.droppedLoot);
        } else if (pf1eMode) {
          pdf.writeEntryBanner(
            en.name || "Creature",
            [en.challenge, en.alignment, en.size, en.creatureType].filter(Boolean).join(" • ")
          );
          await pdf.tryEmbedImage(en.imageUrl);
          pdf.writeStatBoxes([
            ["AC / Touch / FF", `${en.armorClass || "10"} / ${en.pf1eTouchAc || "10"} / ${en.pf1eFlatFootedAc || "10"}`],
            ["Hit Points", en.hitPoints || "—"],
            ["Fort / Ref / Will", `${en.pf1eFort || "+0"} / ${en.pf1eRef || "+0"} / ${en.pf1eWill || "+0"}`],
            ["BAB / CMB / CMD", `${en.pf1eBab || "+0"} / ${en.pf1eCmb || "+0"} / ${en.pf1eCmd || "10"}`]
          ]);
          pdf.writeField("Init, Senses & Aura", [en.pf1eInit && `Init ${en.pf1eInit}`, en.senses, en.pf1eAura && `Aura ${en.pf1eAura}`].filter(Boolean).join(" • "));
          pdf.writeField("Defense Details", [en.pf1eAcBreakdown, en.pf1eDr, en.pf1eSr, en.damageImmunities && `Immune ${en.damageImmunities}`, en.damageResistances].filter(Boolean).join(" | "));
          pdf.writeField("Speed & Space/Reach", [en.speed, en.pf1eSpaceReach].filter(Boolean).join(" • "));
          pdf.writeField("Melee", en.actions);
          pdf.writeField("Ranged", en.pf1eRanged);
          pdf.writeField("Special Attacks & Tactics", en.traitsDescription);
          pdf.writeField("Spell-Like Abilities & Spells", en.pf1eSpells);
          pdf.writeField("Feats, Skills & Special Qualities", [en.pf1eFeats && `Feats: ${en.pf1eFeats}`, en.skills && `Skills: ${en.skills}`, en.languages && `Languages: ${en.languages}`, en.pf1eSq && `SQ: ${en.pf1eSq}`].filter(Boolean).join("\n"));
          pdf.writeField("Ecology & Treasure", [en.pf1eEnvironment && `Environment: ${en.pf1eEnvironment}`, en.pf1eOrganization && `Organization: ${en.pf1eOrganization}`, en.droppedLoot && `Treasure: ${en.droppedLoot}`].filter(Boolean).join("\n"));
        } else {
          pdf.writeEntryBanner(
            en.name || "Threat",
            [en.size, en.creatureType, en.alignment, en.challenge].filter(Boolean).join(" • ")
          );
          await pdf.tryEmbedImage(en.imageUrl);
          pdf.writeStatBoxes([
            ["Armor Class", en.armorClass || "—"],
            ["Hit Points", en.hitPoints || "—"],
            ["Speed", en.speed || "—"],
            ["Challenge", en.challenge || "—"]
          ]);
          pdf.writeField("Saving Throws & Defenses", [en.savingThrows, en.damageResistances, en.damageImmunities, en.conditionImmunities].filter(Boolean).join(" | "));
          pdf.writeField("Skills, Senses & Languages", [en.skills, en.senses, en.languages].filter(Boolean).join(" | "));
          pdf.writeField("Traits & Passives", en.traitsDescription);
          pdf.writeField("Actions", en.actions);
          if (dndMode) {
            pdf.writeField("Bonus Actions & Reactions", en.bonusReactions);
            pdf.writeField("Legendary & Lair Actions", en.legendaryActions);
          }
          pdf.writeField("Dropped Loot", en.droppedLoot);
        }
      }
    }

    if (hasSettingContent(setting)) {
      const normSetting = normalizeSettingHierarchy(JSON.parse(JSON.stringify(setting || {})));
      const primaryWorldName = normSetting.worlds?.[0]?.worldName || normSetting.worldName;
      chapterNum += 1;
      pdf.writeSectionHeader(
        chapterNum,
        "Phase III • The Living World",
        primaryWorldName ? `Atlas & Realms: ${primaryWorldName}` : "Atlas & Realms"
      );

      const atlasHasData = hasAtlasContent(atlas);
      const atlasMaps = Array.isArray(atlas.maps) ? atlas.maps : [];

      for (const w of normSetting.worlds || []) {
        if ((normSetting.worlds || []).length > 1 || w.worldName) {
          pdf.writeEntryBanner(`World: ${w.worldName || "Primary World"}${w.worldType ? ` (${w.worldType})` : ""}`);
        }
        pdf.writeField("Time Period & Genre", w.timePeriod);
        pdf.writeField("Terrain & Geography", w.terrain);
        pdf.writeField("Governance & Politics", w.governmentSystem);
        pdf.writeField("Languages & Naming", w.languageAndNaming);
        pdf.writeField("General Culture", w.generalCulture);
        pdf.writeField("World Characteristics", w.worldCharacteristics);
        pdf.writeField("Current Events", w.currentEvents);
        pdf.writeField("Magic System", w.magicSystem);
        pdf.writeField("Technological Level", w.technologicalLevel);
        pdf.writeField("Peoples & Ancestries", w.races);
        pdf.writeField("Currency & Economy", w.currencyEconomy);
        pdf.writeField("Flora & Fauna", [w.animalLife, w.plantLife].filter(Boolean).join("\n"));
        pdf.writeField("Environmental Phenomena & Disasters", [w.environmentalBuffs, w.naturalDisasters].filter(Boolean).join("\n"));
        pdf.writeField("Social Hierarchy & Underworld", [w.socialStatus, w.gangsCrime].filter(Boolean).join("\n"));
        pdf.writeField("Notes", w.notes);
        const wUrl = (w.worldMapUrl || "").trim();
        const mapAlreadyInAtlas = wUrl && atlasMaps.some((m) => (m.url || "").trim() === wUrl);
        if (wUrl && !mapAlreadyInAtlas) {
          await pdf.tryEmbedImage(wUrl);
        }
        if (!atlasHasData) {
          pdf.writeField("Realm Map Notes", w.worldMapNotes);
        }
      }

      for (const r of normSetting.regions || []) {
        const path = formatLocationPathString(normSetting, "regions", r);
        pdf.writeEntryBanner(`Region: ${r.name || "Unnamed Region"}${path ? ` — [${path}]` : ""}`);
        await pdf.tryEmbedImage(r.mapUrl);
        pdf.writeField("Region Type", r.regionType);
        pdf.writeField("Climate & Geography", r.climateTerrain);
        pdf.writeField("Characteristics & Wonders", r.characteristics);
        pdf.writeField("Flora, Fauna & Hazards", [r.floraFauna, r.naturalHazards].filter(Boolean).join("\n"));
        pdf.writeField("Magic & Leylines", r.magicPhenomena);
        pdf.writeField("Travel Routes", r.travelRoutes);
        pdf.writeField("History", r.history);
        pdf.writeField("Rumors & Hooks", r.rumors);
        pdf.writeField("Notes", r.notes);
      }

      for (const k of normSetting.kingdoms || []) {
        const path = formatLocationPathString(normSetting, "kingdoms", k);
        pdf.writeEntryBanner(`${k.realmType || "Realm"}: ${k.name || "Unnamed Realm"}${path ? ` — [${path}]` : ""}`);
        await pdf.tryEmbedImage(k.kingdomMapUrl);
        pdf.writeField("Characteristics", k.characteristics);
        pdf.writeField("Government & Laws", [k.government, k.laws].filter(Boolean).join("\n"));
        pdf.writeField("Key Leaders & NPCs", k.keyNpcs);
        pdf.writeField("History", k.history);
        pdf.writeField("Local Rumors", k.rumors);
        pdf.writeField("Notes", k.notes || k.settlements);
      }

      for (const t of normSetting.towns || []) {
        const path = formatLocationPathString(normSetting, "towns", t);
        pdf.writeEntryBanner(`${t.settlementType || "Settlement"}: ${t.name || "Unnamed Settlement"}${path ? ` — [${path}]` : ""}`);
        await pdf.tryEmbedImage(t.townMapUrl);
        pdf.writeField("Population", t.population);
        pdf.writeField("Atmosphere & Defenses", t.notableLocations);
        pdf.writeField("Key Locals", t.keyNpcs);
        pdf.writeField("Leadership & Laws", [t.localGovernment, t.laws].filter(Boolean).join("\n"));
        pdf.writeField("Economy & Demographics", [t.socialEconomic, t.racesLanguages].filter(Boolean).join("\n"));
        pdf.writeField("Local History", t.localHistory);
        pdf.writeField("Tavern Rumors", t.rumors);
        pdf.writeField("Notes", t.notes);
      }

      for (const d of normSetting.districts || []) {
        const path = formatLocationPathString(normSetting, "districts", d);
        pdf.writeEntryBanner(`${d.districtType || "District"}: ${d.name || "Unnamed District"}${path ? ` — [${path}]` : ""}`);
        await pdf.tryEmbedImage(d.mapUrl);
        pdf.writeField("Atmosphere & Sights", d.atmosphere);
        pdf.writeField("Key Figures / Guardians", d.keyNpcs);
        pdf.writeField("Controlling Factions", d.factionsPresence);
        pdf.writeField("Notable Spots", d.notableSpots);
        pdf.writeField("Hazards & Secrets", d.hazardsSecrets);
        pdf.writeField("History", d.history);
        pdf.writeField("Rumors", d.rumors);
        pdf.writeField("Notes", d.notes);
      }

      if (Array.isArray(normSetting.markets) && normSetting.markets.length > 0) {
        pdf.writeEntryBanner("Streets, Taverns, Shops & Buildings");
        pdf.writeBulletList(
          "",
          normSetting.markets.map((m) => {
            const path = formatLocationPathString(normSetting, "markets", m) || m.townLocation;
            const meta = [m.localeType, m.traderName, path].filter(Boolean).join(" • ");
            const body = [m.atmosphere, m.secretsRumors, m.itemsAndPrices, m.notes].filter(Boolean).join(" | ");
            return `${m.marketName || "Location"}${meta ? ` (${meta})` : ""}${body ? ` — ${body}` : ""}`;
          })
        );
      }
    }

    if (hasAtlasContent(atlas)) {
      chapterNum += 1;
      pdf.writeSectionHeader(chapterNum, "Phase III • The Living World", "Interactive Atlas & Travel Routes");
      const maps = Array.isArray(atlas.maps) ? atlas.maps : [];
      const pins = Array.isArray(atlas.pins) ? atlas.pins : [];
      const routes = Array.isArray(atlas.routes) ? atlas.routes : [];
      const atlasNotes =
        typeof atlas.worldMapNotes === "string" && atlas.worldMapNotes.trim()
          ? atlas.worldMapNotes
          : setting.worldMapNotes;

      for (const m of maps) {
        const mapId = m.id || "default-world";
        const mapPins = pins.filter((p) => (p.mapId || "default-world") === mapId);
        const mapRoutes = routes.filter((r) => (r.mapId || "default-world") === mapId);
        const scaleLabel = m.milesPerSquare
          ? `Scale: ${m.milesPerSquare} ${m.unit || "Miles"} / sq`
          : "";
        pdf.writeEntryBanner(
          m.name || "Atlas Map",
          [scaleLabel, `${mapPins.length} pin(s)`, `${mapRoutes.length} route(s)`].filter(Boolean).join(" • ")
        );
        if (hasText(m.url) && !String(m.url).includes("transparenttextures.com/patterns/aged-paper.png")) {
          await pdf.tryEmbedImage(m.url);
        }
        if (mapPins.length > 0) {
          pdf.writeBulletList(
            "Map Pins & Landmarks",
            mapPins.map(
              (p) => `${p.customLabel || "Map Pin"}${p.note ? ` — ${p.note}` : ""}`
            )
          );
        }
        if (mapRoutes.length > 0) {
          pdf.writeBulletList(
            "Saved Travel Routes",
            mapRoutes.map((r) => {
              const stopList = Array.isArray(r.stops) && r.stops.length > 0
                ? ` — Stops: ${r.stops.map((s) => `${s.desc || "Stop"} (${s.hours || 0}h)`).join(", ")}`
                : "";
              return `${r.name || "Unnamed Route"}: ${r.distance || 0} ${r.unit || "Miles"}${
                r.travelTime ? ` (Est. ${r.travelTime})` : ""
              }${stopList}`;
            })
          );
        }
      }

      if (hasText(atlasNotes)) {
        pdf.writeField("Geography, Landmarks & Travel Scale Notes", atlasNotes);
      }
    }

    if (hasDeitiesContent(deities)) {
      chapterNum += 1;
      pdf.writeSectionHeader(chapterNum, "Phase III • The Living World", "Pantheons & Mythos");
      pdf.writeField("Role of Faith in the Story", deities.religionEssentialToPlot);
      pdf.writeField("Pantheon Scope", deities.godsCountFocus);
      pdf.writeField("Player Devotion", deities.playersNeedFollowers);
      pdf.writeField("Pantheon Overview", deities.godsAndCharacteristicsOverview);

      for (const d of deities.deities || []) {
        pdf.writeEntryBanner(
          d.name || "Deity",
          [d.alignment, d.domain].filter(Boolean).join(" • ")
        );
        await pdf.tryEmbedImage(d.imageUrl);
        pdf.writeField("Titles", d.titles);
        pdf.writeField("Holy Symbol & Tenets", d.symbolTenets);
        pdf.writeField("Characteristics & Dogma", d.characteristics);
        pdf.writeField("Temples & Sacred Sites", d.templeLocations);
        pdf.writeField("Sacred Symbols", d.alignedSymbols);
      }
    }

    if (hasItemsContent(items)) {
      chapterNum += 1;
      pdf.writeSectionHeader(
        chapterNum,
        "Phase III • The Living World",
        dhMode ? "Vault of Treasures & Domain Cards" : "Vault of Treasures & Spells"
      );
      if (Array.isArray(items.items) && items.items.length > 0) {
        pdf.writeEntryBanner("Relics & Curiosities");
        pdf.writeBulletList(
          "",
          items.items.map((it) => {
            const meta = pf1eMode
              ? [it.pf1ePrice, it.pf1eSlot, it.pf1eCasterLevel, it.pf1eAura].filter(Boolean).join(", ")
              : dndMode && it.rarity
              ? `${it.rarity}${it.requiresAttunement ? ", Attunement" : ""}`
              : "";
            return `${it.name || "Item"}${meta ? ` (${meta})` : ""}${it.description ? `: ${it.description}` : ""}`;
          })
        );
      }
      if (Array.isArray(items.armor) && items.armor.length > 0) {
        pdf.writeEntryBanner("Armor & Wardings");
        pdf.writeBulletList(
          "",
          items.armor.map((arm) => {
            const meta = pf1eMode
              ? [
                  arm.ac && `Bonus ${arm.ac}`,
                  arm.pf1eMaxDex && `Max Dex ${arm.pf1eMaxDex}`,
                  arm.pf1eAcp && `ACP ${arm.pf1eAcp}`,
                  arm.pf1eSpellFailure && `ASF ${arm.pf1eSpellFailure}`,
                  arm.cost
                ]
                  .filter(Boolean)
                  .join(" • ")
              : [arm.ac && (dhMode ? `Score ${arm.ac}` : `AC ${arm.ac}`), arm.cost].filter(Boolean).join(" • ");
            return `${arm.nameLevel || "Armor"}${meta ? ` (${meta})` : ""}${arm.description ? `: ${arm.description}` : ""}`;
          })
        );
      }
      if (Array.isArray(items.weapons) && items.weapons.length > 0) {
        pdf.writeEntryBanner("Armory & Weapons");
        pdf.writeBulletList(
          "",
          items.weapons.map((wpn) => {
            const meta = pf1eMode
              ? [wpn.damage, wpn.pf1eCrit, wpn.pf1eDmgType, wpn.pf1eRange, wpn.pf1ePrice].filter(Boolean).join(" • ")
              : [wpn.damage, dhMode && wpn.dhTrait, dhMode && wpn.dhRange].filter(Boolean).join(" • ");
            return `${wpn.nameLevel || "Weapon"}${meta ? ` (${meta})` : ""}${wpn.description ? `: ${wpn.description}` : ""}`;
          })
        );
      }
      if (Array.isArray(items.spells) && items.spells.length > 0) {
        pdf.writeEntryBanner(dhMode ? "Domain Cards & Grimoires" : "Grimoire & Spells");
        pdf.writeBulletList(
          "",
          items.spells.map((spl) => {
            const meta = dhMode
              ? [spl.dhDomain, spl.spellLevel, spl.dhCardType, spl.damage].filter(Boolean).join(" • ")
              : pf1eMode
              ? [spl.spellLevel, spl.school, spl.castingTime, spl.range, spl.pf1eSave && `Save: ${spl.pf1eSave}`, spl.pf1eSr && `SR: ${spl.pf1eSr}`]
                  .filter(Boolean)
                  .join(" • ")
              : [spl.spellLevel, spl.school, spl.castingTime, spl.range].filter(Boolean).join(" • ");
            return `${spl.nameLevel || "Spell"} (${meta})${spl.description ? `: ${spl.description}` : ""}`;
          })
        );
      }
    }

    if (Array.isArray(sessions.sessions) && sessions.sessions.length > 0) {
      chapterNum += 1;
      pdf.writeSectionHeader(chapterNum, "Phase IV • At the Table", "Chronicle & Session Recaps");
      for (const s of sessions.sessions) {
        pdf.writeEntryBanner(
          s.sessionTitle || "Session Recap",
          [s.date, s.time, s.length].filter(Boolean).join(" • ")
        );
        await pdf.tryEmbedImage(s.imageUrl);
        const events = (s.events || []).filter((e) => hasText(e.text));
        if (events.length > 0) {
          pdf.writeBulletList(
            "Key Session Events",
            events.map((ev) => `${ev.completed ? "[✓] " : ""}${ev.text.trim()}`)
          );
        }
        pdf.writeField("Session Notes & Cliffhangers", s.notes);
      }
    }

    if (hasInitiativeContent(initiative)) {
      chapterNum += 1;
      pdf.writeSectionHeader(
        chapterNum,
        "Phase IV • At the Table",
        dhMode ? "Encounter & Spotlight Board" : "Encounter & Initiative Roster"
      );
      const pcs = (initiative.pcNpcs || []).filter((p) => hasText(p.name));
      const foes = (initiative.enemies || []).filter((e) => hasText(e.name));
      if (pcs.length > 0) {
        pdf.writeBulletList(
          "Party & Allies",
          pcs.map((p) =>
            dhMode
              ? `${p.name} — Evasion ${p.ac || "10"}, HP ${p.hp || "6"}`
              : pf1eMode
              ? `${p.name} — Init ${p.initiative || "0"}, AC ${p.ac || "—"}/${p.pf1eTouchAc || "—"}/${p.pf1eFlatFootedAc || "—"}, CMD ${p.pf1eCmd || "—"}, HP ${p.hp || "—"}`
              : `${p.name} — Init ${p.initiative || "0"}, AC ${p.ac || "—"}, HP ${p.hp || "—"}`
          )
        );
      }
      if (foes.length > 0) {
        pdf.writeBulletList(
          dhMode ? "Adversaries" : "Enemies",
          foes.map((e) =>
            dhMode
              ? `${e.name} — Diff ${e.ac || "12"}, HP ${e.hp || "5"}`
              : pf1eMode
              ? `${e.name} — Init ${e.initiative || "0"}, AC ${e.ac || "—"}/${e.pf1eTouchAc || "—"}/${e.pf1eFlatFootedAc || "—"}, CMD ${e.pf1eCmd || "—"}, HP ${e.hp || "—"}`
              : `${e.name} — Init ${e.initiative || "0"}, AC ${e.ac || "—"}, HP ${e.hp || "—"}`
          )
        );
      }
      await pdf.tryEmbedImage(initiative.battleMapUrl);
    }

    if (hasEncountersContent(encounters)) {
      chapterNum += 1;
      pdf.writeSectionHeader(chapterNum, "Phase IV • At the Table", "Journeys & Encounters — Random Tables");
      const rows = (encounters.rows || []).filter((r) => hasText(r.day) || hasText(r.night) || hasText(r.enemies));
      pdf.writeBulletList(
        "Day & Night Encounter Table",
        rows.map((r) => `[Day: ${r.day || "—"} | Night: ${r.night || "—"}] ${r.enemies || ""}`)
      );
    }

    if (hasTravelContent(travel)) {
      chapterNum += 1;
      pdf.writeSectionHeader(chapterNum, "Phase IV • At the Table", "Journeys & Encounters — Weather & Biomes");
      await pdf.tryEmbedImage(travel.travelMapUrl);
      const groups = [
        ["weatherSpringDay", "Mild Season — Day Weather"],
        ["weatherSpringNight", "Mild Season — Night Weather"],
        ["weatherWinterDay", "Winter — Day Weather"],
        ["weatherWinterNight", "Winter — Night Weather"],
        ["terrainForestPlains", "Forest / Plains / Hills"],
        ["terrainMountains", "Mountains / High Passes"],
        ["terrainUnderground", "Underground / Caverns"],
        ["terrainTundraSnow", "Tundra / Snow"],
        ["huntingSuccess", "Foraging & Hunt (Success)"],
        ["huntingFailure", "Foraging & Hunt (Complication)"],
        ["discoverySuccess", "Landmarks & Ruins (Success)"],
        ["discoveryFailure", "Landmarks & Ruins (Complication)"],
        ["campingSuccess", "Making Camp (Success)"],
        ["campingFailure", "Making Camp (Complication)"],
        ["explorationSuccess", "Wayfinding (Success)"],
        ["explorationFailure", "Wayfinding (Complication)"],
        ["npcSuccess", "Wayfarers (Friendly)"],
        ["npcFailure", "Wayfarers (Complication)"],
        ["bardSuccess", "Tavern Tales (Triumph)"],
        ["bardFailure", "Tavern Tales (Tough Crowd)"]
      ];
      groups.forEach(([key, label]) => {
        const filled = (travel[key] || []).filter((r) => hasText(r.condition) || hasText(r.event) || hasText(r.result));
        if (filled.length > 0) {
          pdf.writeBulletList(
            label,
            filled.map(
              (r) => `Roll ${r.roll}: ${r.condition || r.event || ""}${r.check ? ` (${r.check})` : ""}${r.result ? ` → ${r.result}` : ""}`
            )
          );
        }
      });
    }

    if (miscNotesList.length > 0) {
      chapterNum += 1;
      pdf.writeSectionHeader(chapterNum, "Appendix", "GM Scratchpads & Miscellaneous Notes");
      miscNotesList.forEach((n) => {
        pdf.writeField(n.chapter, n.text);
      });
    }

    const safeSlug = String(camp.title || "Campaign_Tome")
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "");
    pdf.doc.save(`${safeSlug || "Campaign"}_Campaign_Tome.pdf`);

    if (triggerBtn) {
      triggerBtn.innerHTML = `<i data-lucide="check" class="w-4 h-4"></i><span>PDF Downloaded!</span>`;
      if (window.lucide) window.lucide.createIcons();
      setTimeout(() => {
        if (triggerBtn) {
          triggerBtn.disabled = false;
          triggerBtn.innerHTML = originalHtml;
          if (window.lucide) window.lucide.createIcons();
        }
      }, 2200);
    }
  } catch (err) {
    console.error("PDF export failed:", err);
    if (triggerBtn) {
      triggerBtn.disabled = false;
      triggerBtn.innerHTML = `<i data-lucide="alert-circle" class="w-4 h-4"></i><span>Export Failed — Retry</span>`;
      if (window.lucide) window.lucide.createIcons();
    }
  }
}

// ============================================================================
// PRESENCE HELPERS
// ============================================================================

function hasText(val) {
  return typeof val === "string" ? val.trim().length > 0 : Boolean(val);
}

function hasAnyField(obj, keys) {
  if (!obj) return false;
  return keys.some((k) => hasText(obj[k]));
}

function hasCampaignFrameContent(plot, setting) {
  return (
    hasAnyField(plot, [
      "frameName",
      "framePitch",
      "frameToneFeel",
      "frameThemes",
      "frameTouchstones",
      "framePlayerPrinciples",
      "frameGmPrinciples",
      "frameHeritageGuidance",
      "frameDistinctions",
      "frameIncitingIncident",
      "frameCustomMechanics",
      "frameMapUrl",
      "frameMapLandmarks"
    ]) ||
    hasAnyField(setting, [
      "dhFramePitch",
      "dhFrameToneFeel",
      "dhFrameThemes",
      "dhFrameTouchstones",
      "dhFrameDistinctions",
      "dhFrameIncitingIncident",
      "dhFrameMechanics",
      "dhFrameSessionZero"
    ]) ||
    (Array.isArray(plot.frameClocks) && plot.frameClocks.length > 0) ||
    (Array.isArray(plot.frameSessionZero) &&
      plot.frameSessionZero.some((q) => hasText(q.question) || hasText(q.answer)))
  );
}

function hasPlotContent(plot) {
  return (
    hasAnyField(plot, [
      "apocalypticEvent",
      "eventCause",
      "eventMotivation",
      "howToStop",
      "escalationPlotPoints",
      "centralTensionSynopsis"
    ]) ||
    (Array.isArray(plot.adventures) && plot.adventures.length > 0)
  );
}

function hasNpcContent(npc) {
  return (
    hasAnyField(npc, ["mainPlotNpcsNeeded", "townNpcsNeeded", "importantVsMinorNpcs"]) ||
    (Array.isArray(npc.keyNpcs) && npc.keyNpcs.length > 0) ||
    (Array.isArray(npc.minorNpcs) && npc.minorNpcs.length > 0)
  );
}

function hasFactionContent(factions) {
  return (
    hasAnyField(factions, [
      "opposingFactionsCount",
      "playersAlliedOrAgainst",
      "factionsHierarchy",
      "factionsSummaryList",
      "mainQuestInteraction"
    ]) ||
    (Array.isArray(factions.factions) && factions.factions.length > 0)
  );
}

function hasWebsContent(websDoc) {
  return (
    Array.isArray(websDoc?.webs) &&
    websDoc.webs.some(
      (w) => (Array.isArray(w.nodes) && w.nodes.length > 0) || (Array.isArray(w.connections) && w.connections.length > 0)
    )
  );
}

function hasEnemiesContent(enemies) {
  return (
    hasAnyField(enemies, [
      "mainVillain",
      "villainMotivation",
      "enemyHierarchy",
      "alliedEnemiesList"
    ]) ||
    (Array.isArray(enemies.enemies) && enemies.enemies.length > 0)
  );
}

function hasSettingContent(setting) {
  return (
    hasAnyField(setting, [
      "worldName",
      "timePeriod",
      "terrain",
      "governmentSystem",
      "languageAndNaming",
      "generalCulture",
      "worldbuildingPrompts",
      "worldCharacteristics",
      "kingdomsSummary",
      "currentEvents",
      "environmentalBuffs",
      "naturalDisasters",
      "animalLife",
      "plantLife",
      "natureNotes",
      "diseasesIllnesses",
      "magicSystem",
      "technologicalLevel",
      "races",
      "arcanaNotes",
      "politicalFactions",
      "languages",
      "importsExports",
      "currencyEconomy",
      "economyNotes",
      "deities",
      "religionsCults",
      "gangsCrime",
      "socialStatus",
      "societyNotes",
      "worldMapUrl",
      "worldMapNotes"
    ]) ||
    (Array.isArray(setting.worlds) && setting.worlds.length > 0) ||
    (Array.isArray(setting.regions) && setting.regions.length > 0) ||
    (Array.isArray(setting.kingdoms) && setting.kingdoms.length > 0) ||
    (Array.isArray(setting.towns) && setting.towns.length > 0) ||
    (Array.isArray(setting.districts) && setting.districts.length > 0) ||
    (Array.isArray(setting.markets) && setting.markets.length > 0)
  );
}

function hasAtlasContent(atlas) {
  if (!atlas || typeof atlas !== "object") return false;
  const maps = Array.isArray(atlas.maps) ? atlas.maps : [];
  const pins = Array.isArray(atlas.pins) ? atlas.pins : [];
  const routes = Array.isArray(atlas.routes) ? atlas.routes : [];
  const stickers = Array.isArray(atlas.stickers) ? atlas.stickers : [];
  const hasCustomMap =
    maps.length > 1 ||
    maps.some(
      (m) =>
        hasText(m.url) &&
        !String(m.url).includes("transparenttextures.com/patterns/aged-paper.png")
    );
  return hasCustomMap || pins.length > 0 || routes.length > 0 || stickers.length > 0 || hasText(atlas.worldMapNotes);
}

function hasDeitiesContent(deities) {
  return (
    hasAnyField(deities, [
      "religionEssentialToPlot",
      "godsCountFocus",
      "playersNeedFollowers",
      "godsAndCharacteristicsOverview"
    ]) ||
    (Array.isArray(deities.deities) && deities.deities.length > 0)
  );
}

function hasItemsContent(items) {
  return (
    (Array.isArray(items.items) && items.items.length > 0) ||
    (Array.isArray(items.armor) && items.armor.length > 0) ||
    (Array.isArray(items.weapons) && items.weapons.length > 0) ||
    (Array.isArray(items.spells) && items.spells.length > 0)
  );
}

function hasInitiativeContent(init) {
  const hasPcs = Array.isArray(init.pcNpcs) && init.pcNpcs.some((r) => hasText(r.name));
  const hasFoes = Array.isArray(init.enemies) && init.enemies.some((r) => hasText(r.name));
  return hasPcs || hasFoes || hasText(init.battleMapUrl);
}

function hasEncountersContent(enc) {
  return (
    Array.isArray(enc.rows) &&
    enc.rows.some((r) => hasText(r.day) || hasText(r.night) || hasText(r.enemies))
  );
}

function hasTravelContent(travel) {
  const tableKeys = [
    "weatherSpringDay",
    "weatherSpringNight",
    "weatherWinterDay",
    "weatherWinterNight",
    "terrainForestPlains",
    "terrainMountains",
    "terrainUnderground",
    "terrainTundraSnow",
    "huntingSuccess",
    "huntingFailure",
    "discoverySuccess",
    "discoveryFailure",
    "campingSuccess",
    "campingFailure",
    "explorationSuccess",
    "explorationFailure",
    "npcSuccess",
    "npcFailure",
    "bardSuccess",
    "bardFailure"
  ];
  const anyTableRow = tableKeys.some(
    (k) =>
      Array.isArray(travel[k]) &&
      travel[k].some((r) => hasText(r.condition) || hasText(r.event) || hasText(r.result))
  );
  return anyTableRow || hasText(travel.travelMapUrl);
}

function collectAllMiscNotes(entities) {
  const notes = [];
  const labelMap = {
    "campaign-setting": "Atlas & Realms",
    "plot-adventures": "Premise & Story Arcs",
    "character-sheets": "Heroes & Party Roster",
    "npc": "Cast of Characters",
    "faction": "Factions & Rivalries",
    "enemies": "Villains & Threats",
    "deities": "Pantheons & Mythos",
    "item-list": "Vault of Treasures",
    "session-log": "Chronicle & Recaps",
    "initiative-tracker": "Encounter & Spotlight Board",
    "random-encounters": "Journeys & Encounters (Random Tables)",
    "overland-travel": "Journeys & Encounters"
  };

  Object.entries(labelMap).forEach(([type, label]) => {
    const doc = entities.find((e) => e.type === type);
    const miscDoc = entities.find((e) => e.type === `${type}-misc`);
    const combined = [doc?.systemData?.miscNotes, miscDoc?.content]
      .filter((t) => hasText(t))
      .map((t) => t.trim())
      .join("\n\n");
    if (combined) {
      notes.push({ chapter: label, text: combined });
    }
  });

  return notes;
}

// ============================================================================
// SECTION RENDERERS
// ============================================================================

function renderFieldBlock(label, text, fullWidth = false) {
  if (!hasText(text)) return "";
  return `
    <div class="${fullWidth ? "col-span-full" : ""} space-y-1">
      <div class="text-[11px] font-bold uppercase tracking-wider text-amber-300">${escapeHtml(label)}</div>
      <div class="text-xs sm:text-sm text-slate-100 leading-relaxed whitespace-pre-line">${escapeHtml(text.trim())}</div>
    </div>
  `;
}

function renderImageBlock(url, altText) {
  if (!includeMediaInReader || !hasText(url)) return "";
  return `
    <div class="my-3 text-center">
      <img src="${escapeHtml(url.trim())}" alt="${escapeHtml(altText)}"
        class="max-h-80 mx-auto rounded-xl border border-slate-700 object-contain"
        onerror="this.style.display='none'" />
    </div>
  `;
}

function renderCampaignFrameSection(plot, setting) {
  const pitch = plot.framePitch || setting.dhFramePitch;
  const tone = plot.frameToneFeel || setting.dhFrameToneFeel;
  const themes = plot.frameThemes || setting.dhFrameThemes;
  const touchstones = plot.frameTouchstones || setting.dhFrameTouchstones;
  const distinctions = plot.frameDistinctions || setting.dhFrameDistinctions;
  const incident = plot.frameIncitingIncident || setting.dhFrameIncitingIncident;
  const mechanics = plot.frameCustomMechanics || setting.dhFrameMechanics;
  const complexity = Math.max(1, Math.min(4, Number(plot.frameComplexity) || 1));
  const clocks = Array.isArray(plot.frameClocks) ? plot.frameClocks : [];
  const s0 = Array.isArray(plot.frameSessionZero)
    ? plot.frameSessionZero.filter((q) => hasText(q.question) || hasText(q.answer))
    : [];

  return `
    <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-4">
      <div class="flex items-center justify-between gap-2 flex-wrap border-b border-slate-800 pb-2.5">
        <h3 class="text-base sm:text-lg font-bold text-white">
          ${escapeHtml(plot.frameName || "Custom Campaign Frame")}
        </h3>
        <span class="text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-200 border border-amber-400/40">
          Complexity: ${"◆".repeat(complexity)}
        </span>
      </div>

      ${renderFieldBlock("The Pitch", pitch, true)}

      <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
        ${renderFieldBlock("Tone & Feel", tone)}
        ${renderFieldBlock("Core Themes", themes)}
        ${renderFieldBlock("Touchstones", touchstones)}
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        ${renderFieldBlock("Player Principles", plot.framePlayerPrinciples)}
        ${renderFieldBlock("GM Principles", plot.frameGmPrinciples)}
        ${renderFieldBlock("Communities & Ancestries in This Frame", plot.frameHeritageGuidance)}
        ${renderFieldBlock("World Distinctions & Truths", distinctions)}
        ${renderFieldBlock("The Inciting Incident", incident)}
        ${renderFieldBlock("Custom Frame Mechanics", mechanics)}
      </div>

      ${
        clocks.length > 0
          ? `
            <div class="pt-2 border-t border-slate-800 space-y-2">
              <div class="text-xs font-bold uppercase tracking-wider text-amber-300">Countdown Clocks</div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                ${clocks
                  .map((c) => {
                    const segs = Number(c.segments) || 6;
                    const filled = Number(c.filled) || 0;
                    return `
                      <div class="p-3 rounded-lg bg-slate-900/75 border border-slate-800 text-xs">
                        <div class="flex items-center justify-between font-bold text-white">
                          <span>${escapeHtml(c.name || "Clock")}</span>
                          <span class="text-amber-300">${filled} / ${segs}</span>
                        </div>
                        ${hasText(c.notes) ? `<p class="text-slate-300 mt-1">${escapeHtml(c.notes)}</p>` : ""}
                      </div>
                    `;
                  })
                  .join("")}
              </div>
            </div>
          `
          : ""
      }

      ${
        s0.length > 0
          ? `
            <div class="pt-2 border-t border-slate-800 space-y-2">
              <div class="text-xs font-bold uppercase tracking-wider text-amber-300">Session Zero Q&amp;A</div>
              <div class="space-y-2">
                ${s0
                  .map(
                    (q) => `
                  <div class="p-3 rounded-lg bg-slate-900/75 border border-slate-800 text-xs space-y-1">
                    <div class="font-bold text-white">
                      Q: ${escapeHtml(q.question)}
                      ${hasText(q.heroName) ? `<span class="text-amber-300 font-semibold ml-1">(${escapeHtml(q.heroName)})</span>` : ""}
                    </div>
                    ${hasText(q.answer) ? `<div class="text-slate-200 leading-relaxed">A: ${escapeHtml(q.answer)}</div>` : ""}
                  </div>
                `
                  )
                  .join("")}
              </div>
            </div>
          `
          : ""
      }

      ${renderImageBlock(plot.frameMapUrl, "Campaign Frame Map")}
      ${renderFieldBlock("Map Legend & Discovered Landmarks", plot.frameMapLandmarks, true)}
    </div>
  `;
}

function renderPlotSection(plot) {
  const hasConflict = hasAnyField(plot, [
    "apocalypticEvent",
    "eventCause",
    "eventMotivation",
    "howToStop",
    "escalationPlotPoints"
  ]);
  const adventures = Array.isArray(plot.adventures) ? plot.adventures : [];

  return `
    ${
      hasConflict
        ? `
          <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-4">
            <h3 class="text-base font-bold text-white border-b border-slate-800 pb-2">The Core Conflict</h3>
            ${renderFieldBlock("Overarching Crisis / Threat", plot.apocalypticEvent, true)}
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              ${renderFieldBlock("Driving Force / Culprit", plot.eventCause)}
              ${renderFieldBlock("Motivation & Endgame", plot.eventMotivation)}
            </div>
            ${renderFieldBlock("How the Party Can Turn the Tide", plot.howToStop, true)}
            ${renderFieldBlock("Escalation Beats", plot.escalationPlotPoints, true)}
          </div>
        `
        : ""
    }

    ${
      hasText(plot.centralTensionSynopsis)
        ? `
          <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-2">
            <h3 class="text-base font-bold text-white border-b border-slate-800 pb-2">Story Arc Overview</h3>
            <div class="text-xs sm:text-sm text-slate-100 leading-relaxed whitespace-pre-line">${escapeHtml(plot.centralTensionSynopsis.trim())}</div>
          </div>
        `
        : ""
    }

    ${adventures
      .map(
        (adv, idx) => `
      <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-4">
        <div class="flex items-center justify-between gap-2 flex-wrap border-b border-slate-800 pb-2">
          <h3 class="text-base font-bold text-white">Quest #${idx + 1}: ${escapeHtml(adv.title || "Untitled Adventure")}</h3>
          <div class="flex items-center gap-2 text-xs text-amber-300 font-semibold">
            ${hasText(adv.startLocation) ? `<span>Start: ${escapeHtml(adv.startLocation)}</span>` : ""}
            ${hasText(adv.playerLevel) ? `<span>• ${escapeHtml(adv.playerLevel)}</span>` : ""}
            ${hasText(adv.experiencePts) ? `<span>• ${escapeHtml(adv.experiencePts)}</span>` : ""}
          </div>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          ${renderFieldBlock("Plot Hook", adv.plotHook)}
          ${renderFieldBlock("Key NPCs", adv.keyNpcs)}
          ${renderFieldBlock("Encounters & Adversaries", adv.battlesEnemiesXp)}
          ${renderFieldBlock("Rewards & Loot", adv.loot)}
        </div>
        ${renderFieldBlock("Walkthrough & Scene Notes", adv.description, true)}
        ${renderFieldBlock("Notes", adv.notes, true)}
        ${renderImageBlock(adv.battleMapUrl, adv.title || "Adventure Map")}
      </div>
    `
      )
      .join("")}
  `;
}

function renderTimelineSection(timelineEntries = []) {
  const ages = timelineEntries.filter((e) => e.isAge);
  const events = timelineEntries.filter((e) => !e.isAge);
  return `
    ${
      ages.length > 0
        ? `
          <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
            <h3 class="text-base font-bold text-white border-b border-slate-800 pb-2">Ages &amp; Eras</h3>
            <div class="space-y-3">
              ${ages
                .map((age) => {
                  const childEvents = getEventsInAge(age, timelineEntries);
                  return `
                    <div class="p-3.5 rounded-lg bg-slate-900/75 border border-purple-500/35 space-y-2">
                      <div class="flex items-center justify-between gap-2 flex-wrap">
                        <h4 class="text-sm font-bold text-white">${escapeHtml(age.title)}</h4>
                        <span class="text-xs font-semibold text-purple-300">${escapeHtml(age.chronology.dateRangeLabel)}</span>
                      </div>
                      ${renderImageBlock(age.imageUrl, age.title)}
                      ${renderFieldBlock("Location, Key Figures & Factions", [age.location, age.keyFigures, age.factionsInvolved].filter(Boolean).join(" • "), true)}
                      ${renderFieldBlock("Dawn & Catalysts", age.causes, true)}
                      ${renderFieldBlock("Overview", age.summary, true)}
                      ${renderFieldBlock("End of Age & Lasting Legacy", age.outcomes, true)}
                      ${renderFieldBlock("Hidden Truths & GM Secrets", age.secrets, true)}
                      ${renderFieldBlock("Notes", age.notes, true)}
                      ${
                        childEvents.length > 0
                          ? `<div class="text-xs text-slate-300 pt-1 border-t border-slate-800/80">
                              <strong class="text-purple-300">Events in This Age (${childEvents.length}):</strong>
                              <ul class="list-disc pl-5 mt-1 space-y-0.5">
                                ${childEvents
                                  .map(
                                    (ce) =>
                                      `<li><strong>${escapeHtml(ce.title)}</strong> <span class="text-amber-300">(${escapeHtml(ce.chronology.dateRangeLabel)})</span></li>`
                                  )
                                  .join("")}
                              </ul>
                            </div>`
                          : ""
                      }
                    </div>
                  `;
                })
                .join("")}
            </div>
          </div>
        `
        : ""
    }

    ${
      events.length > 0
        ? `
          <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
            <h3 class="text-base font-bold text-white border-b border-slate-800 pb-2">Chronological Events</h3>
            <div class="space-y-2.5">
              ${events
                .map(
                  (ev) => `
                  <div class="p-3 rounded-lg bg-slate-900/75 border border-slate-800 space-y-1.5">
                    <div class="flex items-center justify-between gap-2 flex-wrap">
                      <div class="font-bold text-sm text-white">${escapeHtml(ev.title)} <span class="text-[11px] font-normal text-slate-400">(${escapeHtml(ev.catMeta.shortLabel)})</span></div>
                      <span class="text-xs font-semibold text-amber-300">${escapeHtml(ev.chronology.dateRangeLabel)}</span>
                    </div>
                    ${renderImageBlock(ev.imageUrl, ev.title)}
                    ${renderFieldBlock("Location, Figures & Factions", [ev.location, ev.keyFigures, ev.factionsInvolved].filter(Boolean).join(" • "), true)}
                    ${renderFieldBlock("Causes & Inciting Triggers", ev.causes, true)}
                    ${renderFieldBlock("Summary", ev.summary, true)}
                    ${renderFieldBlock("Outcomes & Legacy", ev.outcomes, true)}
                    ${renderFieldBlock("Hidden Truths & GM Secrets", ev.secrets, true)}
                    ${renderFieldBlock("Notes", ev.notes, true)}
                  </div>
                `
                )
                .join("")}
            </div>
          </div>
        `
        : ""
    }
  `;
}

function renderCharactersSection(characters, dndMode, pf1eMode, dhMode) {
  return characters
    .map((ch) => {
      if (dhMode) {
        const tr = ch.dhTraits || {};
        const cards = Array.isArray(ch.dhDomainCards) ? ch.dhDomainCards : [];
        const exps = Array.isArray(ch.dhExperiences)
          ? ch.dhExperiences.filter((e) => hasText(e.name))
          : [];
        return `
          <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-4">
            <div class="flex items-center justify-between gap-2 flex-wrap border-b border-slate-800 pb-2.5">
              <div>
                <h3 class="text-lg font-bold text-white">${escapeHtml(ch.characterName || "Hero")}</h3>
                <p class="text-xs text-amber-300 font-semibold">
                  ${[
                    ch.dhLevel ? `Level ${ch.dhLevel}` : "",
                    ch.dhClass,
                    ch.dhSubclass ? `(${ch.dhSubclass})` : "",
                    [ch.dhCommunity, ch.dhAncestry].filter(Boolean).join(" ")
                  ]
                    .filter(Boolean)
                    .join(" • ")}
                  ${hasText(ch.dhPronouns) ? ` • ${escapeHtml(ch.dhPronouns)}` : ""}
                </p>
              </div>
              <div class="flex items-center gap-3 text-xs font-bold">
                <span class="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-sky-300">Evasion ${escapeHtml(ch.dhEvasion || "10")}</span>
                <span class="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-amber-300">Armor ${escapeHtml(ch.dhArmorScore || "0")}</span>
                <span class="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-rose-300">HP ${escapeHtml(ch.dhHpTotal || "6")}</span>
                <span class="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-purple-300">Stress ${escapeHtml(ch.dhStressTotal || "6")}</span>
              </div>
            </div>

            ${renderImageBlock(ch.imageUrl, ch.characterName || "Hero Portrait")}

            <div class="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
              ${[
                ["Agility", tr.agility],
                ["Strength", tr.strength],
                ["Finesse", tr.finesse],
                ["Instinct", tr.instinct],
                ["Presence", tr.presence],
                ["Knowledge", tr.knowledge]
              ]
                .map(
                  ([lbl, val]) => `
                <div class="p-2 rounded-lg bg-slate-900/80 border border-slate-800">
                  <div class="text-[10px] font-bold uppercase text-slate-400">${lbl}</div>
                  <div class="text-sm font-bold text-white">${escapeHtml(val || "+0")}</div>
                </div>
              `
                )
                .join("")}
            </div>

            <div class="text-xs text-slate-200 flex flex-wrap gap-4">
              <span><strong>Damage Thresholds:</strong> Major ≥ ${escapeHtml(ch.dhThresholdMajor || "5")} • Severe ≥ ${escapeHtml(ch.dhThresholdSevere || "10")}</span>
              <span><strong>Hope:</strong> ${Number(ch.dhHopeCount) ?? 2} / 6</span>
              <span><strong>Gold:</strong> ${escapeHtml(ch.dhGoldHandfuls || "0")} Handfuls, ${escapeHtml(ch.dhGoldBags || "0")} Bags, ${escapeHtml(ch.dhGoldChests || "0")} Chests</span>
            </div>

            ${
              exps.length > 0
                ? `<div class="text-xs text-slate-200"><strong>Experiences:</strong> ${exps
                    .map((e) => `${escapeHtml(e.name)} (${escapeHtml(e.modifier || "+2")})`)
                    .join(" • ")}</div>`
                : ""
            }

            <div class="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              ${
                hasText(ch.dhPrimaryWeapon?.name)
                  ? `<div class="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800">
                      <div class="font-bold text-rose-300">Primary: ${escapeHtml(ch.dhPrimaryWeapon.name)}</div>
                      <div class="text-slate-300">${escapeHtml(ch.dhPrimaryWeapon.traitRange || "")} • ${escapeHtml(ch.dhPrimaryWeapon.damageDice || "")}</div>
                      ${hasText(ch.dhPrimaryWeapon.feature) ? `<div class="text-slate-400 mt-0.5">${escapeHtml(ch.dhPrimaryWeapon.feature)}</div>` : ""}
                    </div>`
                  : ""
              }
              ${
                hasText(ch.dhSecondaryWeapon?.name)
                  ? `<div class="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800">
                      <div class="font-bold text-rose-300">Secondary: ${escapeHtml(ch.dhSecondaryWeapon.name)}</div>
                      <div class="text-slate-300">${escapeHtml(ch.dhSecondaryWeapon.traitRange || "")} • ${escapeHtml(ch.dhSecondaryWeapon.damageDice || "")}</div>
                      ${hasText(ch.dhSecondaryWeapon.feature) ? `<div class="text-slate-400 mt-0.5">${escapeHtml(ch.dhSecondaryWeapon.feature)}</div>` : ""}
                    </div>`
                  : ""
              }
              ${
                hasText(ch.dhActiveArmor?.name)
                  ? `<div class="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800">
                      <div class="font-bold text-sky-300">Armor: ${escapeHtml(ch.dhActiveArmor.name)}</div>
                      <div class="text-slate-300">Thresholds ${escapeHtml(ch.dhActiveArmor.baseThresholds || "")} • Score ${escapeHtml(ch.dhActiveArmor.baseScore || "")}</div>
                      ${hasText(ch.dhActiveArmor.feature) ? `<div class="text-slate-400 mt-0.5">${escapeHtml(ch.dhActiveArmor.feature)}</div>` : ""}
                    </div>`
                  : ""
              }
            </div>

            ${
              cards.length > 0
                ? `<div class="space-y-1.5">
                    <div class="text-xs font-bold uppercase tracking-wider text-purple-300">Domain Cards</div>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      ${cards
                        .map(
                          (card) => `
                        <div class="p-2.5 rounded-lg bg-slate-900/75 border border-slate-800 text-xs">
                          <div class="font-bold text-white">${escapeHtml(card.name || "Card")} <span class="text-amber-300 font-normal">(${escapeHtml(card.domain || "")} • ${escapeHtml(card.level || "")} • ${escapeHtml(card.zone || "Loadout")})</span></div>
                          ${hasText(card.effect) ? `<div class="text-slate-300 mt-1">${escapeHtml(card.effect)}</div>` : ""}
                        </div>
                      `
                        )
                        .join("")}
                    </div>
                  </div>`
                : ""
            }

            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              ${renderFieldBlock("Class & Hope Features", ch.dhClassHopeFeature)}
              ${renderFieldBlock("Community & Ancestry Features", ch.dhHeritageFeatures)}
              ${renderFieldBlock("Party Connections & Session Zero", ch.dhConnectionsNotes)}
              ${renderFieldBlock("Inventory & Class Items", ch.equipment)}
              ${renderFieldBlock("Notes", ch.notes, true)}
            </div>
          </div>
        `;
      }

      if (pf1eMode) {
        const attacks = Array.isArray(ch.attacks) ? ch.attacks.filter((a) => hasText(a.name)) : [];
        const trainedSkills = PF1E_SKILLS.map((sk) => {
          const row = ch.pf1eSkills?.[sk.key];
          if (row && (parseFloat(row.ranks) > 0 || hasText(row.val))) {
            return `${sk.label} ${row.val || ""}${row.ranks ? ` (${row.ranks} rk)` : ""}`.trim();
          }
          return null;
        }).filter(Boolean);
        const equippedSlots = PF1E_BODY_SLOTS.map((slotName) => {
          const itemVal = ch.pf1eBodySlots?.[slotName];
          return hasText(itemVal) ? `${slotName}: ${itemVal}` : null;
        }).filter(Boolean);

        return `
          <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-4">
            <div class="flex items-center justify-between gap-2 flex-wrap border-b border-slate-800 pb-2.5">
              <div>
                <h3 class="text-lg font-bold text-white">${escapeHtml(ch.characterName || "Hero")}</h3>
                <p class="text-xs text-amber-300 font-semibold">
                  ${[
                    ch.classAndLevel,
                    ch.pf1eArchetype ? `(${ch.pf1eArchetype})` : "",
                    ch.pf1eSize,
                    ch.race,
                    ch.alignment,
                    ch.pf1eDeity ? `Deity: ${ch.pf1eDeity}` : "",
                    ch.playerName ? `Player: ${ch.playerName}` : ""
                  ]
                    .filter(Boolean)
                    .join(" • ")}
                </p>
              </div>
              <div class="flex items-center gap-2 text-xs font-bold flex-wrap">
                <span class="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-sky-300">AC ${escapeHtml(ch.armorClass || "10")} / T ${escapeHtml(ch.pf1eTouchAc || "10")} / FF ${escapeHtml(ch.pf1eFlatFootedAc || "10")}</span>
                <span class="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-emerald-300">HP ${escapeHtml(ch.hpCurrent || ch.hpMax || "—")}/${escapeHtml(ch.hpMax || "—")}</span>
                <span class="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-amber-300">Fort ${escapeHtml(ch.pf1eFort || "+0")} • Ref ${escapeHtml(ch.pf1eRef || "+0")} • Will ${escapeHtml(ch.pf1eWill || "+0")}</span>
                <span class="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-purple-300">BAB ${escapeHtml(ch.pf1eBab || "+0")} • CMB ${escapeHtml(ch.pf1eCmb || "+0")} • CMD ${escapeHtml(ch.pf1eCmd || "10")}</span>
              </div>
            </div>

            ${renderImageBlock(ch.imageUrl, ch.characterName || "Hero Portrait")}

            <div class="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
              ${[
                ["STR", ch.strength],
                ["DEX", ch.dexterity],
                ["CON", ch.constitution],
                ["INT", ch.intelligence],
                ["WIS", ch.wisdom],
                ["CHA", ch.charisma]
              ]
                .map(([abbr, val]) => {
                  const parsed = parseAbilityScore(val);
                  return `
                    <div class="p-2 rounded-lg bg-slate-900/80 border border-slate-800">
                      <div class="text-[10px] font-bold uppercase text-slate-400">${abbr}</div>
                      <div class="text-sm font-bold text-white">${escapeHtml(val || "10")} ${parsed ? `<span class="text-amber-300">(${parsed.modStr})</span>` : ""}</div>
                    </div>
                  `;
                })
                .join("")}
            </div>

            ${
              trainedSkills.length > 0
                ? `<div class="text-xs text-slate-200"><strong>Skills:</strong> ${escapeHtml(trainedSkills.join(", "))}</div>`
                : ""
            }

            ${
              attacks.length > 0
                ? `<div class="text-xs text-slate-200"><strong>Weapons &amp; Attacks:</strong> ${attacks
                    .map((a) => `${escapeHtml(a.name)} (${escapeHtml(a.atkBonus || "+0")}, ${escapeHtml(a.damageType || "")}${a.critRange ? `, crit ${escapeHtml(a.critRange)}` : ""})`)
                    .join(" • ")}</div>`
                : ""
            }

            ${
              equippedSlots.length > 0
                ? `<div class="text-xs text-slate-200"><strong>Magic Item Slots:</strong> ${escapeHtml(equippedSlots.join(" • "))}</div>`
                : ""
            }

            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              ${renderFieldBlock("Class Features & Archetype Abilities", ch.classFeatures)}
              ${renderFieldBlock("Feats & Starting Traits", [ch.feats, ch.pf1eTrait1, ch.pf1eTrait2].filter(Boolean).join("\n"))}
              ${renderFieldBlock("Racial Traits", ch.racialTraits)}
              ${renderFieldBlock("Spellcasting & Spells", ch.spellNotes)}
              ${renderFieldBlock("Backpack, Gear & Coinage", [ch.equipment, `Coin: ${ch.cp || 0} CP, ${ch.sp || 0} SP, ${ch.gp || 0} GP, ${ch.pp || 0} PP`].filter(Boolean).join("\n"))}
              ${renderFieldBlock("Story, Allies & Connections", ch.bonds)}
              ${renderFieldBlock("Notes", ch.notes, true)}
            </div>
          </div>
        `;
      }

      const attacks = Array.isArray(ch.attacks) ? ch.attacks.filter((a) => hasText(a.name)) : [];
      return `
        <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-4">
          <div class="flex items-center justify-between gap-2 flex-wrap border-b border-slate-800 pb-2.5">
            <div>
              <h3 class="text-lg font-bold text-white">${escapeHtml(ch.characterName || "Hero")}</h3>
              <p class="text-xs text-amber-300 font-semibold">
                ${[ch.classAndLevel, ch.race, ch.background, ch.alignment, ch.playerName ? `Player: ${ch.playerName}` : ""]
                  .filter(Boolean)
                  .join(" • ")}
              </p>
            </div>
            <div class="flex items-center gap-2.5 text-xs font-bold flex-wrap">
              ${hasText(ch.armorClass) ? `<span class="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-sky-300">AC ${escapeHtml(ch.armorClass)}</span>` : ""}
              ${hasText(ch.hpMax) ? `<span class="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-emerald-300">HP ${escapeHtml(ch.hpCurrent || ch.hpMax)}/${escapeHtml(ch.hpMax)}</span>` : ""}
              ${hasText(ch.speed) ? `<span class="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-white">Speed ${escapeHtml(ch.speed)}</span>` : ""}
              ${hasText(ch.passiveWisdom) ? `<span class="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-amber-300">Passive ${escapeHtml(ch.passiveWisdom)}</span>` : ""}
            </div>
          </div>

          ${renderImageBlock(ch.imageUrl, ch.characterName || "Hero Portrait")}

          <div class="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
            ${[
              ["STR", ch.strength],
              ["DEX", ch.dexterity],
              ["CON", ch.constitution],
              ["INT", ch.intelligence],
              ["WIS", ch.wisdom],
              ["CHA", ch.charisma]
            ]
              .map(([abbr, val]) => {
                const parsed = parseAbilityScore(val);
                return `
                  <div class="p-2 rounded-lg bg-slate-900/80 border border-slate-800">
                    <div class="text-[10px] font-bold uppercase text-slate-400">${abbr}</div>
                    <div class="text-sm font-bold text-white">${escapeHtml(val || "10")} ${parsed ? `<span class="text-amber-300">(${parsed.modStr})</span>` : ""}</div>
                  </div>
                `;
              })
              .join("")}
          </div>

          ${
            attacks.length > 0
              ? `<div class="text-xs text-slate-200"><strong>Attacks:</strong> ${attacks
                  .map((a) => `${escapeHtml(a.name)} (${escapeHtml(a.atkBonus || "+0")}, ${escapeHtml(a.damageType || "")})`)
                  .join(" • ")}</div>`
              : ""
          }

          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            ${renderFieldBlock("Class Features & Abilities", ch.classFeatures)}
            ${renderFieldBlock("Racial Traits & Feats", ch.racialTraits)}
            ${renderFieldBlock("Equipment & Treasure", ch.equipment)}
            ${renderFieldBlock("Spellcasting Notes", ch.spellNotes)}
            ${renderFieldBlock("Personality Traits", ch.personalityTraits)}
            ${renderFieldBlock("Ideals, Bonds & Flaws", [ch.ideals, ch.bonds, ch.flaws].filter(Boolean).join(" • "))}
            ${renderFieldBlock("Notes", ch.notes, true)}
          </div>
        </div>
      `;
    })
    .join("");
}

function renderNpcSection(npc, dhMode) {
  const renderNpcCard = (person, roleLabel) => `
    <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
      <div class="flex items-center justify-between gap-2 flex-wrap border-b border-slate-800 pb-2">
        <div>
          <h4 class="text-base font-bold text-white">${escapeHtml(person.name || roleLabel)}</h4>
          <p class="text-xs text-amber-300">
            ${[
              roleLabel,
              dhMode ? [person.dhCommunity, person.dhAncestry || person.race].filter(Boolean).join(" ") : person.race,
              person.profession,
              person.location
            ]
              .filter(Boolean)
              .join(" • ")}
          </p>
        </div>
        ${
          dhMode && (hasText(person.dhDifficulty) || hasText(person.dhHp))
            ? `<span class="text-xs font-semibold text-slate-300">Diff ${escapeHtml(person.dhDifficulty || "12")} • HP ${escapeHtml(person.dhHp || "5")} • Stress ${escapeHtml(person.dhStress || "3")}</span>`
            : ""
        }
      </div>
      ${renderImageBlock(person.imageUrl, person.name || roleLabel)}
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        ${renderFieldBlock("Appearance", person.appearance)}
        ${renderFieldBlock("Personality", person.personality)}
        ${renderFieldBlock("Motivation", person.motivation)}
        ${renderFieldBlock("Plot Hook", person.plotHook)}
        ${dhMode ? renderFieldBlock("Experiences & Tactics", person.dhExperiences) : renderFieldBlock("Languages", person.languages)}
        ${renderFieldBlock("Equipment & Items", person.equipmentItems)}
      </div>
      ${renderFieldBlock("Backstory", person.backstory, true)}
      ${renderFieldBlock("Notes", person.notes, true)}
    </div>
  `;

  return `
    ${
      hasAnyField(npc, ["mainPlotNpcsNeeded", "townNpcsNeeded", "importantVsMinorNpcs"])
        ? `<div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
            ${renderFieldBlock("Main Plot Cast Notes", npc.mainPlotNpcsNeeded)}
            ${renderFieldBlock("Town & Local Cast Notes", npc.townNpcsNeeded)}
            ${renderFieldBlock("Key vs. Supporting Roles", npc.importantVsMinorNpcs, true)}
          </div>`
        : ""
    }
    ${(npc.keyNpcs || []).map((k) => renderNpcCard(k, "Major Ally / Rival")).join("")}
    ${(npc.minorNpcs || []).map((m) => renderNpcCard(m, "Townsfolk / Contact")).join("")}
  `;
}

function renderFactionsSection(factions) {
  return `
    ${
      hasAnyField(factions, [
        "opposingFactionsCount",
        "playersAlliedOrAgainst",
        "factionsHierarchy",
        "factionsSummaryList",
        "mainQuestInteraction"
      ])
        ? `<div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
            ${renderFieldBlock("Faction Landscape", factions.opposingFactionsCount)}
            ${renderFieldBlock("Party Allegiances", factions.playersAlliedOrAgainst)}
            ${renderFieldBlock("Power Hierarchy", factions.factionsHierarchy)}
            ${renderFieldBlock("Main Plot Involvement", factions.mainQuestInteraction)}
            ${renderFieldBlock("Factions Summary", factions.factionsSummaryList, true)}
          </div>`
        : ""
    }
    ${(factions.factions || [])
      .map(
        (f) => `
      <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
        <div class="flex items-center justify-between gap-2 flex-wrap border-b border-slate-800 pb-2">
          <h3 class="text-base font-bold text-white">${escapeHtml(f.factionName || "Faction")}</h3>
          <span class="text-xs text-amber-300">
            ${[f.leader ? `Leader: ${f.leader}` : "", f.location, f.alignment].filter(Boolean).join(" • ")}
          </span>
        </div>
        ${renderImageBlock(f.imageUrl, f.factionName || "Faction Crest")}
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          ${renderFieldBlock("Goal & Motivation", f.motivationGoal)}
          ${renderFieldBlock("Description & Methods", f.description)}
          ${renderFieldBlock("Allies", f.allies)}
          ${renderFieldBlock("Enemies", f.enemies)}
          ${renderFieldBlock("Characteristics & Symbols", f.characteristics)}
          ${renderFieldBlock("Key Members & Roles", f.keyMembersRoles)}
          ${renderFieldBlock("Notes", f.notes, true)}
        </div>
      </div>
    `
      )
      .join("")}
  `;
}

function renderRelationshipWebsSection(websDoc) {
  const webs = (websDoc?.webs || []).filter(
    (w) => (w.nodes || []).length > 0 || (w.connections || []).length > 0
  );
  return webs
    .map((web) => {
      const wNodes = Array.isArray(web.nodes) ? web.nodes : [];
      const wConns = Array.isArray(web.connections) ? web.connections : [];
      const nameById = new Map(wNodes.map((n) => [n.id, n.name || "Unknown"]));
      return `
        <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
          <div class="flex items-center justify-between gap-2 flex-wrap border-b border-slate-800 pb-2">
            <h3 class="text-base font-bold text-white">${escapeHtml(web.name || "Relationship Web")}</h3>
            <span class="text-xs text-amber-300">${wNodes.length} entity node(s) • ${wConns.length} connection(s)</span>
          </div>
          ${
            wNodes.length > 0
              ? `<div>
                  <div class="text-[11px] font-bold uppercase tracking-wider text-amber-300/90 mb-1.5">Entities &amp; Groups</div>
                  <div class="flex flex-wrap gap-1.5">
                    ${wNodes
                      .map((n) => {
                        const parentName = n.parent ? nameById.get(n.parent) : "";
                        return `<span class="px-2.5 py-1 rounded-full text-xs bg-slate-900/80 border border-slate-700 text-slate-200">${escapeHtml(
                          n.name || "Unknown"
                        )}${parentName ? ` <span class="text-amber-300/80">(in ${escapeHtml(parentName)})</span>` : ""}</span>`;
                      })
                      .join("")}
                  </div>
                </div>`
              : ""
          }
          ${
            wConns.length > 0
              ? `<div>
                  <div class="text-[11px] font-bold uppercase tracking-wider text-amber-300/90 mb-1.5">Connections</div>
                  <ul class="space-y-1.5 text-xs text-slate-200">
                    ${wConns
                      .map((c) => {
                        const s = nameById.get(c.source) || "Unknown";
                        const t = nameById.get(c.target) || "Unknown";
                        const typeLabel = c.type || "ally";
                        const lbl = c.label ? ` — “${escapeHtml(c.label)}”` : "";
                        return `<li class="flex items-center gap-1.5 flex-wrap">
                          <span class="font-semibold text-amber-100">${escapeHtml(s)}</span>
                          <span class="text-slate-400">→</span>
                          <span class="uppercase text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-amber-300">${escapeHtml(
                            typeLabel
                          )}</span>
                          <span class="text-slate-400">→</span>
                          <span class="font-semibold text-amber-100">${escapeHtml(t)}</span>
                          ${lbl ? `<span class="italic text-slate-300">${lbl}</span>` : ""}
                        </li>`;
                      })
                      .join("")}
                  </ul>
                </div>`
              : ""
          }
        </div>
      `;
    })
    .join("");
}

function renderEnemiesSection(enemies, dndMode, pf1eMode, dhMode) {
  return `
    ${
      hasAnyField(enemies, ["mainVillain", "villainMotivation", "enemyHierarchy", "alliedEnemiesList"])
        ? `<div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
            ${renderFieldBlock("Primary Antagonist / Mastermind", enemies.mainVillain)}
            ${renderFieldBlock("Motivation & Endgame", enemies.villainMotivation)}
            ${renderFieldBlock("Chain of Command", enemies.enemyHierarchy)}
            ${renderFieldBlock("Allied Threats", enemies.alliedEnemiesList)}
          </div>`
        : ""
    }
    ${(enemies.enemies || [])
      .map((en) => {
        if (dhMode) {
          return `
            <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
              <div class="flex items-center justify-between gap-2 flex-wrap border-b border-slate-800 pb-2">
                <div>
                  <h3 class="text-base font-bold text-white">${escapeHtml(en.name || "Adversary")}</h3>
                  <p class="text-xs text-amber-300 font-semibold">
                    ${[en.tier, en.adversaryType, en.battlePoints ? `${en.battlePoints} BP` : ""].filter(Boolean).join(" • ")}
                  </p>
                </div>
                <div class="text-xs font-bold text-slate-200">
                  Diff ${escapeHtml(en.difficulty || "12")} • Thresholds ${escapeHtml(en.thresholdMajor || "6")}/${escapeHtml(en.thresholdSevere || "12")} • HP ${escapeHtml(en.hitPoints || "5")} • Stress ${escapeHtml(en.stress || "3")}
                </div>
              </div>
              ${renderImageBlock(en.imageUrl, en.name || "Adversary")}
              <div class="text-xs text-slate-200">
                <strong>Attack:</strong> ${escapeHtml(en.attackMod || "+1")} ${escapeHtml(en.weaponName || "")} (${escapeHtml(en.rangeBand || "Melee")}, ${escapeHtml(en.damageDice || "")})
              </div>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                ${renderFieldBlock("Motives & Tactics", en.motivesTactics)}
                ${renderFieldBlock("Experiences", en.experiences)}
                ${renderFieldBlock("Features & Fear Moves", en.traitsDescription, true)}
                ${renderFieldBlock("Loot & Salvage", en.droppedLoot, true)}
                ${renderFieldBlock("Notes", en.notes, true)}
              </div>
            </div>
          `;
        }

        if (pf1eMode) {
          return `
            <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
              <div class="flex items-center justify-between gap-2 flex-wrap border-b border-slate-800 pb-2">
                <div>
                  <h3 class="text-base font-bold text-white">${escapeHtml(en.name || "Creature")}</h3>
                  <p class="text-xs text-amber-300 font-semibold">
                    ${[en.challenge, en.alignment, en.size, en.creatureType].filter(Boolean).join(" • ")}
                  </p>
                </div>
                <div class="text-xs font-bold text-slate-200">
                  AC ${escapeHtml(en.armorClass || "10")} (Touch ${escapeHtml(en.pf1eTouchAc || "10")}, FF ${escapeHtml(en.pf1eFlatFootedAc || "10")}) • HP ${escapeHtml(en.hitPoints || "—")} • Fort ${escapeHtml(en.pf1eFort || "+0")}, Ref ${escapeHtml(en.pf1eRef || "+0")}, Will ${escapeHtml(en.pf1eWill || "+0")}
                </div>
              </div>
              ${renderImageBlock(en.imageUrl, en.name || "Creature")}
              <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                ${renderFieldBlock("Init, Senses & Aura", [en.pf1eInit && `Init ${en.pf1eInit}`, en.senses, en.pf1eAura && `Aura ${en.pf1eAura}`].filter(Boolean).join(" • "))}
                ${renderFieldBlock("Defense Details", [en.pf1eAcBreakdown, en.pf1eDr, en.pf1eSr, en.damageImmunities && `Immune ${en.damageImmunities}`, en.damageResistances].filter(Boolean).join(" | "))}
                ${renderFieldBlock("Speed & Space/Reach", [en.speed, en.pf1eSpaceReach].filter(Boolean).join(" • "))}
                ${renderFieldBlock("BAB, CMB & CMD", [en.pf1eBab && `BAB ${en.pf1eBab}`, en.pf1eCmb && `CMB ${en.pf1eCmb}`, en.pf1eCmd && `CMD ${en.pf1eCmd}`].filter(Boolean).join(" • "))}
                ${renderFieldBlock("Melee", en.actions, true)}
                ${renderFieldBlock("Ranged", en.pf1eRanged, true)}
                ${renderFieldBlock("Special Attacks & Tactics", en.traitsDescription, true)}
                ${renderFieldBlock("Spell-Like Abilities & Spells", en.pf1eSpells, true)}
                ${renderFieldBlock("Feats, Skills & Special Qualities", [en.pf1eFeats && `Feats: ${en.pf1eFeats}`, en.skills && `Skills: ${en.skills}`, en.languages && `Languages: ${en.languages}`, en.pf1eSq && `SQ: ${en.pf1eSq}`].filter(Boolean).join("\n"), true)}
                ${renderFieldBlock("Ecology & Treasure", [en.pf1eEnvironment && `Environment: ${en.pf1eEnvironment}`, en.pf1eOrganization && `Organization: ${en.pf1eOrganization}`, en.droppedLoot && `Treasure: ${en.droppedLoot}`].filter(Boolean).join(" • "), true)}
                ${renderFieldBlock("Notes", en.notes, true)}
              </div>
            </div>
          `;
        }

        return `
          <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
            <div class="flex items-center justify-between gap-2 flex-wrap border-b border-slate-800 pb-2">
              <div>
                <h3 class="text-base font-bold text-white">${escapeHtml(en.name || "Threat")}</h3>
                <p class="text-xs text-amber-300">
                  ${[en.size, en.creatureType, en.alignment, en.challenge].filter(Boolean).join(" • ")}
                </p>
              </div>
              <div class="text-xs font-bold text-slate-200">
                ${[en.armorClass ? `AC ${en.armorClass}` : "", en.hitPoints ? `HP ${en.hitPoints}` : "", en.speed ? `Speed ${en.speed}` : ""]
                  .filter(Boolean)
                  .join(" • ")}
              </div>
            </div>
            ${renderImageBlock(en.imageUrl, en.name || "Enemy")}
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
              ${renderFieldBlock("Saving Throws & Defenses", [en.savingThrows, en.damageResistances, en.damageImmunities, en.conditionImmunities].filter(Boolean).join(" | "))}
              ${renderFieldBlock("Skills, Senses & Languages", [en.skills, en.senses, en.languages].filter(Boolean).join(" | "))}
              ${renderFieldBlock("Traits & Passives", en.traitsDescription, true)}
              ${renderFieldBlock("Actions", en.actions, true)}
              ${dndMode ? renderFieldBlock("Bonus Actions & Reactions", en.bonusReactions) : ""}
              ${dndMode ? renderFieldBlock("Legendary & Lair Actions", en.legendaryActions) : ""}
              ${renderFieldBlock("Dropped Loot", en.droppedLoot, true)}
              ${renderFieldBlock("Notes", en.notes, true)}
            </div>
          </div>
        `;
      })
      .join("")}
  `;
}

function renderSettingSection(setting, atlas = {}) {
  const normSetting = normalizeSettingHierarchy(JSON.parse(JSON.stringify(setting || {})));
  const worlds = Array.isArray(normSetting.worlds) ? normSetting.worlds : [];
  const regions = Array.isArray(normSetting.regions) ? normSetting.regions : [];
  const kingdoms = Array.isArray(normSetting.kingdoms) ? normSetting.kingdoms : [];
  const towns = Array.isArray(normSetting.towns) ? normSetting.towns : [];
  const districts = Array.isArray(normSetting.districts) ? normSetting.districts : [];
  const markets = Array.isArray(normSetting.markets) ? normSetting.markets : [];
  const atlasHasData = hasAtlasContent(atlas);
  const atlasMaps = Array.isArray(atlas?.maps) ? atlas.maps : [];

  const renderPathPill = (pathStr) =>
    pathStr
      ? `<span class="text-[11px] font-medium text-amber-300/90 bg-slate-900 border border-slate-700/80 px-2 py-0.5 rounded-full">${escapeHtml(pathStr)}</span>`
      : "";

  return `
    ${worlds
      .map((w) => {
        const wUrl = (w.worldMapUrl || "").trim();
        const mapAlreadyInAtlas = wUrl && atlasMaps.some((m) => (m.url || "").trim() === wUrl);
        return `
          <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-4">
            <div class="flex items-center justify-between gap-2 flex-wrap border-b border-slate-800 pb-2">
              <h3 class="text-base font-bold text-white">World: ${escapeHtml(w.worldName || "Primary World")}</h3>
              ${w.worldType ? renderPathPill(w.worldType) : ""}
            </div>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              ${renderFieldBlock("Time Period & Genre", w.timePeriod)}
              ${renderFieldBlock("Terrain & Geography", w.terrain)}
              ${renderFieldBlock("Governance & Politics", w.governmentSystem)}
              ${renderFieldBlock("Languages & Naming", w.languageAndNaming)}
              ${renderFieldBlock("General Culture", w.generalCulture, true)}
              ${renderFieldBlock("World Characteristics", w.worldCharacteristics, true)}
              ${renderFieldBlock("Current Events", w.currentEvents, true)}
              ${renderFieldBlock("Magic System", w.magicSystem)}
              ${renderFieldBlock("Technological Level", w.technologicalLevel)}
              ${renderFieldBlock("Peoples & Ancestries", w.races)}
              ${renderFieldBlock("Currency & Economy", w.currencyEconomy)}
              ${renderFieldBlock("Flora & Fauna", [w.animalLife, w.plantLife].filter(Boolean).join("\n"))}
              ${renderFieldBlock("Environmental Phenomena & Disasters", [w.environmentalBuffs, w.naturalDisasters].filter(Boolean).join("\n"))}
              ${renderFieldBlock("Social Hierarchy & Underworld", [w.socialStatus, w.gangsCrime].filter(Boolean).join("\n"))}
              ${renderFieldBlock("Notes", w.notes, true)}
            </div>
            ${mapAlreadyInAtlas ? "" : renderImageBlock(w.worldMapUrl, w.worldName || "World Map")}
            ${atlasHasData ? "" : renderFieldBlock("Realm Map Notes", w.worldMapNotes, true)}
          </div>
        `;
      })
      .join("")}

    ${regions
      .map((r) => {
        const pathStr = formatLocationPathString(normSetting, "regions", r);
        return `
          <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
            <div class="flex items-center justify-between gap-2 flex-wrap border-b border-slate-800 pb-2">
              <h3 class="text-base font-bold text-white">${escapeHtml(r.regionType || "Region")}: ${escapeHtml(r.name || "Unnamed Region")}</h3>
              ${renderPathPill(pathStr)}
            </div>
            ${renderImageBlock(r.mapUrl, r.name || "Region Map")}
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
              ${renderFieldBlock("Climate & Geography", r.climateTerrain)}
              ${renderFieldBlock("Characteristics & Wonders", r.characteristics)}
              ${renderFieldBlock("Flora, Fauna & Hazards", [r.floraFauna, r.naturalHazards].filter(Boolean).join("\n"))}
              ${renderFieldBlock("Magic & Leylines", r.magicPhenomena)}
              ${renderFieldBlock("Travel Routes", r.travelRoutes)}
              ${renderFieldBlock("Regional History", r.history)}
              ${renderFieldBlock("Rumors & Hooks", r.rumors)}
              ${renderFieldBlock("Notes", r.notes, true)}
            </div>
          </div>
        `;
      })
      .join("")}

    ${kingdoms
      .map((k) => {
        const pathStr = formatLocationPathString(normSetting, "kingdoms", k);
        return `
          <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
            <div class="flex items-center justify-between gap-2 flex-wrap border-b border-slate-800 pb-2">
              <h3 class="text-base font-bold text-white">${escapeHtml(k.realmType || "Province / Realm")}: ${escapeHtml(k.name || "Unnamed Realm")}</h3>
              ${renderPathPill(pathStr)}
            </div>
            ${renderImageBlock(k.kingdomMapUrl, k.name || "Kingdom Map")}
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
              ${renderFieldBlock("Characteristics", k.characteristics)}
              ${renderFieldBlock("Government & Laws", [k.government, k.laws].filter(Boolean).join("\n"))}
              ${renderFieldBlock("Key Leaders & NPCs", k.keyNpcs)}
              ${renderFieldBlock("History", k.history)}
              ${renderFieldBlock("Local Rumors", k.rumors)}
              ${renderFieldBlock("Notes", k.notes || k.settlements, true)}
            </div>
          </div>
        `;
      })
      .join("")}

    ${towns
      .map((t) => {
        const pathStr = formatLocationPathString(normSetting, "towns", t);
        return `
          <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
            <div class="flex items-center justify-between gap-2 flex-wrap border-b border-slate-800 pb-2">
              <h3 class="text-base font-bold text-white">${escapeHtml(t.settlementType || "Settlement")}: ${escapeHtml(t.name || "Unnamed Settlement")}${t.population ? ` <span class="text-xs font-normal text-slate-400">(${escapeHtml(t.population)})</span>` : ""}</h3>
              ${renderPathPill(pathStr)}
            </div>
            ${renderImageBlock(t.townMapUrl, t.name || "Town Map")}
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
              ${renderFieldBlock("Notable Locations & Landmarks", t.notableLocations)}
              ${renderFieldBlock("Key Locals", t.keyNpcs)}
              ${renderFieldBlock("Leadership & Laws", [t.localGovernment, t.laws].filter(Boolean).join("\n"))}
              ${renderFieldBlock("Economy & Demographics", [t.socialEconomic, t.racesLanguages].filter(Boolean).join("\n"))}
              ${renderFieldBlock("Local History", t.localHistory)}
              ${renderFieldBlock("Tavern Rumors", t.rumors)}
              ${renderFieldBlock("Notes", t.notes, true)}
            </div>
          </div>
        `;
      })
      .join("")}

    ${districts
      .map((d) => {
        const pathStr = formatLocationPathString(normSetting, "districts", d);
        return `
          <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
            <div class="flex items-center justify-between gap-2 flex-wrap border-b border-slate-800 pb-2">
              <h3 class="text-base font-bold text-white">${escapeHtml(d.districtType || "District / Landmark")}: ${escapeHtml(d.name || "Unnamed District")}</h3>
              ${renderPathPill(pathStr)}
            </div>
            ${renderImageBlock(d.mapUrl, d.name || "District Map")}
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
              ${renderFieldBlock("Atmosphere & Sights", d.atmosphere)}
              ${renderFieldBlock("Key Figures / Guardians", d.keyNpcs)}
              ${renderFieldBlock("Controlling Factions", d.factionsPresence)}
              ${renderFieldBlock("Notable Spots", d.notableSpots)}
              ${renderFieldBlock("Hazards & Secrets", d.hazardsSecrets)}
              ${renderFieldBlock("History", d.history)}
              ${renderFieldBlock("Rumors & Hooks", d.rumors)}
              ${renderFieldBlock("Notes", d.notes, true)}
            </div>
          </div>
        `;
      })
      .join("")}

    ${
      markets.length > 0
        ? `
          <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
            <h3 class="text-base font-bold text-white border-b border-slate-800 pb-2">Streets, Taverns, Shops &amp; Buildings</h3>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
              ${markets
                .map((m) => {
                  const pathStr = formatLocationPathString(normSetting, "markets", m) || m.townLocation;
                  return `
                    <div class="p-3 rounded-lg bg-slate-900/75 border border-slate-800 text-xs space-y-1.5">
                      <div class="font-bold text-white flex items-center justify-between gap-2 flex-wrap">
                        <span>${escapeHtml(m.marketName || "Location")}${m.localeType ? ` <span class="text-slate-400 font-normal">(${escapeHtml(m.localeType)})</span>` : ""}</span>
                        ${pathStr ? `<span class="text-amber-300 font-normal text-[11px]">${escapeHtml(pathStr)}</span>` : ""}
                      </div>
                      ${hasText(m.traderName) ? `<div class="text-slate-300">Proprietor / Contact: ${escapeHtml(m.traderName)}</div>` : ""}
                      ${hasText(m.atmosphere) ? `<div class="text-slate-200 whitespace-pre-line">${escapeHtml(m.atmosphere)}</div>` : ""}
                      ${hasText(m.secretsRumors) ? `<div class="text-slate-300 whitespace-pre-line italic">${escapeHtml(m.secretsRumors)}</div>` : ""}
                      ${hasText(m.itemsAndPrices) ? `<div class="text-slate-200 whitespace-pre-line">${escapeHtml(m.itemsAndPrices)}</div>` : ""}
                      ${hasText(m.notes) ? `<div class="text-slate-400 whitespace-pre-line border-t border-slate-800/80 pt-1"><span class="font-semibold text-slate-300">Notes:</span> ${escapeHtml(m.notes)}</div>` : ""}
                      ${renderImageBlock(m.imageUrl, m.marketName || "Location Image")}
                    </div>
                  `;
                })
                .join("")}
            </div>
          </div>
        `
        : ""
    }
  `;
}

function renderInteractiveAtlasSection(atlas, setting = {}) {
  const maps = Array.isArray(atlas.maps) ? atlas.maps : [];
  const pins = Array.isArray(atlas.pins) ? atlas.pins : [];
  const routes = Array.isArray(atlas.routes) ? atlas.routes : [];
  const atlasNotes =
    typeof atlas.worldMapNotes === "string" && atlas.worldMapNotes.trim()
      ? atlas.worldMapNotes
      : setting?.worldMapNotes || "";

  const mapsHtml = maps
    .map((m) => {
      const mapId = m.id || "default-world";
      const mapPins = pins.filter((p) => (p.mapId || "default-world") === mapId);
      const mapRoutes = routes.filter((r) => (r.mapId || "default-world") === mapId);
      const hasCustomUrl =
        hasText(m.url) &&
        !String(m.url).includes("transparenttextures.com/patterns/aged-paper.png");
      const metaParts = [
        m.milesPerSquare ? `Scale: ${m.milesPerSquare} ${m.unit || "Miles"} / sq` : "",
        `${mapPins.length} pin${mapPins.length === 1 ? "" : "s"}`,
        `${mapRoutes.length} route${mapRoutes.length === 1 ? "" : "s"}`
      ].filter(Boolean);

      return `
        <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
            <h3 class="text-base font-bold text-white">${escapeHtml(m.name || "Atlas Map")}</h3>
            <span class="text-xs text-amber-300 font-medium">${escapeHtml(metaParts.join(" • "))}</span>
          </div>
          ${hasCustomUrl ? renderImageBlock(m.url, m.name || "Atlas Map") : ""}
          ${
            mapPins.length > 0
              ? `
                <div class="space-y-1.5">
                  <div class="text-[11px] font-bold uppercase tracking-wider text-amber-300">Map Pins &amp; Landmarks</div>
                  <div class="grid grid-cols-1 md:grid-cols-2 gap-2">
                    ${mapPins
                      .map(
                        (p) => `
                      <div class="p-2.5 rounded-lg bg-slate-900/75 border border-slate-800 text-xs">
                        <div class="font-bold text-white">${escapeHtml(p.customLabel || "Map Pin")}</div>
                        ${hasText(p.note) ? `<div class="text-slate-300 mt-0.5">${escapeHtml(p.note)}</div>` : ""}
                      </div>
                    `
                      )
                      .join("")}
                  </div>
                </div>
              `
              : ""
          }
          ${
            mapRoutes.length > 0
              ? `
                <div class="space-y-1.5">
                  <div class="text-[11px] font-bold uppercase tracking-wider text-amber-300">Saved Travel Routes</div>
                  <div class="grid grid-cols-1 md:grid-cols-2 gap-2">
                    ${mapRoutes
                      .map((r) => {
                        const stops = Array.isArray(r.stops) ? r.stops : [];
                        return `
                      <div class="p-2.5 rounded-lg bg-slate-900/75 border border-slate-800 text-xs">
                        <div class="font-bold text-white">${escapeHtml(r.name || "Unnamed Route")}</div>
                        <div class="text-amber-200/90 mt-0.5">${escapeHtml(`${r.distance || 0} ${r.unit || "Miles"}${r.travelTime ? ` • Est. ${r.travelTime}` : ""}`)}</div>
                        ${
                          stops.length > 0
                            ? `<div class="text-[11px] text-slate-300 mt-1 space-y-0.5">
                                ${stops
                                  .map(
                                    (s) =>
                                      `<div>• ${escapeHtml(s.desc || "Stop")} <span class="text-slate-400">(${s.hours || 0}h)</span></div>`
                                  )
                                  .join("")}
                              </div>`
                            : ""
                        }
                      </div>
                    `;
                      })
                      .join("")}
                  </div>
                </div>
              `
              : ""
          }
        </div>
      `;
    })
    .join("");

  const notesHtml = hasText(atlasNotes)
    ? `
      <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5">
        ${renderFieldBlock("Geography, Landmarks & Travel Scale Notes", atlasNotes, true)}
      </div>
    `
    : "";

  return `${mapsHtml}${notesHtml}`;
}

function renderDeitiesSection(deities) {
  return `
    ${
      hasAnyField(deities, [
        "religionEssentialToPlot",
        "godsCountFocus",
        "playersNeedFollowers",
        "godsAndCharacteristicsOverview"
      ])
        ? `<div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
            ${renderFieldBlock("Role of Faith in the Story", deities.religionEssentialToPlot)}
            ${renderFieldBlock("Pantheon Scope", deities.godsCountFocus)}
            ${renderFieldBlock("Player Devotion", deities.playersNeedFollowers)}
            ${renderFieldBlock("Pantheon Overview", deities.godsAndCharacteristicsOverview, true)}
          </div>`
        : ""
    }
    ${(deities.deities || [])
      .map(
        (d) => `
      <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
        <div class="flex items-center justify-between gap-2 flex-wrap border-b border-slate-800 pb-2">
          <h3 class="text-base font-bold text-white">${escapeHtml(d.name || "Deity")}</h3>
          <span class="text-xs text-amber-300">${[d.alignment, d.domain].filter(Boolean).join(" • ")}</span>
        </div>
        ${renderImageBlock(d.imageUrl, d.name || "Deity Symbol")}
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          ${renderFieldBlock("Titles", d.titles)}
          ${renderFieldBlock("Holy Symbol & Tenets", d.symbolTenets)}
          ${renderFieldBlock("Characteristics & Dogma", d.characteristics)}
          ${renderFieldBlock("Temples & Sacred Sites", d.templeLocations)}
          ${renderFieldBlock("Sacred Symbols (Animal/Plant/Gem/Color)", d.alignedSymbols, true)}
          ${renderFieldBlock("Notes", d.notes, true)}
        </div>
      </div>
    `
      )
      .join("")}
  `;
}

function renderItemsSection(items, dndMode, pf1eMode, dhMode) {
  const blocks = [];

  if (Array.isArray(items.items) && items.items.length > 0) {
    blocks.push(`
      <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
        <h3 class="text-base font-bold text-white border-b border-slate-800 pb-2">Relics &amp; Curiosities</h3>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          ${items.items
            .map((it) => {
              const meta = pf1eMode
                ? [it.pf1ePrice, it.pf1eSlot, it.pf1eCasterLevel, it.pf1eAura].filter(Boolean).join(" • ")
                : dndMode && it.rarity
                ? `${it.rarity}${it.requiresAttunement ? ", Attunement" : ""}`
                : "";
              return `
                <div class="p-3 rounded-lg bg-slate-900/75 border border-slate-800 text-xs space-y-1">
                  <div class="font-bold text-white">
                    ${escapeHtml(it.name || "Item")}
                    ${meta ? `<span class="text-amber-300 font-normal">(${escapeHtml(meta)})</span>` : ""}
                  </div>
                  ${renderImageBlock(it.imageUrl, it.name || "Item")}
                  ${hasText(it.description) ? `<div class="text-slate-200 whitespace-pre-line">${escapeHtml(it.description)}</div>` : ""}
                  ${hasText(it.notes) ? `<div class="text-slate-400 whitespace-pre-line border-t border-slate-800/80 pt-1 mt-1"><span class="font-semibold text-slate-300">Notes:</span> ${escapeHtml(it.notes)}</div>` : ""}
                </div>
              `;
            })
            .join("")}
        </div>
      </div>
    `);
  }

  if (Array.isArray(items.armor) && items.armor.length > 0) {
    blocks.push(`
      <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
        <h3 class="text-base font-bold text-white border-b border-slate-800 pb-2">Armor &amp; Wardings</h3>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          ${items.armor
            .map((arm) => {
              const meta = pf1eMode
                ? [
                    arm.ac && `Bonus ${arm.ac}`,
                    arm.pf1eMaxDex && `Max Dex ${arm.pf1eMaxDex}`,
                    arm.pf1eAcp && `ACP ${arm.pf1eAcp}`,
                    arm.pf1eSpellFailure && `ASF ${arm.pf1eSpellFailure}`,
                    arm.cost
                  ]
                    .filter(Boolean)
                    .join(" • ")
                : [arm.ac ? (dhMode ? `Score ${arm.ac}` : `AC ${arm.ac}`) : "", arm.cost].filter(Boolean).join(" • ");
              return `
                <div class="p-3 rounded-lg bg-slate-900/75 border border-slate-800 text-xs space-y-1">
                  <div class="font-bold text-white">
                    ${escapeHtml(arm.nameLevel || "Armor")}
                    <span class="text-sky-300 font-normal">${escapeHtml(meta)}</span>
                  </div>
                  ${hasText(arm.description) ? `<div class="text-slate-200 whitespace-pre-line">${escapeHtml(arm.description)}</div>` : ""}
                  ${hasText(arm.notes) ? `<div class="text-slate-400 whitespace-pre-line border-t border-slate-800/80 pt-1 mt-1"><span class="font-semibold text-slate-300">Notes:</span> ${escapeHtml(arm.notes)}</div>` : ""}
                </div>
              `;
            })
            .join("")}
        </div>
      </div>
    `);
  }

  if (Array.isArray(items.weapons) && items.weapons.length > 0) {
    blocks.push(`
      <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
        <h3 class="text-base font-bold text-white border-b border-slate-800 pb-2">Armory &amp; Weapons</h3>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          ${items.weapons
            .map((wpn) => {
              const meta = pf1eMode
                ? [wpn.damage, wpn.pf1eCrit, wpn.pf1eDmgType, wpn.pf1eRange, wpn.pf1ePrice].filter(Boolean).join(" • ")
                : [wpn.damage, dhMode ? wpn.dhTrait : "", dhMode ? wpn.dhRange : ""].filter(Boolean).join(" • ");
              return `
                <div class="p-3 rounded-lg bg-slate-900/75 border border-slate-800 text-xs space-y-1">
                  <div class="font-bold text-white">
                    ${escapeHtml(wpn.nameLevel || "Weapon")}
                    <span class="text-rose-300 font-normal">${escapeHtml(meta)}</span>
                  </div>
                  ${hasText(wpn.description) ? `<div class="text-slate-200 whitespace-pre-line">${escapeHtml(wpn.description)}</div>` : ""}
                  ${hasText(wpn.notes) ? `<div class="text-slate-400 whitespace-pre-line border-t border-slate-800/80 pt-1 mt-1"><span class="font-semibold text-slate-300">Notes:</span> ${escapeHtml(wpn.notes)}</div>` : ""}
                </div>
              `;
            })
            .join("")}
        </div>
      </div>
    `);
  }

  if (Array.isArray(items.spells) && items.spells.length > 0) {
    blocks.push(`
      <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
        <h3 class="text-base font-bold text-white border-b border-slate-800 pb-2">${dhMode ? "Domain Cards & Grimoires" : "Grimoire & Spells"}</h3>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          ${items.spells
            .map((spl) => {
              const meta = dhMode
                ? [spl.dhDomain, spl.spellLevel, spl.dhCardType, spl.damage].filter(Boolean).join(" • ")
                : pf1eMode
                ? [
                    spl.spellLevel,
                    spl.school,
                    spl.castingTime,
                    spl.range,
                    spl.pf1eSave && `Save: ${spl.pf1eSave}`,
                    spl.pf1eSr && `SR: ${spl.pf1eSr}`
                  ]
                    .filter(Boolean)
                    .join(" • ")
                : [spl.spellLevel, spl.school, spl.castingTime, spl.range].filter(Boolean).join(" • ");
              return `
                <div class="p-3 rounded-lg bg-slate-900/75 border border-slate-800 text-xs space-y-1">
                  <div class="font-bold text-white">
                    ${escapeHtml(spl.nameLevel || "Spell")}
                    <span class="text-purple-300 font-normal">${escapeHtml(meta)}</span>
                  </div>
                  ${hasText(spl.description) ? `<div class="text-slate-200 whitespace-pre-line">${escapeHtml(spl.description)}</div>` : ""}
                  ${hasText(spl.notes) ? `<div class="text-slate-400 whitespace-pre-line border-t border-slate-800/80 pt-1 mt-1"><span class="font-semibold text-slate-300">Notes:</span> ${escapeHtml(spl.notes)}</div>` : ""}
                </div>
              `;
            })
            .join("")}
        </div>
      </div>
    `);
  }

  return blocks.join("");
}

function renderSessionsSection(sessions) {
  return sessions
    .map((s) => {
      const events = Array.isArray(s.events) ? s.events.filter((e) => hasText(e.text)) : [];
      return `
        <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-3">
          <div class="flex items-center justify-between gap-2 flex-wrap border-b border-slate-800 pb-2">
            <h3 class="text-base font-bold text-white">${escapeHtml(s.sessionTitle || "Session Recap")}</h3>
            <span class="text-xs text-amber-300">${[s.date, s.time, s.length].filter(Boolean).join(" • ")}</span>
          </div>
          ${renderImageBlock(s.imageUrl, s.sessionTitle || "Session Handout")}
          ${
            events.length > 0
              ? `<div class="space-y-1.5">
                  <div class="text-xs font-bold uppercase tracking-wider text-amber-300">Key Session Events</div>
                  <ul class="space-y-1 text-xs sm:text-sm text-slate-100">
                    ${events
                      .map(
                        (ev) => `
                      <li class="flex items-start gap-2">
                        <span class="font-bold text-emerald-400 shrink-0">${ev.completed ? "✓" : "•"}</span>
                        <span class="whitespace-pre-line">${escapeHtml(ev.text.trim())}</span>
                      </li>
                    `
                      )
                      .join("")}
                  </ul>
                </div>`
              : ""
          }
          ${renderFieldBlock("Session Notes & Cliffhangers", s.notes, true)}
        </div>
      `;
    })
    .join("");
}

function renderInitiativeSection(init, pf1eMode, dhMode) {
  const pcs = (init.pcNpcs || []).filter((p) => hasText(p.name));
  const foes = (init.enemies || []).filter((e) => hasText(e.name));
  return `
    <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
      <div class="flex items-center justify-between flex-wrap gap-2 text-xs text-amber-300 font-semibold border-b border-slate-800 pb-2">
        <span>${[init.campaignName, init.session, init.date].filter(Boolean).join(" • ") || "Active Encounter Roster"}</span>
        <span>${dhMode ? `GM Fear Pool: ${init.dhGmFear ?? 2} / 12` : `Round ${init.currentRound || 1}`}</span>
      </div>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        ${
          pcs.length > 0
            ? `<div>
                <div class="font-bold text-emerald-400 uppercase mb-1">Party &amp; Allies</div>
                <ul class="space-y-1 text-slate-200">
                  ${pcs
                    .map(
                      (p) => `<li><strong>${escapeHtml(p.name)}</strong> — ${
                        dhMode
                          ? `Evasion ${escapeHtml(p.ac || "10")}, HP ${escapeHtml(p.hp || "6")}`
                          : pf1eMode
                          ? `Init ${escapeHtml(p.initiative || "0")}, AC ${escapeHtml(p.ac || "—")}/${escapeHtml(p.pf1eTouchAc || "—")}/${escapeHtml(p.pf1eFlatFootedAc || "—")}, CMD ${escapeHtml(p.pf1eCmd || "—")}, HP ${escapeHtml(p.hp || "—")}`
                          : `Init ${escapeHtml(p.initiative || "0")}, AC ${escapeHtml(p.ac || "—")}, HP ${escapeHtml(p.hp || "—")}`
                      }</li>`
                    )
                    .join("")}
                </ul>
              </div>`
            : ""
        }
        ${
          foes.length > 0
            ? `<div>
                <div class="font-bold text-rose-400 uppercase mb-1">${dhMode ? "Adversaries" : "Enemies"}</div>
                <ul class="space-y-1 text-slate-200">
                  ${foes
                    .map(
                      (e) => `<li><strong>${escapeHtml(e.name)}</strong> — ${
                        dhMode
                          ? `Diff ${escapeHtml(e.ac || "12")}, HP ${escapeHtml(e.hp || "5")}`
                          : pf1eMode
                          ? `Init ${escapeHtml(e.initiative || "0")}, AC ${escapeHtml(e.ac || "—")}/${escapeHtml(e.pf1eTouchAc || "—")}/${escapeHtml(e.pf1eFlatFootedAc || "—")}, CMD ${escapeHtml(e.pf1eCmd || "—")}, HP ${escapeHtml(e.hp || "—")}`
                          : `Init ${escapeHtml(e.initiative || "0")}, AC ${escapeHtml(e.ac || "—")}, HP ${escapeHtml(e.hp || "—")}`
                      }</li>`
                    )
                    .join("")}
                </ul>
              </div>`
            : ""
        }
      </div>
      ${renderImageBlock(init.battleMapUrl, "Encounter Battle Map")}
    </div>
  `;
}

function renderRandomEncountersSection(enc) {
  const rows = (enc.rows || []).filter((r) => hasText(r.day) || hasText(r.night) || hasText(r.enemies));
  return `
    <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 overflow-x-auto">
      <table class="w-full text-left text-xs border-collapse">
        <thead>
          <tr class="border-b border-slate-800 text-amber-300 uppercase text-[10px]">
            <th class="py-2 px-2.5">Day</th>
            <th class="py-2 px-2.5">Night</th>
            <th class="py-2 px-2.5">Encounter / Enemies</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-800/70 text-slate-200">
          ${rows
            .map(
              (r) => `
            <tr>
              <td class="py-2 px-2.5 font-semibold">${escapeHtml(r.day || "—")}</td>
              <td class="py-2 px-2.5 font-semibold">${escapeHtml(r.night || "—")}</td>
              <td class="py-2 px-2.5">${escapeHtml(r.enemies || "")}</td>
            </tr>
          `
            )
            .join("")}
        </tbody>
      </table>
    </div>
  `;
}

function renderTravelSection(travel) {
  const groups = [
    ["weatherSpringDay", "Mild Season — Day Weather"],
    ["weatherSpringNight", "Mild Season — Night Weather"],
    ["weatherWinterDay", "Winter — Day Weather"],
    ["weatherWinterNight", "Winter — Night Weather"],
    ["terrainForestPlains", "Forest / Plains / Hills"],
    ["terrainMountains", "Mountains / High Passes"],
    ["terrainUnderground", "Underground / Caverns"],
    ["terrainTundraSnow", "Tundra / Snow"],
    ["huntingSuccess", "Foraging & Hunt (Success)"],
    ["huntingFailure", "Foraging & Hunt (Complication)"],
    ["discoverySuccess", "Landmarks & Ruins (Success)"],
    ["discoveryFailure", "Landmarks & Ruins (Complication)"],
    ["campingSuccess", "Making Camp (Success)"],
    ["campingFailure", "Making Camp (Complication)"],
    ["explorationSuccess", "Wayfinding (Success)"],
    ["explorationFailure", "Wayfinding (Complication)"],
    ["npcSuccess", "Wayfarers (Friendly)"],
    ["npcFailure", "Wayfarers (Complication)"],
    ["bardSuccess", "Tavern Tales (Triumph)"],
    ["bardFailure", "Tavern Tales (Tough Crowd)"]
  ];

  const populatedGroups = groups
    .map(([key, label]) => {
      const filledRows = (travel[key] || []).filter(
        (r) => hasText(r.condition) || hasText(r.event) || hasText(r.result)
      );
      return filledRows.length > 0 ? { label, rows: filledRows } : null;
    })
    .filter(Boolean);

  return `
    ${renderImageBlock(travel.travelMapUrl, "Overland Route Map")}
    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
      ${populatedGroups
        .map(
          (g) => `
        <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-2">
          <h4 class="text-xs font-bold uppercase tracking-wider text-amber-300">${escapeHtml(g.label)}</h4>
          <ul class="space-y-1 text-xs text-slate-200">
            ${g.rows
              .map(
                (r) => `
              <li>
                <strong class="text-white">${r.roll}.</strong>
                ${escapeHtml(r.condition || r.event || "")}
                ${hasText(r.check) ? `<span class="text-amber-300">(${escapeHtml(r.check)})</span>` : ""}
                ${hasText(r.result) ? `→ ${escapeHtml(r.result)}` : ""}
              </li>
            `
              )
              .join("")}
          </ul>
        </div>
      `
        )
        .join("")}
    </div>
  `;
}

function renderMiscNotesSection(miscNotesList) {
  return `
    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
      ${miscNotesList
        .map(
          (n) => `
        <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-1.5">
          <h4 class="text-xs font-bold uppercase tracking-wider text-amber-300">${escapeHtml(n.chapter)}</h4>
          <div class="text-xs sm:text-sm text-slate-100 leading-relaxed whitespace-pre-line">${escapeHtml(n.text)}</div>
        </div>
      `
        )
        .join("")}
    </div>
  `;
}

function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
