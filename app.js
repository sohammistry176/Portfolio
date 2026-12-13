/**
 * Main Portfolio Application (app.js)
 * -----------------------------------
 * Coordinates Firestore CRUD operations, dynamic DOM rendering, Role-Based
 * Access Control UI, Document Vault category filtering, public Drive previews,
 * and Google Sign-In gated downloads.
 */

import {
  getFirestore,
  collection,
  getDocs,
  addDoc,
  deleteDoc,
  doc,
  query,
  orderBy,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

import { isFirebaseConfigured, OWNER_EMAIL } from "./config.js";
import {
  firebaseApp,
  initAuth,
  signInViewer,
  signInOwner,
  signOutUser,
  getDriveAccessToken
} from "./auth.js";
import {
  getDrivePreviewUrl,
  getDriveDownloadUrl,
  uploadDocumentToDrive
} from "./drive.js";

const db = getFirestore(firebaseApp);

// ============================================================================
// Sample Fallback Data (shown immediately when Firestore is empty/unconfigured)
// ============================================================================

function makeSvgThumb(title, subtitle, c1, c2) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${c1}"/>
        <stop offset="100%" stop-color="${c2}"/>
      </linearGradient>
    </defs>
    <rect width="800" height="450" fill="url(#g)"/>
    <g stroke="rgba(255,255,255,0.08)" stroke-width="1">
      <line x1="0" y1="90" x2="800" y2="90"/><line x1="0" y1="180" x2="800" y2="180"/>
      <line x1="0" y1="270" x2="800" y2="270"/><line x1="0" y1="360" x2="800" y2="360"/>
      <line x1="160" y1="0" x2="160" y2="450"/><line x1="320" y1="0" x2="320" y2="450"/>
      <line x1="480" y1="0" x2="480" y2="450"/><line x1="640" y1="0" x2="640" y2="450"/>
    </g>
    <text x="52" y="210" fill="#f8fafc" font-family="Inter,Arial,sans-serif" font-size="34" font-weight="700">${title}</text>
    <text x="52" y="254" fill="rgba(248,250,252,0.75)" font-family="monospace" font-size="18">${subtitle}</text>
  </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

const SAMPLE_PROJECTS = [
  {
    id: "sample-proj-1",
    isSample: true,
    title: "AgriSense Edge IoT Telemetry Node",
    description:
      "Low-power ESP32 soil moisture and micro-climate monitoring mesh using MQTT over TLS with real-time anomaly alerts and automated irrigation triggers.",
    tags: ["ESP32", "C++", "MQTT", "Node.js", "PostgreSQL"],
    githubUrl: "https://github.com/",
    demoUrl: "https://github.com/",
    thumbnailUrl: makeSvgThumb("AgriSense IoT Mesh", "ESP32 • MQTT • Real-Time Telemetry", "#0f172a", "#0e7490")
  },
  {
    id: "sample-proj-2",
    isSample: true,
    title: "PulseQueue Serverless Task Engine",
    description:
      "Distributed background job scheduler and observability dashboard featuring retry backoff, dead-letter queues, and live WebSocket execution logs.",
    tags: ["JavaScript", "Firebase", "REST API", "Cloud Run", "CSS3"],
    githubUrl: "https://github.com/",
    demoUrl: "https://github.com/",
    thumbnailUrl: makeSvgThumb("PulseQueue Engine", "Distributed Jobs • Observability UI", "#1e1b4b", "#312e81")
  },
  {
    id: "sample-proj-3",
    isSample: true,
    title: "VisionAid Accessibility Reader",
    description:
      "Browser-based assistive OCR and layout-simplification web app that converts dense PDFs and lecture slides into WCAG-AAA high-contrast audio-ready summaries.",
    tags: ["HTML5", "Web Speech API", "Python", "Figma", "WCAG"],
    githubUrl: "https://github.com/",
    demoUrl: "https://github.com/",
    thumbnailUrl: makeSvgThumb("VisionAid Reader", "Assistive OCR • WCAG-AAA Interface", "#111827", "#3730a3")
  }
];

const SAMPLE_ACHIEVEMENTS = [
  {
    id: "sample-ach-1",
    isSample: true,
    title: "Smart India Hackathon National Finalist",
    issuer: "Ministry of Education Innovation Cell",
    date: "Dec 2025",
    description:
      "Led a 4-member engineering team building an edge-assisted predictive maintenance pipeline for municipal water distribution pumps."
  },
  {
    id: "sample-ach-2",
    isSample: true,
    title: "IEEE Student Paper Presentation — Best Prototype",
    issuer: "IEEE Region 10 IoT Symposium",
    date: "Aug 2025",
    description:
      "Presented low-latency MQTT telemetry compression benchmarks on resource-constrained ESP32 microcontrollers."
  },
  {
    id: "sample-ach-3",
    isSample: true,
    title: "Dean's Academic Merit Recognition",
    issuer: "Department of Computer Science & Engineering",
    date: "May 2025",
    description:
      "Awarded top 5% academic standing across Operating Systems, Database Management Systems, and Computer Networks."
  }
];

// ============================================================================
// Application State
// ============================================================================

const state = {
  user: null,
  isOwner: false,
  projects: [],
  achievements: [],
  documents: [],
  activeDocFilter: "All",
  pendingDownloadDoc: null,
  activePreviewDoc: null
};

// ============================================================================
// DOM References
// ============================================================================

const els = {
  navToggle: document.getElementById("nav-toggle"),
  navMenu: document.getElementById("nav-menu"),
  navLinks: document.querySelectorAll(".nav-link"),

  authBadge: document.getElementById("auth-status-badge"),
  authAvatar: document.getElementById("auth-user-avatar"),
  authName: document.getElementById("auth-user-name"),
  authRolePill: document.getElementById("auth-role-pill"),
  logoutBtn: document.getElementById("logout-btn"),
  ownerLoginBtn: document.getElementById("owner-login-btn"),

  heroViewResumeBtn: document.getElementById("hero-view-resume-btn"),

  projectsGrid: document.getElementById("projects-grid"),
  projectsBanner: document.getElementById("projects-status-banner"),
  achievementsList: document.getElementById("achievements-list"),
  documentsGrid: document.getElementById("documents-grid"),
  vaultTabs: document.querySelectorAll(".vault-tab"),

  openAddProjectBtn: document.getElementById("open-add-project-btn"),
  openAddAchievementBtn: document.getElementById("open-add-achievement-btn"),

  addProjectForm: document.getElementById("add-project-form"),
  saveProjectBtn: document.getElementById("save-project-btn"),

  addAchievementForm: document.getElementById("add-achievement-form"),
  saveAchievementBtn: document.getElementById("save-achievement-btn"),

  uploadForm: document.getElementById("upload-document-form"),
  docTitleInput: document.getElementById("doc-title"),
  docCategorySelect: document.getElementById("doc-category"),
  docFileInput: document.getElementById("doc-file"),
  fileDropzone: document.getElementById("file-dropzone"),
  selectedFileLabel: document.getElementById("selected-file-label"),
  uploadProgressWrap: document.getElementById("upload-progress-wrap"),
  uploadProgressBar: document.getElementById("upload-progress-bar"),
  uploadProgressPercent: document.getElementById("upload-progress-percent"),
  uploadProgressStatus: document.getElementById("upload-progress-status"),
  uploadDocBtn: document.getElementById("upload-doc-btn"),

  previewIframe: document.getElementById("preview-iframe"),
  previewLoader: document.getElementById("preview-loader"),
  previewTitle: document.getElementById("preview-modal-title"),
  previewCategory: document.getElementById("preview-modal-category"),
  previewDownloadBtn: document.getElementById("preview-modal-download-btn"),

  gateDocName: document.getElementById("gate-doc-name"),
  gateGoogleSignInBtn: document.getElementById("gate-google-signin-btn"),

  toastContainer: document.getElementById("toast-container")
};

// ============================================================================
// Utilities (XSS Protection, Formatting, Modals, Toasts)
// ============================================================================

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function sanitizeUrl(url) {
  if (!url) return "";
  const trimmed = String(url).trim();
  if (trimmed.startsWith("data:image/")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.href;
    }
  } catch {
    // Invalid URL
  }
  return "";
}

