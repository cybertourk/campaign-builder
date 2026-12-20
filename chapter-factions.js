// chapter-factions.js
// Dedicated interactive workbook for Chapter 6: Faction (Pages 127–128+).
// Renders the active section selected from the vertical nested sidebar in ui-campaign.js.

import { createEntity, updateEntity } from "./firebase-manager.js";
import {
  loadChapterDataWithDraft,
  getChapterStatusMeta,
  wireChapterDraftLifecycle
} from "./state.js";

export const FACTIONS_TABS = [
  { id: "faction-profiles", label: "Faction Dossiers", icon: "shield" },
  { id: "factions-overview", label: "Power Dynamics", icon: "flag" },
  { id: "misc-notes", label: "Intrigue Notes", icon: "sticky-note" }
];

let activeFactionsTab = "faction-profiles";
let selectedFactionIndex = 0;
let pendingFocusFactionName = false;

function createBlankFaction() {
  return {
    factionName: "",
    imageUrl: "",
    leader: "",
    location: "",
    alignment: "",
    motivationGoal: "",
    enemies: "",
    allies: "",
    characteristics: "",
    description: "",
    keyMembersRoles: ""
  };
}

function getDefaultFactionsData() {
  return {
    // Power Dynamics Overview Prompts (all optional; keys preserved for backward compatibility)
    opposingFactionsCount: "",
    playersAlliedOrAgainst: "",
    factionsHierarchy: "",
    factionsSummaryList: "",
    mainQuestInteraction: "",

    // Repeatable Faction Sheets
    factions: [],

    // Chapter 6 Misc Notes
    miscNotes: ""
  };
}

export function renderFactionsChapter(paneContainer, state, options = {}) {
  if (options.activeSectionId) {
    activeFactionsTab = options.activeSectionId;
  }

  const { campId, existingDoc, isDirty, data } = loadChapterDataWithDraft(
    state,
    "faction",
    getDefaultFactionsData()
  );
  if (!Array.isArray(data.factions)) data.factions = [];

  if (selectedFactionIndex >= data.factions.length) {
    selectedFactionIndex = Math.max(0, data.factions.length - 1);
  }

  const currentSection =
    FACTIONS_TABS.find((t) => t.id === activeFactionsTab) || FACTIONS_TABS[0];
  const statusMeta = getChapterStatusMeta(existingDoc, isDirty);

  paneContainer.innerHTML = `
    <!-- Chapter & Active Section Header -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 mb-6 border-b border-slate-800">
      <div class="flex items-start gap-3">
        <div class="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center shrink-0 mt-0.5">
          <i data-lucide="${currentSection.icon}" class="w-5 h-5 text-indigo-400"></i>
        </div>
        <div>
          <div class="flex items-center gap-2 flex-wrap">
            <h1 class="text-xl font-bold text-white">${escapeHtml(currentSection.label)}</h1>
            <span class="text-[11px] font-medium px-2 py-0.5 rounded-full bg-indigo-950/80 text-indigo-300 border border-indigo-800/50">
              Phase II • Factions & Rivalries
            </span>
          </div>
          <p class="text-slate-400 text-xs sm:text-sm mt-1">
            Build guilds, orders, syndicates, and noble houses one faction at a time—then connect their rivalries as your world grows.
          </p>
        </div>
      </div>

      <div class="flex items-center gap-3 shrink-0">
        <span id="factions-save-status" class="${statusMeta.className}">
          ${statusMeta.text}
        </span>
        <button id="save-factions-btn" class="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2 rounded-lg text-xs font-medium transition shadow-lg shadow-indigo-600/20">
          <i data-lucide="save" class="w-4 h-4"></i> Save Factions
        </button>
      </div>
    </div>

    <!-- Active Section Content -->
    <div class="space-y-6 flex-1">
      ${renderFactionsTabContent(activeFactionsTab, data)}
    </div>
  `;

  const statusEl = paneContainer.querySelector("#factions-save-status");
  const draftLifecycle = wireChapterDraftLifecycle({
    paneContainer,
    campId,
    chapterType: "faction",
    data,
    statusEl,
    collectFn: collectFactionsForm,
    initialDirty: isDirty
  });

  if (activeFactionsTab === "faction-profiles") {
    wireFactionControls(paneContainer, state, existingDoc, data, draftLifecycle, options);
  } else if (activeFactionsTab === "factions-overview") {
    wireOverviewShortcuts(paneContainer, state, data, draftLifecycle, options);
  }

  // Save to Firestore
  paneContainer.querySelector("#save-factions-btn").addEventListener("click", async () => {
    collectFactionsForm(paneContainer, data);
    statusEl.textContent = "Saving...";
    statusEl.className = "text-xs text-amber-400";

    const summary =
      data.factions.length > 0
        ? `Factions: ${data.factions.map((f) => f.factionName || "Unnamed").join(", ")}`
        : data.factionsSummaryList || "Factions Overview";

    try {
      if (existingDoc && existingDoc.id) {
        await updateEntity(existingDoc.id, {
          title: "Factions",
          content: summary,
          systemData: data
        });
      } else {
        await createEntity({
          type: "faction",
          title: "Factions",
          content: summary,
          systemData: data
        });
      }
      statusEl.textContent = "Saved to cloud";
      statusEl.className = "text-xs text-emerald-400";
    } catch (err) {
      statusEl.textContent = "Save failed";
      statusEl.className = "text-xs text-rose-400";
    }
  });
}

