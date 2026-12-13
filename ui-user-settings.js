// ui-user-settings.js
// Manages persistent User Settings & GM Profile preferences in RealmForge,
// rendering a Centered Tabbed Modal for Campaign Muse & Prompts, Appearance &
// Readability (Stone/Parchment + Table Text Size), Codex & PDF Export defaults,
// and GM Account & Data (Display Name editor, JSON Backup download, and Sign Out).

import { appState, setState } from "./state.js";
import { auth, db } from "./firebase-config.js";
import { updateProfile } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  doc,
  setDoc,
  collection,
  getDocs,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { logoutUser } from "./firebase-manager.js";
import { getTheme, setTheme, applyThemeToImages } from "./theme-manager.js";
import {
  GUIDE_PERSONALITIES,
  PREP_PATHS,
  getGuideSettings,
  saveGuideSettings
} from "./prompt-guide.js";

const USER_SETTINGS_STORAGE_KEY = "realmforge_user_settings_v1";

const DEFAULT_USER_SETTINGS = {
  showPromptBanner: true,
  textScale: "standard", // 'compact' | 'standard' | 'large'
  codexUnderlines: true,
  pdfIncludeMedia: true
};

let userSettings = { ...DEFAULT_USER_SETTINGS };
let activeSettingsTab = "muse"; // 'muse' | 'appearance' | 'codex-export' | 'account'

// ============================================================================
// 1. PERSISTENCE & DOM ATTRIBUTE APPLICATION
// ============================================================================

export function initUserSettings() {
  try {
    const raw = localStorage.getItem(USER_SETTINGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      userSettings = {
        ...DEFAULT_USER_SETTINGS,
        ...parsed
      };
    }
  } catch (_e) {
    userSettings = { ...DEFAULT_USER_SETTINGS };
  }

  applyUserSettingsToDocument();
}

export function getUserSettings() {
  return { ...userSettings };
}

export function updateUserSettings(partial) {
  userSettings = {
    ...userSettings,
    ...partial
  };

  try {
    localStorage.setItem(USER_SETTINGS_STORAGE_KEY, JSON.stringify(userSettings));
  } catch (_e) {
    // Ignore storage errors in restricted browser contexts
  }

  applyUserSettingsToDocument();
}

export function applyUserSettingsToDocument() {
  if (typeof document === "undefined" || !document.documentElement) return;
  const scale = ["compact", "standard", "large"].includes(userSettings.textScale)
    ? userSettings.textScale
    : "standard";
  document.documentElement.setAttribute("data-text-scale", scale);
  document.documentElement.setAttribute(
    "data-codex-underlines",
    userSettings.codexUnderlines ? "true" : "false"
  );
}

// ============================================================================
// 2. ACCOUNT DISPLAY NAME UPDATE & FULL JSON BACKUP
// ============================================================================

async function updateGmDisplayName(newName) {
  const trimmed = String(newName || "").trim();
  if (!trimmed || !auth.currentUser) return;

  await updateProfile(auth.currentUser, { displayName: trimmed });

  const userRef = doc(db, "users", auth.currentUser.uid);
  await setDoc(
    userRef,
    {
      displayName: trimmed,
      updatedAt: serverTimestamp()
    },
    { merge: true }
  );

  if (appState.user) {
    setState({
      user: {
        ...appState.user,
        displayName: trimmed
      }
    });
  }
}

