/**
 * Authentication & Role-Based Access Control (auth.js)
 * ----------------------------------------------------
 * Manages Firebase Google Sign-In/Sign-Out and distinguishes between:
 *  1. Viewer Role (default / public, or any signed-in Google user != OWNER_EMAIL)
 *  2. Owner Role  (signed-in Google user whose email === OWNER_EMAIL)
 *
 * Also manages the short-lived Google OAuth 2.0 access token required by
 * drive.js to upload files directly to Google Drive on behalf of the Owner.
 */

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  reauthenticateWithPopup,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

import {
  FIREBASE_CONFIG,
  GOOGLE_CLIENT_ID,
  OWNER_EMAIL,
  isFirebaseConfigured
} from "./config.js";

const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
const TOKEN_STORAGE_KEY = "portfolio_drive_oauth_token";
const TOKEN_TTL_MS = 50 * 60 * 1000; // ~50 minutes (Google OAuth tokens last 60m)

// Initialize Firebase App & Auth
export const firebaseApp = initializeApp(FIREBASE_CONFIG);
export const auth = getAuth(firebaseApp);

let currentUser = null;
let currentIsOwner = false;
let driveAccessToken = null;
let driveTokenExpiresAt = 0;

/**
 * Checks whether the given Firebase user matches the configured OWNER_EMAIL.
 * @param {import("firebase/auth").User | null} user
 * @returns {boolean}
 */
export function isOwnerAccount(user) {
  if (!user || !user.email || !OWNER_EMAIL) return false;
  return user.email.trim().toLowerCase() === OWNER_EMAIL.trim().toLowerCase();
}

/**
 * Persists the OAuth access token in memory and sessionStorage for the current tab.
 * @param {string | null} token
 */
function storeDriveToken(token) {
  if (!token) return;
  driveAccessToken = token;
  driveTokenExpiresAt = Date.now() + TOKEN_TTL_MS;
  try {
    sessionStorage.setItem(
      TOKEN_STORAGE_KEY,
      JSON.stringify({ token, expiresAt: driveTokenExpiresAt })
    );
  } catch {
    // Ignore storage errors in restricted browsing modes
  }
}

/**
 * Restores a non-expired OAuth access token from sessionStorage if available.
 */
function loadStoredDriveToken() {
  try {
    const raw = sessionStorage.getItem(TOKEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.token && parsed?.expiresAt && Date.now() < parsed.expiresAt) {
      driveAccessToken = parsed.token;
      driveTokenExpiresAt = parsed.expiresAt;
      return parsed.token;
    }
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore parse/storage errors
  }
  return null;
}

/**
 * Clears cached OAuth access tokens on sign-out.
 */
function clearDriveToken() {
  driveAccessToken = null;
  driveTokenExpiresAt = 0;
  try {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Subscribes to Firebase Auth state changes and invokes the UI callback.
 * @param {(state: { user: object | null, isOwner: boolean }) => void} onChange
 */
export function initAuth(onChange) {
  loadStoredDriveToken();

  if (!isFirebaseConfigured()) {
    onChange({ user: null, isOwner: false });
    return () => {};
  }

  return onAuthStateChanged(auth, (user) => {
    currentUser = user;
    currentIsOwner = isOwnerAccount(user);
    if (!user) {
      clearDriveToken();
    }
    onChange({ user: currentUser, isOwner: currentIsOwner });
  });
}

/**
 * Returns the latest cached auth state.
 */
export function getAuthState() {
  return { user: currentUser, isOwner: currentIsOwner };
}

/**
 * Ensures Firebase is configured before attempting sign-in.
 */
function assertFirebaseReady() {
  if (!isFirebaseConfigured()) {
    throw new Error(
      "Firebase is not configured yet. Update FIREBASE_CONFIG in config.js first."
    );
  }
}

/**
 * Signs in a public visitor (Viewer Role) using Google Sign-In.
 * Does NOT request Google Drive write scopes, keeping visitor consent minimal.
 * @returns {Promise<{ user: object, isOwner: boolean }>}
 */
export async function signInViewer() {
  assertFirebaseReady();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });

  const result = await signInWithPopup(auth, provider);
  currentUser = result.user;
  currentIsOwner = isOwnerAccount(result.user);
  return { user: currentUser, isOwner: currentIsOwner };
}

/**
 * Signs in the portfolio Owner and requests the Google Drive `drive.file` scope
 * so the browser can upload documents directly to GOOGLE_DRIVE_FOLDER_ID.
 * @returns {Promise<{ user: object, isOwner: boolean, accessToken: string | null }>}
 */
export async function signInOwner() {
  assertFirebaseReady();
  const provider = new GoogleAuthProvider();
  provider.addScope(DRIVE_SCOPE);
  provider.setCustomParameters({
    prompt: "select_account",
    login_hint: OWNER_EMAIL.startsWith("your.") ? "" : OWNER_EMAIL
  });

  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken || null;

  currentUser = result.user;
  currentIsOwner = isOwnerAccount(result.user);

  if (currentIsOwner && accessToken) {
    storeDriveToken(accessToken);
  }

  return { user: currentUser, isOwner: currentIsOwner, accessToken };
}

/**
 * Signs out the current user and clears any cached Drive OAuth tokens.
 */
export async function signOutUser() {
  clearDriveToken();
  if (!isFirebaseConfigured()) {
    currentUser = null;
    currentIsOwner = false;
    return;
  }
  await signOut(auth);
}

/**
 * Requests a fresh Google OAuth access token via Google Identity Services (GIS)
 * if loaded, or falls back to Firebase reauthentication popup.
 * @returns {Promise<string>}
 */
export async function getDriveAccessToken() {
  if (!currentIsOwner || !currentUser) {
    throw new Error("Only the signed-in Owner can access Google Drive upload permissions.");
  }

  if (driveAccessToken && Date.now() < driveTokenExpiresAt) {
    return driveAccessToken;
  }

  const stored = loadStoredDriveToken();
  if (stored) {
    return stored;
  }

  // Try Google Identity Services token client if available and configured
  if (
    window.google?.accounts?.oauth2?.initTokenClient &&
    GOOGLE_CLIENT_ID &&
    !GOOGLE_CLIENT_ID.startsWith("YOUR_")
  ) {
    try {
      const gisToken = await new Promise((resolve, reject) => {
        const tokenClient = window.google.accounts.oauth2.initTokenClient({
          client_id: GOOGLE_CLIENT_ID,
          scope: DRIVE_SCOPE,
          hint: currentUser.email || OWNER_EMAIL,
          callback: (response) => {
            if (response.error) {
              reject(new Error(response.error_description || response.error));
            } else {
              resolve(response.access_token);
            }
          }
        });
        tokenClient.requestAccessToken({ prompt: "" });
      });

      if (gisToken) {
        storeDriveToken(gisToken);
        return gisToken;
      }
    } catch {
      // Fall through to Firebase reauthenticateWithPopup below
    }
  }

  // Fallback: refresh OAuth token via Firebase Auth popup
  const provider = new GoogleAuthProvider();
  provider.addScope(DRIVE_SCOPE);
  provider.setCustomParameters({
    login_hint: currentUser.email || OWNER_EMAIL
  });

  const result = await reauthenticateWithPopup(currentUser, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error(
      "Could not obtain Google Drive access token. Please sign out and sign in again via Owner Login."
    );
  }

  storeDriveToken(credential.accessToken);
  return credential.accessToken;
}