function formatBytes(bytes) {
  if (!bytes || Number.isNaN(bytes)) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatTimestamp(ts) {
  if (!ts) return "Recently";
  const date = typeof ts.toDate === "function" ? ts.toDate() : new Date(ts);
  if (Number.isNaN(date.getTime())) return "Recently";
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric"
  });
}

function showToast(message, type = "info") {
  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  els.toastContainer.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transition = "opacity 0.2s ease";
    setTimeout(() => toast.remove(), 220);
  }, 4200);
}

function openModal(modalId) {
  const modal = document.getElementById(modalId);
  if (!modal) return;
  modal.classList.remove("hidden");
  document.body.style.overflow = "hidden";
}

function closeModal(modalId) {
  const modal = document.getElementById(modalId);
  if (!modal) return;
  modal.classList.add("hidden");
  if (modalId === "preview-modal") {
    els.previewIframe.src = "about:blank";
    state.activePreviewDoc = null;
  }
  // Restore scroll only if no other modals are visible
  const openModals = document.querySelectorAll(".modal-backdrop:not(.hidden)");
  if (openModals.length === 0) {
    document.body.style.overflow = "";
  }
}

// ============================================================================
// Role-Based Access Control UI Updates
// ============================================================================

function syncAuthUI({ user, isOwner }) {
  state.user = user;
  state.isOwner = isOwner;

  // Reveal or hide all Owner-only controls across the DOM
  document.querySelectorAll(".owner-only").forEach((el) => {
    el.classList.toggle("hidden", !isOwner);
  });

  if (user) {
    els.authBadge.classList.remove("hidden");
    els.authName.textContent = user.displayName || user.email || "Signed In";
    els.authRolePill.textContent = isOwner ? "Owner" : "Viewer";
    els.authRolePill.classList.toggle("is-owner", isOwner);

    if (user.photoURL) {
      els.authAvatar.src = user.photoURL;
      els.authAvatar.alt = user.displayName || "User avatar";
      els.authAvatar.classList.remove("hidden");
    } else {
      els.authAvatar.classList.add("hidden");
    }

    els.ownerLoginBtn.textContent = isOwner ? "Owner Active (Logout)" : "Switch to Owner Login";
  } else {
    els.authBadge.classList.add("hidden");
    els.authAvatar.classList.add("hidden");
    els.ownerLoginBtn.textContent = "Owner Login";
  }

  // Re-render dynamic lists so Owner delete buttons reflect current permissions
  renderProjects();
  renderAchievements();
  renderDocuments();
}

