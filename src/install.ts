import { saveProfileFile, installBundledSkills } from "./profile-path-safety.js";
import fs from "node:fs/promises";
import path from "node:path";
import {
  BuildOpenClawProfileConfigOptions,
  buildDelxWellnessMetadata,
  buildOpenClawProfileConfig,
  mergeOpenClawConfig,
  parseOpenClawConfig,
  renderDryRunConfig,
  stringifyOpenClawConfig
} from "./config-generator.js";
import {
  DEFAULT_PROFILE_NAME,
  resolveOpenClawHome,
  resolveOpenClawWorkspace,
  resolvePackageSkillsDir,
  resolveProfileSkillsDir,
  resolvePackageTemplatePath
} from "./paths.js";
import { stringifyWellnessProfile } from "./wellness-profile.js";
import {
  assertNotSymlink,
  assertProfileName,
  assertSafeProfileMutation,
  isDefaultProfileName
} from "./profile-path-safety.js";

export type InstallOptions = Omit<BuildOpenClawProfileConfigOptions, "skillsDir" | "workspaceDir"> & {
  profileName?: string;
  openclawHome?: string;
  skillsDir?: string;
  packageRoot?: string;
  write?: boolean;
};

export type InstallResult = {
  profileName: string;
  openclawHome: string;
  configPath: string;
  dryRun: boolean;
  changedFiles: string[];
  renderedConfig: string;
};

export async function installDelxWellnessOpenClawProfile(options: InstallOptions = {}): Promise<InstallResult> {
  const profileName = options.profileName ?? DEFAULT_PROFILE_NAME;
  assertProfileName(profileName);
  if (isDefaultProfileName(profileName) && options.write) {
    throw new Error("Refusing to write into the default OpenClaw profile. Use --profile delx-wellness.");
  }

  const openclawHome = options.openclawHome ?? resolveOpenClawHome(profileName);
  if (options.write) {
    await assertSafeProfileMutation(profileName, openclawHome, options.openclawHome !== undefined);
  }
  const workspaceDir = resolveOpenClawWorkspace(openclawHome);
  const configPath = path.join(openclawHome, "openclaw.json");
  const metadataPath = path.join(workspaceDir, ".openclaw", "delx-wellness.json");
  const wellnessProfilePath = path.join(workspaceDir, "wellness-profile.json");
  const packageSkillsDir = resolvePackageSkillsDir(options.packageRoot);
  const skillsDir = options.skillsDir ?? resolveProfileSkillsDir(openclawHome);
  const templateNames = ["SOUL.md", "AGENTS.md", "ONBOARDING.md", "DAILY_OPERATOR.md"] as const;
  if (options.write) {
    await assertSafeProfileMutation(profileName, skillsDir, true);
    for (const candidate of [
      configPath,
      workspaceDir,
      path.join(workspaceDir, ".openclaw"),
      metadataPath,
      wellnessProfilePath,
      path.join(openclawHome, "skills"),
      skillsDir,
      ...templateNames.map((name) => path.join(workspaceDir, name))
    ]) {
      await assertNotSymlink(candidate);
    }
  }
  const generated = buildOpenClawProfileConfig({
    ...options,
    profileName,
    skillsDir,
    workspaceDir
  });
  const metadata = buildDelxWellnessMetadata({
    ...options,
    profileName,
    skillsDir,
    workspaceDir
  });

  // A preview must not include arbitrary local profile data or credentials.
  const existing = options.write ? await readExistingConfig(configPath) : {};
  const merged = mergeOpenClawConfig(existing, generated);
  const renderedConfig = options.write ? stringifyOpenClawConfig(merged) : renderDryRunConfig(generated);

  if (!options.write) {
    return {
      profileName,
      openclawHome,
      configPath,
      dryRun: true,
      changedFiles: [
        configPath,
        path.join(workspaceDir, "SOUL.md"),
        path.join(workspaceDir, "AGENTS.md"),
        path.join(workspaceDir, "ONBOARDING.md"),
        path.join(workspaceDir, "DAILY_OPERATOR.md"),
        wellnessProfilePath,
        metadataPath,
        skillsDir
      ],
      renderedConfig
    };
  }

  await fs.mkdir(openclawHome, { recursive: true, mode: 0o700 });
  await saveProfileFile(configPath, renderedConfig);

  const changedFiles = [configPath];
  await fs.mkdir(path.dirname(metadataPath), { recursive: true, mode: 0o700 });
  await saveProfileFile(metadataPath, stringifyOpenClawConfig(metadata));
  changedFiles.push(metadataPath);

  if (!(await exists(wellnessProfilePath))) {
    await fs.mkdir(path.dirname(wellnessProfilePath), { recursive: true, mode: 0o700 });
    await saveProfileFile(wellnessProfilePath, stringifyWellnessProfile(), 0o600, true);
    changedFiles.push(wellnessProfilePath);
  }

  await assertSafeProfileMutation(profileName, openclawHome, options.openclawHome !== undefined);
  await assertSafeProfileMutation(profileName, skillsDir, true);
  await assertNotSymlink(path.join(openclawHome, "skills"));
  await assertNotSymlink(skillsDir);
  await installBundledSkills(packageSkillsDir, skillsDir);
  changedFiles.push(skillsDir);

  for (const templateName of templateNames) {
    const destination = path.join(workspaceDir, templateName);
    await fs.mkdir(path.dirname(destination), { recursive: true, mode: 0o700 });
    await assertNotSymlink(destination);
    await saveProfileFile(destination, await fs.readFile(resolvePackageTemplatePath(templateName, options.packageRoot)));
    changedFiles.push(destination);
  }

  return {
    profileName,
    openclawHome,
    configPath,
    dryRun: false,
    changedFiles,
    renderedConfig: renderDryRunConfig(generated)
  };
}

async function readExistingConfig(configPath: string): Promise<Record<string, unknown>> {
  try {
    return parseOpenClawConfig(await fs.readFile(configPath, "utf8"));
  } catch (error) {
    if (isNotFound(error)) return {};
    throw error;
  }
}

async function exists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch (error) {
    if (isNotFound(error)) return false;
    throw error;
  }
}

function isNotFound(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}
