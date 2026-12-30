# Beginner Setup Guide: Google Cloud Storage & LiveKit

This guide walks you through setting up **Google Cloud Storage** (for uploading PDFs, notes, images, and assignments) and **LiveKit** (for live video classes) from scratch — no prior cloud or DevOps experience needed.

> **Do I need both?**
> Classroom Hub can start without them. You only need **Google Cloud Storage** if you want file uploads to work, and you only need **LiveKit** if you want live video classes to work.

---

## Part 1 — Google Cloud Storage & `gcp-key.json`

Google Cloud Storage is like a private online folder that safely stores files uploaded by teachers and students. The `gcp-key.json` file is the "digital key" that lets your Classroom Hub backend access that folder.

### Step 1: Create a Google Cloud Account & Project

1. Go to [https://console.cloud.google.com](https://console.cloud.google.com) and sign in with a Google account.
2. If this is your first time, accept the Terms of Service.
3. Click the **project dropdown** at the top of the page (next to "Google Cloud"), then click **New Project**.
4. Give it a simple name like `classroom-hub` and click **Create**.
5. Make sure your new project is selected in the top dropdown.
6. Look for the **Project ID** (it looks like `classroom-hub-123456` — all lowercase with dashes). **Copy this down** — you will need it for `GCP_PROJECT_ID`.

> **Tip:** The **Project Name** (`Classroom Hub`) and **Project ID** (`classroom-hub-123456`) are sometimes different. Always copy the **Project ID**.

### Step 2: Enable Billing (Required by Google Cloud)

Google Cloud requires a billing account to create Storage buckets, even for light/free-tier usage.

1. Open the top-left menu (**☰**) → **Billing**.
2. Follow the prompts to link a billing account (new accounts usually include free trial credits).
3. *(Recommended)* Go to **Billing → Budgets & alerts** and set a small monthly alert (for example, \$5) so you are notified before spending anything.

### Step 3: Create a Storage Bucket

A "bucket" is simply the main folder where all uploaded files will live.

1. Open the top-left menu (**☰**) → **Cloud Storage → Buckets**.
2. Click **Create**.
3. **Name your bucket:** Pick a globally unique lowercase name (for example, `my-school-classroom-hub-files`). No spaces or uppercase letters. **Copy this exact name** — you will need it for `GCP_BUCKET_NAME`.
4. **Location:** Choose **Region** and pick one geographically close to you or your users (for example, `asia-south1` or `us-central1`).
5. **Storage class:** Leave it on **Standard**.
6. **Control access to objects:** Keep **Enforce public access prevention on this bucket** **checked** and **Uniform** selected.
   - *Why?* Classroom Hub generates private, time-limited signed URLs automatically, so your files do **not** need to be made public.
7. Leave the remaining defaults as-is and click **Create**.

### Step 4: Create a Service Account

A service account is a "robot user" that your backend uses to upload and download files inside your bucket.

1. Open the top-left menu (**☰**) → **IAM & Admin → Service Accounts**.
2. Click **+ Create service account**.
3. Enter a **Service account name**, such as `classroom-hub-storage`.
4. Click **Create and continue**.
5. Under **Grant this service account access to project**, click **Select a role** → search for and select **Storage Object Admin**.
   - *(Tip: Use **Storage Object Admin**, not `Owner` — it gives only the permissions needed to upload, read, and delete files.)*
6. Click **Continue**, then click **Done**.

### Step 5: Download `gcp-key.json`

1. On the **Service Accounts** list, click the email address of the service account you just created (it ends with `.iam.gserviceaccount.com`).
2. Open the **Keys** tab at the top.
3. Click **Add key → Create new key**.
4. Select **JSON** and click **Create**.
5. A `.json` file will automatically download to your computer.
6. **Rename** the downloaded file to:
   ```text
   gcp-key.json
   ```
7. **Move** `gcp-key.json` into the `server/` folder of this project:
   ```text
   classroom-hub/
   └── server/
       ├── gcp-key.json   <-- put it right here
       └── .env
   ```

> **Security Warning:** Treat `gcp-key.json` like a password.
> - **Never** share it publicly, email it, or upload it to GitHub.
> - This repository's `.gitignore` and `.dockerignore` already ignore `gcp-key.json` automatically so you won't accidentally commit it.
> - You can see an empty example of what the file looks like in `server/example.gcp-key.json`.

### Step 6: Update `server/.env`

Open `server/.env` in any text editor and fill in these three lines using the values you copied:

```env
GCP_PROJECT_ID=classroom-hub-123456
GCP_BUCKET_NAME=my-school-classroom-hub-files
GCP_KEY_FILE=./gcp-key.json
```

Save the file, then restart Classroom Hub (`npm stop` then `npm start`).

### Step 7: Verify It Works

1. Sign in to Classroom Hub as a **Teacher** or **Student**.
2. Try uploading a small PDF or image (for example, in a classroom announcement or assignment).
3. In Google Cloud Console, open **Cloud Storage → Buckets → your bucket name** — you should see the uploaded file appear there.

### Common Google Cloud Mistakes

| Problem | Fix |
| --- | --- |
| `GCP key file not found` | Make sure the file is named exactly `gcp-key.json` (not `gcp-key.json.json` on Windows) and placed inside `server/`, not the root folder. |
| `GCP_PROJECT_ID missing` or wrong project error | Use the **Project ID** (lowercase with dashes), not the display name, and make sure `server/.env` is saved. |
| `Permission denied` when uploading | Go back to **IAM & Admin → Service Accounts**, click your service account's email, or check **IAM** to confirm it has the **Storage Object Admin** role. |
| File rejected during upload | Classroom Hub only allows safe educational formats (PDF, docs, spreadsheets, slides, images, plain text, etc.) and checks the real file contents. |

### Using Google Cloud Storage in Production (e.g., Render)

In production, you do **not** put `gcp-key.json` inside the Git repo or Docker image. Instead, upload it as a **Secret File** in your hosting dashboard (for example, Render → **Environment → Secret Files** with filename `gcp-key.json`), and set:
```env
GCP_KEY_FILE=/etc/secrets/gcp-key.json
```

---

## Part 2 — LiveKit Setup (Live Video Classes)

LiveKit powers real-time video, audio, screen sharing, and waiting rooms inside Classroom Hub.

You have **two choices**:
- **Option A: LiveKit Cloud** *(Recommended — easiest, works online immediately, no Docker needed)*
- **Option B: Local LiveKit with Docker** *(Free, runs only on your own computer for testing)*

---

### Option A: LiveKit Cloud (Recommended for Beginners)

1. Go to [https://cloud.livekit.io](https://cloud.livekit.io) and create a free account.
2. Click **Create Project**, give it a name like `classroom-hub`, and pick the region closest to you.
3. Once the project opens, go to **Settings → Keys** (or click the **Keys** section on the dashboard).
4. You will see three values — copy all three:
   - **WebSocket URL** (starts with `wss://`, for example `wss://classroom-hub-abc123.livekit.cloud`)
   - **API Key** (starts with `API...`)
   - **API Secret** (a long random string)
5. Open **`server/.env`** and paste them in:
   ```env
   LIVEKIT_URL=wss://classroom-hub-abc123.livekit.cloud
   LIVEKIT_API_KEY=your-api-key-here
   LIVEKIT_SECRET=your-api-secret-here
   ```
6. Open **`web/.env`** and paste the **same WebSocket URL**:
   ```env
   VITE_LIVEKIT_WS_URL=wss://classroom-hub-abc123.livekit.cloud
   ```
7. Save both files and restart Classroom Hub (`npm stop` then `npm start`).

> **Note:** On `web/.env`, only put the `wss://...` URL. **Never** put `LIVEKIT_API_KEY` or `LIVEKIT_SECRET` in `web/.env`.

---

### Production hosting note: Render is not a suitable self-hosting target for LiveKit media

The ClassroomHub application can run on Render, but a self-hosted LiveKit media server needs public WebRTC media connectivity. LiveKit normally requires an inbound UDP media port range (or a configured UDP mux port), and may use TCP 7881 as a fallback. A Render Web Service exposes one public HTTP port; additional ports are only available over Render's private network, not as arbitrary public UDP media ports.

Therefore, do not treat a successful LiveKit WebSocket connection or a healthy Render service as proof that audio/video will work. For production, use **LiveKit Cloud** (Option A) or host LiveKit on infrastructure that supports the required public UDP/TCP ports and networking. Keep the backend API key and secret in Render environment variables, and never put the secret in the frontend bundle or source control.

When using a self-hosted LiveKit server, pass its API key mapping to the LiveKit process at runtime using `LIVEKIT_KEYS` (format: `api_key: api_secret`). The backend uses the matching `LIVEKIT_API_KEY` and `LIVEKIT_SECRET` values.

---

### Option B: Run LiveKit Locally (Docker)

Use this option if you want to test live video strictly on your own computer without creating a LiveKit Cloud account.

1. Install and open [Docker Desktop](https://www.docker.com/products/docker-desktop/).
2. Open a terminal in the `classroom-hub` folder and run:
   ```bash
   docker build -t classroom-livekit ./server/livekit
   docker run -d --name classroom-livekit -p 7880:7880 -p 7881:7881 -e LIVEKIT_KEYS="devkey: secret" classroom-livekit
   ```
   *(The local-only development credentials are passed at runtime; they are not stored in the tracked LiveKit config.)*
3. Check your **`server/.env`** has these local values:
   ```env
   LIVEKIT_URL=ws://localhost:7880
   LIVEKIT_API_KEY=devkey
   LIVEKIT_SECRET=secret
   ```
4. Check your **`web/.env`** has:
   ```env
   VITE_LIVEKIT_WS_URL=ws://localhost:7880
   ```
5. Save both files and restart Classroom Hub (`npm stop` then `npm start`).

To stop or remove the local LiveKit container later:
```bash
docker stop classroom-livekit
docker rm classroom-livekit
```

> **Security Warning:** `devkey` and `secret` are strictly for local testing on your own computer. **Never** use them on a live/production website — use LiveKit Cloud or generate strong random keys instead.

---

### Verify LiveKit Works

1. Open Classroom Hub in your browser and sign in as a **Teacher**.
2. Open a classroom and start a live session.
3. Allow camera and microphone permissions when your browser asks.
4. *(Optional)* Open a second browser/incognito window signed in as a **Student** in the same classroom, join the waiting room, and approve them from the Teacher view.

### Common LiveKit Mistakes

| Problem | Fix |
| --- | --- |
| Live video fails to connect | Make sure `LIVEKIT_URL` in `server/.env` and `VITE_LIVEKIT_WS_URL` in `web/.env` match exactly (`ws://...` for local Docker, `wss://...` for LiveKit Cloud). |
| "Invalid token" or auth error | Double-check `LIVEKIT_API_KEY` and `LIVEKIT_SECRET` have no extra spaces or missing characters, then restart the backend. |
| Camera or mic doesn't turn on | Check your browser's address bar permission icon and allow Camera/Microphone access. Live video on non-`localhost` websites also requires `https://`. |
| Changes to `web/.env` don't seem to apply | Restart the frontend dev server (or rebuild in production, because Vite reads `VITE_*` variables when building/starting). |
