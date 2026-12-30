<h1 align="center">Delx Wellness for OpenClaw</h1>

<div align="center">
  <img src="assets/banner.png" alt="Delx Wellness for OpenClaw — One-command local-first wellness profile pack" width="85%" />
</div>

<h3 align="center">
  Turn <a href="https://github.com/openclaw/openclaw">OpenClaw</a> into your personal wellness agent in <strong>one command</strong>.<br>
  WHOOP · Oura · Garmin · Google Health · Withings · Apple Health · Samsung Health · Polar · Nutrition &mdash; local connector presets.
</h3>

<p align="center">
  <a href="https://www.npmjs.com/package/delx-wellness-openclaw"><img src="https://img.shields.io/npm/v/delx-wellness-openclaw?style=for-the-badge&labelColor=0F172A&color=10B981&logo=npm&logoColor=white" alt="npm version" /></a>
  <a href="https://www.npmjs.com/package/delx-wellness-openclaw"><img src="https://img.shields.io/npm/dm/delx-wellness-openclaw?style=for-the-badge&labelColor=0F172A&color=0EA5A3&logo=npm&logoColor=white" alt="npm downloads" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/LICENSE-MIT-22C55E?style=for-the-badge&labelColor=0F172A" alt="License MIT" /></a>
  <a href="https://wellness.delx.ai/openclaw"><img src="https://img.shields.io/badge/SITE-wellness.delx.ai/openclaw-0EA5A3?style=for-the-badge&labelColor=0F172A" alt="Site" /></a>
</p>

<p align="center">
  <a href="https://github.com/davidmosiah/delx-wellness"><img src="https://img.shields.io/badge/REGISTRY-delx--wellness-7C3AED?style=for-the-badge&labelColor=0F172A&logo=github&logoColor=white" alt="Connector registry" /></a>
  <a href="https://modelcontextprotocol.io"><img src="https://img.shields.io/badge/BUILT_FOR-MCP-7C3AED?style=for-the-badge&labelColor=0F172A" alt="Built for MCP" /></a>
  <a href="https://github.com/openclaw/openclaw"><img src="https://img.shields.io/badge/RUNS_ON-OpenClaw-FF6B35?style=for-the-badge&labelColor=0F172A" alt="Runs on OpenClaw" /></a>
  <a href="https://github.com/davidmosiah/delx-wellness-openclaw/stargazers"><img src="https://img.shields.io/github/stars/davidmosiah/delx-wellness-openclaw?style=for-the-badge&labelColor=0F172A&logo=github&color=FBBF24" alt="GitHub stars" /></a>
</p>

<p align="center">
  <strong>What is this?</strong> A one-command installer and daily wellness operator that offers <strong>13 public wellness presets</strong> + a recovery-aware <code>SOUL.md</code> + onboarding + skills into a dedicated OpenClaw profile. No fork, no hosted vault, no token leaves your machine.
</p>

