# RealmForge — System-Agnostic Tabletop RPG Campaign Planner

RealmForge is a browser-based, cloud-synced tabletop RPG campaign builder and worldbuilding workbench. Built with zero-bundler ES Modules, Tailwind CSS, Leaflet, and Firebase (Auth + Cloud Firestore), it organizes entire campaigns into a structured **4-Phase Campaign Tome** with dedicated ruleset support for **D&D 5e**, **Pathfinder 1e**, **Daggerheart**, and **System-Agnostic** homebrew games.

---

## Key Features

### 1. 3-Tier Cloud Vault & Ruleset Support
- **Hierarchy:** Game Systems → Campaigns → 4-Phase Campaign Tome Workspace.
- **Built-In Rulesets (`system-rulesets.js`):**
  - **System-Agnostic (Universal Core):** Clean, flexible sheets for any tabletop RPG.
  - **D&D 5e:** Auto-calculated ability modifiers, saves, skills, passive perception, Spell Save DC/Attack, Spell Slots (1–9), Magic Item Attunement, 5e Monster Statblocks, Encounter XP Difficulty Calculator, Conditions, and Travel Pace/Exhaustion reference.
  - **Pathfinder 1e:** Normal/Touch/Flat-Footed AC breakdown, BAB/CMB/CMD, Fort/Ref/Will saves, 35 skills (with Class Skill +3 and Armor Check Penalty), 15 Magic Item Body Slots, Levels 0–9 Spells (Save & SR), PF1e Monster Statblocks, APL vs. Effective CR Encounter Math, Delay -1 initiative controls, and Overland Speed/Terrain tables.
  - **Daggerheart:** Campaign Frame Studio (Custom + 6 Core Rulebook scaffolds, Countdown Clocks, Session Zero Q&A), 6 Traits, Hope/Stress/HP/Armor Slot trackers, Damage Thresholds, Experiences, Domain Cards (Loadout/Vault), Adversary Tier/Role statblocks, Battle Points Calculator, GM Fear Pool (0–12) & Spotlight Board, and Duality Dice/Downtime reference.

### 2. 4-Phase Campaign Tome Workspace
- **Phase I • The Spark & Story:** Premise & Story Arcs (`chapter-plot.js`), Heroes & Party Roster (`chapter-characters.js`).
- **Phase II • Cast & Factions:** Cast of Characters (`chapter-npc.js`), Factions & Rivalries (`chapter-factions.js`), Villains & Threats (`chapter-enemies.js`).
- **Phase III • The Living World:** Atlas & Realms (`chapter-setting.js`), Interactive Leaflet Atlas (`chapter-atlas.js`), Pantheons & Mythos (`chapter-deities.js`), Vault of Treasures (`chapter-items.js`).
- **Phase IV • At the Table:** Chronicle & Recaps (`chapter-session-log.js`), Encounter & Spotlight Board (`chapter-initiative.js`), Wilderness & Road Events (`chapter-encounters.js`), Journeys & Exploration (`chapter-travel.js`).

### 3. Interactive Leaflet Atlas (`chapter-atlas.js`)
- Multi-map switcher (overland world maps & local sub-maps) with customizable pixel-to-distance scale, unit labels, and toggleable SVG grid overlays.
- Zero-lag GPU CSS variable scaling (`--pin-scale`, `--sticker-scale`) for crisp markers and tooltips across zoom levels.
- **Codex-Linked Pins:** Drop pins tied directly to Campaign Codex entries; click in Pan mode to open the full Codex Dossier.
- **Route Drawing & Travel ETA Calculator:** Plot multi-point dashed travel routes, mark intermediate stops, undo points, and compute live travel time by mode, pace, and terrain.
- **Draggable Stickers:** Place, drag, resize, and adjust opacity on custom map stickers.
- Full-screen viewport mode (`Esc` exits modals first, then fullscreen).

### 4. Campaign Muse — Guided Worldbuilding Prompts (`prompt-guide.js`)
- Two-round progressive interview (Round 1: Foundations → Round 2: Deep Dive) with two prep orders (*Session 1 First* or *Big Picture First*) and clickable **Idea Sparks**.
- Three selectable guide personas with custom HeroForge portrait tokens and speech-bubble UI:
  - **The Enthusiastic Fan** (`./RF Prompt Fan-Token.png`) — energetic young super-fan.
  - **The Grand Archivist** (`./RF Prompt Archivist-Token.png`) — methodical librarian & historian.
  - **The Fireside Chronicler** (`./RF Prompt Bard-Token.png`) — theatrical storytelling bard.
