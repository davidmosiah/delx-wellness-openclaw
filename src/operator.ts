import { saveProfileFile } from "./profile-path-safety.js";
import fs from "node:fs/promises";
import path from "node:path";
import {
  DEFAULT_PROFILE_NAME,
  resolveOpenClawHome,
  resolveOpenClawWorkspace,
  resolvePackageTemplatePath
} from "./paths.js";
import {
  assertNotSymlink,
  assertProfileName,
  assertSafeProfileMutation,
  isDefaultProfileName
} from "./profile-path-safety.js";

export const DAILY_OPERATOR_PROMPT = `Run the Delx Wellness Daily Operator loop.

Use my local Delx Wellness OpenClaw profile and available MCP tools. Start by checking setup and data availability. Prefer delx-living-body tools when available because they compose multiple connectors. If Living Body is unavailable, fall back to provider status, daily summaries, and Nourish.

Return:
1. One-line daily read.
2. Evidence bullets with provider/source and freshness.
3. One training or recovery action for today.
4. One nutrition or hydration action for today.
5. Missing setup checklist, only for unavailable or stale sources.
6. One next command or question that moves me forward.

Rules:
- Do not ask me to paste OAuth tokens, refresh tokens, cookies, passwords, API keys, or raw secret files into chat.
- Do not log food, water, goals, or saved meals unless I explicitly ask you to save.
- Do not give medical diagnosis or prescription.
- Be conservative for pain, chest symptoms, fainting, severe illness, injury, disordered eating signals, medication conflicts, pregnancy context, or abnormal readings.
- Keep the answer concise and useful for Telegram.`;

export type DailyOperatorOptions = {
  profileName?: string;
  openclawHome?: string;
  packageRoot?: string;
  write?: boolean;
};

export type DailyOperatorResult = {
  profileName: string;
  openclawHome: string;
  operatorPath: string;
  written: boolean;
  prompt: string;
  openclawCommand: string;
};

export async function createDailyOperatorFile(options: DailyOperatorOptions = {}): Promise<DailyOperatorResult> {
  const profileName = options.profileName ?? DEFAULT_PROFILE_NAME;
  assertProfileName(profileName);
  if (isDefaultProfileName(profileName) && options.write) {
    throw new Error("Refusing to write into the default OpenClaw profile. Use --profile delx-wellness.");
  }
  const openclawHome = options.openclawHome ?? resolveOpenClawHome(profileName);
  const workspaceDir = resolveOpenClawWorkspace(openclawHome);
  const operatorPath = path.join(workspaceDir, "DAILY_OPERATOR.md");
  const prompt = formatDailyOperatorPrompt();

  if (options.write) {
    await assertSafeProfileMutation(profileName, openclawHome, options.openclawHome !== undefined);
    for (const candidate of [workspaceDir, operatorPath]) {
      await assertNotSymlink(candidate);
    }
    await fs.mkdir(path.dirname(operatorPath), { recursive: true, mode: 0o700 });
    await saveProfileFile(operatorPath, await fs.readFile(resolvePackageTemplatePath("DAILY_OPERATOR.md", options.packageRoot)));
  }

  return {
    profileName,
    openclawHome,
    operatorPath,
    written: Boolean(options.write),
    prompt,
    openclawCommand: formatDailyOperatorOpenClawCommand(profileName)
  };
}

export function formatDailyOperatorPrompt(): string {
  return DAILY_OPERATOR_PROMPT;
}

export function formatDailyOperatorOpenClawCommand(profileName = DEFAULT_PROFILE_NAME): string {
  return `openclaw --profile ${shellWord(profileName)} agent --local --message "$(npx -y delx-wellness-openclaw operator --prompt-only)"`;
}

function shellWord(value: string): string {
  if (/^[A-Za-z0-9._-]+$/.test(value)) return value;
  return `'${value.replace(/'/g, "'\\''")}'`;
}