// ============================================================================
// Rendering Functions
// ============================================================================

function renderProjects() {
  const usingFallback = state.projects.length === 0;
  const list = usingFallback ? SAMPLE_PROJECTS : state.projects;

  if (usingFallback && state.isOwner) {
    els.projectsBanner.textContent =
      "Showing 3 sample projects because Firestore 'projects' is currently empty. Use '+ Add Project' to publish your own.";
    els.projectsBanner.classList.remove("hidden");
  } else {
    els.projectsBanner.classList.add("hidden");
  }

  els.projectsGrid.innerHTML = list
    .map((proj) => {
      const thumbSrc =
        sanitizeUrl(proj.thumbnailUrl) ||
        makeSvgThumb(escapeHtml(proj.title), "Engineering Project", "#111827", "#312e81");
      const githubHref = sanitizeUrl(proj.githubUrl);
      const demoHref = sanitizeUrl(proj.demoUrl);
      const tags = Array.isArray(proj.tags) ? proj.tags : [];

      return `
        <article class="card project-card">
          <div class="project-thumb-wrap">
            <img
              class="project-thumb"
              src="${escapeHtml(thumbSrc)}"
              alt="${escapeHtml(proj.title)} thumbnail"
              loading="lazy"
            />
            ${proj.isSample ? `<span class="project-sample-badge">Sample</span>` : ""}
          </div>
          <div class="project-body">
            <h3 class="project-title">${escapeHtml(proj.title)}</h3>
            <p class="project-desc">${escapeHtml(proj.description)}</p>
            <div class="project-tags">
              ${tags.map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join("")}
            </div>
            <div class="project-footer">
              <div class="project-links">
                ${
                  githubHref
                    ? `<a href="${escapeHtml(githubHref)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">GitHub</a>`
                    : ""
                }
                ${
                  demoHref
                    ? `<a href="${escapeHtml(demoHref)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">Live Demo</a>`
                    : ""
                }
              </div>
              ${
                state.isOwner && !proj.isSample
                  ? `<button type="button" class="btn btn-danger btn-sm" data-delete-project="${escapeHtml(proj.id)}">Delete</button>`
                  : ""
              }
            </div>
          </div>
        </article>
      `;
    })
    .join("");
}

