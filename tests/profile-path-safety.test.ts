import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  assertNotSymlink,
  assertProfileName,
  assertSafeProfileMutation,
  createDailyOperatorFile,
  createOnboardingFile,
  installDelxWellnessOpenClawProfile,
  isDefaultProfileName,
  resolveOpenClawHome
} from "../src/index.ts";

const packageRoot = process.cwd();

async function fixture() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "openclaw-path-safety-"));
  const user = path.join(root, "user");
  await fs.mkdir(user, { recursive: true });
  return { root, user };
}

test("assertProfileName preserves Unicode, internal spaces, underscore, hyphen and dots", () => {
  for (const name of ["delx-wellness", "work_2", "a.b", "Meu perfil", "João", "健康", "profilé", "default"]) {
    assert.doesNotThrow(() => assertProfileName(name, "linux"));
    assert.doesNotThrow(() => assertProfileName(name, "win32"));
  }
});

test("assertProfileName rejects traversal, non-segments and controls on every platform", () => {
  for (const name of ["", ".", "..", "../..", "/tmp", "a/b", "a\\b", "a\0b", "a\nb", "a\r", "a\r\n", "a\u0085b", "a\u2028", "a\u2029"]) {
    for (const platform of ["linux", "darwin", "win32"]) {
      assert.throws(() => assertProfileName(name, platform));
    }
  }
});

test("assertProfileName rejects Windows reserved names only on win32", () => {
  for (const name of ["CON", "con.txt", "NUL", "LPT1", "COM¹", "a.", "a ", "...", "C:foo", "a?b"]) {
    assert.throws(() => assertProfileName(name, "win32"));
    assert.doesNotThrow(() => assertProfileName(name, "linux"));
  }
});

test("isDefaultProfileName detects default case-insensitively", () => {
  for (const name of ["default", "Default", "DEFAULT", " default "]) {
    assert.equal(isDefaultProfileName(name), true);
  }
  for (const name of ["delx-wellness", "default-2", "my-default"]) {
    assert.equal(isDefaultProfileName(name), false);
  }
});

test("resolveOpenClawHome validates segments, maps case-insensitive default, and falls back to os.homedir()", () => {
  assert.throws(() => resolveOpenClawHome("../escape", "/tmp/home"));
  assert.throws(() => resolveOpenClawHome("a/b", "/tmp/home"));
  assert.equal(resolveOpenClawHome("Default", "/tmp/home"), path.join("/tmp/home", ".openclaw"));
  assert.equal(resolveOpenClawHome("delx-wellness", "/tmp/home"), path.join("/tmp/home", ".openclaw-delx-wellness"));

  const previousHome = process.env.HOME;
  delete process.env.HOME;
  try {
    assert.equal(resolveOpenClawHome("delx-wellness"), path.join(os.homedir(), ".openclaw-delx-wellness"));
  } finally {
    if (previousHome === undefined) delete process.env.HOME;
    else process.env.HOME = previousHome;
  }
});

test("assertSafeProfileMutation enforces default-derived containment and blocks case-insensitive Default", async () => {
  const { user } = await fixture();
  for (const name of ["delx-wellness", "Meu perfil", "João"]) {
    await assertSafeProfileMutation(name, path.join(user, `.openclaw-${name}`), false, user);
  }
  await assert.rejects(assertSafeProfileMutation("..", path.join(user, ".openclaw-.."), false, user));
  await assert.rejects(assertSafeProfileMutation("valid", path.join(user, "outside"), false, user));
  for (const name of ["default", "Default", "DEFAULT"]) {
    await assert.rejects(assertSafeProfileMutation(name, path.join(user, ".openclaw"), false, user));
    await assert.rejects(assertSafeProfileMutation(name, path.join(user, "custom"), true, user));
  }
});

test("assertSafeProfileMutation allows caller-authorized custom layouts while protecting HOME and ~/.openclaw", async () => {
  const { root, user } = await fixture();
  await assertSafeProfileMutation("Meu perfil", path.join(root, "custom layout"), true, user);
  await assertSafeProfileMutation("Meu perfil", path.join(root, "shared-skills"), true, user);

  for (const target of [
    user,
    root,
    path.join(user, ".openclaw"),
    path.join(user, ".openclaw", "workspace"),
    path.parse(root).root
  ]) {
    await assert.rejects(assertSafeProfileMutation("valid", target, true, user));
  }
});

test("assertSafeProfileMutation blocks symlinked profile targets and aliases to ~/.openclaw", async () => {
  const { root, user } = await fixture();
  const outside = path.join(root, "outside");
  await fs.mkdir(outside);
  await fs.symlink(outside, path.join(user, ".openclaw-safe"), "dir");
  await assert.rejects(
    assertSafeProfileMutation("safe", path.join(user, ".openclaw-safe"), false, user),
    /symlinked/
  );

  const alias = path.join(root, "home-alias");
  await fs.symlink(user, alias, "dir");
  await assert.rejects(assertSafeProfileMutation("safe", path.join(alias, ".openclaw"), true, user));
  await assertSafeProfileMutation("clean", path.join(alias, ".openclaw-clean"), false, alias);

  const dangling = path.join(root, "dangling-config.json");
  await fs.symlink(path.join(root, "nonexistent-secret"), dangling);
  await assert.rejects(assertNotSymlink(dangling), /symlinked/);
});

