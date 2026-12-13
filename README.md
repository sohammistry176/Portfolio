# Personal Portfolio & Document Vault (Zero-Build ES Modules)

A responsive, production-ready Personal Portfolio Web Application built with plain **HTML5**, **CSS3**, and modular **Vanilla JavaScript (ES Modules)** — requiring **zero build tools or bundlers**. Host it for free on **GitHub Pages** or **Netlify**.

## File Structure

- `index.html` — Semantic single-page portfolio layout (Navbar, Hero, Education & Skills, Projects, Achievements, Document Vault, Footer, Modals).
- `style.css` — Modern dark-slate UI with CSS variables, mobile-first grids, smooth scroll, modal dialogs, and upload progress UI.
- `config.js` — Centralized configuration constants (`FIREBASE_CONFIG`, `GOOGLE_DRIVE_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_DRIVE_FOLDER_ID`, `OWNER_EMAIL`).
- `auth.js` — Firebase Google Sign-In/Sign-Out, Viewer vs. Owner Role-Based Access Control (RBAC), and Google Drive OAuth token handling.
- `drive.js` — Google Drive API v3 multipart file upload (Owner only), automatic `anyone` reader permission assignment, and embed preview vs. direct download URL helpers.
- `app.js` — Firestore CRUD operations, sample fallback data, Document Vault category filtering, public Preview Modal, and Google Sign-In Download Gate.
- `README.md` — Setup, Firestore security rules, and deployment guide.

---

## Role-Based Access Control Overview

1. **Viewer Role (Public / Default):**
   - Anyone can view Hero, Education, Skills, Projects, Achievements, and Document Vault items **without logging in**.
   - Clicking **Preview** opens `https://drive.google.com/file/d/{FILE_ID}/preview` inside an embedded modal `<iframe>` with no login required.
   - Clicking **Download** opens a clean **Sign in with Google** gate modal; once signed in via Firebase Auth, the direct download (`https://drive.google.com/uc?export=download&id={FILE_ID}`) unlocks and starts automatically.
2. **Owner Role (`user.email === OWNER_EMAIL`):**
   - Sign in via the subtle **Owner Login** button in the footer.
   - Unlocks hidden admin controls: **+ Add Project**, **+ Add Achievement**, **Upload Document** (directly to Google Drive), and **Delete** buttons across projects, achievements, and documents.

---

## Step 1: Firebase Setup (Auth + Firestore)

1. Go to the [Firebase Console](https://console.firebase.google.com/) and create a new project.
2. **Register a Web App:**
   - Click the **Web (`</>`)** icon on the Project Overview page.
   - Register your app (no Firebase Hosting required) and copy the `firebaseConfig` object into `FIREBASE_CONFIG` inside `config.js`.
3. **Enable Google Authentication:**
   - Navigate to **Build → Authentication → Sign-in method**.
   - Enable the **Google** provider, select a support email, and click **Save**.
   - Under **Authentication → Settings → Authorized domains**, make sure `localhost` and your future production domain (e.g., `username.github.io` or `your-site.netlify.app`) are listed.
4. **Create Firestore Database:**
   - Navigate to **Build → Firestore Database → Create database**.
   - Start in **Production mode** and choose a region close to your visitors.

---

## Step 2: Firestore Security Rules

In **Firestore Database → Rules**, paste the following rules and replace `your.email@gmail.com` with your exact `OWNER_EMAIL`.

These rules allow **public read access** to everyone while restricting **create, update, and delete** strictly to the authenticated Owner email:

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    function isOwner() {
      return request.auth != null
        && request.auth.token.email_verified == true
        && request.auth.token.email == 'your.email@gmail.com';
    }

    // Projects, Achievements, and Document Vault metadata
    match /projects/{projectId} {
      allow read: if true;
      allow write, delete: if isOwner();
    }

    match /achievements/{achievementId} {
      allow read: if true;
      allow write, delete: if isOwner();
    }

    match /documents/{documentId} {
      allow read: if true;
      allow write, delete: if isOwner();
    }
  }
}
```

Click **Publish** to activate the rules.

---

## Step 3: Google Cloud Drive API v3 & OAuth Client ID

Because Firebase and Google Cloud share the same underlying GCP project, use the **same Google Cloud Project** linked to your Firebase app:

1. Open the [Google Cloud Console](https://console.cloud.google.com/) and select your Firebase project from the top project selector.
2. **Enable Google Drive API:**
   - Go to **APIs & Services → Library**, search for **Google Drive API**, and click **Enable**.
3. **Create an API Key (`GOOGLE_DRIVE_API_KEY`):**
   - Go to **APIs & Services → Credentials → + Create Credentials → API key**.
   - Click **Edit API key**, restrict it by **HTTP referrers** (your `localhost` and production URLs) and under **API restrictions** select **Google Drive API**.
   - Copy the key into `GOOGLE_DRIVE_API_KEY` in `config.js`.
4. **Configure OAuth Consent Screen:**
   - Go to **APIs & Services → OAuth consent screen**.
   - Choose **External** (unless using Google Workspace internal only) and fill in app name & support email.
   - Under **Scopes**, add `https://www.googleapis.com/auth/drive.file`.
   - Under **Test users**, add your `OWNER_EMAIL` while the app is in Testing mode (or publish the app when ready).