> **Status & runtime choice:** This package is a **local-first OpenClaw CLI profile pack** (not a standalone MCP server) maintained for local `openclaw --profile delx-wellness agent --local` workflows. The hosted/always-on OpenClaw gateway path is **dormant** — for primary wellness automation, prefer [`delx-wellness-hermes`](https://github.com/davidmosiah/delx-wellness-hermes) (see [`docs/use-hermes-instead.md`](docs/use-hermes-instead.md)).

---

## Existing profiles

**Back up the profile and review the existing MCP entries before reinstalling.** Earlier npm versions can include archived Fitbit and Strava packages by default. For a new profile, pass `--connectors` explicitly and add `--dry-run` to preview the selection. Keep previews private.

This revision stops before writing when it finds an old `npx` launch entry for either archived package. Remove only the obsolete entries you recognize before retrying. Existing authorizations are separate.

- For Fitbit devices, review the [Google Health migration guide](https://wellness.delx.ai/guides/fitbit-mcp-for-ai-agents) and configure `google_health` separately.
- For Strava, follow the [official setup and migration guide](https://wellness.delx.ai/guides/strava-mcp-for-ai-agents).
- Before using Withings API data with an AI model, review the [provider terms](https://static.withings.com/content/api/terms-of-use/index.html) and the [official connector](https://static.withings.com/content/v2/app/mcp/en/index.html).

## ⚡ Quick Start

For a new profile with OpenClaw already installed, start with a single preset.

```bash
npx -y delx-wellness-openclaw setup --connectors nourish
openclaw --profile delx-wellness agent --local --message "Open Delx Wellness onboarding"
```

This example creates the local profile with Nourish, installs wellness skills and prints the next setup steps. Use `--connectors nourish,oura` to add Oura when setting up a new profile.

If this profile does not have a model configured yet:

```bash
openclaw --profile delx-wellness models
npx -y delx-wellness-openclaw doctor --profile delx-wellness --run-openclaw --test-chat
```

Run the first useful workflow:

```bash
openclaw --profile delx-wellness agent --local --message "$(npx -y delx-wellness-openclaw operator --prompt-only)"
```

That launches the **Daily Operator**: setup check, available data, one daily read, one recovery/training action, one nutrition action, and a missing-setup checklist. No OAuth tokens or secrets are collected in chat.

If you are new to OpenClaw, install OpenClaw first:

```bash
npm install -g openclaw
npx -y delx-wellness-openclaw setup --connectors nourish
openclaw --profile delx-wellness agent --local --message "Open Delx Wellness onboarding"
```

---

## 🎯 Why use it

- **Choose your presets.** Configure multiple services in one OpenClaw profile with a comma-separated list.
- **💬 Built for daily use.** Real on OpenClaw terminal, Telegram and other MCP clients &mdash; not a one-off demo.
- **🧭 Daily Operator included.** One prompt turns available MCP data into a compact daily plan with evidence, actions and setup gaps.
- **🥗 Works immediately.** Nourish (local nutrition) is wired without OAuth, so you can chat about food the moment setup finishes.
- **⌚ Eight wearable and health sources in the default profile.** WHOOP, Garmin, Oura, Google Health, Withings, Apple Health, Samsung Health and Polar presets included.
- **🧠 Onboarding-aware.** The agent gets your goals, schedule, equipment, dietary restrictions and conservative-decision rules **before** it gives advice.
- **🔒 Local-first credentials.** Each provider's tokens live inside its own connector's local setup &mdash; nothing routed through a hosted vault.

---

## 🏗️ How it fits together

```mermaid
flowchart LR
    User[👤 You]
    H[OpenClaw CLI<br/>or Telegram bridge]

    subgraph Profile[" delx-wellness profile (~/.openclaw-delx-wellness) "]
      direction TB
      SOUL[SOUL.md<br/>Recovery-aware operating model]
      AGENTS[AGENTS.md]
      ONB[ONBOARDING.md]
      SK[Skills:<br/>onboarding · daily-brief<br/>training · sleep · nutrition]
    end

    subgraph MCP[" Local MCP presets "]
      direction TB
      W[whoop-mcp]
      O[oura-mcp]
      G[garmin-mcp]
      GH[google-health-mcp]
      Wi[withings-mcp]
      AH[apple-health-mcp]
      SH[samsung-health-mcp]
      P[polar-mcp]
      N[nourish 🟢]
    end

    User --> H
    H --> Profile
    Profile --> MCP
    MCP --> Providers[(Provider APIs<br/>or local files)]

    style Profile fill:#0F172A,stroke:#10B981,color:#fff
    style MCP fill:#0F172A,stroke:#0EA5A3,color:#fff
    style H fill:#0F172A,stroke:#7C3AED,color:#fff
```

<p align="center"><em>One profile · nine default presets · zero hosted vault. <strong>Nourish works immediately</strong>; OAuth providers are one <code>auth</code> command away, and export connectors need a local file path.</em></p>

---

## 🔧 What `setup` does

`setup` is the guided path. It:

- creates or updates `~/.openclaw-delx-wellness/openclaw.json`
- creates `~/.openclaw-delx-wellness/workspace`
- installs `SOUL.md`, `AGENTS.md` and `ONBOARDING.md` into the OpenClaw workspace
- installs `DAILY_OPERATOR.md` with the copyable daily operator prompt
- installs Delx Wellness skills for **onboarding · daily brief · daily operator · training · sleep · nutrition · setup**
- writes local MCP presets under OpenClaw's `mcp.servers` config for WHOOP, Garmin, Oura, Google Health, Withings, Apple Health, Samsung Health, Polar and Nourish
- runs OpenClaw profile checks when `openclaw` is available
- checks that OpenClaw can see the `nourish` MCP server preset (it does not require OAuth)
- prints the next commands for model setup, chat verification and connector auth

Preview before writing:

```bash
npx -y delx-wellness-openclaw setup --connectors nourish --dry-run
```

Preview the operator prompt:

```bash
npx -y delx-wellness-openclaw operator
npx -y delx-wellness-openclaw operator --prompt-only
```

Copy `DAILY_OPERATOR.md` into the active workspace without running setup again:

```bash
npx -y delx-wellness-openclaw operator --write
```

Skip the Nourish smoke test:

```bash
npx -y delx-wellness-openclaw setup --connectors nourish --skip-smoke
```

---

## 🛠️ Manual flow

Use the manual commands when you want to inspect each step:

```bash
npx -y delx-wellness-openclaw install --connectors nourish --profile delx-wellness --dry-run
npx -y delx-wellness-openclaw install --connectors nourish --profile delx-wellness --write
npx -y delx-wellness-openclaw onboarding --profile delx-wellness --write
npx -y delx-wellness-openclaw doctor     --profile delx-wellness --run-openclaw
```

---

## ✅ Validate MCP and chat

MCP-only checks verify profile files, skills and connector presets:

```bash
npx -y delx-wellness-openclaw doctor --profile delx-wellness --run-openclaw
openclaw --profile delx-wellness mcp list
openclaw --profile delx-wellness mcp show nourish --json
```

Full chat readiness requires a model/provider configured for the profile:

```bash
openclaw --profile delx-wellness models
npx -y delx-wellness-openclaw doctor --profile delx-wellness --run-openclaw --test-chat
```

> `--test-chat` makes a short OpenClaw model call, so it may use provider quota. MCP-only checks do not require model access.

---

## 📋 Onboarding worksheet

The onboarding worksheet gives the agent the context a real wellness product should ask for &mdash; **before** it recommends training, sleep, recovery or nutrition decisions:

| Category | What gets captured |
|---|---|
| **Locale** | Language · timezone · units |
| **Body** | Optional age · height · weight · gender context |
| **Goals** | Primary goal · secondary goals |
| **Devices** | Connected wearables and apps |
| **Training** | Schedule · sports · upcoming events · equipment · workout duration |
| **Nutrition** | Habits · restrictions · macro goals |
| **Health** | Injuries · pain · medical constraints · conservative decision rules |
| **Style** | Response format for Telegram or terminal use |

The user **never** needs to paste tokens or secrets into chat.

---

## 🔌 Connector presets

The standard setup in this revision enables nine presets. Eight Sleep, Wellness Air, Cycle Coach and CGM are opt-in. The quick start selects Nourish only.

| Provider | Package | Access |
|---|---|:---:|
| **WHOOP** | [`whoop-mcp-unofficial`](https://www.npmjs.com/package/whoop-mcp-unofficial) | Provider credentials |
| **Garmin** | [`garmin-mcp-unofficial`](https://www.npmjs.com/package/garmin-mcp-unofficial) | Garmin account |
| **Oura** | [`oura-mcp-unofficial`](https://www.npmjs.com/package/oura-mcp-unofficial) | Provider credentials |
| **Google Health** | [`google-health-mcp-unofficial`](https://www.npmjs.com/package/google-health-mcp-unofficial) | Provider credentials |
| **Withings** | [`withings-mcp-unofficial`](https://www.npmjs.com/package/withings-mcp-unofficial) | Provider credentials |
| **Apple Health** | [`apple-health-mcp-unofficial`](https://www.npmjs.com/package/apple-health-mcp-unofficial) | ⛔ (uses local export.zip) |
| **Samsung Health** | [`samsung-health-mcp-unofficial`](https://www.npmjs.com/package/samsung-health-mcp-unofficial) | ⛔ (uses local CSV/ZIP export) |
| **Polar** | [`polar-mcp-unofficial`](https://www.npmjs.com/package/polar-mcp-unofficial) | Provider credentials |
| **Nourish** 🟢 | [`wellness-nourish`](https://www.npmjs.com/package/wellness-nourish) | ⛔ (works immediately) |
| **Eight Sleep** (opt-in) | [`eight-sleep-mcp-unofficial`](https://www.npmjs.com/package/eight-sleep-mcp-unofficial) | See provider setup |
| **Wellness Air** (opt-in) | [`wellness-air`](https://www.npmjs.com/package/wellness-air) | Depends on the sensor |
| **Cycle Coach** (opt-in) | [`wellness-cycle-coach`](https://www.npmjs.com/package/wellness-cycle-coach) | Local |
| **CGM** (opt-in) | [`wellness-cgm-mcp`](https://www.npmjs.com/package/wellness-cgm-mcp) | Depends on the provider |

Exercise Catalog is kept disabled by default because private catalog access may depend on non-public data.

---

## 🌐 Hosted Hub mode

Hosted hub mode is explicit and has no default production URL:

```bash
npx -y delx-wellness-openclaw setup \
  --mode hosted \
  --hub-url https://your-private-hub.example/mcp \
  --dry-run
```

---

## 🛡️ Public-safe boundary

This package is **safe to publish** because it contains:

- ✅ profile templates
- ✅ public skills
- ✅ connector package presets
- ✅ config generation
- ✅ setup and doctor checks

It must **not** contain:

- ❌ real user tokens
- ❌ OAuth credentials
- ❌ personal `~/.openclaw` config
- ❌ Telegram gateway secrets
- ❌ private hosted hub API keys
- ❌ private Exercise Catalog data

---

## 🧪 Development

```bash
npm install
npm test
npm pack --dry-run
```

---

## 🔗 See also

- 🏠 **Connector registry** &mdash; [`delx-wellness`](https://github.com/davidmosiah/delx-wellness): the public map of 12 active connectors and Nourish.
- 🪽 **Recommended primary profile pack** &mdash; [`delx-wellness-hermes`](https://github.com/davidmosiah/delx-wellness-hermes): recommended for primary wellness automation (OpenClaw gateway path is dormant).
- 🌐 **Site** &mdash; [wellness.delx.ai/openclaw](https://wellness.delx.ai/openclaw): live demo, FAQ, and copy-paste configs.
- 🤖 **OpenClaw** &mdash; [`openclaw/openclaw`](https://github.com/openclaw/openclaw): the agent runtime this profile pack targets.

---

## 👤 Built by

[David Batista](https://github.com/davidmosiah) &mdash; founder of [Delx](https://delx.ai), building protocol layers for autonomous AI agents.

Follow on X: [@delx369](https://x.com/delx369)

---

## 📜 License

MIT &mdash; see [LICENSE](LICENSE).

<sub>OpenClaw, WHOOP, Oura, Garmin, Google Health, Withings, Apple Health, Samsung Health and Polar are trademarks of their respective owners. This profile pack is not affiliated with, endorsed by, or supported by any of them.</sub>


### Local file safety on the development branch

The installer updates the bundled skill files individually and leaves unrelated skills in place. It saves a private backup of changed files and rejects linked targets. The Apple Health and Samsung Health presets use the published 0.8.1 packages.

The preview shows the generated settings only. Personal fields in an existing configuration stay local. Use `--dry-run` to preview a change without writing files.

Reinstalling with `--connector-mode lite` removes bundled launch entries outside the selection. Other servers and custom environment settings on retained connectors stay in place. The previous configuration is backed up locally. If setup reports a lock, check for another active installation before retrying.
