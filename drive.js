/**
 * Google Drive API v3 Integration (drive.js)
 * ------------------------------------------
 * Handles direct browser-to-Google-Drive file uploads (Owner only),
 * public read-permission assignment for embedded previews, and URL generation
 * for embedded previews vs. gated direct downloads.
 */

import {
  GOOGLE_DRIVE_API_KEY,
  GOOGLE_DRIVE_FOLDER_ID,
  isDriveConfigured
} from "./config.js";

const DRIVE_UPLOAD_URL =
  "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size";
const DRIVE_FILES_URL = "https://www.googleapis.com/drive/v3/files";

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp"
]);

const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB client-side guard

/**
 * Builds the Google Drive embed preview URL for use inside a modal <iframe>.
 * Works publicly without login once the file has "anyone" reader permission.
 * @param {string} fileId
 * @returns {string}
 */
export function getDrivePreviewUrl(fileId) {
  return `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`;
}

/**
 * Builds the direct download URL unlocked after a visitor signs in with Google.
 * @param {string} fileId
 * @returns {string}
 */
export function getDriveDownloadUrl(fileId) {
  return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`;
}

/**
 * Validates file type and size before initiating a Drive upload.
 * @param {File} file
 */
export function validateUploadFile(file) {
  if (!file) {
    throw new Error("Please select a PDF or image file to upload.");
  }

  const isAllowedType =
    ALLOWED_MIME_TYPES.has(file.type) ||
    /\.(pdf|png|jpe?g|webp)$/i.test(file.name);

  if (!isAllowedType) {
    throw new Error("Unsupported file format. Please upload a PDF, PNG, JPG, or WEBP file.");
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new Error("File exceeds the 25 MB upload limit.");
  }
}

/**
 * Constructs a RFC-2387 `multipart/related` request body containing the Drive
 * file metadata (JSON) and raw binary file payload, as required by Drive API v3.
 * @param {File} file
 * @param {string} displayName
 * @returns {{ body: Blob, contentType: string }}
 */
function buildMultipartBody(file, displayName) {
  const boundary = `portfolio_drive_boundary_${Date.now()}_${Math.random()
    .toString(36)
    .slice(2)}`;

  const metadata = {
    name: displayName || file.name,
    mimeType: file.type || "application/octet-stream"
  };

  if (GOOGLE_DRIVE_FOLDER_ID && !GOOGLE_DRIVE_FOLDER_ID.startsWith("YOUR_")) {
    metadata.parents = [GOOGLE_DRIVE_FOLDER_ID];
  }

  const delimiter = `--${boundary}\r\n`;
  const closeDelimiter = `\r\n--${boundary}--`;

  const metadataPart =
    `${delimiter}` +
    "Content-Type: application/json; charset=UTF-8\r\n\r\n" +
    `${JSON.stringify(metadata)}\r\n`;

  const mediaHeader =
    `${delimiter}` +
    `Content-Type: ${metadata.mimeType}\r\n\r\n`;

  const body = new Blob([metadataPart, mediaHeader, file, closeDelimiter], {
    type: `multipart/related; boundary=${boundary}`
  });

  return {
    body,
    contentType: `multipart/related; boundary=${boundary}`
  };
}

/**
 * Uploads a file to Google Drive using XMLHttpRequest so progress events can
 * update the UI progress bar smoothly.
 * @param {object} params
 * @param {File} params.file
 * @param {string} params.displayName
 * @param {string} params.accessToken
 * @param {(percent: number) => void} [params.onProgress]
 * @returns {Promise<{ id: string, name: string, mimeType: string, size?: string }>}
 */
function uploadMultipartWithProgress({ file, displayName, accessToken, onProgress }) {
  return new Promise((resolve, reject) => {
    const { body, contentType } = buildMultipartBody(file, displayName);
    const xhr = new XMLHttpRequest();

    const uploadUrl =
      GOOGLE_DRIVE_API_KEY && !GOOGLE_DRIVE_API_KEY.startsWith("YOUR_")
        ? `${DRIVE_UPLOAD_URL}&key=${encodeURIComponent(GOOGLE_DRIVE_API_KEY)}`
        : DRIVE_UPLOAD_URL;

    xhr.open("POST", uploadUrl, true);
    xhr.setRequestHeader("Authorization", `Bearer ${accessToken}`);
    xhr.setRequestHeader("Content-Type", contentType);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && typeof onProgress === "function") {
        const percent = Math.min(95, Math.round((event.loaded / event.total) * 95));
        onProgress(percent);
      }
    };

    xhr.onload = () => {
      let responseJson = null;
      try {
        responseJson = JSON.parse(xhr.responseText);
      } catch {
        // Non-JSON error body handled below
      }

      if (xhr.status >= 200 && xhr.status < 300 && responseJson?.id) {
        resolve(responseJson);
      } else {
        const message =
          responseJson?.error?.message ||
          `Google Drive upload failed (HTTP ${xhr.status}).`;
        reject(new Error(message));
      }
    };

    xhr.onerror = () => {
      reject(new Error("Network error while uploading file to Google Drive."));
    };

    xhr.send(body);
  });
}

/**
 * Grants public read-only permission (`role: "reader", type: "anyone"`) on an
 * uploaded Drive file so unauthenticated portfolio visitors can preview it.
 * @param {string} fileId
 * @param {string} accessToken
 */
export async function setFilePublicReadable(fileId, accessToken) {
  const endpoint = `${DRIVE_FILES_URL}/${encodeURIComponent(fileId)}/permissions`;
  const url =
    GOOGLE_DRIVE_API_KEY && !GOOGLE_DRIVE_API_KEY.startsWith("YOUR_")
      ? `${endpoint}?key=${encodeURIComponent(GOOGLE_DRIVE_API_KEY)}`
      : endpoint;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      role: "reader",
      type: "anyone"
    })
  });

  if (!response.ok) {
    let errDetail = "";
    try {
      const errJson = await response.json();
      errDetail = errJson?.error?.message || "";
    } catch {
      // Ignore parse error
    }
    throw new Error(
      errDetail || `Failed to set public preview permissions (HTTP ${response.status}).`
    );
  }

  return response.json();
}

/**
 * Complete Owner upload pipeline:
 * 1. Validates Drive configuration & file constraints
 * 2. Uploads file via multipart/related to GOOGLE_DRIVE_FOLDER_ID
 * 3. Sets Drive permission to public reader (`type: "anyone"`, `role: "reader"`)
 * 4. Returns metadata ready to be saved in Firestore `documents` collection
 *
 * @param {object} params
 * @param {File} params.file
 * @param {string} params.title
 * @param {string} params.category
 * @param {string} params.accessToken
 * @param {(percent: number) => void} [params.onProgress]
 * @returns {Promise<{ fileId: string, fileName: string, mimeType: string, size: number }>}
 */
export async function uploadDocumentToDrive({
  file,
  title,
  category,
  accessToken,
  onProgress
}) {
  if (!isDriveConfigured()) {
    throw new Error(
      "Google Drive is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_DRIVE_FOLDER_ID in config.js."
    );
  }
  if (!accessToken) {
    throw new Error("Missing Google Drive OAuth access token. Please sign in as Owner again.");
  }

  validateUploadFile(file);

  const safeExtension = file.name.includes(".")
    ? file.name.slice(file.name.lastIndexOf("."))
    : "";
  const sanitizedTitle = (title || file.name).trim();
  const driveFileName = sanitizedTitle.endsWith(safeExtension)
    ? sanitizedTitle
    : `${sanitizedTitle}${safeExtension}`;

  if (typeof onProgress === "function") onProgress(5);

  const uploaded = await uploadMultipartWithProgress({
    file,
    displayName: `[${category}] ${driveFileName}`,
    accessToken,
    onProgress
  });

  // Step 2: Make file publicly readable so anyone can preview inside the modal iframe
  await setFilePublicReadable(uploaded.id, accessToken);

  if (typeof onProgress === "function") onProgress(100);

  return {
    fileId: uploaded.id,
    fileName: file.name,
    mimeType: uploaded.mimeType || file.type,
    size: Number(uploaded.size || file.size || 0)
  };
}
