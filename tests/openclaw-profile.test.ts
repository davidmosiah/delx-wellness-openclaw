import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  buildDelxWellnessMetadata,
  buildOpenClawProfileConfig,
  createOnboardingFile,
  DEFAULT_WELLNESS_PROFILE,
  createDailyOperatorFile,
  doctorDelxWellnessOpenClawProfile,
  formatDailyOperatorPrompt,
  formatOnboardingQuestions,
  installDelxWellnessOpenClawProfile,
  liteConnectorIds,
  mergeOpenClawConfig,
  parseArgs,
  parseOpenClawConfig,
  renderDryRunConfig,
  resolveSetupDryRun,
  resolveWriteFlag,
  runDelxWellnessE2E,
  setupDelxWellnessOpenClaw,
  validateHubUrl
} from "../src/index.ts";

const packageRoot = process.cwd();
const skillsDir = "/opt/delx-wellness-openclaw/skills";
const workspaceDir = "/opt/delx-wellness-openclaw/workspace";

test("OpenClaw profile config includes Delx Wellness skills, onboarding, and default local connectors", () => {
  const config = buildOpenClawProfileConfig({
    profileName: "delx-wellness",
    skillsDir,
    workspaceDir
  });
  const metadata = buildDelxWellnessMetadata({
    profileName: "delx-wellness",
    skillsDir,
    workspaceDir
  });

  const skills = config.skills as { load?: { extraDirs?: string[] } };
  const servers = (config.mcp as { servers?: Record<string, unknown> }).servers ?? {};
  const delx = (metadata.delx_wellness ?? {}) as { profile_name?: string; generated_by?: string; onboarding?: { required?: boolean } };

  assert.deepEqual(skills.load?.extraDirs, [skillsDir]);
  assert.deepEqual((config.agents as { defaults?: { workspace?: string } }).defaults?.workspace, workspaceDir);
  assert.equal((config.commands as { mcp?: boolean } | undefined)?.mcp, undefined);
  assert.ok(servers.whoop);
  assert.ok(servers.garmin);
  assert.ok(servers.oura);
  assert.equal(servers.strava, undefined);
  assert.equal(servers.fitbit, undefined);
  assert.equal(Object.keys(servers).length, 9);
  assert.ok(servers.google_health);
  assert.ok(servers.withings);
  assert.ok(servers.apple_health);
  assert.ok(servers.samsung_health);
  assert.ok(servers.polar);
  assert.ok(servers.nourish);
  assert.equal(servers.exercise_catalog, undefined);
  assert.equal(delx.profile_name, "delx-wellness");
  assert.equal(delx.generated_by, "delx-wellness-openclaw");
  assert.equal(delx.onboarding?.required, true);
});

test("lite connector mode installs only the fast core connectors", () => {
  const config = buildOpenClawProfileConfig({
    profileName: "delx-wellness",
    skillsDir,
    workspaceDir,
    connectorMode: "lite"
  });
  const metadata = buildDelxWellnessMetadata({
    profileName: "delx-wellness",
    skillsDir,
    workspaceDir,
    connectorMode: "lite"
  });

  const servers = (config.mcp as { servers?: Record<string, unknown> }).servers ?? {};
  const delx = metadata.delx_wellness as {
    connector_mode?: string;
    connectors?: Array<{ id: string; enabled: boolean }>;
  };

  assert.deepEqual(Object.keys(servers), liteConnectorIds());
  assert.equal(delx.connector_mode, "lite");
  assert.equal(delx.connectors?.find((connector) => connector.id === "garmin")?.enabled, true);
  assert.equal(delx.connectors?.find((connector) => connector.id === "nourish")?.enabled, true);
  assert.equal(delx.connectors?.find((connector) => connector.id === "whoop")?.enabled, false);
});

test("explicit connector list overrides connector mode", () => {
  const config = buildOpenClawProfileConfig({
    skillsDir: "/opt/delx/skills",
    workspaceDir: "/opt/delx/workspace",
    connectorMode: "lite",
    connectorIds: ["whoop", "oura", "nourish"]
  });
  const metadata = buildDelxWellnessMetadata({
    skillsDir: "/opt/delx/skills",
    workspaceDir: "/opt/delx/workspace",
    connectorMode: "lite",
    connectorIds: ["whoop", "oura", "nourish"]
  });
  const servers = (config.mcp as { servers?: Record<string, unknown> }).servers ?? {};
  const delx = metadata.delx_wellness as { connector_mode?: string };

  assert.deepEqual(Object.keys(servers), ["whoop", "oura", "nourish"]);
  assert.equal(delx.connector_mode, "custom");
});

