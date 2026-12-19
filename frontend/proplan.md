# ExoQuest Competitions: Pro Plan Hosting Guide

This guide details the complete, step-by-step process for setting up, launching, and managing a CTF competition using the **Pro Plan (₹5,000 / Event)** on ExoQuest.

---

## 📋 Pro Plan Specifications

| Specification | Limit / Setting |
| :--- | :--- |
| **Price** | ₹5,000 per event |
| **Max Participants** | Up to **3,000 Players** |
| **Event Validity Duration** | **50 Hours Maximum** from start to finish |
| **Challenge Waves** | Up to **10 Waves** (scheduled release intervals) |
| **Dynamic Container Instances** | Up to **25 Instances** |
| **Custom Subdomain** | ✅ `https://<yourname>.exoquest.dev` (with live availability check) |
| **Anti-Cheat System** | ✅ **Active**: Real-time flag collision audits & duplicate IP telemetry |
| **Data Export ( )** | ✅ **Active**: 1-Click   format & JSON data export |
| **Discord Webhooks** | ✅ **Active**: Live solve broadcasts and transmissions |
| **Custom Mail Service** | ✅ **Active**: Tournament mailer / custom SMTP |
| **Theme Engine** | Limited Themes Access |

---

## 🚀 Step-by-Step: How to Create a Pro Plan Competition

### Step 1: Navigate to the Hosting Wizard & Select Plan
1. Open the browser and go to: `https://competitions.exoquest.dev/competitions/host` (or click **"✨ Host Your CTF"** from the hero section of the competitions page).
2. In **Step 1: Select Plan**, select the **Pro (₹5000)** card (labeled *RECOMMENDED*).
3. Click **"Continue to Event Setup →"** at the bottom.

---

### Step 2: Configure Event Details, Subdomain & Schedule
1. **Competition Name**: Enter the title of your competition (e.g. `National Cyber Summit CTF 2026`).
2. **Custom Subdomain Slug**:
   - Type your desired slug in the input box (e.g. `cyber-summit`).
   - The real-time validator will check availability and assign your dedicated domain:
     `https://cyber-summit.exoquest.dev`.
3. **Event Description**: Write an event summary, syllabus/categories, and prize pool details.
4. **Schedule & 50-Hour Window**:
   - Select the **Start Date & Time**.
   - Select the **End Date & Time**.
   - ⚠️ **Important**: Ensure `(End Time - Start Time) ≤ 50 Hours`. The live duration meter will verify your timeline.
5. Click **"Continue to Rules & Mode →"**.

---

### Step 3: Game Mechanics, Protocol Rules & Launch
1. **Format**:
   - **Team-Based CTF**: Choose squad play (specify team size, e.g. 4 or 5 members per team).
   - **Solo / Individual**: Choose single-player ranking.
2. **Dynamic Point Decay**: Toggle ON for dynamic point decay scoring (points scale down as solve count increases).
3. **Anti-Cheat System**: Enabled by default on the Pro tier.
4. **Arena Visibility**: Select *Public Arena*, *Unlisted*, or *Private*.
5. **Competition Protocol Rules**: Customize markdown rules for your event.
6. Click **"🚀 Deploy CTF & Open Warden Console"**.

---

## 🛡️ Managing Your CTF in the Pro Warden Console (`/competitions/<id>/warden`)

Once deployed, your dedicated **Warden Control Room** unlocks comprehensive tournament tooling:

### 1. Challenge Management & Dynamic Decay (`Challenges` Tab)
- Create and categorize challenges (Web, Reverse, Crypto, Pwn, Forensics, OSINT).
- Set starting points and decay minimums (e.g. 500 max points decaying down to 100 min points).

### 2. Multi-Wave Scheduling (`Waves` Tab)
- Schedule up to **10 distinct Challenge Waves**.
- Set automatic release dates and times for each wave (e.g. Wave 1 on Day 1, Wave 2 at 12:00 PM, Wave 3 for Final Sprint).

### 3. Anti-Cheat & Telemetry Monitor (`Anti-Cheat` Tab)
- **Real-Time Collision Detection**: Flags identical submissions originating from different teams.
- **Duplicate IP Tracking**: Inspects participants submitting flags from shared network addresses.
- **Solve Velocity Anomaly Log**: Detects suspicious rapid solves across categories.

### 4. 1-Click   & JSON Data Export
- Click **`[Export]`** in the top navigation bar to download a full portable archive of all challenges, solves, user standings, and timeline submissions.

### 5. Discord Webhooks & Custom Announcements
- Transmit instant broadcasts and configure Discord webhooks to pipe solve events directly into your community channels.

### 6. Scoreboard Freeze
- Lock scoreboard visibility during the final 60 minutes while scoring continues in the background.

