// ui-auth.js
// Renders the Login / Registration screen and the unified top-bar GM Profile &
// User Settings trigger button (which houses theme, guide personality, display name,
// JSON backup, and Sign Out).

import {
  loginWithEmail,
  registerWithEmail
} from "./firebase-manager.js";
import { getTheme, setTheme, applyThemeToImages } from "./theme-manager.js";
import { openUserSettingsModal } from "./ui-user-settings.js";

/**
 * Renders the Welcome & Login / Create Account landing screen when no user is signed in.
 * Gives new visitors a one-page overview of RealmForge, an interactive UI theme preview
 * switcher (Stone, Parchment, and Simple UI), and the Sign In / Create Account vault form.
 */
export function renderAuthView(container, state) {
  const currentTheme = getTheme();

  container.innerHTML = `
    <div class="max-w-6xl mx-auto mt-2 sm:mt-6 pb-8">
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        <!-- Left Column: Welcome Overview, Core Features & Live Theme Preview -->
        <section class="lg:col-span-7 space-y-5">
          <!-- Hero Welcome Card -->
          <div class="rpg-panel-ornate rounded-2xl p-6 sm:p-8 space-y-4">
            <div class="flex items-start gap-4">
              <div class="rpg-slot-big w-16 h-16 p-2 shrink-0 hidden sm:inline-flex">
                <img src="./GUI_Fantasy_RPG_Kit/papyrus-icon.png"
                     data-parchment-src="./Parchwood_UI_Kit/102-rolled-treasure-map-with-a-dotted-route-and-small-crimson-X-blank-margins.png"
                     alt="RealmForge" class="w-10 h-10 object-contain drop-shadow" onerror="this.style.display='none'" />
              </div>
              <div class="min-w-0 space-y-2">
                <span class="rpg-slot-long inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest px-2.5 py-0.5 rounded-full">
                  Welcome to RealmForge
                </span>
                <h1 class="font-rpg-display text-2xl sm:text-3xl font-extrabold text-amber-100 leading-tight">
                  Your All-in-One Tabletop RPG Campaign Planner
                </h1>
                <p class="text-slate-300 text-sm leading-relaxed">
                  RealmForge keeps your worlds, characters, factions, monsters, session logs, and combat notes in one organized cloud vault. Whether you run <strong>D&amp;D 5e</strong>, <strong>Pathfinder 1e</strong>, <strong>Daggerheart</strong>, or your own <strong>System-Agnostic</strong> homebrew, everything stays connected and table-ready.
                </p>
              </div>
            </div>

            <div class="rpg-divider"></div>

            <!-- Basic Functions Overview Grid -->
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div class="p-3.5 rounded-xl bg-slate-950/65 border border-slate-800 space-y-1">
                <div class="flex items-center gap-2 text-amber-200 text-xs font-bold uppercase tracking-wider">
                  <i data-lucide="layers" class="w-4 h-4 text-amber-300 shrink-0"></i>
                  <span>4-Phase Campaign Tome</span>
                </div>
                <p class="text-xs text-slate-300 leading-relaxed">
                  Organize your entire campaign across <strong>Story &amp; Arcs</strong>, <strong>Cast &amp; Factions</strong>, <strong>The Living World</strong>, and <strong>At the Table</strong> tools.
                </p>
              </div>

              <div class="p-3.5 rounded-xl bg-slate-950/65 border border-slate-800 space-y-1">
                <div class="flex items-center gap-2 text-amber-200 text-xs font-bold uppercase tracking-wider">
                  <i data-lucide="sparkles" class="w-4 h-4 text-amber-300 shrink-0"></i>
                  <span>Campaign Muse Prompts</span>
                </div>
                <p class="text-xs text-slate-300 leading-relaxed">
                  Beat writer's block with guided worldbuilding interviews that auto-save your answers straight into your campaign chapters.
                </p>
              </div>

              <div class="p-3.5 rounded-xl bg-slate-950/65 border border-slate-800 space-y-1">
                <div class="flex items-center gap-2 text-amber-200 text-xs font-bold uppercase tracking-wider">
                  <i data-lucide="book-marked" class="w-4 h-4 text-amber-300 shrink-0"></i>
                  <span>Smart Codex &amp; Bookmarks</span>
                </div>
                <p class="text-xs text-slate-300 leading-relaxed">
                  Highlight any name to define and link it across your notes, or drop field bookmarks inside any text box as a campaign To-Do list.
                </p>
              </div>

              <div class="p-3.5 rounded-xl bg-slate-950/65 border border-slate-800 space-y-1">
                <div class="flex items-center gap-2 text-amber-200 text-xs font-bold uppercase tracking-wider">
                  <i data-lucide="file-down" class="w-4 h-4 text-amber-300 shrink-0"></i>
                  <span>PDF Tome &amp; JSON Backups</span>
                </div>
                <p class="text-xs text-slate-300 leading-relaxed">
                  View your campaign as a read-only book, export a formatted multi-page PDF, and download or restore full JSON backups anytime.
                </p>
              </div>
            </div>
          </div>

          <!-- Interactive UI Style Preview Card -->
          <div class="rpg-panel rounded-2xl p-5 sm:p-6 space-y-3.5">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
              <div class="flex items-center gap-2">
                <i data-lucide="palette" class="w-4 h-4 text-amber-300 shrink-0"></i>
                <h2 class="font-rpg-display text-sm sm:text-base font-bold text-amber-100">
                  Preview Your UI Style
                </h2>
              </div>
              <span class="text-[11px] text-slate-400">
                Changeable anytime in <strong>User Settings</strong>
              </span>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button type="button" data-welcome-theme="stone"
                class="welcome-theme-btn p-3 rounded-xl border text-left transition flex items-start gap-2.5 ${
                  currentTheme === "stone"
                    ? "bg-slate-950/90 border-amber-400/75"
                    : "bg-slate-950/45 border-slate-800 hover:border-slate-700"
                }">
                <span class="w-4 h-4 rounded-full bg-slate-800 border-2 border-amber-400/80 shrink-0 mt-0.5"></span>
                <div class="min-w-0">
                  <div class="text-xs font-bold text-white">Stone (Dark)</div>
                  <div class="text-[10.5px] text-slate-300 mt-0.5">Carved slate &amp; dark fantasy frames</div>
                </div>
              </button>

              <button type="button" data-welcome-theme="parchment"
                class="welcome-theme-btn p-3 rounded-xl border text-left transition flex items-start gap-2.5 ${
                  currentTheme === "parchment"
                    ? "bg-slate-950/90 border-amber-400/75"
                    : "bg-slate-950/45 border-slate-800 hover:border-slate-700"
                }">
                <span class="w-4 h-4 rounded-full bg-amber-100 border-2 border-amber-800/80 shrink-0 mt-0.5"></span>
                <div class="min-w-0">
                  <div class="text-xs font-bold text-white">Parchment (Light)</div>
                  <div class="text-[10.5px] text-slate-300 mt-0.5">Sunlit oak &amp; warm vellum tome</div>
                </div>
              </button>

              <button type="button" data-welcome-theme="simple"
                class="welcome-theme-btn p-3 rounded-xl border text-left transition flex items-start gap-2.5 ${
                  currentTheme === "simple"
                    ? "bg-slate-950/90 border-amber-400/75"
                    : "bg-slate-950/45 border-slate-800 hover:border-slate-700"
                }">
                <span class="w-4 h-4 rounded-full bg-slate-900 border-2 border-sky-400/80 shrink-0 mt-0.5"></span>
                <div class="min-w-0">
                  <div class="text-xs font-bold text-white">Simple UI (Clean)</div>
                  <div class="text-[10.5px] text-slate-300 mt-0.5">Clean borders, zero UI graphics</div>
                </div>
              </button>
            </div>

            <p class="text-[11px] text-slate-400 leading-relaxed">
              Click any option above to preview how RealmForge looks right now. Once you sign in, you can switch between <strong>Stone</strong>, <strong>Parchment</strong>, and <strong>Simple UI</strong> (plus text size and prompt preferences) anytime in the top-right <strong>User Settings</strong> menu.
            </p>
          </div>
        </section>

        <!-- Right Column: Sign In / Create Account Vault Card -->
        <aside class="lg:col-span-5">
          <div class="rpg-panel-ornate rounded-2xl p-6 sm:p-8">
            <div class="text-center mb-4">
              <div class="rpg-slot-big w-14 h-14 mx-auto mb-3 p-2">
                <img src="./GUI_Fantasy_RPG_Kit/key-icon.png"
                     data-parchment-src="./Parchwood_UI_Kit/100-small-wooden-padlock-badge.png"
                     alt="Vault Key" class="w-9 h-9 object-contain drop-shadow" onerror="this.style.display='none'" />
              </div>
              <h2 class="font-rpg-display text-xl font-bold text-amber-100">Unlock Your Vault</h2>
              <p class="text-slate-300 text-xs mt-1">Sign in or create a free account to start building.</p>
            </div>

            <div class="rpg-divider my-4"></div>

            ${
              state.errorMessage
                ? `<div class="mb-4 p-3 rounded-lg bg-rose-950/75 border border-rose-700/70 text-rose-200 text-xs flex items-center gap-2">
                    <i data-lucide="alert-circle" class="w-4 h-4 shrink-0 text-rose-400"></i>
                    <span>${escapeHtml(state.errorMessage)}</span>
                  </div>`
                : ""
            }

            <!-- Mode Tabs -->
            <div class="grid grid-cols-2 gap-1.5 p-1 bg-slate-950/90 rounded-lg border border-slate-800 mb-5">
              <button type="button" id="tab-login" class="rpg-btn-secondary py-1.5 text-xs sm:text-sm font-semibold rounded-md text-amber-200 transition">
                Sign In
              </button>
              <button type="button" id="tab-register" class="py-1.5 text-xs sm:text-sm font-medium rounded-md text-slate-400 hover:text-white transition">
                Create Account
              </button>
            </div>

            <form id="auth-form" class="space-y-4">
              <div id="display-name-group" class="hidden">
                <label class="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1">GM / Player Name</label>
                <input type="text" id="auth-name" placeholder="e.g. Storyteller"
                  class="w-full px-3.5 py-2 rounded-lg text-sm focus:outline-none" />
              </div>

              <div>
                <label class="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1">Email Address</label>
                <input type="email" id="auth-email" required placeholder="gm@tabletop.com"
                  class="w-full px-3.5 py-2 rounded-lg text-sm focus:outline-none" />
              </div>

              <div>
                <label class="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1">Password</label>
                <input type="password" id="auth-password" required minlength="6" placeholder="••••••••"
                  class="w-full px-3.5 py-2 rounded-lg text-sm focus:outline-none" />
              </div>

              <button type="submit" id="auth-submit-btn" ${state.isLoading ? "disabled" : ""}
                class="rpg-btn-primary w-full py-2.5 px-4 font-semibold text-sm rounded-lg disabled:opacity-50">
                ${state.isLoading ? "Connecting..." : "Sign In"}
              </button>
            </form>
          </div>
        </aside>
      </div>
    </div>
  `;

  // Wire live UI Style Preview buttons on the Welcome Screen
  container.querySelectorAll(".welcome-theme-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const chosenTheme = btn.getAttribute("data-welcome-theme");
      setTheme(chosenTheme);
      renderAuthView(container, state);
      if (window.lucide) window.lucide.createIcons();
      applyThemeToImages(container);
    });
  });

  let isRegisterMode = false;
  const tabLogin = container.querySelector("#tab-login");
  const tabRegister = container.querySelector("#tab-register");
  const nameGroup = container.querySelector("#display-name-group");
  const submitBtn = container.querySelector("#auth-submit-btn");
  const form = container.querySelector("#auth-form");

  tabLogin.addEventListener("click", () => {
    isRegisterMode = false;
    tabLogin.className = "rpg-btn-secondary py-1.5 text-xs sm:text-sm font-semibold rounded-md text-amber-200 transition";
    tabRegister.className = "py-1.5 text-xs sm:text-sm font-medium rounded-md text-slate-400 hover:text-white transition";
    nameGroup.classList.add("hidden");
    submitBtn.textContent = "Sign In";
  });

  tabRegister.addEventListener("click", () => {
    isRegisterMode = true;
    tabRegister.className = "rpg-btn-secondary py-1.5 text-xs sm:text-sm font-semibold rounded-md text-amber-200 transition";
    tabLogin.className = "py-1.5 text-xs sm:text-sm font-medium rounded-md text-slate-400 hover:text-white transition";
    nameGroup.classList.remove("hidden");
    submitBtn.textContent = "Create Account";
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = container.querySelector("#auth-email").value.trim();
    const password = container.querySelector("#auth-password").value;
    const displayName = container.querySelector("#auth-name").value.trim();

    if (isRegisterMode) {
      await registerWithEmail(email, password, displayName);
    } else {
      await loginWithEmail(email, password);
    }
  });
}