test("OpenClaw profile config merges idempotently and preserves unrelated settings", () => {
  const existing = parseOpenClawConfig(JSON.stringify({
    models: { mode: "merge" },
    skills: { load: { extraDirs: ["/existing/skills"] } },
    mcp: { servers: { github: { command: "gh-mcp" } } }
  }));
  const generated = buildOpenClawProfileConfig({
    skillsDir: "/opt/delx/skills",
    workspaceDir: "/opt/delx/workspace",
    connectorIds: ["whoop", "nourish"]
  });

  const merged = mergeOpenClawConfig(existing, generated);
  const mergedAgain = mergeOpenClawConfig(merged, generated);
  const skills = mergedAgain.skills as { load?: { extraDirs?: string[] } };
  const servers = (mergedAgain.mcp as { servers?: Record<string, unknown> }).servers ?? {};

  assert.deepEqual(mergedAgain.models, { mode: "merge" });
  assert.deepEqual(skills.load?.extraDirs, ["/existing/skills", "/opt/delx/skills"]);
  assert.ok(servers.github);
  assert.ok(servers.whoop);
  assert.ok(servers.nourish);
});

test("dry-run output redacts secret-like fields", () => {
  const rendered = renderDryRunConfig({
    mcp: {
      servers: {
        delx_wellness_hub: {
          url: "https://example.test/mcp",
          headers: {
            Authorization: "Bearer secret-token-value"
          }
        }
      }
    },
    api_key: "secret-api-key"
  });

  assert.match(rendered, /redacted/);
  assert.equal(rendered.includes("secret-token-value"), false);
  assert.equal(rendered.includes("secret-api-key"), false);
});

test("hosted mode requires an explicit hub URL", () => {
  assert.throws(
    () => buildOpenClawProfileConfig({
      skillsDir,
      workspaceDir,
      mode: "hosted"
    }),
    /requires --hub-url/i
  );

  const config = buildOpenClawProfileConfig({
    skillsDir,
    workspaceDir,
    mode: "hosted",
    hubUrl: "https://private.example.test/mcp"
  });
  const servers = ((config.mcp as { servers?: Record<string, { url?: string }> }).servers ?? {});
  assert.equal(servers.delx_wellness_hub?.url, "https://private.example.test/mcp");
});

test("installer write creates public-safe OpenClaw profile files", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "delx-wellness-openclaw-"));
  const openclawHome = path.join(tempDir, ".openclaw-delx-wellness");
  const workspace = path.join(openclawHome, "workspace");

  await installDelxWellnessOpenClawProfile({ openclawHome, packageRoot, write: true });

  const config = JSON.parse(await fs.readFile(path.join(openclawHome, "openclaw.json"), "utf8")) as {
    skills?: { load?: { extraDirs?: string[] } };
    mcp?: { servers?: Record<string, unknown> };
  };
  const metadata = await fs.readFile(path.join(workspace, ".openclaw", "delx-wellness.json"), "utf8");
  const soul = await fs.readFile(path.join(workspace, "SOUL.md"), "utf8");
  const agents = await fs.readFile(path.join(workspace, "AGENTS.md"), "utf8");
  const onboarding = await fs.readFile(path.join(workspace, "ONBOARDING.md"), "utf8");
  const dailyOperator = await fs.readFile(path.join(workspace, "DAILY_OPERATOR.md"), "utf8");
  const wellnessProfile = JSON.parse(await fs.readFile(path.join(workspace, "wellness-profile.json"), "utf8")) as typeof DEFAULT_WELLNESS_PROFILE;
  const copiedSkill = await fs.readFile(path.join(openclawHome, "skills", "delx-wellness", "delx-wellness-onboarding", "SKILL.md"), "utf8");
  const copiedOperatorSkill = await fs.readFile(path.join(openclawHome, "skills", "delx-wellness", "delx-wellness-daily-operator", "SKILL.md"), "utf8");

  assert.ok(config.mcp?.servers?.whoop);
  assert.ok(config.skills?.load?.extraDirs?.some((item) => item.includes("skills/delx-wellness")));
  assert.match(metadata, /delx-wellness-openclaw/);
  assert.match(soul, /not a doctor/i);
  assert.match(soul, /freshness/i);
  assert.match(agents, /Never print/i);
  assert.match(onboarding, /Devices and Data Sources/i);
  assert.match(dailyOperator, /Daily Operator Prompt/i);
  assert.equal(wellnessProfile.schema, "delx-wellness-profile/v1");
  assert.deepEqual(wellnessProfile.preferences.language_priority, ["en", "pt-BR"]);
  assert.match(copiedSkill, /Delx Wellness Onboarding/i);
  assert.match(copiedOperatorSkill, /Daily Operator loop/i);

  const doctor = await doctorDelxWellnessOpenClawProfile({ openclawHome, packageRoot });
  assert.equal(doctor.ready, true);
});