function renderFactionsTabContent(tabId, data) {
  switch (tabId) {
    case "factions-overview": {
      const factions = data.factions || [];
      return `
        <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-5">
          <!-- Quick link to the faction-by-faction builder -->
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800/80">
            <div class="space-y-1.5 min-w-0">
              <div class="text-xs font-bold uppercase tracking-wider text-amber-200">
                Factions in Your World (${factions.length})
              </div>
              ${
                factions.length === 0
                  ? `<p class="text-xs text-slate-400">No individual factions created yet—start by adding one in <strong>Faction Dossiers</strong> whenever you're ready.</p>`
                  : `<div class="flex items-center gap-1.5 flex-wrap">
                      ${factions
                        .map(
                          (f, i) => `
                        <button type="button" data-jump-faction-idx="${i}"
                          class="overview-jump-faction-btn px-2.5 py-1 rounded-full text-[11px] font-medium bg-slate-900 border border-slate-700/80 text-amber-100 hover:border-amber-400/70 transition">
                          ${escapeHtml(f.factionName || `Faction #${i + 1}`)}
                        </button>
                      `
                        )
                        .join("")}
                    </div>`
              }
            </div>
            <button type="button" id="overview-add-faction-btn"
              class="rpg-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 self-start sm:self-center">
              <i data-lucide="plus" class="w-3.5 h-3.5 text-amber-300"></i>
              <span>Add a Faction</span>
            </button>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            ${renderField(
              "opposingFactionsCount",
              "What Kinds of Factions Shape This World? (Optional Big-Picture Notes)",
              "Jot down broad ideas about competing powers (e.g., knightly orders, merchant guilds, thieves' syndicates)—you can add individual factions one by one in Faction Dossiers...",
              data.opposingFactionsCount,
              3
            )}
            ${renderField(
              "playersAlliedOrAgainst",
              "Will Your Characters Need to Be Allied With or Against One?",
              "Can players join multiple factions, pick a side, or remain independent mercenaries?",
              data.playersAlliedOrAgainst,
              3
            )}
          </div>

          ${renderField(
            "factionsHierarchy",
            "How Do Your Factions Rank or Hold Power? (Optional)",
            "Which factions hold supreme authority, which operate in the shadows, and who answers to whom?",
            data.factionsHierarchy,
            3
          )}

          ${renderField(
            "mainQuestInteraction",
            "How Do Your Factions Interact with the Main Quest?",
            "Describe how the factions you've created relate to the central plot—allies, villains, rivals, or neutral bystanders...",
            data.mainQuestInteraction,
            4
          )}

          ${renderField(
            "factionsSummaryList",
            "Additional Cross-Faction Notes (Optional)",
            "Any quick comparisons, rough faction brainstorms, or alliances/rivalries you haven't built full dossiers for yet...",
            data.factionsSummaryList,
            3
          )}
        </div>
      `;
    }

    case "faction-profiles":
      return renderFactionProfilesTab(data);

    case "misc-notes":
      return `
        <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
          <h3 class="text-sm font-bold text-white flex items-center gap-2">
            <i data-lucide="sticky-note" class="w-4 h-4 text-amber-400"></i> Factions — Misc Notes
          </h3>
          <p class="text-xs text-slate-400">Track party reputation scores, secret handshakes, faction ranks, or initiation trials.</p>
          ${renderField(
            "miscNotes",
            "Miscellaneous Faction Notes",
            "Write extra faction lore, reputation rewards, or political intrigue notes here...",
            data.miscNotes,
            12
          )}
        </div>
      `;

    default:
      return "";
  }
}

function renderFactionProfilesTab(data) {
  const factions = data.factions || [];
  const isStarterDraft = factions.length === 0;
  const activeFaction = isStarterDraft ? createBlankFaction() : factions[selectedFactionIndex] || factions[0];

  return `
    <!-- Faction-by-Faction Prompt Header & Add Button -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-950/60 border border-slate-800 rounded-xl p-4">
      <div>
        <h3 class="text-sm font-bold text-white">What is a faction that exists in your world?</h3>
        <p class="text-xs text-slate-400 mt-0.5">
          Start by filling out one guild, order, syndicate, or noble house below—add more factions anytime as your campaign grows.
        </p>
      </div>
      <button type="button" id="add-faction-btn" class="inline-flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white px-3.5 py-2 rounded-lg text-xs font-medium transition shrink-0">
        <i data-lucide="plus" class="w-4 h-4"></i>
        <span>Add Another Faction</span>
      </button>
    </div>

    ${
      factions.length > 0
        ? `
          <!-- Faction Selector Pills -->
          <div class="flex items-center gap-2 flex-wrap">
            ${factions
              .map(
                (f, i) => `
              <button type="button" data-faction-idx="${i}" class="select-faction-btn px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                  i === selectedFactionIndex
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-950 text-slate-300 border border-slate-800 hover:border-slate-700"
                }">
                ${escapeHtml(f.factionName || `Faction #${i + 1}`)}
              </button>
            `
              )
              .join("")}
            <button type="button" id="add-faction-pill-btn"
              class="px-3 py-1.5 rounded-lg text-xs font-medium transition bg-slate-950/80 text-amber-200 border border-dashed border-amber-500/45 hover:border-amber-400 inline-flex items-center gap-1">
              <i data-lucide="plus" class="w-3.5 h-3.5"></i>
              <span>New Faction</span>
            </button>
          </div>
        `
        : ""
    }

    <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-5">
      <!-- Top Header: Faction Name + Delete -->
      <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-slate-800 pb-3">
        <div class="flex-1">
          <label class="block text-[11px] font-semibold uppercase tracking-wider text-indigo-400 mb-1">
            ${isStarterDraft ? "Faction Name (e.g., Knights of Justice, Thieves Guild, Noble House)" : "Faction Name"}
          </label>
          <input type="text" data-faction-field="factionName" value="${escapeHtml(activeFaction.factionName || "")}"
            placeholder="e.g., The Iron Vanguard, Shadowveil Syndicate, Lantern Wardens..."
            class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-base font-bold text-white focus:outline-none focus:border-indigo-500" />
        </div>
        ${
          !isStarterDraft
            ? `
              <button type="button" id="delete-faction-btn" class="text-xs text-slate-400 hover:text-rose-400 px-2.5 py-1.5 rounded border border-slate-800 hover:border-rose-800/60 transition self-start sm:self-end shrink-0">
                Remove Faction
              </button>
            `
            : ""
        }
      </div>

      <!-- Faction Crest / Banner Image URL & Preview -->
      <div class="space-y-2.5">
        <label class="block text-xs font-semibold uppercase tracking-wider text-slate-300">
          Faction Crest / Banner Image URL (Optional)
        </label>
        <input type="url" data-faction-field="imageUrl" value="${escapeHtml(activeFaction.imageUrl || "")}"
          placeholder="https://... (Paste a heraldry crest, banner, or insignia image link)"
          class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white focus:outline-none focus:border-indigo-500" />
        <div id="faction-image-preview" class="border border-dashed border-slate-700 rounded-xl bg-slate-900/60 p-3 text-center">
          ${
            activeFaction.imageUrl
              ? `<img src="${escapeHtml(activeFaction.imageUrl)}" alt="Faction Crest" class="max-h-72 mx-auto rounded-lg border border-slate-700 object-contain" />`
              : `<p class="text-xs text-slate-500 py-4">Paste an image URL above to preview the faction's crest or banner here.</p>`
          }
        </div>
      </div>

      <!-- Two-Column Layout -->
      <div class="grid grid-cols-1 md:grid-cols-12 gap-4">
        <!-- Left Column: Enemies, Allies, Characteristics -->
        <div class="md:col-span-5 space-y-4">
          <div>
            <label class="block text-xs font-semibold text-slate-300 mb-1">Enemies</label>
            <textarea data-faction-field="enemies" rows="3"
              placeholder="Rival factions, hunted targets, sworn foes..."
              class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100 focus:outline-none focus:border-indigo-500">${escapeHtml(activeFaction.enemies || "")}</textarea>
          </div>

          <div>
            <label class="block text-xs font-semibold text-slate-300 mb-1">Allies</label>
            <textarea data-faction-field="allies" rows="3"
              placeholder="Friendly guilds, noble patrons, trade partners..."
              class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100 focus:outline-none focus:border-indigo-500">${escapeHtml(activeFaction.allies || "")}</textarea>
          </div>

          <div>
            <label class="block text-xs font-semibold text-slate-300 mb-1">Characteristics</label>
            <textarea data-faction-field="characteristics" rows="5"
              placeholder="Crest/emblem, uniforms, customs, secret signs, resources..."
              class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100 focus:outline-none focus:border-indigo-500">${escapeHtml(activeFaction.characteristics || "")}</textarea>
          </div>
        </div>

        <!-- Right Column: Leader, Location, Alignment, Motivation/Goal, Description, Key Members/Roles -->
        <div class="md:col-span-7 space-y-4">
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-300 mb-1">Leader</label>
              <input type="text" data-faction-field="leader" value="${escapeHtml(activeFaction.leader || "")}"
                placeholder="Grandmaster / Boss..."
                class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white focus:outline-none focus:border-indigo-500" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-300 mb-1">Location / HQ</label>
              <input type="text" data-faction-field="location" value="${escapeHtml(activeFaction.location || "")}"
                placeholder="Citadel, city, hideout..."
                class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white focus:outline-none focus:border-indigo-500" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-300 mb-1">Alignment / Ethos</label>
              <input type="text" data-faction-field="alignment" value="${escapeHtml(activeFaction.alignment || "")}"
                placeholder="e.g., Lawful Neutral"
                class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white focus:outline-none focus:border-indigo-500" />
            </div>
          </div>

          <div>
            <label class="block text-xs font-semibold text-slate-300 mb-1">Motivation / Goal</label>
            <textarea data-faction-field="motivationGoal" rows="2"
              placeholder="What is this faction actively working to achieve?"
              class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100 focus:outline-none focus:border-indigo-500">${escapeHtml(activeFaction.motivationGoal || "")}</textarea>
          </div>

          <div>
            <label class="block text-xs font-semibold text-slate-300 mb-1">Description</label>
            <textarea data-faction-field="description" rows="4"
              placeholder="History, public reputation vs. hidden agenda, methods of operation..."
              class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100 focus:outline-none focus:border-indigo-500">${escapeHtml(activeFaction.description || "")}</textarea>
          </div>

          <div>
            <label class="block text-xs font-semibold text-slate-300 mb-1">Key Members / Roles</label>
            <textarea data-faction-field="keyMembersRoles" rows="3"
              placeholder="Notable officers, contacts, enforcers, spies, and their ranks..."
              class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100 focus:outline-none focus:border-indigo-500">${escapeHtml(activeFaction.keyMembersRoles || "")}</textarea>
          </div>
        </div>
      </div>
    </div>
  `;
}

function wireOverviewShortcuts(paneContainer, state, data, draftLifecycle, options = {}) {
  paneContainer.querySelectorAll(".overview-jump-faction-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      collectFactionsForm(paneContainer, data);
      draftLifecycle?.persistLocalBeforeRerender(false);
      selectedFactionIndex = Number(btn.getAttribute("data-jump-faction-idx")) || 0;
      if (typeof options.onNavigateSection === "function") {
        options.onNavigateSection("faction-profiles");
      } else {
        activeFactionsTab = "faction-profiles";
        renderFactionsChapter(paneContainer, state, options);
        if (window.lucide) window.lucide.createIcons();
      }
    });
  });

  paneContainer.querySelector("#overview-add-faction-btn")?.addEventListener("click", () => {
    collectFactionsForm(paneContainer, data);
    if (data.factions.length > 0) {
      data.factions.push(createBlankFaction());
      selectedFactionIndex = data.factions.length - 1;
      draftLifecycle?.persistLocalBeforeRerender(true);
    } else {
      selectedFactionIndex = 0;
      draftLifecycle?.persistLocalBeforeRerender(false);
    }
    pendingFocusFactionName = true;
    if (typeof options.onNavigateSection === "function") {
      options.onNavigateSection("faction-profiles");
    } else {
      activeFactionsTab = "faction-profiles";
      renderFactionsChapter(paneContainer, state, options);
      if (window.lucide) window.lucide.createIcons();
    }
  });
}

function wireFactionControls(paneContainer, state, existingDoc, data, draftLifecycle, options = {}) {
  const rerenderWithLocalData = (mutated = true) => {
    draftLifecycle?.persistLocalBeforeRerender(mutated);
    renderFactionsChapter(paneContainer, state, options);
    if (window.lucide) window.lucide.createIcons();
  };

  if (pendingFocusFactionName) {
    pendingFocusFactionName = false;
    requestAnimationFrame(() => {
      const nameInput = paneContainer.querySelector('[data-faction-field="factionName"]');
      if (nameInput) {
        nameInput.focus();
        nameInput.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    });
  }

  const handleAddFaction = () => {
    collectFactionsForm(paneContainer, data);
    if (data.factions.length === 0) {
      // Starter card was still blank; create Faction #1 and focus its name input
      data.factions.push(createBlankFaction());
      selectedFactionIndex = 0;
    } else {
      data.factions.push(createBlankFaction());
      selectedFactionIndex = data.factions.length - 1;
    }
    pendingFocusFactionName = true;
    rerenderWithLocalData(true);
  };

  paneContainer.querySelector("#add-faction-btn")?.addEventListener("click", handleAddFaction);
  paneContainer.querySelector("#add-faction-pill-btn")?.addEventListener("click", handleAddFaction);

  paneContainer.querySelectorAll(".select-faction-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      collectFactionsForm(paneContainer, data);
      selectedFactionIndex = Number(btn.getAttribute("data-faction-idx")) || 0;
      rerenderWithLocalData(false);
    });
  });

  const delBtn = paneContainer.querySelector("#delete-faction-btn");
  delBtn?.addEventListener("click", () => {
    if (delBtn.dataset.armed !== "true") {
      delBtn.dataset.armed = "true";
      delBtn.textContent = "Click again to confirm";
      delBtn.classList.add("text-rose-400", "border-rose-700");
      return;
    }
    data.factions.splice(selectedFactionIndex, 1);
    selectedFactionIndex = Math.max(0, selectedFactionIndex - 1);
    rerenderWithLocalData(true);
  });

  const imgInput = paneContainer.querySelector('[data-faction-field="imageUrl"]');
  const imgPreview = paneContainer.querySelector("#faction-image-preview");
  imgInput?.addEventListener("input", () => {
    const val = imgInput.value.trim();
    if (val) {
      imgPreview.innerHTML = `<img src="${escapeHtml(val)}" alt="Faction Crest" class="max-h-72 mx-auto rounded-lg border border-slate-700 object-contain" onerror="this.outerHTML='<p class=\\'text-xs text-rose-400 py-4\\'>Could not load image from that URL.</p>'" />`;
    } else {
      imgPreview.innerHTML = `<p class="text-xs text-slate-500 py-4">Paste an image URL above to preview the faction's crest or banner here.</p>`;
    }
  });
}

