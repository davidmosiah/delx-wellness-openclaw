import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

/** Check whether a profile name targets the default OpenClaw profile (case-insensitive). */
export function isDefaultProfileName(value: string): boolean {
  return value.trim().toLowerCase() === "default";
}

/** Preserve ordinary Unicode/spaces: a profile is one segment, not a path. */
export function assertProfileName(value: string, platform: string = process.platform): void {
  if (
    typeof value !== "string" ||
    value.trim().length === 0 ||
    value === "." ||
    value === ".." ||
    /[/\\\u0000-\u001f\u007f-\u009f\u2028\u2029]/u.test(value)
  ) {
    throw new Error("Invalid OpenClaw profile name: expected one non-empty path segment without controls.");
  }
  if (
    platform === "win32" &&
    (/[<>:"|?*]/u.test(value) ||
      /[. ]$/u.test(value) ||
      /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/iu.test(value))
  ) {
    throw new Error("Invalid OpenClaw profile name for Windows.");
  }
}

export async function assertNotSymlink(candidate: string): Promise<void> {
  try {
    const entry = await fs.lstat(candidate);
    if (entry.isFile() && entry.nlink !== 1) throw new Error("Refusing a hard-linked profile file.");
    if (!entry.isFile() && !entry.isDirectory() && !entry.isSymbolicLink()) throw new Error("Refusing a special profile file.");
    if (entry.isSymbolicLink()) {
      throw new Error("Refusing a symlinked OpenClaw mutation target.");
    }
  } catch (error) {
    if (!notFound(error)) throw error;
  }
}

function notFound(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

/** Resolve existing ancestors without requiring a new profile to exist. */
async function canonicalPath(input: string): Promise<string> {
  let current = path.resolve(input);
  const missing: string[] = [];
  while (true) {
    try {
      return path.join(await fs.realpath(current), ...missing);
    } catch (error) {
      if (!notFound(error)) throw error;
      const parent = path.dirname(current);
      if (parent === current) throw error;
      missing.unshift(path.basename(current));
      current = parent;
    }
  }
}

function contains(parent: string, candidate: string): boolean {
  const relative = path.relative(parent, candidate);
  return (
    relative === "" ||
    (!path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(`..${path.sep}`))
  );
}

/**
 * Default-derived profiles stay at `$HOME/.openclaw-<profileName>`. An explicit
 * openclawHome is trusted caller authority for a custom location (not a sandbox),
 * but may not alias/contain HOME, the default OpenClaw home (`~/.openclaw`), or
 * their ancestors. Existing leaf symlinks are refused. Checks do not prevent
 * concurrent same-UID path races.
 */
export async function assertSafeProfileMutation(
  profileName: string,
  target: string,
  explicitHome = false,
  homeDir: string | undefined = undefined
): Promise<void> {
  assertProfileName(profileName);
  if (isDefaultProfileName(profileName)) {
    throw new Error("Refusing to modify the default OpenClaw profile.");
  }
  const resolvedHomeDir = homeDir !== undefined ? homeDir : (process.env.HOME || homedir());
  if (!resolvedHomeDir) {
    throw new Error("HOME is required to validate OpenClaw profile paths");
  }
  const absolute = path.resolve(target);
  const userHome = path.resolve(resolvedHomeDir);
  const defaultHome = path.join(userHome, ".openclaw");
  const expectedSegment = `.openclaw-${profileName}`;

  if (!explicitHome && path.relative(userHome, absolute) !== expectedSegment) {
    throw new Error("Profile mutation escaped the OpenClaw home directory.");
  }

  await assertNotSymlink(absolute);

  const [canonical, canonicalUser, canonicalDefault] = await Promise.all([
    canonicalPath(absolute),
    canonicalPath(userHome),
    canonicalPath(defaultHome)
  ]);

  if (
    contains(absolute, userHome) ||
    contains(absolute, defaultHome) ||
    contains(canonical, canonicalUser) ||
    contains(canonical, canonicalDefault) ||
    contains(defaultHome, absolute) ||
    contains(canonicalDefault, canonical)
  ) {
    throw new Error("Refusing to modify HOME, the default OpenClaw home, or their ancestors.");
  }

  if (explicitHome) {
    for (const [parent, destination] of [[userHome, absolute], [canonicalUser, canonical]] as const) {
      const first = path.relative(parent, destination).split(path.sep)[0] ?? "";
      if (first.toLowerCase().startsWith(".openclaw-") && first !== expectedSegment) {
        throw new Error("Refusing to change another OpenClaw profile.");
      }
      if (first === expectedSegment) await assertNotSymlink(path.join(parent, first));
    }
  }
  if (!explicitHome && path.relative(canonicalUser, canonical) !== expectedSegment) {
    throw new Error("Profile mutation escaped canonical containment.");
  }
}

/** Install only the files that belong to the package. Never delete the
 * destination tree, which may also contain personal files or other skills. */
export async function installBundledSkills(source: string, target: string): Promise<void> {
  const files: Array<[string, string]> = [];
  async function collect(from: string, to: string): Promise<void> {
    await assertNotSymlink(from);
    await assertNotSymlink(to);
    for (const item of await fs.readdir(from, { withFileTypes: true })) {
      const input = path.join(from, item.name);
      const output = path.join(to, item.name);
      await assertNotSymlink(output);
      if (item.isDirectory()) await collect(input, output);
      else if (item.isFile()) files.push([input, output]);
      else throw new Error("Expected packaged skill files and folders.");
    }
  }
  await collect(source, target);
  for (const [from, to] of files) {
    const info = await fs.lstat(from);
    await saveProfileFile(to, await fs.readFile(from), (info.mode & 0o100) ? 0o700 : 0o600);
  }
}


/** Keep one writer per file. An existing lock is never removed by a contender.
 * A caller that merged a prior snapshot must supply it, including null for a
 * missing file. This keeps a stale merge from undoing a concurrent edit. */
export async function saveProfileFile(
  file: string, data: Buffer | string, mode = 0o600, createOnly = false,
  expected?: Buffer | null
): Promise<void> {
  await assertNotSymlink(file);
  await fs.mkdir(path.dirname(file), {recursive: true, mode: 0o700});
  const lock = file + ".install-lock";
  const guard = await fs.open(lock, "wx", 0o600).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "EEXIST") throw new Error("Profile file is locked. Check for another installer before retrying.");
    throw error;
  });
  try {
    await writeLocked(file, data, mode, createOnly, expected);
  } finally {
    await guard.close();
    await fs.unlink(lock);
  }
}