test("daily operator helper writes the operator template and prints a safe prompt", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "delx-wellness-operator-"));
  const openclawHome = path.join(tempDir, ".openclaw-delx-wellness");

  const result = await createDailyOperatorFile({ openclawHome, packageRoot, write: true });
  const written = await fs.readFile(result.operatorPath, "utf8");
  const prompt = formatDailyOperatorPrompt();

  assert.equal(result.written, true);
  assert.equal(result.profileName, "delx-wellness");
  assert.match(result.openclawCommand, /delx-wellness-openclaw operator --prompt-only/);
  assert.match(written, /OpenClaw Command/i);
  assert.match(prompt, /Prefer delx-living-body/i);
  assert.match(prompt, /Do not ask me to paste OAuth tokens/i);
  assert.equal(/refresh token|api key|password/i.test(prompt.replace(/Do not ask me to paste OAuth tokens, refresh tokens, cookies, passwords, API keys/i, "")), false);
});

test("doctor test-chat surfaces missing OpenClaw inference provider", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "delx-wellness-openclaw-doctor-"));
  const openclawHome = path.join(tempDir, ".openclaw-delx-wellness");
  const openclawBinary = path.join(tempDir, "fake-openclaw");

  await installDelxWellnessOpenClawProfile({ openclawHome, packageRoot, write: true });
  await fs.writeFile(openclawBinary, `#!/usr/bin/env bash
if [[ "$*" == "--version" ]]; then
  echo "OpenClaw Agent v0.12.0"
  exit 0
fi
if [[ "$*" == "--profile delx-wellness config validate" ]]; then
  echo "Config OK"
  exit 0
fi
if [[ "$*" == "--profile delx-wellness mcp list" ]]; then
  echo "MCP Servers:"
  exit 0
fi
if [[ "$*" == "--profile delx-wellness agent --local --message"* ]]; then
  echo "No inference provider configured" >&2
  exit 1
fi
exit 2
`, "utf8");
  await fs.chmod(openclawBinary, 0o755);

  const doctor = await doctorDelxWellnessOpenClawProfile({
    openclawHome,
    packageRoot,
    runOpenClaw: true,
    openclawBinary,
    testChat: true
  });

  assert.equal(doctor.ready, false);
  assert.equal(doctor.checks.find((check) => check.id === "openclaw_chat_runtime")?.ok, false);
  assert.match(doctor.checks.find((check) => check.id === "openclaw_chat_runtime")?.message ?? "", /No inference provider configured/i);
});

test("setup command writes the wellness profile and runs OpenClaw checks when available", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "delx-wellness-openclaw-setup-"));
  const openclawHome = path.join(tempDir, ".openclaw-delx-wellness");
  const openclawBinary = path.join(tempDir, "fake-openclaw");

  await fs.writeFile(openclawBinary, `#!/usr/bin/env bash
if [[ "$*" == "--version" ]]; then
  echo "OpenClaw Agent v0.12.0"
  exit 0
fi
if [[ "$*" == "--profile delx-wellness config validate" ]]; then
  echo "Config OK"
  exit 0
fi
if [[ "$*" == "--profile delx-wellness mcp list" ]]; then
  echo "MCP Servers:"
  exit 0
fi
exit 2
`, "utf8");
  await fs.chmod(openclawBinary, 0o755);

  const setup = await setupDelxWellnessOpenClaw({
    openclawHome,
    packageRoot,
    openclawBinary,
    skipSmoke: true
  });

  assert.equal(setup.dryRun, false);
  assert.equal(setup.openclawDetected, true);
  assert.equal(setup.doctor?.ready, true);
  assert.match(setup.nextSteps.join("\n"), /openclaw --profile delx-wellness models/);
  assert.equal(await exists(path.join(openclawHome, "openclaw.json")), true);
});