async function downloadFullVaultBackup() {
  const uid = appState.user?.uid;
  if (!uid) return;

  const exportPayload = {
    exportedAt: new Date().toISOString(),
    app: "RealmForge Campaign Planner",
    gm: {
      uid,
      displayName: appState.user.displayName || "",
      email: appState.user.email || ""
    },
    systems: []
  };

  const systemsSnap = await getDocs(collection(db, "users", uid, "systems"));
  for (const sysDoc of systemsSnap.docs) {
    const sysData = sysDoc.data();
    const sysObj = {
      id: sysDoc.id,
      name: sysData.name || "",
      description: sysData.description || "",
      templateType: sysData.templateType || "generic",
      campaigns: []
    };

    const campsSnap = await getDocs(
      collection(db, "users", uid, "systems", sysDoc.id, "campaigns")
    );
    for (const campDoc of campsSnap.docs) {
      const campData = campDoc.data();
      const campObj = {
        id: campDoc.id,
        title: campData.title || "",
        summary: campData.summary || "",
        status: campData.status || "Active",
        entities: []
      };

      const entSnap = await getDocs(
        collection(
          db,
          "users",
          uid,
          "systems",
          sysDoc.id,
          "campaigns",
          campDoc.id,
          "entities"
        )
      );
      entSnap.forEach((entDoc) => {
        const eData = entDoc.data();
        campObj.entities.push({
          id: entDoc.id,
          type: eData.type || "",
          title: eData.title || "",
          content: eData.content || "",
          tags: eData.tags || [],
          systemData: eData.systemData || {}
        });
      });

      sysObj.campaigns.push(campObj);
    }

    exportPayload.systems.push(sysObj);
  }

  const blob = new Blob([JSON.stringify(exportPayload, null, 2)], {
    type: "application/json"
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const dateSlug = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `RealmForge_Vault_Backup_${dateSlug}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ============================================================================
// 3. CENTERED TABBED USER SETTINGS MODAL
// ============================================================================

export function openUserSettingsModal(initialTab = null, onSettingsChanged = null) {
  if (initialTab && ["muse", "appearance", "codex-export", "account"].includes(initialTab)) {
    activeSettingsTab = initialTab;
  }

  let modal = document.getElementById("realmforge-user-settings-modal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "realmforge-user-settings-modal";
    modal.className =
      "fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4";
    document.body.appendChild(modal);
  }

  const tabs = [
    { id: "muse", label: "Campaign Muse", icon: "sparkles" },
    { id: "appearance", label: "Appearance", icon: "palette" },
    { id: "codex-export", label: "Codex & PDF", icon: "book-marked" },
    { id: "account", label: "Account & Data", icon: "user-cog" }
  ];

  const renderModal = (statusBanner = "") => {
    const guidePrefs = getGuideSettings();
    const currentTheme = getTheme();
    const isSignedIn = Boolean(appState.user);

    modal.innerHTML = `
      <div class="rpg-panel-ornate rounded-2xl max-w-2xl w-full p-4 sm:p-6 max-h-[88vh] flex flex-col">
        <!-- Pinned Header -->
        <div class="shrink-0">
          <div class="flex items-center justify-between gap-3 mb-2">
            <div class="flex items-center gap-2.5 min-w-0">
              <div class="rpg-slot-small w-9 h-9 p-1 shrink-0">
                <img src="./GUI_Fantasy_RPG_Kit/settings-btn.png"
                     data-parchment-src="./Parchwood_UI_Kit/042-square-parchment-gear-button.png"
                     alt="Settings" class="w-5 h-5 object-contain" onerror="this.style.display='none'" />
              </div>
              <div class="min-w-0">
                <h2 class="font-rpg-display text-base sm:text-lg font-bold text-amber-100 truncate">
                  User Settings &amp; GM Profile
                </h2>
                <p class="text-[11px] text-slate-400 truncate">
                  ${
                    isSignedIn
                      ? `Signed in as ${escapeHtml(appState.user.displayName)} (${escapeHtml(appState.user.email || "")})`
                      : "Customize your visual theme and reading preferences."
                  }
                </p>
              </div>
            </div>

            <button type="button" id="close-user-settings-x" class="rpg-icon-btn w-7 h-7 shrink-0" title="Close">
              <img src="./GUI_Fantasy_RPG_Kit/close-btn.png"
                   data-parchment-src="./Parchwood_UI_Kit/038-round-crimson-close-button-with-cream-X.png"
                   alt="Close" class="w-7 h-7 object-contain" onerror="this.outerHTML='<span class=\\'text-slate-400 hover:text-white\\'>✕</span>'" />
            </button>
          </div>

          <!-- Centered Tab Strip -->
          <div class="rpg-settings-tabbar grid grid-cols-2 sm:grid-cols-4 gap-1.5 mt-3">
            ${tabs
              .map(
                (t) => `
              <button type="button" data-usettings-tab="${t.id}"
                class="usettings-tab-btn rpg-settings-tab ${activeSettingsTab === t.id ? "is-active" : ""}">
                <i data-lucide="${t.icon}" class="w-3.5 h-3.5 shrink-0"></i>
                <span class="truncate">${escapeHtml(t.label)}</span>
              </button>
            `
              )
              .join("")}
          </div>

          <div class="rpg-divider my-3"></div>
        </div>

        <!-- Scrollable Tab Body -->
        <div class="rpg-modal-body overflow-y-auto flex-1 min-h-0 pr-1 space-y-4">
          ${
            statusBanner
              ? `<div class="p-3 rounded-xl bg-emerald-950/75 border border-emerald-600/50 text-emerald-200 text-xs flex items-center gap-2">
                  <i data-lucide="check-circle-2" class="w-4 h-4 shrink-0 text-emerald-400"></i>
                  <span>${escapeHtml(statusBanner)}</span>
                </div>`
              : ""
          }

          ${renderActiveSettingsTabBody(activeSettingsTab, guidePrefs, currentTheme, userSettings, isSignedIn)}
        </div>

        <!-- Pinned Footer -->
        <div class="shrink-0">
          <div class="rpg-divider my-3"></div>
          <div class="flex items-center justify-between gap-2 flex-wrap">
            ${
              isSignedIn
                ? `<button type="button" id="usettings-signout-btn"
                    class="rpg-btn-secondary px-3.5 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-1.5 text-rose-300">
                    <i data-lucide="log-out" class="w-3.5 h-3.5"></i>
                    <span>Sign Out</span>
                  </button>`
                : `<span></span>`
            }
            <button type="button" id="close-user-settings-done"
              class="rpg-btn-primary px-5 py-1.5 text-xs font-semibold rounded-lg">
              Done
            </button>
          </div>
        </div>
      </div>
    `;

    modal.classList.remove("hidden");
    if (window.lucide) window.lucide.createIcons();
    applyThemeToImages(modal);

    const closeModal = () => {
      modal.classList.add("hidden");
      if (typeof onSettingsChanged === "function") {
        onSettingsChanged();
      } else {
        setState({});
      }
    };

    modal.querySelector("#close-user-settings-x")?.addEventListener("click", closeModal);
    modal.querySelector("#close-user-settings-done")?.addEventListener("click", closeModal);

    // Tab switching
    modal.querySelectorAll(".usettings-tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeSettingsTab = btn.getAttribute("data-usettings-tab") || "muse";
        renderModal();
      });
    });

    // Sign Out
    modal.querySelector("#usettings-signout-btn")?.addEventListener("click", async () => {
      modal.classList.add("hidden");
      await logoutUser();
    });

    // TAB 1: Campaign Muse & Prompts wiring
    modal.querySelectorAll('input[name="usettings-personality"]').forEach((radio) => {
      radio.addEventListener("change", () => {
        saveGuideSettings({ personality: radio.value });
        renderModal("Campaign Muse personality updated!");
      });
    });

    modal.querySelectorAll('input[name="usettings-prep-path"]').forEach((radio) => {
      radio.addEventListener("change", () => {
        saveGuideSettings({ prepPath: radio.value });
        renderModal("Guided prompt order updated!");
      });
    });

    modal.querySelector("#usettings-toggle-banner")?.addEventListener("change", (e) => {
      updateUserSettings({ showPromptBanner: Boolean(e.target.checked) });
      renderModal(
        e.target.checked
          ? "Top Campaign Muse prompt banner enabled."
          : "Top Campaign Muse prompt banner hidden."
      );
    });

    // TAB 2: Appearance & Readability wiring
    modal.querySelectorAll(".usettings-theme-pick").forEach((btn) => {
      btn.addEventListener("click", () => {
        const chosenTheme = btn.getAttribute("data-pick-theme");
        setTheme(chosenTheme);
        renderModal(`Switched theme to ${chosenTheme === "parchment" ? "Parchment (Light)" : "Stone (Dark)"}.`);
      });
    });

    modal.querySelectorAll(".usettings-scale-pick").forEach((btn) => {
      btn.addEventListener("click", () => {
        const chosenScale = btn.getAttribute("data-pick-scale") || "standard";
        updateUserSettings({ textScale: chosenScale });
        renderModal(`Table text size set to ${chosenScale[0].toUpperCase() + chosenScale.slice(1)}.`);
      });
    });

    // TAB 3: Codex & PDF Export wiring
    modal.querySelector("#usettings-toggle-codex-lines")?.addEventListener("change", (e) => {
      updateUserSettings({ codexUnderlines: Boolean(e.target.checked) });
      renderModal(
        e.target.checked
          ? "Smart Codex underline highlights enabled."
          : "Smart Codex underline highlights hidden."
      );
    });

    modal.querySelector("#usettings-toggle-pdf-media")?.addEventListener("change", (e) => {
      updateUserSettings({ pdfIncludeMedia: Boolean(e.target.checked) });
      renderModal("Updated default PDF & Tome media setting.");
    });

    // TAB 4: Account & Data wiring
    modal.querySelector("#usettings-save-name-btn")?.addEventListener("click", async () => {
      const nameInput = modal.querySelector("#usettings-display-name-input");
      const saveBtn = modal.querySelector("#usettings-save-name-btn");
      const nextName = nameInput?.value.trim() || "";
      if (!nextName) return;

      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.textContent = "Saving...";
      }

      try {
        await updateGmDisplayName(nextName);
        renderModal(`GM Display Name updated to "${nextName}".`);
      } catch (err) {
        console.error("Failed to update display name:", err);
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.textContent = "Update Name";
        }
      }
    });

    modal.querySelector("#usettings-download-backup-btn")?.addEventListener("click", async () => {
      const btn = modal.querySelector("#usettings-download-backup-btn");
      if (btn) {
        btn.disabled = true;
        btn.textContent = "Exporting Vault JSON...";
      }
      try {
        await downloadFullVaultBackup();
        renderModal("Full JSON vault backup downloaded!");
      } catch (err) {
        console.error("Backup download failed:", err);
        if (btn) {
          btn.disabled = false;
          btn.textContent = "Download JSON Backup";
        }
      }
    });
  };

  renderModal();
}

function renderActiveSettingsTabBody(tabId, guidePrefs, currentTheme, settings, isSignedIn) {
  switch (tabId) {
    case "muse":
      return `
        <div class="space-y-4">
          <div>
            <label class="block text-xs font-bold uppercase tracking-wider text-amber-200 mb-2">
              Campaign Muse Personality
            </label>
            <div class="space-y-2">
              ${Object.values(GUIDE_PERSONALITIES)
                .map((p) => {
                  const isSelected = guidePrefs.personality === p.id;
                  return `
                    <label class="flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition ${
                      isSelected
                        ? "bg-slate-950/90 border-amber-400/65"
                        : "bg-slate-950/50 border-slate-800 hover:border-slate-700"
                    }">
                      <input type="radio" name="usettings-personality" value="${p.id}" ${isSelected ? "checked" : ""}
                        class="mt-1 text-amber-500 focus:ring-amber-500" />
                      <div class="rpg-slot-small w-8 h-8 p-1 shrink-0">
                        <img src="${p.rpgIcon}" data-parchment-src="${p.parchmentIcon}" alt="" class="w-5 h-5 object-contain" onerror="this.style.display='none'" />
                      </div>
                      <div class="min-w-0 flex-1">
                        <div class="flex items-center gap-2 flex-wrap">
                          <span class="text-xs sm:text-sm font-bold text-white">${escapeHtml(p.name)}</span>
                          ${
                            p.id === "fan"
                              ? `<span class="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/40">Default</span>`
                              : ""
                          }
                        </div>
                        <p class="text-xs text-slate-300 mt-0.5 leading-relaxed">${escapeHtml(p.tagline)}</p>
                      </div>
                    </label>
                  `;
                })
                .join("")}
            </div>
          </div>

          <div>
            <label class="block text-xs font-bold uppercase tracking-wider text-amber-200 mb-2">
              Guided Prompt Order
            </label>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              ${Object.values(PREP_PATHS)
                .map((path) => {
                  const isSelected = guidePrefs.prepPath === path.id;
                  return `
                    <label class="flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition ${
                      isSelected
                        ? "bg-slate-950/90 border-amber-400/65"
                        : "bg-slate-950/50 border-slate-800 hover:border-slate-700"
                    }">
                      <input type="radio" name="usettings-prep-path" value="${path.id}" ${isSelected ? "checked" : ""}
                        class="mt-0.5 text-amber-500 focus:ring-amber-500" />
                      <div>
                        <div class="text-xs font-bold text-white">${escapeHtml(path.name)}</div>
                        <p class="text-[11px] text-slate-300 mt-0.5 leading-snug">${escapeHtml(path.description)}</p>
                      </div>
                    </label>
                  `;
                })
                .join("")}
            </div>
          </div>

          <div class="p-3.5 rounded-xl bg-slate-950/65 border border-slate-800 flex items-center justify-between gap-3">
            <div>
              <div class="text-xs font-bold text-white">Show Top Prompt Banner in Workspace</div>
              <p class="text-[11px] text-slate-400 mt-0.5">
                Displays the next Campaign Muse prompt at the top of your campaign workspace (you can still launch prompts anytime from the sidebar).
              </p>
            </div>
            <input type="checkbox" id="usettings-toggle-banner" ${settings.showPromptBanner ? "checked" : ""}
              class="w-4 h-4 rounded border-slate-700 bg-slate-900 text-amber-500 focus:ring-amber-500 cursor-pointer shrink-0" />
          </div>
        </div>
      `;

    case "appearance":
      return `
        <div class="space-y-4">
          <div>
            <label class="block text-xs font-bold uppercase tracking-wider text-amber-200 mb-2">
              Visual Theme (Stone &amp; Parchment)
            </label>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button type="button" data-pick-theme="stone"
                class="usettings-theme-pick p-3.5 rounded-xl border text-left transition flex items-center gap-3 ${
                  currentTheme === "stone"
                    ? "bg-slate-950/90 border-amber-400/70"
                    : "bg-slate-950/50 border-slate-800 hover:border-slate-700"
                }">
                <span class="w-6 h-6 rounded-full bg-slate-800 border-2 border-amber-400/70 shrink-0"></span>
                <div>
                  <div class="text-xs sm:text-sm font-bold text-white">Stone (Dark)</div>
                  <div class="text-[11px] text-slate-300">Carved slate panels &amp; warm gold accents</div>
                </div>
              </button>

              <button type="button" data-pick-theme="parchment"
                class="usettings-theme-pick p-3.5 rounded-xl border text-left transition flex items-center gap-3 ${
                  currentTheme === "parchment"
                    ? "bg-slate-950/90 border-amber-400/70"
                    : "bg-slate-950/50 border-slate-800 hover:border-slate-700"
                }">
                <span class="w-6 h-6 rounded-full bg-amber-100 border-2 border-amber-800/70 shrink-0"></span>
                <div>
                  <div class="text-xs sm:text-sm font-bold text-white">Parchment (Light)</div>
                  <div class="text-[11px] text-slate-300">Sunlit oak tabletop &amp; stitched vellum</div>
                </div>
              </button>
            </div>
          </div>

          <div>
            <label class="block text-xs font-bold uppercase tracking-wider text-amber-200 mb-2">
              Table Text Size
            </label>
            <div class="grid grid-cols-3 gap-2.5">
              ${[
                { id: "compact", label: "Compact", desc: "Fits more cards on screen" },
                { id: "standard", label: "Standard", desc: "Balanced default scale" },
                { id: "large", label: "Large", desc: "Easy reading at the table" }
              ]
                .map((opt) => {
                  const active = (settings.textScale || "standard") === opt.id;
                  return `
                    <button type="button" data-pick-scale="${opt.id}"
                      class="usettings-scale-pick p-3 rounded-xl border text-left transition ${
                        active
                          ? "bg-slate-950/90 border-amber-400/70"
                          : "bg-slate-950/50 border-slate-800 hover:border-slate-700"
                      }">
                      <div class="text-xs font-bold text-white">${opt.label}</div>
                      <div class="text-[10.5px] text-slate-300 mt-0.5">${opt.desc}</div>
                    </button>
                  `;
                })
                .join("")}
            </div>
          </div>
        </div>
      `;

    case "codex-export":
      return `
        <div class="space-y-3">
          <div class="p-3.5 rounded-xl bg-slate-950/65 border border-slate-800 flex items-center justify-between gap-3">
            <div>
              <div class="text-xs font-bold text-white">Smart Codex Underline Highlights</div>
              <p class="text-[11px] text-slate-400 mt-0.5">
                Automatically underlines defined NPCs, locations, items, and factions inside formatted cards and the Read-Only Tome so you can click to inspect their dossiers.
              </p>
            </div>
            <input type="checkbox" id="usettings-toggle-codex-lines" ${settings.codexUnderlines ? "checked" : ""}
              class="w-4 h-4 rounded border-slate-700 bg-slate-900 text-amber-500 focus:ring-amber-500 cursor-pointer shrink-0" />
          </div>

          <div class="p-3.5 rounded-xl bg-slate-950/65 border border-slate-800 flex items-center justify-between gap-3">
            <div>
              <div class="text-xs font-bold text-white">Include Maps &amp; Portraits in PDF Exports by Default</div>
              <p class="text-[11px] text-slate-400 mt-0.5">
                Sets the default state of "Include Maps &amp; Portraits" when viewing the Read-Only Campaign Tome or exporting a PDF book.
              </p>
            </div>
            <input type="checkbox" id="usettings-toggle-pdf-media" ${settings.pdfIncludeMedia ? "checked" : ""}
              class="w-4 h-4 rounded border-slate-700 bg-slate-900 text-amber-500 focus:ring-amber-500 cursor-pointer shrink-0" />
          </div>
        </div>
      `;

    case "account":
      if (!isSignedIn) {
        return `
          <div class="p-4 rounded-xl bg-slate-950/65 border border-slate-800 text-xs text-slate-300">
            Sign in to edit your GM Display Name or download a full JSON backup of your campaigns.
          </div>
        `;
      }
      return `
        <div class="space-y-4">
          <div class="p-3.5 rounded-xl bg-slate-950/65 border border-slate-800 space-y-2.5">
            <label class="block text-xs font-bold uppercase tracking-wider text-amber-200">
              GM / Player Display Name
            </label>
            <div class="flex flex-col sm:flex-row gap-2">
              <input type="text" id="usettings-display-name-input"
                value="${escapeHtml(appState.user.displayName || "")}"
                placeholder="Your GM name"
                class="flex-1 px-3 py-1.5 rounded-lg text-sm font-semibold focus:outline-none" />
              <button type="button" id="usettings-save-name-btn"
                class="rpg-btn-secondary px-3.5 py-1.5 text-xs font-semibold rounded-lg shrink-0">
                Update Name
              </button>
            </div>
            <p class="text-[11px] text-slate-400">
              Account Email: <strong class="text-slate-200">${escapeHtml(appState.user.email || "—")}</strong>
            </p>
          </div>

          <div class="p-3.5 rounded-xl bg-slate-950/65 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div class="text-xs font-bold text-white">Export Full Campaign Vault Backup (.JSON)</div>
              <p class="text-[11px] text-slate-400 mt-0.5">
                Downloads a local JSON archive containing all of your Game Systems, Campaigns, Heroes, NPCs, Quests, and Bookmarks.
              </p>
            </div>
            <button type="button" id="usettings-download-backup-btn"
              class="rpg-btn-secondary px-3.5 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 shrink-0">
              <i data-lucide="download" class="w-3.5 h-3.5"></i>
              <span>Download JSON Backup</span>
            </button>
          </div>
        </div>
      `;

    default:
      return "";
  }
}

function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
