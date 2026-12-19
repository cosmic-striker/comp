# ExoQuest Competitions: Basic Plan Hosting Guide

This guide details the complete, step-by-step process for setting up, launching, and managing a CTF competition using the **Basic Plan (₹2,500 / Event)** on ExoQuest.

---

## 📋 Basic Plan Specifications

| Specification | Limit / Setting |
| :--- | :--- |
| **Price** | ₹2,500 per event |
| **Max Participants** | Up to **300 Players** |
| **Event Validity Duration** | **28 Hours Maximum** from start to finish |
| **Challenge Waves** | Up to **2 Waves** (e.g. Wave 1 at start, Wave 2 midpoint) |
| **Dynamic Container Instances** | Up to **10 Instances** |
| **Competition URL** | Standard Path URL: `https://competitions.exoquest.dev/competitions/<competition-id>` |
| **Anti-Cheat System** | 🔒 Locked (Upgrade to Pro for live telemetry & flag collision detection) |
| **Data Export ( )** | 🔒 Locked (Upgrade to Pro for 1-click JSON/  archive) |
| **Discord Webhooks / SMTP** | 🔒 Locked (Upgrade to Pro) |

---

## 🚀 Step-by-Step: How to Create a Basic Plan Competition

### Step 1: Navigate to the Hosting Wizard & Select Plan
1. Open the browser and go to: `https://competitions.exoquest.dev/competitions/host` (or click **"✨ Host Your CTF"** from the hero section of the competitions page).
2. In **Step 1: Select Plan**, click the **Basic (₹2500)** card.
3. Click **"Continue to Event Setup →"** at the bottom.

---

### Step 2: Configure Event Details & Schedule
1. **Competition Name**: Enter the title of your competition (e.g. `CyberKnights CTF 2026`).
2. **Subdomain Section**:
   - On the Basic plan, the Custom Subdomain is locked.
   - Your competition will be accessible via the platform URL: `https://competitions.exoquest.dev/competitions/<id>`.
3. **Event Description**: Write an event summary, target audience level (Beginner / Intermediate), and rules.
4. **Schedule & 28-Hour Window**:
   - Select the **Start Date & Time**.
   - Select the **End Date & Time**.
   - ⚠️ **Important**: Ensure `(End Time - Start Time) ≤ 28 Hours`. The live duration meter will display your scheduled duration.
5. Click **"Continue to Rules & Mode →"**.

---

### Step 3: Game Mechanics, Protocol Rules & Launch
1. **Format**:
   - **Team-Based CTF**: Choose squad play and specify the max team size (e.g. 4 players per team).
   - **Solo / Individual**: Choose single-player ranking.
2. **Dynamic Point Decay**: Toggle ON if you want challenge point values to decrease dynamically as more players solve them.
3. **Arena Visibility**:
   - **Public Arena**: Displayed on the public `/competitions` listings.
   - **Unlisted**: Accessible only to users who have the direct link.
   - **Private**: Requires an invitation token.
4. **Competition Protocol Rules**: Review or edit the markdown rules (e.g. no attacking platform servers, no sharing flags).
5. Click **"🚀 Deploy CTF & Open Warden Console"**.

---

## 🛡️ Managing Your CTF in the Warden Console (`/competitions/<id>/warden`)

Once deployed, you are automatically redirected to your dedicated **Warden Control Room**:

### 1. Adding Challenges (`Challenges` Tab)
- Click **`+ New Challenge`**.
- Specify **Title**, **Category** (Web, Crypto, Reverse, Forensics, Pwn, OSINT), **Difficulty**, **Points**, and the secret **Flag** (`exoquest{...}`).
- Add hints and description in Markdown.

### 2. Scheduling Challenge Waves (`Waves` Tab)
- You can create up to **2 Challenge Waves** on the Basic plan.
- Click **`Schedule Wave`**, give it a name (e.g. `Wave 2 - Hard Challenges`), and set the release timestamp. Challenges attached to Wave 2 will unlock automatically at the scheduled time.

### 3. Broadcasting Live Announcements (`Announcements` Tab)
- Send live broadcast alerts directly to all active competitors' screens during the competition (e.g. challenge updates or general announcements).

### 4. Scoreboard Freeze (`Settings` Tab)
- In the final 30–60 minutes of the competition, toggle **Freeze Scoreboard** in Settings to hide score updates and keep the final rankings exciting.

---

## 🔒 Upgrading to Pro or Enterprise

If your event requires:
- More than 300 players (up to 3,000+)
- Longer duration (up to 50 or 100 hours)
- Custom subdomains (`yourname.exoquest.dev`)
- Live Anti-Cheat telemetry & flag collision audits
- More than 2 waves (up to 10 or unlimited waves)
- 1-Click   data export

Simply click any locked feature or badge in the Warden console to launch the **Upgrade Plan Modal** and elevate your tier.