test("onboarding command model covers profile, goals, devices, nutrition, exercise, and safety", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "delx-wellness-onboarding-"));
  const openclawHome = path.join(tempDir, ".openclaw-delx-wellness");

  const result = await createOnboardingFile({ openclawHome, packageRoot, write: true });
  const prompts = formatOnboardingQuestions(result.questions);

  assert.equal(result.written, true);
  assert.equal(await exists(result.onboardingPath), true);
  assert.match(prompts, /WHOOP, Garmin, Oura/i);
  assert.match(prompts, /nutrition/i);
  assert.match(prompts, /injuries/i);
});

test("onboarding supports global English default and pt-BR output", async () => {
  const english = formatOnboardingQuestions(undefined, { language: "en" });
  const portuguese = formatOnboardingQuestions(undefined, { language: "pt-BR" });

  assert.match(english, /What should the agent call you/i);
  assert.match(english, /WHOOP, Garmin, Oura/i);
  assert.match(portuguese, /Como o agente deve te chamar/i);
  assert.match(portuguese, /lesões/i);
});

test("doctor honors lite profiles and reports wellness profile presence", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "delx-wellness-openclaw-lite-"));
  const openclawHome = path.join(tempDir, ".openclaw-delx-wellness");

  await installDelxWellnessOpenClawProfile({
    openclawHome,
    packageRoot,
    connectorMode: "lite",
    write: true
  });

  const doctor = await doctorDelxWellnessOpenClawProfile({ openclawHome, packageRoot });

  assert.equal(doctor.ready, true);
  assert.deepEqual(doctor.configuredConnectors, ["garmin", "nourish"]);
  assert.deepEqual(doctor.missingDefaultConnectors, []);
  assert.equal(doctor.checks.find((check) => check.id === "wellness_profile")?.ok, true);
  assert.match(doctor.checks.find((check) => check.id === "mcp_connectors")?.message ?? "", /lite/i);
});

test("E2E runner uses safe onboarding prompt through OpenClaw", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "delx-wellness-openclaw-e2e-"));
  const openclawHome = path.join(tempDir, ".openclaw-delx-wellness");
  const openclawBinary = path.join(tempDir, "fake-openclaw");

  await installDelxWellnessOpenClawProfile({
    openclawHome,
    packageRoot,
    connectorMode: "lite",
    write: true
  });
  await fs.writeFile(openclawBinary, `#!/usr/bin/env bash
if [[ "$*" == "--version" ]]; then
  echo "OpenClaw Agent v0.12.0"
  exit 0
fi
if [[ "$*" == "--profile delx-wellness config validate" ]]; then
  echo "Config OK"
  exit 0
fi
if [[ "$*" == "--profile delx-wellness mcp list" ]]; then
  echo "MCP Servers:"
  exit 0
fi
if [[ "$*" == "--profile delx-wellness mcp show nourish --json" ]]; then
  echo "Tools discovered: 23"
  exit 0
fi
if [[ "$*" == "--profile delx-wellness agent --local --message"* ]]; then
  echo "E2E wellness answer: onboarding, connector status, training, nutrition, QA notes"
  exit 0
fi
exit 2
`, "utf8");
  await fs.chmod(openclawBinary, 0o755);

  const report = await runDelxWellnessE2E({
    openclawHome,
    packageRoot,
    openclawBinary,
    profileName: "delx-wellness",
    testConnectors: ["nourish"]
  });

  assert.equal(report.ready, true);
  assert.match(report.response, /E2E wellness answer/);
  assert.match(report.prompt, /Do not revoke/i);
  assert.match(report.prompt, /QA notes/i);
});

