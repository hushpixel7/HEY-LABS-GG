# HEY LABS — Free Open-Source Adam AI Voice & Auto-Text Studio

**HEY LABS** is a **100% free, open-source (MIT)** AI Text-to-Speech desktop & web studio with **unlimited tokens and unlimited script length for everyone** — featuring **Adam** (deep American baritone) and **27 studio voices**, automatic expressive **Auto-Text** directing (`[calm]`, `[breath]`, `[whispers]`, `[dramatic]`, `[pause]`), **Voice Gallery** demos, local **Take History**, and lossless **WAV** audio downloads.

---

## Use It Free on Your Desktop (2 Easy Ways)

### Option 1: 1-Click Desktop App Install (No Terminal Needed)
1. Open the hosted HEY LABS web app in **Chrome** or **Microsoft Edge**.
2. Click **Download App** in the top-right bar (or the **Install HEY LABS** icon in the browser address bar).
3. HEY LABS installs directly onto your **Desktop, Start Menu, or Dock** as a standalone desktop window.

### Option 2: Download from GitHub & Run on Everyone’s Desktop
1. Click **Code → Download ZIP** on GitHub (or run `git clone https://github.com/hushpixel7/HEYLABS.git`) and extract the folder.
2. Install **Node.js 20+** from [nodejs.org](https://nodejs.org/) if you do not already have it.
3. Get a free **Gemini API Key** from [aistudio.google.com/apikey](https://aistudio.google.com/apikey).
4. Copy `.env.example` to `.env` (or double-click `start.bat` / `Start-HEY-LABS.command` once to auto-create `.env`) and paste your key:

```env
GEMINI_API_KEY="YOUR_GEMINI_API_KEY"
APP_URL="http://localhost:3000"
```

5. Launch the Desktop App:
   - **Windows:** Double-click **`start.bat`** — starts HEY LABS and opens it in a standalone desktop app window (`--app=http://localhost:3000`).
   - **macOS:** Double-click **`Start-HEY-LABS.command`** (first time: right-click → Open, or run `chmod +x Start-HEY-LABS.command`).
   - **Linux:** Run `chmod +x start.sh && ./start.sh`.

> **Note:** Never commit `.env` to GitHub (`.gitignore` already excludes `.env*`). Your `GEMINI_API_KEY` stays safely on the local server (`server.ts`).

---

## Deploy Free Live Hosting from GitHub
- **Render (1-Click):** Connect this GitHub repository on [render.com](https://render.com/) using `render.yaml`.
- **Docker / Cloud Run / Railway:** Connect this GitHub repository using the included `Dockerfile`.
- **Manual Build & Start:**
  - Build: `npm install && npm run build`
  - Start: `NODE_ENV=production npx tsx server.ts`
  - Set `GEMINI_API_KEY` in host environment secrets.

---

## Open-Source Features
- **Adam Voice + 27 Studio Voices:** American, British, narrators, specialists, and character talent.
- **Auto-Text / Auto-Tag Director:** Automatically injects `[calm]`, `[warmly]`, `[whispers]`, `[breath]`, `[laugh]`, and `[pause]` cues without altering spoken words.
- **Local IndexedDB Take History + WAV Export:** Replay and export studio WAV audio at any time.
- **MIT Licensed:** Free to run, modify, fork, and share.
