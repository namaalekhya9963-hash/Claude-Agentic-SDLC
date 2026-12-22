// Best-effort analysis of Bash / PowerShell command text. This is text inspection,
// not a sandbox: it cannot see writes made by a script the command merely runs.

const WRITE_TOKENS = new Set([
  "tee", "set-content", "add-content", "out-file", "new-item", "remove-item", "clear-content",
  "rename-item", "move-item", "copy-item", "set-item", "rm", "del", "erase", "rd", "rmdir", "mv",
  "move", "cp", "copy", "ren", "rename", "touch", "truncate", "sc", "ac", "ni", "ri", "mi", "cpi",
  "rni",
]);
const GIT_WRITE_SUBS = new Set([
  "checkout", "restore", "apply", "stash", "clean", "reset", "revert", "merge", "rebase", "pull",
  "cherry-pick", "am", "switch", "rm", "mv",
]);
const NPM_WRITE_SUBS = new Set(["install", "i", "add", "uninstall", "remove", "rm", "update", "up", "pkg", "link"]);
const INTERPRETERS = new Set(["node", "python", "python3", "py", "perl", "ruby", "php", "deno", "bun"]);
// Method-style write calls. \b treats "." and "::" as boundaries, so fs.writeFileSync( , ).unlink( and
// ::WriteAllText( all match. Requiring "(" keeps read-only text such as `grep writeFileSync src/` from matching.
const WRITE_CALLS = /\b(writefile|writefilesync|writetextfile|writetextfilesync|appendfile|appendfilesync|unlink|unlinksync|rmsync|renamesync|copyfilesync|truncatesync|writealltext|writeallbytes|writealllines|appendalltext)\s*\(/i;

function tokens(s) {
  return s.toLowerCase().split(/[^a-z0-9_.\-]+/).filter(Boolean);
}

/** Does the command text contain something that can write, delete, move or restore files? */
export function hasWriteIndicator(cmd) {
  if (typeof cmd !== "string") return false;
  let s = cmd.replace(/\d*>&\d+/g, " ").replace(/\d*>\s*(\/dev\/null|nul\b|\$null)/gi, " ");
  if (s.includes(">")) return true;
  if (/\bsed\b[^|;&\n]*\s-[a-z]*i/i.test(s)) return true;
  if (/\bperl\b[^|;&\n]*\s-[a-z]*i/i.test(s)) return true;
  if (WRITE_CALLS.test(s)) return true;
  // The shell command `unlink <file>` (only in command position, so `grep unlink src/` is not flagged).
  if (/(^|[;&|(]\s*|\bsudo\s+)unlink\s+[^\s(]/i.test(s)) return true;
  const t = tokens(s);
  if (t.some((x) => WRITE_TOKENS.has(x))) return true;
  if (t.includes("git") && t.some((x) => GIT_WRITE_SUBS.has(x))) return true;
  if ((t.includes("npm") || t.includes("yarn") || t.includes("pnpm")) && t.some((x) => NPM_WRITE_SUBS.has(x))) return true;
  if (t.some((x) => INTERPRETERS.has(x)) && /write|open\s*\(|\bfs\.|unlink|rename|truncate|\[io\.file\]/i.test(s)) return true;
  if (/\[io\.file\]::/i.test(s) || /\bio\.file\b/i.test(s)) return true;
  return false;
}

function norm(cmd) {
  return cmd.replace(/\\/g, "/").toLowerCase();
}

/** Does the command text mention this project-relative path (or anything under a "dir/")? */
export function mentionsPath(cmd, rel) {
  if (typeof cmd !== "string" || !rel) return false;
  const c = norm(cmd);
  const r = rel.toLowerCase();
  const esc = r.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const lead = "(^|[^a-z0-9_.\\-])";
  return new RegExp(`${lead}(\\./)?${esc}${r.endsWith("/") ? "" : "($|[^a-z0-9_\\-])"}`).test(c);
}

/** Basename mention, used for the ledger (cd docs && ... > approvals.md). */
export function mentionsBasename(cmd, name) {
  if (typeof cmd !== "string") return false;
  const esc = name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9_.\\-])${esc}($|[^a-z0-9_\\-])`).test(norm(cmd));
}

const GIT_SENSITIVE = new Set([
  "commit", "push", "merge", "rebase", "cherry-pick", "tag", "reset", "revert", "am", "pull",
]);
const GH_PR = new Set(["create", "merge", "ready", "review", "comment", "edit", "close", "reopen"]);

function segments(cmd) {
  return cmd.split(/\r?\n|;|&&|\|\||\||&/);
}

function segTokens(seg) {
  return seg.replace(/["'`]/g, " ").split(/[\s()<>]+/).filter(Boolean);
}

/** Sensitive git / gh invocations. Returns [{tool, what}]. */
export function gitFindings(cmd) {
  const out = [];
  if (typeof cmd !== "string") return out;
  for (const seg of segments(cmd)) {
    const t = segTokens(seg);
    for (let i = 0; i < t.length; i++) {
      const w = t[i].toLowerCase();
      if (/(^|[\\/])git(\.exe)?$/.test(w)) {
        const rest = t.slice(i + 1).map((x) => x.toLowerCase());
        for (let j = 0; j < rest.length; j++) {
          const x = rest[j];
          if (GIT_SENSITIVE.has(x)) out.push({ tool: "git", what: x });
          if (x === "remote" && ["add", "set-url", "remove", "rename", "rm"].includes(rest[j + 1])) {
            out.push({ tool: "git", what: `remote ${rest[j + 1]}` });
          }
        }
      }
      if (/(^|[\\/])gh(\.exe)?$/.test(w)) {
        const rest = t.slice(i + 1).map((x) => x.toLowerCase());
        for (let j = 0; j < rest.length; j++) {
          if (rest[j] === "pr" && GH_PR.has(rest[j + 1])) out.push({ tool: "gh", what: `pr ${rest[j + 1]}` });
          if (rest[j] === "release" && ["create", "delete", "edit", "upload"].includes(rest[j + 1])) {
            out.push({ tool: "gh", what: `release ${rest[j + 1]}` });
          }
          if (rest[j] === "repo" && ["create", "delete", "edit", "fork"].includes(rest[j + 1])) {
            out.push({ tool: "gh", what: `repo ${rest[j + 1]}` });
          }
          if (rest[j] === "api") {
            const args = rest.slice(j + 1);
            const mi = args.findIndex((a) => a === "-x" || a === "--method" || a.startsWith("--method="));
            let method = "";
            if (mi >= 0) method = args[mi].includes("=") ? args[mi].split("=")[1] : args[mi + 1] || "";
            const hasBody = args.some((a) => ["-f", "-F", "--field", "--raw-field", "--input"].includes(a));
            if (["post", "put", "patch", "delete"].includes(method) || hasBody) out.push({ tool: "gh", what: "api write" });
          }
        }
      }
    }
  }
  return out;
}