test("E2E runner keeps useful OpenClaw answers when the process exits non-zero", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "delx-wellness-openclaw-e2e-partial-"));
  const openclawHome = path.join(tempDir, ".openclaw-delx-wellness");
  const openclawBinary = path.join(tempDir, "fake-openclaw");

  await installDelxWellnessOpenClawProfile({
    openclawHome,
    packageRoot,
    connectorMode: "lite",
    write: true
  });
  await fs.writeFile(openclawBinary, `#!/usr/bin/env bash
if [[ "$*" == "--version" ]]; then
  echo "OpenClaw Agent v0.12.0"
  exit 0
fi
if [[ "$*" == "--profile delx-wellness config validate" ]]; then
  echo "Config OK"
  exit 0
fi
if [[ "$*" == "--profile delx-wellness mcp list" ]]; then
  echo "MCP Servers:"
  exit 0
fi
if [[ "$*" == "--profile delx-wellness mcp show nourish --json" ]]; then
  echo "Tools discovered: 23"
  exit 0
fi
if [[ "$*" == "--profile delx-wellness agent --local --message"* ]]; then
  echo "Connector status checked. Next safest setup step: fill wellness-profile.json."
  exit 1
fi
exit 2
`, "utf8");
  await fs.chmod(openclawBinary, 0o755);

  const report = await runDelxWellnessE2E({
    openclawHome,
    packageRoot,
    openclawBinary,
    profileName: "delx-wellness",
    testConnectors: ["nourish"]
  });

  assert.equal(report.ready, true);
  assert.match(report.response, /Next safest setup step/i);
  assert.match(report.error ?? "", /Next safest setup step/i);
});

test("profile config never enables commands.mcp and merge preserves existing user commands", () => {
  const generated = buildOpenClawProfileConfig({ skillsDir, workspaceDir });
  assert.equal(generated.commands, undefined);

  const mergedEmpty = mergeOpenClawConfig({}, generated);
  assert.equal(mergedEmpty.commands, undefined);

  const mergedWithExisting = mergeOpenClawConfig({ commands: { text: true } }, generated);
  assert.deepEqual(mergedWithExisting.commands, { text: true });
});

test("hosted mode enforces https:// --hub-url and rejects credentials or marketing site", () => {
  assert.throws(
    () => buildOpenClawProfileConfig({ skillsDir, workspaceDir, mode: "hosted", hubUrl: "http://insecure.example/mcp" }),
    /https:\/\//i
  );
  assert.throws(
    () => buildOpenClawProfileConfig({ skillsDir, workspaceDir, mode: "hosted", hubUrl: "not-a-url" }),
    /valid https:\/\//i
  );
  assert.throws(
    () => buildOpenClawProfileConfig({ skillsDir, workspaceDir, mode: "hosted", hubUrl: "https://user:pass@private.example/mcp" }),
    /credentials/i
  );
  assert.throws(
    () => buildOpenClawProfileConfig({ skillsDir, workspaceDir, mode: "hosted", hubUrl: "https://wellness.delx.ai/mcp" }),
    /wellness\.delx\.ai/i
  );
  assert.equal(validateHubUrl("https://private.example.test/mcp"), "https://private.example.test/mcp");
});

test("installer dry-run includes DAILY_OPERATOR.md and write secures openclaw.json and backups with 0600", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "delx-wellness-openclaw-perms-"));
  const openclawHome = path.join(tempDir, ".openclaw-delx-wellness");

  const dryRun = await installDelxWellnessOpenClawProfile({ openclawHome, packageRoot, write: false });
  assert.equal(
    dryRun.changedFiles.includes(path.join(openclawHome, "workspace", "DAILY_OPERATOR.md")),
    true
  );

  await installDelxWellnessOpenClawProfile({ openclawHome, packageRoot, write: true });
  await installDelxWellnessOpenClawProfile({ openclawHome, packageRoot, write: true });

  if (process.platform !== "win32") {
    const configStat = await fs.stat(path.join(openclawHome, "openclaw.json"));
    assert.equal(configStat.mode & 0o777, 0o600);

    const entries = await fs.readdir(openclawHome);
    const backups = entries.filter((name) => name.startsWith("openclaw.json.bak."));
    assert.ok(backups.length >= 1, "Expected backup of existing openclaw.json");
    for (const backup of backups) {
      const backupStat = await fs.stat(path.join(openclawHome, backup));
      assert.equal(backupStat.mode & 0o777, 0o600);
    }
  }
});