export async function readProfileSnapshot(file: string): Promise<Buffer | null> {
  await assertNotSymlink(file);
  try { return await fs.readFile(file); }
  catch (error) {
    if (notFound(error)) return null;
    throw error;
  }
}

async function writeLocked(
  file: string, data: Buffer | string, mode: number, createOnly: boolean,
  expected?: Buffer | null
): Promise<void> {
  const bytes = Buffer.from(data);
  const previous = await readProfileSnapshot(file);
  if (expected !== undefined && !(expected === null ? previous === null : previous?.equals(expected))) {
    throw new Error("Profile changed during setup. Retry with the updated configuration.");
  }
  if (previous && createOnly) {
    await fs.chmod(file, mode);
    return;
  }
  const id = randomUUID();
  if (previous?.equals(bytes)) {
    if (expected !== undefined) {
      await fs.writeFile(file + ".bak." + id, previous, {flag: "wx", mode: 0o600});
    }
    await fs.chmod(file, mode);
    return;
  }
  const tmp = file + ".new-" + id;
  const handle = await fs.open(tmp, "wx", mode);
  try {
    try {
      await handle.writeFile(bytes);
    } finally {
      await handle.close();
    }
    if (!previous) {
      await fs.link(tmp, file);
      return;
    }
    await fs.writeFile(file + ".bak." + id, previous, { flag: "wx", mode: 0o600 });
    await assertNotSymlink(file);
    if (!(await fs.readFile(file)).equals(previous)) throw new Error("Profile changed during setup. Retry with the updated configuration.");
    await fs.rename(tmp, file);
  } finally {
    await fs.unlink(tmp).catch(() => undefined);
  }
}

/** Serialize a complete install so metadata and the config describe the same selection. */
export async function withInstallLock<T>(home: string, action: () => Promise<T>): Promise<T> {
  const lock = path.join(home, ".wellness-install-lock");
  const guard = await fs.open(lock, "wx", 0o600).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "EEXIST") throw new Error("Another installation may be in progress. Check the profile lock before retrying.");
    throw error;
  });
  try { return await action(); }
  finally {
    await guard.close();
    await fs.unlink(lock);
  }
}
