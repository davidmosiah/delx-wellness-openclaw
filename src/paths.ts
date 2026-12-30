import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertProfileName, isDefaultProfileName } from "./profile-path-safety.js";

export const DEFAULT_PROFILE_NAME = "delx-wellness";

export function resolveOpenClawHome(
  profileName = DEFAULT_PROFILE_NAME,
  homeDir: string | undefined = undefined
): string {
  assertProfileName(profileName);
  const resolvedHomeDir = homeDir !== undefined ? homeDir : (process.env.HOME || homedir());
  if (!resolvedHomeDir) throw new Error("HOME is required to resolve OpenClaw profile paths");
  if (isDefaultProfileName(profileName)) return path.join(resolvedHomeDir, ".openclaw");
  return path.join(resolvedHomeDir, `.openclaw-${profileName}`);
}

export function resolveOpenClawWorkspace(openclawHome: string): string {
  return path.join(openclawHome, "workspace");
}

export function resolvePackageRoot(): string {
  const srcDir = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(srcDir, "..");
}

export function resolvePackageSkillsDir(packageRoot = resolvePackageRoot()): string {
  return path.join(packageRoot, "skills");
}

export function resolveProfileSkillsDir(openclawHome: string): string {
  return path.join(openclawHome, "skills", "delx-wellness");
}

export type PackageTemplateName = "SOUL.md" | "AGENTS.md" | "ONBOARDING.md" | "DAILY_OPERATOR.md";

export function resolvePackageTemplatePath(name: PackageTemplateName, packageRoot = resolvePackageRoot()): string {
  return path.join(packageRoot, "templates", name);
}

export function shellWord(value: string): string {
  if (/^[A-Za-z0-9._-]+$/.test(value)) return value;
  return `'${value.replace(/'/g, "'\\''")}'`;
}