/**
 * Renders the unified GM Profile & User Settings button in the top navigation bar.
 */
export function renderHeaderAuth(headerContainer, state) {
  if (!headerContainer) return;
  const isParchment = getTheme() === "parchment";
  const gearSrc = isParchment
    ? "./Parchwood_UI_Kit/042-square-parchment-gear-button.png"
    : "./GUI_Fantasy_RPG_Kit/settings-btn.png";

  if (!state.user) {
    headerContainer.innerHTML = `
      <button type="button" id="open-user-settings-btn"
        title="Open Appearance & Theme Settings"
        class="rpg-btn-secondary text-xs px-2.5 sm:px-3 py-1.5 rounded-lg flex items-center gap-1.5">
        <img src="${gearSrc}" data-parchment-src="./Parchwood_UI_Kit/042-square-parchment-gear-button.png"
             alt="Settings" class="w-4 h-4 object-contain" onerror="this.style.display='none'" />
        <span>Settings</span>
      </button>
    `;
    headerContainer.querySelector("#open-user-settings-btn")?.addEventListener("click", () => {
      openUserSettingsModal("appearance");
    });
    applyThemeToImages(headerContainer);
    return;
  }

  headerContainer.innerHTML = `
    <button type="button" id="open-user-settings-btn"
      title="Open User Settings, Theme, Campaign Muse & Account"
      class="rpg-btn-secondary text-xs px-2.5 sm:px-3.5 py-1.5 rounded-lg flex items-center gap-2">
      <img src="./GUI_Fantasy_RPG_Kit/star-icon.png"
           data-parchment-src="./Parchwood_UI_Kit/341-sun-ray.png"
           alt="" class="w-3.5 h-3.5 object-contain shrink-0" onerror="this.style.display='none'" />
      <span class="font-semibold max-w-[110px] sm:max-w-[160px] truncate">${escapeHtml(state.user.displayName)}</span>
      <img src="${gearSrc}"
           data-parchment-src="./Parchwood_UI_Kit/042-square-parchment-gear-button.png"
           alt="Settings" class="w-4 h-4 object-contain shrink-0 opacity-90" onerror="this.style.display='none'" />
    </button>
  `;

  headerContainer.querySelector("#open-user-settings-btn")?.addEventListener("click", () => {
    openUserSettingsModal();
  });
  applyThemeToImages(headerContainer);
}

function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