- Answers auto-save straight into the corresponding Campaign Tome chapter in Firestore.

### 5. Smart Codex Linker (`codex-linker.js`)
- Automatically aggregates all PCs, NPCs, Locations, Shops, Factions, Threats, Deities, Items, Spells, and Quests into a searchable live wiki.
- Highlight any phrase inside the workspace and right-click, click the floating pill, or press `Ctrl+Shift+C` / `Alt+C` to define it straight into the appropriate chapter.
- Auto-links defined terms across chapter cards and inline inside the Read-Only Campaign Tome, complete with cross-campaign backlinks ("Linked Mentions").

### 6. Universal Field Bookmarks, GM Tools & Readiness Tracking
- **Field Bookmarks (`ui-bookmarks.js`):** Focus any text box and click Bookmark (or press `Alt+B` / `Ctrl+Shift+B`) to save a titled, timestamped To-Do reminder that jumps directly back to that exact chapter, section, sub-item tab, field, and cursor position.
- **GM Tools Popover (`ui-campaign.js`):** Lives in the fixed top bar with a live `★` notification counter tracking open bookmarks, remaining Session 1 readiness goals, and DM-flagged `! Incomplete` sections.
- **DM Section Overrides:** Every workbook section supports manual status overrides (`Auto` / `✓ Ready` / `! Incomplete`) with optional reminder notes.

### 7. Tri-Theme Engine & UX Ergonomics
- **Three Themes (`theme-manager.js`, `styles.css`):**
  - **Stone (Dark):** Dark slate backdrop with 9-slice fantasy RPG frames (`./GUI_Fantasy_RPG_Kit/`).
  - **Parchment (Light):** Warm sunlit oak & vellum frames (`./Parchwood_UI_Kit/`) with automatic icon swapping.
  - **Simple UI (Clean):** Identical 2-column 4-Phase Campaign Tome layout without ornate UI graphics, using crisp 1px slate borders.
- **Welcome & Splash Screen (`ui-auth.js`):** Unauthenticated visitors see a widescreen one-page feature overview with a live UI Style Preview switcher alongside the Sign-In / Create Account vault card (the top navigation bar automatically hides while logged out).
- **Scannable Reading Cards & Collapsible Media (`main.js`):** Populated textareas automatically format into clickable scannable reading cards (with bullet lists, lead-in bolding, and Codex links); empty image/map drawers collapse into compact `+ Add ...` buttons until needed.
- **Interactive Info (`i`) Mode (`ui-tutorial.js`):** Highlights active UI elements with pulsing glow beacons and clickable callout tips.

### 8. Read-Only Campaign Tome, PDF Export & JSON Backups
- **Read-Only Tome & Direct PDF Export (`campaign-reader.js`):** Compiles all populated chapters (including Interactive Atlas maps, pins, and routes) into a distraction-free book view with a Table of Contents, media toggle, and client-side multi-page PDF generation via jsPDF.
- **User Settings & JSON Vault Backup/Restore (`ui-user-settings.js`):** Centered 4-tab modal covering Campaign Muse, Appearance (Theme + Compact/Standard/Large table text scaling), Codex & PDF defaults, GM Display Name updates, full `.json` vault export, and validated `.json` vault restore (Merge or New System mode).

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Core Frontend | Vanilla JavaScript (ES Modules), HTML5, CSS3 |
| Styling | Tailwind CSS (Play CDN) + Custom 19-Section Tri-Theme Stylesheet (`styles.css`) |
| Icons & Fonts | Lucide Icons CDN, Google Fonts (Cinzel & Inter) |
| Interactive Maps | Leaflet 1.9.4 (`CRS.Simple` image overlays, SVG grid patterns, GPU-scaled `divIcon`s) |
| PDF Generation | jsPDF 2.5.1 (dynamically lazy-loaded on export) |
| Auth & Database | Firebase Auth + Cloud Firestore (`firebasejs/10.12.2` modular CDN) |
| Build System | None — zero-build static site (runs directly on GitHub Pages or any local static server) |

---

## Project Structure

