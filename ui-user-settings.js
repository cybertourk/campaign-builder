// ui-user-settings.js
// Manages persistent User Settings & GM Profile preferences in RealmForge,
// rendering a Centered Tabbed Modal for Campaign Muse & Prompts, Appearance &
// Readability (Stone, Parchment & Simple UI Focused Layout + Table Text Size),
// Codex & PDF Export defaults, and GM Account & Data (Display Name editor,
// JSON Backup download, JSON Backup upload/restore with preview & merge options,
// and Sign Out).

import { appState, setState } from "./state.js";
import { auth, db } from "./firebase-config.js";
import { updateProfile } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  doc,
  setDoc,
  collection,
  getDocs,
  addDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { logoutUser, loadUserSystems, saveUserPreferencesToCloud } from "./firebase-manager.js";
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

// Transient state for JSON backup file inspection & restore preview
let pendingRestoreData = null;
let pendingRestoreFileName = "";
let pendingRestoreMode = "merge"; // 'merge' | 'new'
let restoreErrorMessage = "";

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

export function updateUserSettings(partial, options = {}) {
  userSettings = {
    ...userSettings,
    ...partial
  };

  try {
    localStorage.setItem(USER_SETTINGS_STORAGE_KEY, JSON.stringify(userSettings));
  } catch (_e) {
    // Ignore storage errors in restricted browser contexts
  }

  if (!options.skipCloudSync) {
    saveUserPreferencesToCloud(partial);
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
// 2. ACCOUNT DISPLAY NAME UPDATE, JSON BACKUP EXPORT & JSON BACKUP RESTORE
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
          tags: Array.isArray(eData.tags) ? eData.tags : [],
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

function parseAndValidateVaultBackup(rawText) {
  let parsed = null;
  try {
    parsed = JSON.parse(rawText);
  } catch (_e) {
    throw new Error("That file is not valid JSON. Please choose a RealmForge .json backup file.");
  }

  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.systems)) {
    throw new Error(
      "Unrecognized backup format. Please select a RealmForge Vault Backup (.json) containing a 'systems' list."
    );
  }

  if (parsed.systems.length === 0) {
    throw new Error("This backup file contains 0 Game Systems—nothing to restore.");
  }

  let systemCount = 0;
  let campaignCount = 0;
  let entityCount = 0;

  parsed.systems.forEach((sys) => {
    if (!sys || typeof sys !== "object") return;
    systemCount += 1;
    const camps = Array.isArray(sys.campaigns) ? sys.campaigns : [];
    camps.forEach((camp) => {
      if (!camp || typeof camp !== "object") return;
      campaignCount += 1;
      const ents = Array.isArray(camp.entities) ? camp.entities : [];
      entityCount += ents.length;
    });
  });

  return {
    raw: parsed,
    exportedAt: parsed.exportedAt || "",
    systemCount,
    campaignCount,
    entityCount
  };
}