5. **Create OAuth 2.0 Client ID (`GOOGLE_CLIENT_ID`):**
   - Go to **APIs & Services → Credentials → + Create Credentials → OAuth client ID**.
   - Application type: **Web application**.
   - Under **Authorized JavaScript origins**, add:
     - `http://localhost:5500` (or whichever local port you use)
     - `http://127.0.0.1:5500`
     - `https://yourusername.github.io` (or your Netlify URL)
   - Copy the generated Client ID into `GOOGLE_CLIENT_ID` in `config.js`.
6. **Create Target Google Drive Folder (`GOOGLE_DRIVE_FOLDER_ID`):**
   - Open [Google Drive](https://drive.google.com/) with your Owner Google account.
   - Create a folder (e.g., `Portfolio Vault`).
   - Open the folder and copy the ID at the end of the browser URL (`https://drive.google.com/drive/folders/<FOLDER_ID>`).
   - Paste it into `GOOGLE_DRIVE_FOLDER_ID` in `config.js`.

---

## Step 4: Configure `config.js` & Personalize

1. Open `config.js` and replace all placeholder values:
   - `FIREBASE_CONFIG`
   - `GOOGLE_DRIVE_API_KEY`
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_DRIVE_FOLDER_ID`
   - `OWNER_EMAIL` (must match the email used in Firestore Security Rules)
2. Update your personal name, bio, university details, and footer links (`mailto:`, GitHub, LinkedIn) in `index.html`.

---

## Step 5: Run Locally & Deploy for Free

### Local Development
Native ES Modules (`<script type="module">`) must be served over HTTP rather than `file://`. Run any zero-config static server inside the project folder:

```bash
# Option A: Node.js
npx serve .

# Option B: Python 3
python -m http.server 5500
```

Then open `http://localhost:5500` (or the port printed in your terminal).

### Deploy to GitHub Pages
1. Push all files (`index.html`, `style.css`, `config.js`, `auth.js`, `drive.js`, `app.js`, `README.md`) to a GitHub repository.
2. Go to **Repository Settings → Pages**.
3. Under **Build and deployment**, select **Deploy from a branch**, pick `main` / `/ (root)`, and click **Save**.
4. Add your `https://<username>.github.io` URL to Firebase **Authorized domains** and Google Cloud **Authorized JavaScript origins**.

### Deploy to Netlify
1. Drag and drop the project folder onto [Netlify Drop](https://app.netlify.com/drop), or connect your GitHub repository with an empty build command and publish directory `.`.
2. Add your `https://<site-name>.netlify.app` URL to Firebase **Authorized domains** and Google Cloud **Authorized JavaScript origins**.