function renderAchievements() {
  const list = state.achievements.length === 0 ? SAMPLE_ACHIEVEMENTS : state.achievements;

  els.achievementsList.innerHTML = list
    .map(
      (item) => `
      <article class="card achievement-card">
        <div class="achievement-top">
          <div>
            <h3 class="achievement-title">${escapeHtml(item.title)}</h3>
            <div class="achievement-meta">
              <span>${escapeHtml(item.issuer)}</span>
              <span>&bull;</span>
              <span class="mono-muted">${escapeHtml(item.date)}</span>
            </div>
          </div>
          ${
            state.isOwner && !item.isSample
              ? `<button type="button" class="btn btn-danger btn-sm" data-delete-achievement="${escapeHtml(item.id)}">Delete</button>`
              : ""
          }
        </div>
        <p class="achievement-desc">${escapeHtml(item.description)}</p>
      </article>
    `
    )
    .join("");
}

function renderDocuments() {
  const filtered =
    state.activeDocFilter === "All"
      ? state.documents
      : state.documents.filter((d) => d.category === state.activeDocFilter);

  if (filtered.length === 0) {
    const emptyMsg =
      state.documents.length === 0
        ? state.isOwner
          ? "No documents uploaded yet. Use the Owner Upload Panel above to add your Resume, Certificates, Marksheets, or Project Reports to Google Drive."
          : "No documents have been published to the vault yet. Check back soon."
        : `No documents found in the "${state.activeDocFilter}" category.`;

    els.documentsGrid.innerHTML = `
      <div class="empty-state">
        <h3>No Documents Available</h3>
        <p>${escapeHtml(emptyMsg)}</p>
      </div>
    `;
    return;
  }

  els.documentsGrid.innerHTML = filtered
    .map((docItem) => {
      const isPdf =
        docItem.mimeType === "application/pdf" ||
        String(docItem.fileName || "").toLowerCase().endsWith(".pdf");
      const typeLabel = isPdf ? "PDF" : "IMG";
      const sizeStr = docItem.size ? ` &bull; ${formatBytes(docItem.size)}` : "";

      return `
        <article class="card doc-card">
          <div class="doc-card-head">
            <div class="doc-icon-box" aria-hidden="true">${typeLabel}</div>
            <span class="pill pill-accent">${escapeHtml(docItem.category || "Document")}</span>
          </div>

          <div>
            <h3 class="doc-title">${escapeHtml(docItem.title)}</h3>
            <div class="doc-meta">
              ${escapeHtml(docItem.fileName || "document")}
              ${sizeStr} &bull; ${escapeHtml(formatTimestamp(docItem.uploadedAt))}
            </div>
          </div>

          <div class="doc-actions">
            <button
              type="button"
              class="btn btn-secondary btn-sm"
              data-preview-doc="${escapeHtml(docItem.id)}"
            >
              Preview
            </button>
            <button
              type="button"
              class="btn btn-primary btn-sm"
              data-download-doc="${escapeHtml(docItem.id)}"
            >
              Download
            </button>
            ${
              state.isOwner
                ? `<button type="button" class="btn btn-danger btn-sm" data-delete-doc="${escapeHtml(docItem.id)}">Delete</button>`
                : ""
            }
          </div>
        </article>
      `;
    })
    .join("");
}