test("metadata onboarding.next_step interpolates custom profileName", () => {
  const metadata = buildDelxWellnessMetadata({
    profileName: "athlete",
    skillsDir,
    workspaceDir
  });
  const delx = metadata.delx_wellness as { onboarding?: { next_step?: string } };
  assert.match(delx.onboarding?.next_step ?? "", /--profile athlete/);
});

test("CLI arg parsing enforces --dry-run precedence over --write and handles explicit booleans", () => {
  assert.equal(resolveWriteFlag(parseArgs(["install"]).options), false);
  assert.equal(resolveWriteFlag(parseArgs(["install", "--write"]).options), true);
  assert.equal(resolveWriteFlag(parseArgs(["install", "--write", "--dry-run"]).options), false);
  assert.equal(resolveWriteFlag(parseArgs(["install", "--dry-run", "--write"]).options), false);
  assert.equal(resolveWriteFlag(parseArgs(["install", "--write", "--dry-run=false"]).options), true);
  assert.equal(resolveWriteFlag(parseArgs(["install", "--write=false"]).options), false);

  assert.equal(resolveSetupDryRun(parseArgs(["setup"]).options), false);
  assert.equal(resolveSetupDryRun(parseArgs(["setup", "--dry-run"]).options), true);
  assert.equal(resolveSetupDryRun(parseArgs(["setup", "--dry-run", "true"]).options), true);
  assert.equal(resolveSetupDryRun(parseArgs(["setup", "--dry-run", "false"]).options), false);
  assert.equal(resolveSetupDryRun(parseArgs(["setup", "--dry-run=false"]).options), false);
  assert.equal(resolveSetupDryRun(parseArgs(["setup", "--write", "--dry-run"]).options), true);
  assert.equal(resolveSetupDryRun(parseArgs(["setup", "--no-write"]).options), true);
});

async function exists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

test("a preview never includes unrelated user data or a local parser excerpt", async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), "wellness-preview-"));
  const config = path.join(folder, "openclaw.json");
  const local = JSON.stringify({ note: "private-fixture-text" });
  await fs.writeFile(config, local);
  const options = { openclawHome: folder, packageRoot };
  const preview = await installDelxWellnessOpenClawProfile(options);
  assert.doesNotMatch(preview.renderedConfig, /private-fixture-text/);
  assert.equal(await fs.readFile(config, "utf8"), local);
  const result = await installDelxWellnessOpenClawProfile({ ...options, write: true });
  assert.doesNotMatch(result.renderedConfig, /private-fixture-text/);
  assert.equal(parseOpenClawConfig(await fs.readFile(config, "utf8")).note, "private-fixture-text");
  await fs.writeFile(config, '{ "private-fixture-text": [');
  await assert.rejects(installDelxWellnessOpenClawProfile({ ...options, write: true }), (error: Error) => {
    assert.match(error.message, /Invalid OpenClaw configuration/);
    assert.doesNotMatch(error.message, /private-fixture-text/);
    return true;
  });
});

test("explicit preview never writes and missing profile values fail closed", () => {
  assert.equal(resolveWriteFlag(parseArgs(["install", "--write", "--dry-run"]).options), false);
  assert.equal(resolveWriteFlag(parseArgs(["install", "--write", "false"]).options), false);
  assert.equal(resolveSetupDryRun(parseArgs(["setup", "--no-write", "--dry-run=false"]).options), true);
  assert.throws(() => parseArgs(["setup", "--profile", "--write"]), /non-empty/);
});

