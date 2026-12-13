/**
 * Centralized Configuration
 * -------------------------
 * Replace these placeholder values with your actual Firebase and Google Cloud
 * credentials before deploying to GitHub Pages or Netlify.
 * See README.md for step-by-step setup instructions.
 */

export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyDxz9OU2ZGI-hHjWBBRQGqtdfQ3PHA7WUU",
  authDomain: "portfolio-project1-d9ba6.firebaseapp.com",
  projectId: "portfolio-project1-d9ba6",
  storageBucket: "portfolio-project1-d9ba6.appspot.com",
  messagingSenderId: "502112399905",
  appId: "1:502112399905:web:a0b1888436eb320e712960"
};

// Google Cloud API Key (restricted to Google Drive API & your domain)
export const GOOGLE_DRIVE_API_KEY = "AIzaSyBSFq3E0tTNF2X98tZGl3S0fAfK4bSypMg";

// Google OAuth 2.0 Web Client ID (used to request Drive upload tokens)
export const GOOGLE_CLIENT_ID = "502112399905-5a5t2rublstceuvt2imks0odep72b776.apps.googleusercontent.com";

// Target Google Drive Folder ID where Owner uploads will be stored
export const GOOGLE_DRIVE_FOLDER_ID = "1hnOlbenbE78l8W9QkaFjXAzX1FEwq050";

// Exact Google email address authorized for Owner admin controls
export const OWNER_EMAIL = "sohammistry86@gmail.com";

/**
 * Helper to detect whether Firebase placeholders have been replaced.
 * Allows the portfolio to gracefully fall back to sample data during local preview.
 */
export function isFirebaseConfigured() {
  return (
    Boolean(FIREBASE_CONFIG.apiKey) &&
    !FIREBASE_CONFIG.apiKey.startsWith("YOUR_") &&
    Boolean(FIREBASE_CONFIG.projectId) &&
    !FIREBASE_CONFIG.projectId.startsWith("YOUR_")
  );
}

/**
 * Helper to detect whether Google Drive upload configuration is set.
 */
export function isDriveConfigured() {
  return (
    Boolean(GOOGLE_DRIVE_FOLDER_ID) &&
    !GOOGLE_DRIVE_FOLDER_ID.startsWith("YOUR_") &&
    Boolean(GOOGLE_CLIENT_ID) &&
    !GOOGLE_CLIENT_ID.startsWith("YOUR_")
  );
}
