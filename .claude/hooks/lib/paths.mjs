// Path helpers: project root and Windows-aware normalisation of tool paths.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export function hooksDir(metaUrl) {
  return path.dirname(fileURLToPath(metaUrl));
}

/** Project root: CLAUDE_PROJECT_DIR if set, else two levels above .claude/hooks. */
export function projectRoot(metaUrl) {
  const env = process.env.CLAUDE_PROJECT_DIR;
  if (env && env.trim()) return canon(path.resolve(env));
  const dir = hooksDir(metaUrl);
  const base = path.basename(dir) === "lib" ? path.dirname(dir) : dir;
  return canon(path.resolve(base, "..", ".."));
}

function canon(p) {
  try {
    return fs.realpathSync.native(p);
  } catch {
    return p;
  }
}

function realpathLoose(p) {
  // Resolve 8.3 names / symlinks for the longest existing prefix.
  let cur = p;
  const rest = [];
  for (let i = 0; i < 64; i++) {
    try {
      const real = fs.realpathSync.native(cur);
      return rest.length ? path.join(real, ...rest.reverse()) : real;
    } catch {
      const parent = path.dirname(cur);
      if (parent === cur) return p;
      rest.push(path.basename(cur));
      cur = parent;
    }
  }
  return p;
}

/**
 * Normalise a path from tool input to a project-relative POSIX path.
 * Accepts backslashes, drive letters, Git-Bash style /c/... paths and relative paths.
 * Returns null when the path is empty or outside the project.
 */
export function toRel(input, root, cwd) {
  if (typeof input !== "string") return null;
  let p = input.trim().replace(/^["']|["']$/g, "");
  if (!p || p.includes("\0")) return null;
  p = p.replace(/\\/g, "/");
  // Git Bash / MSYS drive form: /c/Users/... -> C:/Users/...
  const msys = /^\/([a-zA-Z])(\/|$)/.exec(p);
  if (msys && /^[a-zA-Z]:/.test(root.replace(/\\/g, "/"))) {
    p = `${msys[1].toUpperCase()}:/${p.slice(3)}`;
  }
  // Last segment: drop NTFS alternate data stream suffix and trailing dots/spaces.
  {
    const parts = p.split("/");
    let last = parts[parts.length - 1];
    if (!(parts.length === 1 && /^[a-zA-Z]:$/.test(last))) {
      last = last.split(":")[0].replace(/[. ]+$/, "");
      if (last === "" && parts.length > 1 && parts[parts.length - 1] !== "") last = ".";
      parts[parts.length - 1] = last;
      p = parts.join("/");
    }
  }
  const base = cwd && path.isAbsolute(cwd) ? cwd : root;
  const abs = path.isAbsolute(p) || /^[a-zA-Z]:\//.test(p) ? path.resolve(p) : path.resolve(base, p);
  const real = realpathLoose(abs);
  const rootReal = canon(root);
  const win = /^[a-zA-Z]:/.test(rootReal);
  const a = win ? real.toLowerCase() : real;
  const r = win ? rootReal.toLowerCase() : rootReal;
  const rel = path.relative(r, a);
  if (rel === "" || rel.startsWith("..") || path.isAbsolute(rel)) return null;
  // Rebuild with original casing from the resolved path.
  const relOrig = path.relative(rootReal, real);
  return relOrig.split(path.sep).join("/");
}

/** Case-insensitive path equality for project-relative paths. */
export function sameRel(a, b) {
  return typeof a === "string" && typeof b === "string" && a.toLowerCase() === b.toLowerCase();
}

/** True when rel is inside (or equal to) an artifact entry ("dir/" or "file"). */
export function inArtifact(rel, entry) {
  const r = rel.toLowerCase();
  const e = entry.toLowerCase();
  if (e.endsWith("/")) return r.startsWith(e) || r === e.slice(0, -1);
  return r === e;
}

export function isClaudeConfig(rel) {
  const r = rel.toLowerCase();
  return r === ".claude" || r.startsWith(".claude/");
}