function collectFactionsForm(container, data) {
  container.querySelectorAll("[data-factions-field]").forEach((el) => {
    data[el.getAttribute("data-factions-field")] = el.value;
  });

  if (activeFactionsTab === "faction-profiles") {
    const fieldEls = container.querySelectorAll("[data-faction-field]");
    if (fieldEls.length === 0) return;

    if (data.factions[selectedFactionIndex]) {
      fieldEls.forEach((el) => {
        const fField = el.getAttribute("data-faction-field");
        data.factions[selectedFactionIndex][fField] = el.value;
      });
    } else {
      const draftEntry = createBlankFaction();
      let hasAnyContent = false;
      fieldEls.forEach((el) => {
        const fField = el.getAttribute("data-faction-field");
        draftEntry[fField] = el.value;
        if (String(el.value || "").trim().length > 0) {
          hasAnyContent = true;
        }
      });
      if (hasAnyContent) {
        data.factions.push(draftEntry);
        selectedFactionIndex = data.factions.length - 1;
      }
    }
  }
}

function renderField(fieldName, label, placeholder, value, rows = 3) {
  return `
    <div>
      <label class="block text-xs font-semibold text-slate-300 mb-1.5">${escapeHtml(label)}</label>
      <textarea data-factions-field="${fieldName}" rows="${rows}" placeholder="${escapeHtml(placeholder)}"
        class="w-full px-3.5 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100 leading-relaxed focus:outline-none focus:border-indigo-500">${escapeHtml(value)}</textarea>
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