```text
.
├── index.html                        # App shell, CDN scripts (Tailwind, Lucide, Leaflet), top bar & #app-main
├── styles.css                        # Full 19-section tri-theme stylesheet (Stone, Parchment, Simple UI, Print, Modals)
├── main.js                           # Entry point: initializes modules, MutationObserver form enhancer, cloud pref hydration
├── state.js                          # Centralized reactive appState store, pub/sub & chapter draft/dirty manager
├── firebase-config.js                # Firebase project initialization (exports `auth` and `db`)
├── firebase-manager.js               # Auth listener, Firestore CRUD (systems/campaigns/entities), cloud preference sync
├── theme-manager.js                  # Tri-theme switcher, icon swapping, late-cascade <style> guards
├── system-rulesets.js                # Ruleset registry & math helpers (D&D 5e, Pathfinder 1e, Daggerheart, Generic)
│
├── ui-auth.js                        # Welcome landing page, live theme preview, Sign-In/Register form & header profile button
├── ui-systems.js                     # Level 1 (Game Systems directory) & Level 2 (Campaigns directory)
├── ui-campaign.js                    # Level 3 workspace shell, 4-Phase sidebar, GM Tools popover, DM section overrides
├── ui-user-settings.js               # Centered 4-tab User Settings modal, JSON Vault Backup & Restore
├── ui-bookmarks.js                   # Universal field bookmarking, floating trigger pill, To-Do modal & deep-link jump
├── ui-tutorial.js                    # Top-bar Info ("i") attention glow & floating callout guide
├── prompt-guide.js                   # Campaign Muse guided prompts, HeroForge token speech bubbles & Idea Sparks
├── codex-linker.js                   # Smart Codex registry, text-selection context menu, auto-linking & dossier modal
├── campaign-reader.js                # Read-Only Campaign Tome view & direct client-side jsPDF exporter
│
├── chapter-plot.js                   # Phase I: Premise, Campaign Frame Studio, Core Conflict & Quests
├── chapter-characters.js             # Phase I: Heroes & Party Roster (5e, PF1e, Daggerheart, Generic)
├── chapter-npc.js                    # Phase II: Major Allies/Rivals & Townsfolk/Contacts
├── chapter-factions.js               # Phase II: Power Dynamics & Faction Dossiers
├── chapter-enemies.js                # Phase II: Masterminds & Threat/Adversary Statblocks
├── chapter-setting.js                # Phase III: World Pitch, Realm Identity, Kingdoms, Towns & Markets
├── chapter-atlas.js                  # Phase III: Interactive Leaflet Atlas (multi-map, pins, routes, stickers)
├── chapter-deities.js                # Phase III: Faith, Cosmology & Deity Profiles
├── chapter-items.js                  # Phase III: Relics, Armor, Weapons & Spells/Domain Cards
├── chapter-session-log.js            # Phase IV: Session Chronicles & Checkable Story Beats
├── chapter-initiative.js             # Phase IV: Encounter/Initiative Board & Daggerheart Spotlight/Fear Tracker
├── chapter-encounters.js             # Phase IV: Wilderness & Road Event Tables
├── chapter-travel.js                 # Phase IV: Rules Reference, Weather, Biomes & D12 Travel Tables
│
├── RF Prompt Archivist-Token.png     # HeroForge portrait token — The Grand Archivist
├── RF Prompt Bard-Token.png          # HeroForge portrait token — The Fireside Chronicler
├── RF Prompt Fan-Token.png           # HeroForge portrait token — The Enthusiastic Fan
├── GUI_Fantasy_RPG_Kit/              # Stone (Dark) theme 9-slice frames, buttons, bars & icons
└── Parchwood_UI_Kit/                 # Parchment (Light) theme 9-slice frames, buttons, bars & icons
```

---

## Firestore Data Model & Persistence

### Cloud Firestore Paths
- **User Profile & Synced Preferences:** `users/{uid}`
  - Stores `email`, `displayName`, `lastLoginAt`, `updatedAt`, and a `preferences` map:
    ```json
    {
      "theme": "stone | parchment | simple",
      "showPromptBanner": true,
      "textScale": "compact | standard | large",
      "codexUnderlines": true,
      "pdfIncludeMedia": true,
      "guidePersonality": "fan | scholar | bard",
      "guidePrepPath": "session1 | bigpicture"
    }
    ```
  - Preferences are cached in `localStorage` for instant pre-login rendering and hydrated from Firestore upon authentication via `registerPreferencesHydrateCallback()` in `main.js` (using `{ skipCloudSync: true }` to avoid echo writes).