async function executeVaultBackupRestore(backupSummary, mode = "merge") {
  const uid = appState.user?.uid;
  if (!uid || !backupSummary?.raw?.systems) {
    throw new Error("You must be signed in to restore a vault backup.");
  }

  const systemsRef = collection(db, "users", uid, "systems");
  const existingSystemsSnap = await getDocs(systemsRef);
  const existingSystems = existingSystemsSnap.docs.map((d) => ({
    id: d.id,
    ...d.data()
  }));

  let createdSystems = 0;
  let restoredCampaigns = 0;
  let restoredEntities = 0;

  for (const sysItem of backupSummary.raw.systems) {
    if (!sysItem || typeof sysItem !== "object") continue;

    const cleanSysName = String(sysItem.name || "Restored System").trim();
    const cleanTemplate = String(sysItem.templateType || "generic").trim() || "generic";
    const cleanDesc = String(sysItem.description || "").trim();

    let targetSystemId = null;

    if (mode === "merge") {
      const matched = existingSystems.find(
        (s) =>
          String(s.name || "").trim().toLowerCase() === cleanSysName.toLowerCase() &&
          String(s.templateType || "generic") === cleanTemplate
      );
      if (matched) {
        targetSystemId = matched.id;
      }
    }

    if (!targetSystemId) {
      const nameAlreadyUsed = existingSystems.some(
        (s) => String(s.name || "").trim().toLowerCase() === cleanSysName.toLowerCase()
      );
      const finalSysName =
        mode === "new" && nameAlreadyUsed ? `${cleanSysName} (Restored)` : cleanSysName;

      const sysDocRef = await addDoc(systemsRef, {
        name: finalSysName,
        description: cleanDesc,
        templateType: cleanTemplate,
        accentColor: "indigo",
        systemMeta: {},
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      targetSystemId = sysDocRef.id;
      existingSystems.push({
        id: targetSystemId,
        name: finalSysName,
        templateType: cleanTemplate
      });
      createdSystems += 1;
    }

    const campsRef = collection(db, "users", uid, "systems", targetSystemId, "campaigns");
    const existingCampsSnap = await getDocs(campsRef);
    const existingCampTitles = new Set(
      existingCampsSnap.docs.map((d) =>
        String(d.data().title || "")
          .trim()
          .toLowerCase()
      )
    );

    const backupCampaigns = Array.isArray(sysItem.campaigns) ? sysItem.campaigns : [];
    for (const campItem of backupCampaigns) {
      if (!campItem || typeof campItem !== "object") continue;

      const rawTitle = String(campItem.title || "Restored Campaign").trim();
      const finalCampTitle = existingCampTitles.has(rawTitle.toLowerCase())
        ? `${rawTitle} (Restored)`
        : rawTitle;
      existingCampTitles.add(finalCampTitle.toLowerCase());

      const campDocRef = await addDoc(campsRef, {
        title: finalCampTitle,
        summary: String(campItem.summary || "").trim(),
        status: String(campItem.status || "Active").trim() || "Active",
        systemId: targetSystemId,
        campaignMeta: {},
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      restoredCampaigns += 1;

      const entitiesRef = collection(
        db,
        "users",
        uid,
        "systems",
        targetSystemId,
        "campaigns",
        campDocRef.id,
        "entities"
      );

      const backupEntities = Array.isArray(campItem.entities) ? campItem.entities : [];
      for (const entItem of backupEntities) {
        if (!entItem || typeof entItem !== "object") continue;

        await addDoc(entitiesRef, {
          type: String(entItem.type || "Session"),
          title: String(entItem.title || "Untitled"),
          content: String(entItem.content || ""),
          tags: Array.isArray(entItem.tags) ? entItem.tags : [],
          systemData:
            entItem.systemData && typeof entItem.systemData === "object"
              ? entItem.systemData
              : {},
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
        restoredEntities += 1;
      }
    }
  }

  await loadUserSystems();

  return {
    createdSystems,
    restoredCampaigns,
    restoredEntities
  };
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
                      : "Customize your visual layout, theme, and reading preferences."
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
      pendingRestoreData = null;
      pendingRestoreFileName = "";
      restoreErrorMessage = "";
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
      pendingRestoreData = null;
      pendingRestoreFileName = "";
      restoreErrorMessage = "";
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
        const label =
          chosenTheme === "parchment"
            ? "Parchment (Light)"
            : chosenTheme === "simple"
            ? "Simple UI (Focused Layout)"
            : "Stone (Dark)";
        renderModal(`Switched to ${label}.`);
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

    // Upload / Restore JSON Backup file picker
    const fileInput = modal.querySelector("#usettings-restore-file-input");
    modal.querySelector("#usettings-choose-restore-btn")?.addEventListener("click", () => {
      fileInput?.click();
    });

    fileInput?.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;

      restoreErrorMessage = "";
      pendingRestoreData = null;
      pendingRestoreFileName = file.name;

      try {
        const text = await file.text();
        pendingRestoreData = parseAndValidateVaultBackup(text);
        renderModal();
      } catch (err) {
        restoreErrorMessage = err.message || "Could not read backup file.";
        renderModal();
      }
    });

    modal.querySelectorAll('input[name="usettings-restore-mode"]').forEach((radio) => {
      radio.addEventListener("change", () => {
        pendingRestoreMode = radio.value === "new" ? "new" : "merge";
      });
    });

    modal.querySelector("#usettings-cancel-restore-btn")?.addEventListener("click", () => {
      pendingRestoreData = null;
      pendingRestoreFileName = "";
      restoreErrorMessage = "";
      renderModal();
    });

    modal.querySelector("#usettings-confirm-restore-btn")?.addEventListener("click", async () => {
      if (!pendingRestoreData) return;
      const confirmBtn = modal.querySelector("#usettings-confirm-restore-btn");
      if (confirmBtn) {
        confirmBtn.disabled = true;
        confirmBtn.textContent = "Restoring Vault...";
      }

      try {
        const result = await executeVaultBackupRestore(pendingRestoreData, pendingRestoreMode);
        pendingRestoreData = null;
        pendingRestoreFileName = "";
        restoreErrorMessage = "";
        renderModal(
          `Vault restored! Added ${result.restoredCampaigns} campaign(s) and ${result.restoredEntities} chapter record(s)${
            result.createdSystems > 0 ? ` across ${result.createdSystems} new Game System(s)` : ""
          }.`
        );
      } catch (err) {
        console.error("Vault restore failed:", err);
        restoreErrorMessage = err.message || "Failed to restore backup.";
        renderModal();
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
                      <div class="rpg-muse-token w-10 h-10 rounded-full overflow-hidden shrink-0">
                        <img src="${p.tokenImg || p.rpgIcon}" alt="${escapeHtml(p.name)}" class="w-full h-full object-cover" onerror="this.src='${p.rpgIcon}'" />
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
                Displays the next Campaign Muse prompt at the top of your campaign workspace (you can still launch prompts anytime).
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
              Workspace Layout &amp; Visual Theme
            </label>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button type="button" data-pick-theme="stone"
                class="usettings-theme-pick p-3.5 rounded-xl border text-left transition flex items-start gap-3 ${
                  currentTheme === "stone"
                    ? "bg-slate-950/90 border-amber-400/70"
                    : "bg-slate-950/50 border-slate-800 hover:border-slate-700"
                }">
                <span class="w-5 h-5 rounded-full bg-slate-800 border-2 border-amber-400/70 shrink-0 mt-0.5"></span>
                <div>
                  <div class="text-xs sm:text-sm font-bold text-white">Stone (Dark)</div>
                  <div class="text-[11px] text-slate-300 mt-0.5">Full sidebar tome with carved slate frames</div>
                </div>
              </button>

              <button type="button" data-pick-theme="parchment"
                class="usettings-theme-pick p-3.5 rounded-xl border text-left transition flex items-start gap-3 ${
                  currentTheme === "parchment"
                    ? "bg-slate-950/90 border-amber-400/70"
                    : "bg-slate-950/50 border-slate-800 hover:border-slate-700"
                }">
                <span class="w-5 h-5 rounded-full bg-amber-100 border-2 border-amber-800/70 shrink-0 mt-0.5"></span>
                <div>
                  <div class="text-xs sm:text-sm font-bold text-white">Parchment (Light)</div>
                  <div class="text-[11px] text-slate-300 mt-0.5">Full sidebar tome on sunlit oak &amp; vellum</div>
                </div>
              </button>

              <button type="button" data-pick-theme="simple"
                class="usettings-theme-pick p-3.5 rounded-xl border text-left transition flex items-start gap-3 ${
                  currentTheme === "simple"
                    ? "bg-slate-950/90 border-amber-400/70"
                    : "bg-slate-950/50 border-slate-800 hover:border-slate-700"
                }">
                <span class="w-5 h-5 rounded-full bg-slate-900 border-2 border-sky-400/70 shrink-0 mt-0.5"></span>
                <div>
                  <div class="text-xs sm:text-sm font-bold text-white">Simple UI (Clean)</div>
                  <div class="text-[11px] text-slate-300 mt-0.5">Same 2-column tome layout without ornate UI graphics</div>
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
            Sign in to edit your GM Display Name, download a JSON vault backup, or restore a backup file.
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

          <div class="p-3.5 rounded-xl bg-slate-950/65 border border-slate-800 space-y-3">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div class="text-xs font-bold text-white">Restore / Import from JSON Backup (.JSON)</div>
                <p class="text-[11px] text-slate-400 mt-0.5">
                  Upload a previously downloaded RealmForge JSON backup file to restore your Game Systems, Campaigns, and Notes.
                </p>
              </div>
              <input type="file" id="usettings-restore-file-input" accept=".json,application/json" class="hidden" />
              <button type="button" id="usettings-choose-restore-btn"
                class="rpg-btn-secondary px-3.5 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 shrink-0">
                <i data-lucide="upload" class="w-3.5 h-3.5"></i>
                <span>Upload JSON Backup</span>
              </button>
            </div>

            ${
              restoreErrorMessage
                ? `<div class="p-2.5 rounded-lg bg-rose-950/80 border border-rose-700/70 text-rose-200 text-xs flex items-center gap-2">
                    <i data-lucide="alert-circle" class="w-4 h-4 shrink-0 text-rose-400"></i>
                    <span>${escapeHtml(restoreErrorMessage)}</span>
                  </div>`
                : ""
            }

            ${
              pendingRestoreData
                ? `
                  <div class="p-3 rounded-xl bg-slate-900/90 border border-amber-500/45 space-y-3 text-xs">
                    <div class="flex items-center justify-between gap-2 flex-wrap border-b border-slate-800 pb-2">
                      <span class="font-bold text-amber-200 truncate">
                        Ready to Restore: ${escapeHtml(pendingRestoreFileName)}
                      </span>
                      ${
                        pendingRestoreData.exportedAt
                          ? `<span class="text-[10.5px] text-slate-400">
                              Exported ${escapeHtml(new Date(pendingRestoreData.exportedAt).toLocaleDateString())}
                            </span>`
                          : ""
                      }
                    </div>

                    <div class="grid grid-cols-3 gap-2 text-center">
                      <div class="p-2 rounded-lg bg-slate-950/80 border border-slate-800">
                        <div class="font-bold text-white text-sm">${pendingRestoreData.systemCount}</div>
                        <div class="text-[10.5px] text-slate-400">Game Systems</div>
                      </div>
                      <div class="p-2 rounded-lg bg-slate-950/80 border border-slate-800">
                        <div class="font-bold text-white text-sm">${pendingRestoreData.campaignCount}</div>
                        <div class="text-[10.5px] text-slate-400">Campaigns</div>
                      </div>
                      <div class="p-2 rounded-lg bg-slate-950/80 border border-slate-800">
                        <div class="font-bold text-white text-sm">${pendingRestoreData.entityCount}</div>
                        <div class="text-[10.5px] text-slate-400">Chapter Records</div>
                      </div>
                    </div>

                    <div class="space-y-1.5">
                      <label class="flex items-start gap-2 cursor-pointer">
                        <input type="radio" name="usettings-restore-mode" value="merge"
                          ${pendingRestoreMode === "merge" ? "checked" : ""}
                          class="mt-0.5 text-amber-500 focus:ring-amber-500" />
                        <span class="text-[11px] text-slate-200">
                          <strong>Merge into matching Game Systems</strong> (adds campaigns into existing systems with the same name &amp; ruleset; duplicates are labeled <em>(Restored)</em>)
                        </span>
                      </label>
                      <label class="flex items-start gap-2 cursor-pointer">
                        <input type="radio" name="usettings-restore-mode" value="new"
                          ${pendingRestoreMode === "new" ? "checked" : ""}
                          class="mt-0.5 text-amber-500 focus:ring-amber-500" />
                        <span class="text-[11px] text-slate-200">
                          <strong>Create separate new Game Systems</strong> (keeps your existing Game Systems completely separate)
                        </span>
                      </label>
                    </div>

                    <div class="flex items-center justify-end gap-2 pt-1">
                      <button type="button" id="usettings-cancel-restore-btn"
                        class="rpg-btn-secondary px-3 py-1.5 text-xs rounded-lg">
                        Cancel
                      </button>
                      <button type="button" id="usettings-confirm-restore-btn"
                        class="rpg-btn-primary px-4 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-1.5">
                        <i data-lucide="check" class="w-3.5 h-3.5"></i>
                        <span>Confirm &amp; Restore Vault</span>
                      </button>
                    </div>
                  </div>
                `
                : ""
            }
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