test("install, onboarding, and operator refuse Default, traversal, and symlinked targets without mutating sentinels", async () => {
  const { root } = await fixture();
  const openclawHome = path.join(root, ".openclaw-delx-wellness");

  for (const badProfile of ["default", "Default", "DEFAULT", "../escape"]) {
    await assert.rejects(
      installDelxWellnessOpenClawProfile({ profileName: badProfile, openclawHome, packageRoot, write: true })
    );
    await assert.rejects(
      createOnboardingFile({ profileName: badProfile, openclawHome, packageRoot, write: true })
    );
    await assert.rejects(
      createDailyOperatorFile({ profileName: badProfile, openclawHome, packageRoot, write: true })
    );
  }

  const outsideDir = path.join(root, "outside-target");
  await fs.mkdir(outsideDir, { recursive: true });
  const sentinelFile = path.join(outsideDir, "KEEP.txt");
  await fs.writeFile(sentinelFile, "do-not-delete", "utf8");

  await fs.mkdir(path.join(openclawHome, "skills"), { recursive: true });
  await fs.symlink(outsideDir, path.join(openclawHome, "skills", "delx-wellness"), "dir");
  await assert.rejects(
    installDelxWellnessOpenClawProfile({ openclawHome, packageRoot, write: true }),
    /symlinked/
  );
  assert.equal(await fs.readFile(sentinelFile, "utf8"), "do-not-delete");

  const symlinkedWorkspaceHome = path.join(root, ".openclaw-symlink-ws");
  await fs.mkdir(symlinkedWorkspaceHome, { recursive: true });
  await fs.symlink(outsideDir, path.join(symlinkedWorkspaceHome, "workspace"), "dir");
  await assert.rejects(
    createOnboardingFile({ openclawHome: symlinkedWorkspaceHome, packageRoot, write: true }),
    /symlinked/
  );
  await assert.rejects(
    createDailyOperatorFile({ openclawHome: symlinkedWorkspaceHome, packageRoot, write: true }),
    /symlinked/
  );
  assert.equal(await fs.readFile(sentinelFile, "utf8"), "do-not-delete");
});

import { saveProfileFile, installBundledSkills } from "../src/profile-path-safety.js";

test("bundled skills preserve unrelated files and reject linked destinations", async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "private-skills-"));
  const from = path.join(tmp, "source");
  const target = path.join(tmp, "target");
  await fs.mkdir(from);
  await fs.mkdir(target);
  await fs.writeFile(path.join(from, "SKILL.md"), "packaged");
  await fs.writeFile(path.join(target, "notes.txt"), "personal fixture");
  await installBundledSkills(from, target);
  assert.equal(await fs.readFile(path.join(target, "notes.txt"), "utf8"), "personal fixture");
  await saveProfileFile(path.join(target, "SKILL.md"), "new version");
  const files = await fs.readdir(target);
  const backup = files.find(item => item.startsWith("SKILL.md.bak."));
  assert.ok(backup);
  assert.equal(await fs.readFile(path.join(target, backup), "utf8"), "packaged");
  if (process.platform !== "win32") assert.equal((await fs.stat(path.join(target, backup))).mode & 0o777, 0o600);
  await fs.link(path.join(target, "notes.txt"), path.join(target, "linked.txt"));
  await assert.rejects(saveProfileFile(path.join(target, "linked.txt"), "new"), /hard-linked/);
  assert.equal(await fs.readFile(path.join(target, "notes.txt"), "utf8"), "personal fixture");
});

test("an explicit destination cannot change another named profile", async () => {
  const {user} = await fixture();
  await assert.rejects(assertSafeProfileMutation("safe", path.join(user, ".openclaw-other", "skills"), true, user));
  await assertSafeProfileMutation("safe", path.join(user, ".openclaw-safe", "skills"), true, user);
});

test("a stale merge or a concurrent writer cannot overwrite a newer file", async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "private-profile-"));
  const file = path.join(tmp, "settings");
  await fs.writeFile(file, "initial");
  const initial = await fs.readFile(file);
  await fs.writeFile(file, "changed");
  await assert.rejects(saveProfileFile(file, "stale", 0o600, false, initial), /changed/);
  assert.equal(await fs.readFile(file, "utf8"), "changed");
  const current = await fs.readFile(file);
  const attempts = await Promise.allSettled(["one", "two"].map(value => saveProfileFile(file, value, 0o600, false, current)));
  assert.equal(attempts.filter(x => x.status === "fulfilled").length, 1);
  assert.match(await fs.readFile(file, "utf8"), /^(one|two)$/);
  const backup = (await fs.readdir(tmp)).find(item => item.startsWith("settings.bak."));
  assert.ok(backup);
  assert.equal(await fs.readFile(path.join(tmp, backup), "utf8"), "changed");
});