// ============================================================================
// Firestore Data Loaders
// ============================================================================

async function loadProjects() {
  if (!isFirebaseConfigured()) {
    state.projects = [];
    renderProjects();
    return;
  }
  try {
    const q = query(collection(db, "projects"), orderBy("createdAt", "desc"));
    const snapshot = await getDocs(q);
    state.projects = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderProjects();
  } catch (err) {
    console.error("Failed to load projects:", err);
    showToast("Could not load projects from Firestore. Showing sample data.", "error");
    state.projects = [];
    renderProjects();
  }
}

async function loadAchievements() {
  if (!isFirebaseConfigured()) {
    state.achievements = [];
    renderAchievements();
    return;
  }
  try {
    const q = query(collection(db, "achievements"), orderBy("createdAt", "desc"));
    const snapshot = await getDocs(q);
    state.achievements = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderAchievements();
  } catch (err) {
    console.error("Failed to load achievements:", err);
    showToast("Could not load achievements from Firestore. Showing sample data.", "error");
    state.achievements = [];
    renderAchievements();
  }
}

async function loadDocuments() {
  if (!isFirebaseConfigured()) {
    state.documents = [];
    renderDocuments();
    return;
  }
  try {
    const q = query(collection(db, "documents"), orderBy("uploadedAt", "desc"));
    const snapshot = await getDocs(q);
    state.documents = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderDocuments();
  } catch (err) {
    console.error("Failed to load documents:", err);
    showToast("Could not load documents from Firestore.", "error");
    state.documents = [];
    renderDocuments();
  }
}

// ============================================================================
// Document Preview & Download Gate Logic
// ============================================================================

function openDocumentPreview(docItem) {
  if (!docItem?.fileId) {
    showToast("This document does not have a valid Google Drive file ID.", "error");
    return;
  }

  state.activePreviewDoc = docItem;
  els.previewTitle.textContent = docItem.title;
  els.previewCategory.textContent = docItem.category || "Document";
  els.previewLoader.classList.remove("hidden");

  els.previewIframe.onload = () => {
    els.previewLoader.classList.add("hidden");
  };
  els.previewIframe.src = getDrivePreviewUrl(docItem.fileId);

  openModal("preview-modal");
}

function triggerDirectDownload(docItem) {
  const url = getDriveDownloadUrl(docItem.fileId);
  const link = document.createElement("a");
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  document.body.appendChild(link);
  link.click();
  link.remove();
  showToast(`Download started for "${docItem.title}".`, "success");
}

function handleDocumentDownload(docItem) {
  if (!docItem?.fileId) {
    showToast("This document cannot be downloaded right now.", "error");
    return;
  }

  // Viewer is already authenticated -> unlock immediately
  if (state.user) {
    triggerDirectDownload(docItem);
    return;
  }

  // Unauthenticated visitor -> show Download Gate Modal
  state.pendingDownloadDoc = docItem;
  els.gateDocName.textContent = `"${docItem.title}"`;
  openModal("download-gate-modal");
}

// ============================================================================
// Owner CRUD Handlers
// ============================================================================