- **Game Systems (Level 1):** `users/{uid}/systems/{systemId}`
- **Campaigns (Level 2):** `users/{uid}/systems/{systemId}/campaigns/{campaignId}`
- **Campaign Entities (Level 3):** `users/{uid}/systems/{systemId}/campaigns/{campaignId}/entities/{entityId}`
  - Each chapter or utility stores its structured JSON under `systemData`, keyed by `type`: `plot-adventures`, `character-sheets`, `npc`, `faction`, `enemies`, `campaign-setting`, `deities`, `item-list`, `session-log`, `initiative-tracker`, `random-encounters`, `overland-travel`, `interactive-atlas`, `section-overrides`, `campaign-bookmarks`.

---

## Getting Started (Local Development)

Because RealmForge uses native browser ES Modules (`import`/`export`), it must be served over HTTP (not opened directly via `file://`).

1. **Configure Firebase (`firebase-config.js`):**
   Ensure `firebase-config.js` exports initialized Firebase `auth` and `db` instances pointing to your Firebase project with Email/Password Auth and Cloud Firestore enabled.
2. **Verify Static Assets:**
   Ensure `./GUI_Fantasy_RPG_Kit/`, `./Parchwood_UI_Kit/`, and the three `./RF Prompt *-Token.png` files exist at the repository root.
3. **Run a Local Static Server:**
   ```bash
   # Using Python 3
   python3 -m http.server 8080

   # Or using Node / npx
   npx serve .
   ```
   Open `http://localhost:8080` in your browser.

---

## Developer & AI Handoff Notes (For Google Antigravity)

If you are continuing development in Google Antigravity or another agentic IDE, keep these architectural invariants in mind:

- **Zero-Bundler ES Modules:** All imports use relative `.js` paths (`./module.js`) or direct HTTPS CDN module URLs (`firebasejs/10.12.2`). Do not introduce bare npm specifier imports without adding a build pipeline.
- **Tailwind CDN Cascade & `theme-manager.js`:** Because Tailwind Play CDN injects `<style>` tags dynamically at runtime, Parchment and Simple UI surface overrides rely on `ensureThemeCascadeGuards()` in `theme-manager.js` (which keeps late-cascade `<style>` tags at the end of `<head>`). When adding new dark-slate utility backgrounds inside panels, test them in all three themes (`stone`, `parchment`, `simple`).
- **Preserve `styles.css` Integrity:** `styles.css` is organized into 19 numbered sections (including 9-slice `border-image` frames, print styles, sectional cards, info beacons, bookmark animations, and Muse speech bubbles). Always apply targeted edits carefully without dropping existing Stone/Parchment rules.
- **Centralized Chapter Drafts (`state.js`):** All 12 form chapters use `loadChapterDataWithDraft()`, `getChapterStatusMeta()`, and `wireChapterDraftLifecycle()` from `state.js` so unsaved edits persist across sub-section/chapter switches without mutating `appState.entities` prior to Save.
- **MutationObserver Form Enhancements (`main.js`):** `main.js` watches `#app-main` and automatically runs `enhanceWorkspaceForms()`, `enhanceCodexLinksInWorkspace()`, and `enhanceBookmarkFieldIndicators()` after DOM changes:
  - Textareas outside excluded modals (`#realmforge-*-modal`, `#system-form-modal`, `#new-campaign-modal`) automatically convert into clickable `.rpg-sectional-read-card` previews when populated. If a new modal includes a `<textarea>`, add its modal container ID to the exclusion list in `enhanceWorkspaceForms()`.
  - Empty media preview divs collapse behind a `+ Add ...` button until populated or clicked.
- **No Native Browser Dialogs:** Avoid `alert()`, `confirm()`, and `prompt()`. Use RealmForge-styled modals (`.rpg-panel-ornate`) or two-click confirmation buttons (`dataset.armed = "true"`).
- **Ruleset Feature Gating:** Always use the helpers in `system-rulesets.js` (`isDnd5e(state)`, `isPf1e(state)`, `isDaggerheart(state)`) rather than checking raw `templateType` strings directly.
- **Leaflet Atlas Sizing & Fullscreen (`chapter-atlas.js`):** Leaflet requires an explicit non-collapsed pixel/flex height on `#atlas-map-canvas` when initializing outside fullscreen, and fullscreen wrappers need top padding (`pt-16 sm:pt-20`) so controls stay clear of the fixed `header.rpg-topbar`.
