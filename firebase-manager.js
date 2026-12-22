// firebase-manager.js
// Handles Firebase Authentication and Firestore CRUD operations for:
// users/{uid}/systems/{systemId}/campaigns/{campaignId}/entities/{entityId}

import { auth, db } from "./firebase-config.js";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  updateProfile
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

import {
  collection,
  doc,
  getDoc,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  setDoc,
  writeBatch,
  query,
  orderBy,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import {
  appState,
  setState,
  setLoading,
  clearChapterDraft,
  clearCampaignDrafts,
  clearAllChapterDrafts
} from "./state.js";

// Callback registered by main.js so preferences hydrate cleanly on login
let preferencesHydrateCallback = null;
// Holds the chosen GM Display Name during signup so onAuthStateChanged does not
// overwrite it with the email prefix before updateProfile() completes.
let pendingRegistrationDisplayName = null;
// Monotonic request tokens so slow/stale Firestore responses never overwrite newer selections
let systemsLoadToken = 0;
let campaignsLoadToken = 0;
let entitiesLoadToken = 0;

export function registerPreferencesHydrateCallback(fn) {
  preferencesHydrateCallback = typeof fn === "function" ? fn : null;
}

/**
 * Deletes every document in a Firestore collection in safe 450-op batches.
 */
async function deleteAllDocsInCollection(colRef) {
  const snap = await getDocs(colRef);
  if (snap.empty) return;

  const docs = snap.docs;
  const BATCH_LIMIT = 450;
  for (let i = 0; i < docs.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db);
    docs.slice(i, i + BATCH_LIMIT).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
}

// ============================================================================
// 1. AUTHENTICATION
// ============================================================================

/**
 * Initializes the persistent Firebase Auth listener.
 * Automatically loads the user's preferences and Game Systems upon login.
 */
export function initAuthListener() {
  onAuthStateChanged(auth, async (user) => {
    if (user) {
      const resolvedDisplayName =
        pendingRegistrationDisplayName || user.displayName || user.email.split("@")[0];

      // Immediately enter the Systems view so slow VPN/Firestore profile sync never
      // leaves the user stranded on the Sign In screen after authenticating.
      setState({
        user: {
          uid: user.uid,
          email: user.email,
          displayName: resolvedDisplayName
        },
        isAuthReady: true,
        isLoading: true,
        currentView: "systems",
        errorMessage: null
      });

      // Sync user document & hydrate cloud preferences in parallel without blocking navigation
      ensureUserDocument(user, resolvedDisplayName)
        .then((userData) => {
          if (appState.user?.uid !== user.uid) return;
          if (preferencesHydrateCallback && userData?.preferences) {
            preferencesHydrateCallback(userData.preferences);
          }
          if (userData?.displayName && userData.displayName !== appState.user.displayName) {
            setState({
              user: {
                ...appState.user,
                displayName: userData.displayName
              }
            });
          }
        })
        .catch(() => {});

      await loadUserSystems();
    } else {
      systemsLoadToken++;
      campaignsLoadToken++;
      entitiesLoadToken++;
      clearAllChapterDrafts();
      setState({
        user: null,
        isAuthReady: true,
        isLoading: false,
        currentView: "auth",
        systems: [],
        activeSystem: null,
        campaigns: [],
        activeCampaign: null,
        entities: [],
        activeEntity: null
      });
    }
  });
}

async function ensureUserDocument(user, preferredDisplayName = "") {
  try {
    const userRef = doc(db, "users", user.uid);
    const finalName =
      String(preferredDisplayName || "").trim() ||
      user.displayName ||
      user.email.split("@")[0];
    await setDoc(
      userRef,
      {
        email: user.email,
        displayName: finalName,
        lastLoginAt: serverTimestamp()
      },
      { merge: true }
    );
    const snap = await getDoc(userRef);
    return snap.exists() ? snap.data() : null;
  } catch (error) {
    console.error("Failed to sync user document:", error);
    return null;
  }
}

/**
 * Merges a partial preferences object into users/{uid}.preferences in Firestore.
 */
export async function saveUserPreferencesToCloud(partialPrefs) {
  const uid = appState.user?.uid;
  if (!uid || !partialPrefs || typeof partialPrefs !== "object") return;

  try {
    const userRef = doc(db, "users", uid);
    await setDoc(
      userRef,
      {
        preferences: partialPrefs,
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );
  } catch (error) {
    console.error("Failed to sync user preferences to cloud:", error);
  }
}

export async function registerWithEmail(email, password, displayName) {
  const trimmedName = String(displayName || "").trim();
  pendingRegistrationDisplayName = trimmedName || null;
  setLoading(true);
  try {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    if (trimmedName) {
      await updateProfile(cred.user, { displayName: trimmedName });
      await ensureUserDocument(cred.user, trimmedName);
      if (appState.user && appState.user.uid === cred.user.uid) {
        setState({
          user: {
            ...appState.user,
            displayName: trimmedName
          }
        });
      }
    }
    // Note: Do not clear isLoading here—onAuthStateChanged + loadUserSystems handles view transition cleanly.
  } catch (error) {
    setLoading(false, formatAuthError(error));
    throw error;
  } finally {
    pendingRegistrationDisplayName = null;
  }
}

export async function loginWithEmail(email, password) {
  setLoading(true);
  try {
    await signInWithEmailAndPassword(auth, email, password);
    // Keep loading indicator active until onAuthStateChanged transitions to the Systems vault.
  } catch (error) {
    setLoading(false, formatAuthError(error));
    throw error;
  }
}

export async function logoutUser() {
  try {
    clearAllChapterDrafts();
    await signOut(auth);
  } catch (error) {
    console.error("Logout failed:", error);
  }
}

function formatAuthError(error) {
  const code = error?.code || "";
  if (
    code.includes("invalid-credential") ||
    code.includes("wrong-password") ||
    code.includes("user-not-found")
  ) {
    return "Invalid email or password. Double-check for typos or autofilled credentials.";
  }
  if (code.includes("invalid-email")) {
    return "Please enter a valid email address.";
  }
  if (code.includes("email-already-in-use")) {
    return "An account with this email already exists. Try signing in instead.";
  }
  if (code.includes("weak-password")) {
    return "Password must be at least 6 characters.";
  }
  if (code.includes("too-many-requests")) {
    return "Too many login attempts right now. Please wait a minute and try again.";
  }
  if (code.includes("network-request-failed")) {
    return "Network error reaching the sign-in server. If you are using a VPN or ad blocker, try pausing it and retrying.";
  }
  if (code.includes("user-disabled")) {
    return "This account has been disabled.";
  }
  return error?.message || "Authentication error occurred. Please try again.";
}

// ============================================================================
// 2. GAME SYSTEMS (Level 1: users/{uid}/systems)
// ============================================================================

export async function loadUserSystems() {
  const uid = appState.user?.uid;
  if (!uid) return;

  const token = ++systemsLoadToken;
  setLoading(true);
  try {
    const systemsRef = collection(db, "users", uid, "systems");
    const q = query(systemsRef, orderBy("createdAt", "desc"));
    const snapshot = await getDocs(q);

    if (token !== systemsLoadToken || appState.user?.uid !== uid) return;

    const systems = snapshot.docs.map((docSnap) => ({
      id: docSnap.id,
      ...docSnap.data()
    }));

    setState({ systems, isLoading: false, errorMessage: null });
  } catch (error) {
    if (token !== systemsLoadToken) return;
    console.error("Error loading game systems:", error);
    setLoading(false, "Could not load your Game Systems.");
  }
}

/**
 * Creates a new Game System folder with a selected ruleset templateType ('generic' | 'dnd5e' | etc.).
 */
export async function createGameSystem({ name, description = "", templateType = "generic", accentColor = "indigo" }) {
  const uid = appState.user?.uid;
  if (!uid) return;

  setLoading(true);
  try {
    const systemsRef = collection(db, "users", uid, "systems");
    const newSystem = {
      name: name.trim(),
      description: description.trim(),
      templateType,
      accentColor,
      systemMeta: {},
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    const docRef = await addDoc(systemsRef, newSystem);
    const created = { id: docRef.id, ...newSystem };

    setState({
      systems: [created, ...appState.systems],
      isLoading: false
    });

    return created;
  } catch (error) {
    console.error("Error creating game system:", error);
    setLoading(false, "Failed to create Game System.");
    throw error;
  }
}

/**
 * Updates an existing Game System's name, description, or ruleset templateType
 * without affecting any campaigns or notes nested inside it.
 */
export async function updateGameSystem(systemId, updates) {
  const uid = appState.user?.uid;
  if (!uid || !systemId) return;

  try {
    const sysRef = doc(db, "users", uid, "systems", systemId);
    const cleanUpdates = {
      ...(updates.name !== undefined ? { name: updates.name.trim() } : {}),
      ...(updates.description !== undefined ? { description: updates.description.trim() } : {}),
      ...(updates.templateType !== undefined ? { templateType: updates.templateType } : {})
    };

    await updateDoc(sysRef, {
      ...cleanUpdates,
      updatedAt: serverTimestamp()
    });

    const updatedSystems = appState.systems.map((s) =>
      s.id === systemId ? { ...s, ...cleanUpdates } : s
    );
    const updatedActive =
      appState.activeSystem?.id === systemId
        ? { ...appState.activeSystem, ...cleanUpdates }
        : appState.activeSystem;

    setState({
      systems: updatedSystems,
      activeSystem: updatedActive
    });
  } catch (error) {
    console.error("Error updating game system:", error);
    throw error;
  }
}

export async function deleteGameSystem(systemId) {
  const uid = appState.user?.uid;
  if (!uid || !systemId) return;

  try {
    const campsRef = collection(db, "users", uid, "systems", systemId, "campaigns");
    const campsSnap = await getDocs(campsRef);
    for (const campDoc of campsSnap.docs) {
      const entitiesRef = collection(
        db,
        "users",
        uid,
        "systems",
        systemId,
        "campaigns",
        campDoc.id,
        "entities"
      );
      await deleteAllDocsInCollection(entitiesRef);
      clearCampaignDrafts(campDoc.id);
    }
    await deleteAllDocsInCollection(campsRef);
    await deleteDoc(doc(db, "users", uid, "systems", systemId));

    const updated = appState.systems.filter((s) => s.id !== systemId);
    const deletingActive = appState.activeSystem?.id === systemId;
    setState({
      systems: updated,
      activeSystem: deletingActive ? null : appState.activeSystem,
      campaigns: deletingActive ? [] : appState.campaigns,
      activeCampaign: deletingActive ? null : appState.activeCampaign,
      entities: deletingActive ? [] : appState.entities
    });
  } catch (error) {
    console.error("Error deleting system:", error);
    setLoading(false, "Failed to delete Game System.");
  }
}

export async function selectGameSystem(system) {
  entitiesLoadToken++;
  setState({
    activeSystem: system,
    activeCampaign: null,
    campaigns: [],
    entities: [],
    currentView: "campaigns"
  });
  await loadCampaigns(system.id);
}

// ============================================================================
// 3. CAMPAIGNS (Level 2: users/{uid}/systems/{systemId}/campaigns)
// ============================================================================

export async function loadCampaigns(systemId) {
  const uid = appState.user?.uid;
  if (!uid || !systemId) return;

  const token = ++campaignsLoadToken;
  setLoading(true);
  try {
    const campaignsRef = collection(db, "users", uid, "systems", systemId, "campaigns");
    const q = query(campaignsRef, orderBy("updatedAt", "desc"));
    const snapshot = await getDocs(q);

    if (
      token !== campaignsLoadToken ||
      appState.user?.uid !== uid ||
      appState.activeSystem?.id !== systemId
    ) {
      return;
    }

    const campaigns = snapshot.docs.map((docSnap) => ({
      id: docSnap.id,
      ...docSnap.data()
    }));

    setState({ campaigns, isLoading: false, errorMessage: null });
  } catch (error) {
    if (token !== campaignsLoadToken) return;
    console.error("Error loading campaigns:", error);
    setLoading(false, "Could not load campaigns for this system.");
  }
}

export async function createCampaign({ title, summary = "", status = "Active" }) {
  const uid = appState.user?.uid;
  const systemId = appState.activeSystem?.id;
  if (!uid || !systemId) return;

  setLoading(true);
  try {
    const campaignsRef = collection(db, "users", uid, "systems", systemId, "campaigns");
    const newCampaign = {
      title: title.trim(),
      summary: summary.trim(),
      status,
      systemId,
      campaignMeta: {},
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    const docRef = await addDoc(campaignsRef, newCampaign);
    const created = { id: docRef.id, ...newCampaign };

    setState({
      campaigns: [created, ...appState.campaigns],
      isLoading: false
    });

    return created;
  } catch (error) {
    console.error("Error creating campaign:", error);
    setLoading(false, "Failed to create campaign.");
    throw error;
  }
}

export async function deleteCampaign(campaignId) {
  const uid = appState.user?.uid;
  const systemId = appState.activeSystem?.id;
  if (!uid || !systemId || !campaignId) return;

  try {
    const entitiesRef = collection(
      db,
      "users",
      uid,
      "systems",
      systemId,
      "campaigns",
      campaignId,
      "entities"
    );
    await deleteAllDocsInCollection(entitiesRef);
    await deleteDoc(doc(db, "users", uid, "systems", systemId, "campaigns", campaignId));
    clearCampaignDrafts(campaignId);

    const deletingActive = appState.activeCampaign?.id === campaignId;
    setState({
      campaigns: appState.campaigns.filter((c) => c.id !== campaignId),
      activeCampaign: deletingActive ? null : appState.activeCampaign,
      entities: deletingActive ? [] : appState.entities
    });
  } catch (error) {
    console.error("Error deleting campaign:", error);
    setLoading(false, "Failed to delete campaign.");
  }
}

export async function selectCampaign(campaign) {
  setState({
    activeCampaign: campaign,
    activeEntity: null,
    entities: [],
    currentView: "workspace"
  });
  await loadEntities(appState.activeSystem.id, campaign.id);
}

// ============================================================================
// 4. CAMPAIGN ENTITIES (Level 3: .../campaigns/{campaignId}/entities)
// ============================================================================

export async function loadEntities(systemId, campaignId) {
  const uid = appState.user?.uid;
  if (!uid || !systemId || !campaignId) return;

  const token = ++entitiesLoadToken;
  setLoading(true);
  try {
    const entitiesRef = collection(
      db,
      "users",
      uid,
      "systems",
      systemId,
      "campaigns",
      campaignId,
      "entities"
    );
    const q = query(entitiesRef, orderBy("updatedAt", "desc"));
    const snapshot = await getDocs(q);

    if (
      token !== entitiesLoadToken ||
      appState.user?.uid !== uid ||
      appState.activeSystem?.id !== systemId ||
      appState.activeCampaign?.id !== campaignId
    ) {
      return;
    }

    const entities = snapshot.docs.map((docSnap) => ({
      id: docSnap.id,
      ...docSnap.data()
    }));

    setState({
      entities,
      activeEntity: entities.length > 0 ? entities[0] : null,
      isLoading: false
    });
  } catch (error) {
    if (token !== entitiesLoadToken) return;
    console.error("Error loading campaign entities:", error);
    setLoading(false, "Could not load campaign notes.");
  }
}

export async function createEntity({ type = "Session", title, content = "", tags = [], systemData = {} }) {
  const uid = appState.user?.uid;
  const systemId = appState.activeSystem?.id;
  const campaignId = appState.activeCampaign?.id;
  if (!uid || !systemId || !campaignId) return;

  try {
    const entitiesRef = collection(
      db,
      "users",
      uid,
      "systems",
      systemId,
      "campaigns",
      campaignId,
      "entities"
    );

    const newEntity = {
      type,
      title: title.trim(),
      content,
      tags,
      systemData,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    const docRef = await addDoc(entitiesRef, newEntity);
    const created = { id: docRef.id, ...newEntity };

    clearChapterDraft(campaignId, type);

    setState({
      entities: [created, ...appState.entities],
      activeEntity: created
    });

    return created;
  } catch (error) {
    console.error("Error creating entity:", error);
    throw error;
  }
}

export async function updateEntity(entityId, updates) {
  const uid = appState.user?.uid;
  const systemId = appState.activeSystem?.id;
  const campaignId = appState.activeCampaign?.id;
  if (!uid || !systemId || !campaignId || !entityId) return;

  try {
    const entityRef = doc(
      db,
      "users",
      uid,
      "systems",
      systemId,
      "campaigns",
      campaignId,
      "entities",
      entityId
    );

    const payload = {
      ...updates,
      updatedAt: serverTimestamp()
    };

    await updateDoc(entityRef, payload);

    const targetEntity = appState.entities.find((ent) => ent.id === entityId);
    const resolvedType = updates.type || targetEntity?.type;
    if (resolvedType) {
      clearChapterDraft(campaignId, resolvedType);
    }

    const updatedList = appState.entities.map((ent) =>
      ent.id === entityId ? { ...ent, ...updates } : ent
    );
    const updatedActive =
      appState.activeEntity?.id === entityId
        ? { ...appState.activeEntity, ...updates }
        : appState.activeEntity;

    setState({
      entities: updatedList,
      activeEntity: updatedActive
    });
  } catch (error) {
    console.error("Error updating entity:", error);
    throw error;
  }
}

export async function deleteEntity(entityId) {
  const uid = appState.user?.uid;
  const systemId = appState.activeSystem?.id;
  const campaignId = appState.activeCampaign?.id;
  if (!uid || !systemId || !campaignId) return;

  try {
    const targetEntity = appState.entities.find((e) => e.id === entityId);
    await deleteDoc(
      doc(db, "users", uid, "systems", systemId, "campaigns", campaignId, "entities", entityId)
    );
    if (targetEntity?.type) {
      clearChapterDraft(campaignId, targetEntity.type);
    }
    const remaining = appState.entities.filter((e) => e.id !== entityId);
    setState({
      entities: remaining,
      activeEntity:
        appState.activeEntity?.id === entityId ? remaining[0] || null : appState.activeEntity
    });
  } catch (error) {
    console.error("Error deleting entity:", error);
  }
}