test("switching a named profile to lite preserves local fields and protects existing health data", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "wellness-legacy-"));
  const folder = path.join(dir, ".openclaw-delx-wellness");
  await fs.mkdir(folder, {mode: 0o755});
  const options = { openclawHome: folder, packageRoot, write: true };
  const {configPath} = await installDelxWellnessOpenClawProfile(options);
  const config = parseOpenClawConfig(await fs.readFile(configPath, "utf8"));
  const servers = (config.mcp as { servers: unknown }).servers as Record<string, Record<string, unknown>>;
  assert.ok(servers.garmin);
  assert.ok(Object.keys(servers).length > 2);
  servers.garmin.env = { MY_SETTING: "custom" };
  servers.personal = { command: "personal-tool" };
  await fs.writeFile(configPath, JSON.stringify(config));
  const data = path.join(folder, "workspace", "wellness-profile.json");
  await fs.writeFile(data, "private fixture");
  await fs.chmod(data, 0o644);
  await fs.chmod(folder, 0o755);
  await installDelxWellnessOpenClawProfile({ ...options, connectorMode: "lite" });
  const updated = parseOpenClawConfig(await fs.readFile(configPath, "utf8"));
  const active = (updated.mcp as { servers: unknown }).servers as Record<string, Record<string, unknown>>;
  assert.deepEqual(Object.keys(active).sort(), ["garmin", "nourish", "personal"]);
  assert.deepEqual(active.garmin?.env, { MY_SETTING: "custom" });
  assert.equal(await fs.readFile(data, "utf8"), "private fixture");
  if (process.platform !== "win32") {
    assert.equal((await fs.stat(folder)).mode & 0o777, 0o700);
    assert.equal((await fs.stat(data)).mode & 0o777, 0o600);
  }
});

test("confirmation commands preserve multi-word profiles and selections", async () => {
  const result = await setupDelxWellnessOpenClaw({ profileName: "Meu perfil", connectorMode: "lite", dryRun: true });
  assert.match(result.nextSteps.join(" "), /--profile 'Meu perfil' --connector-mode lite/);
  const custom = await setupDelxWellnessOpenClaw({ profileName: "Meu perfil", connectorIds: ["whoop"], dryRun: true });
  assert.match(custom.nextSteps.join(" "), /--connectors whoop/);
});

test("archived packages require manual migration before any profile write", async (t) => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "profile-archive-"));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const configPath = path.join(home, "openclaw.json");
  const options = { openclawHome: home, packageRoot, write: true };
  for (const spec of ["fitbit-mcp-unofficial", "strava-mcp-unofficial@0.7.0"]) {
    const executable = spec.startsWith("fitbit") ? "npx" : "npx.cmd";
    const servers = { oldDevice: { command: executable, args: ["-y", spec], env: { NOTE: "example-only" } } };
    const original = JSON.stringify({ mcp: { servers } });
    await fs.writeFile(configPath, original, { mode: 0o600 });
    await assert.rejects(installDelxWellnessOpenClawProfile(options), (error: Error) => {
      assert.match(error.message, /Archived Fitbit or Strava/);
      assert.doesNotMatch(error.message, /example-only/);
      return true;
    });
    assert.equal(await fs.readFile(configPath, "utf8"), original);
    assert.deepEqual(await fs.readdir(home), [path.basename(configPath)]);
  }
});

test("a custom server with a historical name remains user-managed", () => {
  const servers = {
    fitbit: { command: "personal-export", args: ["--local"] },
    strava: { command: "npx", args: ["-y", "my-wrapper", "strava-mcp-unofficial"] }
  };
  const generated = buildOpenClawProfileConfig({ skillsDir: "/example/skills", workspaceDir: "/example/workspace", connectorIds: ["nourish"] });
  const merged = mergeOpenClawConfig({ mcp: { servers } }, generated);
  assert.deepEqual((merged.mcp as { servers: Record<string, unknown> }).servers.fitbit, servers.fitbit);
  assert.deepEqual((merged.mcp as { servers: Record<string, unknown> }).servers.strava, servers.strava);
});

test("an empty API selection cannot remove a saved server or its settings", async (t) => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "selection-empty-"));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const configPath = path.join(home, "openclaw.json");
  const servers = {
    nourish: { command: "npx", args: ["-y", "wellness-nourish@0.9.0"], env: { PREF: "keep" } }
  };
  const current = { mcp: { servers } };
  const original = JSON.stringify(current);
  await fs.writeFile(configPath, original, { mode: 0o600 });

  for (const connectorIds of [[], ["exercise_catalog"]] as Array<[] | ["exercise_catalog"]>) {
    const request = { openclawHome: home, packageRoot, connectorIds, write: true };
    await assert.rejects(installDelxWellnessOpenClawProfile(request), /at least one active connector/);
    assert.equal(await fs.readFile(configPath, "utf8"), original);
    assert.deepEqual(await fs.readdir(home), [path.basename(configPath)]);
  }
  assert.throws(() => mergeOpenClawConfig(current, { mcp: { servers: {} } }), /at least one active connector/);
  assert.equal(JSON.stringify(current), original);
});