async function handleAddProjectSubmit(event) {
  event.preventDefault();
  if (!state.isOwner) {
    showToast("Only the Owner can add projects.", "error");
    return;
  }

  const title = document.getElementById("project-title").value.trim();
  const description = document.getElementById("project-desc").value.trim();
  const tagsRaw = document.getElementById("project-tags").value;
  const githubUrl = document.getElementById("project-github").value.trim();
  const demoUrl = document.getElementById("project-demo").value.trim();
  const thumbnailUrl = document.getElementById("project-thumb").value.trim();

  const tags = tagsRaw
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

  if (!title || !description) {
    showToast("Please provide a project title and description.", "error");
    return;
  }

  els.saveProjectBtn.disabled = true;
  els.saveProjectBtn.textContent = "Saving...";

  try {
    await addDoc(collection(db, "projects"), {
      title,
      description,
      tags,
      githubUrl,
      demoUrl,
      thumbnailUrl,
      createdAt: serverTimestamp()
    });
    els.addProjectForm.reset();
    closeModal("add-project-modal");
    showToast("Project added to Firestore!", "success");
    await loadProjects();
  } catch (err) {
    console.error("Error adding project:", err);
    showToast(err.message || "Failed to save project.", "error");
  } finally {
    els.saveProjectBtn.disabled = false;
    els.saveProjectBtn.textContent = "Save Project";
  }
}

async function handleAddAchievementSubmit(event) {
  event.preventDefault();
  if (!state.isOwner) {
    showToast("Only the Owner can add achievements.", "error");
    return;
  }

  const title = document.getElementById("achievement-title").value.trim();
  const issuer = document.getElementById("achievement-issuer").value.trim();
  const date = document.getElementById("achievement-date").value.trim();
  const description = document.getElementById("achievement-desc").value.trim();

  if (!title || !issuer || !date || !description) {
    showToast("Please complete all achievement fields.", "error");
    return;
  }

  els.saveAchievementBtn.disabled = true;
  els.saveAchievementBtn.textContent = "Saving...";

  try {
    await addDoc(collection(db, "achievements"), {
      title,
      issuer,
      date,
      description,
      createdAt: serverTimestamp()
    });
    els.addAchievementForm.reset();
    closeModal("add-achievement-modal");
    showToast("Achievement added!", "success");
    await loadAchievements();
  } catch (err) {
    console.error("Error adding achievement:", err);
    showToast(err.message || "Failed to save achievement.", "error");
  } finally {
    els.saveAchievementBtn.disabled = false;
    els.saveAchievementBtn.textContent = "Save Achievement";
  }
}

async function handleDocumentUploadSubmit(event) {
  event.preventDefault();
  if (!state.isOwner) {
    showToast("Only the Owner can upload documents.", "error");
    return;
  }

  const title = els.docTitleInput.value.trim();
  const category = els.docCategorySelect.value;
  const file = els.docFileInput.files?.[0];

  if (!title) {
    showToast("Please enter a document title.", "error");
    return;
  }
  if (!file) {
    showToast("Please select a PDF or image file.", "error");
    return;
  }

  els.uploadDocBtn.disabled = true;
  els.uploadDocBtn.textContent = "Uploading...";
  els.uploadProgressWrap.classList.remove("hidden");
  els.uploadProgressBar.style.width = "0%";
  els.uploadProgressPercent.textContent = "0%";
  els.uploadProgressStatus.textContent = "Authorizing Google Drive upload...";

  try {
    const accessToken = await getDriveAccessToken();

    els.uploadProgressStatus.textContent = "Uploading file to Google Drive...";
    const driveResult = await uploadDocumentToDrive({
      file,
      title,
      category,
      accessToken,
      onProgress: (percent) => {
        els.uploadProgressBar.style.width = `${percent}%`;
        els.uploadProgressPercent.textContent = `${percent}%`;
        if (percent >= 95 && percent < 100) {
          els.uploadProgressStatus.textContent = "Setting public preview permissions...";
        }
      }
    });

    els.uploadProgressStatus.textContent = "Saving metadata to Firestore...";
    await addDoc(collection(db, "documents"), {
      fileId: driveResult.fileId,
      fileName: driveResult.fileName,
      title,
      category,
      mimeType: driveResult.mimeType,
      size: driveResult.size,
      uploadedAt: serverTimestamp()
    });

    els.uploadForm.reset();
    els.selectedFileLabel.textContent =
      "Click to choose a PDF or image, or drag and drop here";
    showToast(`"${title}" uploaded to Google Drive & published!`, "success");
    await loadDocuments();
  } catch (err) {
    console.error("Upload failed:", err);
    showToast(err.message || "Document upload failed.", "error");
  } finally {
    els.uploadDocBtn.disabled = false;
    els.uploadDocBtn.textContent = "Upload to Drive & Publish";
    setTimeout(() => {
      els.uploadProgressWrap.classList.add("hidden");
    }, 900);
  }
}

