# ExoQuest Competitions: Enterprise & University Plan Hosting Guide

This guide details the complete, step-by-step process for setting up, launching, and managing a large-scale or institutional cyber competition using the **Enterprise & University Plan (₹20,000+ / Event)** on ExoQuest.

---

## 📋 Enterprise & University Plan Specifications

| Specification | Limit / Setting |
| :--- | :--- |
| **Price** | ₹20,000+ per event (Custom institutional quotes) |
| **Max Participants** | **Unlimited / Custom Players** (Scale tested to 10,000+) |
| **Event Validity Duration** | **100+ Hours Maximum** from start to finish |
| **Challenge Waves** | **Unlimited Custom Waves** |
| **Container Infrastructure** | **50+ Dedicated Dynamic Instances** (Dedicated Kubernetes cluster) |
| **Custom Subdomain** | ✅ `https://<yourname>.exoquest.dev` or custom domain delegation |
| **Advanced Anti-Cheat** | ✅ **Advanced Anti-Cheat**: Real-time IP geofencing & deep submission telemetry |
| **IP Address Restrictions** | ✅ Custom IP Whitelisting & Geofencing (for on-campus labs / defense leagues) |
| **Data Export ( /Audit)** | ✅ **Full Audit Export**: JSON,   archive, complete timeline logs |
| **Theme & White-Labeling** | ✅ **Full Custom Themes**: Institutional branding, logos, and custom color accents |
| **Discord Webhooks** | ✅ **Enterprise Webhook Dispatcher & Bot Integration** |
| **Mail Service** | ✅ **Dedicated Institutional SMTP & Mailer** |

---

## 🚀 Step-by-Step: How to Create an Enterprise Plan Competition

### Step 1: Navigate to the Hosting Wizard & Select Plan
1. Open the browser and go to: `https://competitions.exoquest.dev/competitions/host` (or click **"✨ Host Your CTF"** on the competitions page).
2. In **Step 1: Select Plan**, select the **Enterprise & University (₹20000+)** card.
3. Click **"Continue to Event Setup →"** at the bottom.

---

### Step 2: Configure Event Details, Subdomain & Schedule
1. **Competition Name**: Enter your institution or tournament title (e.g. `National Cyber Defense League 2026`).
2. **Custom Subdomain Slug**:
   - Enter your dedicated subdomain slug (e.g. `ncdl`).
   - Dedicated portal will be hosted at `https://ncdl.exoquest.dev`.
3. **Event Description**: Detail tournament rules, eligibility criteria, and academic/corporate credits.
4. **Schedule & 100-Hour Window**:
   - Select the **Start Date & Time**.
   - Select the **End Date & Time**.
   - ⚠️ **Important**: Supports events running up to **100+ Hours** (multi-day tournaments and week-long cybersecurity bootcamps).
5. Click **"Continue to Rules & Mode →"**.

---

### Step 3: Game Mechanics, Protocol Rules & Launch
1. **Format**:
   - **Team-Based CTF**: Configurable squad sizes with cross-institution ranking.
   - **Solo / Individual**: Individual grandmaster scoreboards.
2. **Dynamic Point Decay**: Configurable decay curves and minimum point thresholds.
3. **Advanced Anti-Cheat System**: Pre-enabled with continuous anomaly detection.
4. **Arena Visibility**: Select *Public Arena*, *Unlisted*, or *Private* (token/SSO-gated).
5. **Protocol Rules**: Enter comprehensive compliance and tournament rules.
6. Click **"🚀 Deploy CTF & Open Warden Console"**.

---

## 🛡️ Managing Your CTF in the Enterprise Warden Console (`/competitions/<id>/warden`)

The Enterprise Warden Console equips organizers with enterprise-grade tournament operations:

### 1. Unlimited Challenge Waves (`Waves` Tab)
- Schedule an unlimited number of release waves across multi-day events.
- Automate progressive unlocks for beginner, intermediate, and advanced categories.

### 2. Advanced Anti-Cheat & Forensic Telemetry (`Anti-Cheat` Tab)
- **Flag Collision Forensic Matrix**: Instant alerts when identical payloads appear across different teams.
- **IP Geofencing & Subnet Audits**: Flag submissions originating outside authorized campus networks or IP ranges.
- **Entropy & Velocity Telemetry**: Deep inspection of submission patterns to detect automated solvers or unauthorized script usage.

### 3. Dedicated Containerized Challenges
- Spin up isolated Docker containers for memory corruption (Pwn), web exploits, and live Linux environments with dedicated instance limits ($50+$ concurrent instances).

### 4. Enterprise Audit & Data Export
- Download complete  -compliant archives along with complete raw database dumps, submission velocity logs, and certification-ready score tables.

### 5. Custom Branding & White-Label Customization
- Align tournament portals with university colors, custom sponsor banners, and institutional identity.