async function handleDeleteFirestoreDoc(collectionName, docId, label) {
  if (!state.isOwner) {
    showToast("Only the Owner can delete items.", "error");
    return;
  }

  const confirmed = window.confirm(`Delete this ${label} from your portfolio?`);
  if (!confirmed) return;

  try {
    await deleteDoc(doc(db, collectionName, docId));
    showToast(`${label} deleted from Firestore.`, "info");

    if (collectionName === "projects") await loadProjects();
    if (collectionName === "achievements") await loadAchievements();
    if (collectionName === "documents") await loadDocuments();
  } catch (err) {
    console.error(`Delete ${label} failed:`, err);
    showToast(err.message || `Failed to delete ${label}.`, "error");
  }
}

// ============================================================================
// Event Listeners & Initialization
// ============================================================================

function setupEventListeners() {
  // Mobile navbar drawer toggle
  els.navToggle.addEventListener("click", () => {
    const isOpen = els.navMenu.classList.toggle("is-open");
    els.navToggle.setAttribute("aria-expanded", String(isOpen));
  });

  els.navLinks.forEach((link) => {
    link.addEventListener("click", () => {
      els.navMenu.classList.remove("is-open");
      els.navToggle.setAttribute("aria-expanded", "false");
    });
  });

  // Hero "View Resume" button
  els.heroViewResumeBtn.addEventListener("click", () => {
    const resumeDoc = state.documents.find((d) => d.category === "Resume");
    if (resumeDoc) {
      openDocumentPreview(resumeDoc);
    } else {
      document.getElementById("vault")?.scrollIntoView({ behavior: "smooth" });
      showToast(
        "No Resume has been uploaded yet. Upload one via Owner Login or browse the Document Vault.",
        "info"
      );
    }
  });

  // Owner Login trigger in Footer
  els.ownerLoginBtn.addEventListener("click", async () => {
    if (state.isOwner) {
      await signOutUser();
      showToast("Signed out from Owner mode.", "info");
      return;
    }

    try {
      const { user, isOwner } = await signInOwner();
      if (isOwner) {
        showToast(`Welcome back, ${user.displayName || user.email}! Owner controls unlocked.`, "success");
      } else {
        showToast(
          `Signed in as ${user.email}, which does not match OWNER_EMAIL (${OWNER_EMAIL}). Viewer mode active.`,
          "error"
        );
      }
    } catch (err) {
      console.error("Owner sign-in failed:", err);
      showToast(err.message || "Owner sign-in failed.", "error");
    }
  });

  // Navbar Logout button
  els.logoutBtn.addEventListener("click", async () => {
    try {
      await signOutUser();
      showToast("You have been signed out.", "info");
    } catch (err) {
      showToast(err.message || "Sign-out failed.", "error");
    }
  });

  // Open Owner Add Modals
  els.openAddProjectBtn.addEventListener("click", () => openModal("add-project-modal"));
  els.openAddAchievementBtn.addEventListener("click", () => openModal("add-achievement-modal"));

  // Form submissions
  els.addProjectForm.addEventListener("submit", handleAddProjectSubmit);
  els.addAchievementForm.addEventListener("submit", handleAddAchievementSubmit);
  els.uploadForm.addEventListener("submit", handleDocumentUploadSubmit);

  // Dropzone file display & drag feedback
  els.docFileInput.addEventListener("change", () => {
    const file = els.docFileInput.files?.[0];
    els.selectedFileLabel.textContent = file
      ? `${file.name} (${formatBytes(file.size)})`
      : "Click to choose a PDF or image, or drag and drop here";
  });

  ["dragenter", "dragover"].forEach((evt) => {
    els.fileDropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      els.fileDropzone.classList.add("is-dragover");
    });
  });

  ["dragleave", "drop"].forEach((evt) => {
    els.fileDropzone.addEventListener(evt, () => {
      els.fileDropzone.classList.remove("is-dragover");
    });
  });

  // Document Vault category tabs
  els.vaultTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      els.vaultTabs.forEach((t) => {
        t.classList.remove("active");
        t.setAttribute("aria-selected", "false");
      });
      tab.classList.add("active");
      tab.setAttribute("aria-selected", "true");
      state.activeDocFilter = tab.dataset.filter || "All";
      renderDocuments();
    });
  });

  // Delegated click & image-fallback handlers for Projects, Achievements, and Documents
  els.projectsGrid.addEventListener("click", (e) => {
    const delBtn = e.target.closest("[data-delete-project]");
    if (delBtn) {
      handleDeleteFirestoreDoc("projects", delBtn.dataset.deleteProject, "project");
    }
  });

  els.projectsGrid.addEventListener(
    "error",
    (e) => {
      const img = e.target;
      if (img instanceof HTMLImageElement && img.classList.contains("project-thumb") && !img.dataset.fallbackApplied) {
        img.dataset.fallbackApplied = "true";
        img.src = makeSvgThumb("Engineering Project", "Thumbnail unavailable", "#111827", "#312e81");
      }
    },
    true
  );

  els.achievementsList.addEventListener("click", (e) => {
    const delBtn = e.target.closest("[data-delete-achievement]");
    if (delBtn) {
      handleDeleteFirestoreDoc("achievements", delBtn.dataset.deleteAchievement, "achievement");
    }
  });

  els.documentsGrid.addEventListener("click", (e) => {
    const previewBtn = e.target.closest("[data-preview-doc]");
    if (previewBtn) {
      const docItem = state.documents.find((d) => d.id === previewBtn.dataset.previewDoc);
      if (docItem) openDocumentPreview(docItem);
      return;
    }

    const downloadBtn = e.target.closest("[data-download-doc]");
    if (downloadBtn) {
      const docItem = state.documents.find((d) => d.id === downloadBtn.dataset.downloadDoc);
      if (docItem) handleDocumentDownload(docItem);
      return;
    }

    const delBtn = e.target.closest("[data-delete-doc]");
    if (delBtn) {
      handleDeleteFirestoreDoc("documents", delBtn.dataset.deleteDoc, "document");
    }
  });

  // Preview modal Download button (also gated)
  els.previewDownloadBtn.addEventListener("click", () => {
    if (state.activePreviewDoc) {
      handleDocumentDownload(state.activePreviewDoc);
    }
  });

  // Download Gate Modal Google Sign-In button
  els.gateGoogleSignInBtn.addEventListener("click", async () => {
    els.gateGoogleSignInBtn.disabled = true;
    try {
      await signInViewer();
      const pendingDoc = state.pendingDownloadDoc;
      state.pendingDownloadDoc = null;
      closeModal("download-gate-modal");

      if (pendingDoc) {
        triggerDirectDownload(pendingDoc);
      }
    } catch (err) {
      console.error("Viewer sign-in failed:", err);
      showToast(err.message || "Google Sign-In failed.", "error");
    } finally {
      els.gateGoogleSignInBtn.disabled = false;
    }
  });

  // Modal close buttons, backdrop click, and Escape key
  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
  });

  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) {
        closeModal(backdrop.id);
      }
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      document.querySelectorAll(".modal-backdrop:not(.hidden)").forEach((m) => {
        closeModal(m.id);
      });
    }
  });
}

// ============================================================================
// Bootstrap
// ============================================================================

async function bootstrap() {
  setupEventListeners();

  // Initialize Auth listener & RBAC state
  initAuth(syncAuthUI);

  // Load Firestore data in parallel (falls back smoothly to sample data if empty)
  await Promise.all([loadProjects(), loadAchievements(), loadDocuments()]);
}

bootstrap();
