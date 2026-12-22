#!/usr/bin/env node
// H3 post-edit-tests. FEEDBACK ONLY: after a change to src/, scripts/, tests/ or package.json it runs
// `npm test` and reports the result to Claude as "AUTO post-change test feedback". It cannot prevent or
// undo an edit and is NOT stage 7 verification evidence: the verification-agent must run the tests itself.
// Never blocks (always exits 0).
//
// Modes: session | pre | post | failure   (hook events)   guardian   (internal: wraps the test process)
//
// Process safety (Windows): termination only ever goes through a retained process handle whose creation
// time was verified (OpenProcess + GetProcessTimes + TerminateProcess + WaitForSingleObject, parent PID from
// NtQueryInformationProcess). taskkill / Stop-Process / child.kill-by-PID are never used on descendants.
// A process that cannot be identified is never terminated. If cleanup cannot be verified the run lock is
// kept (ORPHAN-RISK) and later runs are skipped and reported.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { projectRoot, toRel, inArtifact } from "./lib/paths.mjs";
import {
  readStdin, loadConfig, startWatchdog, warn, stateDir, tempDir, atomicWriteFile, tryAcquireFile, pidAlive,
  readJsonIfExists, sha256, sleepSync, claimOnce, claimDone, sweepClaims, FILE_TOOLS, SHELL_TOOLS, toolFilePath,
} from "./lib/io.mjs";

const SELF = fileURLToPath(import.meta.url);
const WIN = process.platform === "win32";
const mode = process.argv[2];

// ====================================================================== Windows helper (PowerShell)
const PS_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
$in = Get-Content -Raw -LiteralPath $env:SDLC_H3_IN | ConvertFrom-Json
$faults = $in.faults
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class PH {
  [StructLayout(LayoutKind.Sequential)] public struct PBI { public IntPtr R1; public IntPtr Peb; public IntPtr R2a; public IntPtr R2b; public IntPtr Pid; public IntPtr PPid; }
  [DllImport("ntdll.dll")] public static extern int NtQueryInformationProcess(IntPtr h, int c, ref PBI p, int l, out int r);
  [DllImport("kernel32.dll", SetLastError=true)] public static extern IntPtr OpenProcess(uint a, bool i, uint pid);
  [DllImport("kernel32.dll", SetLastError=true)] public static extern bool GetProcessTimes(IntPtr h, out long c, out long e, out long k, out long u);
  [DllImport("kernel32.dll", SetLastError=true)] public static extern bool TerminateProcess(IntPtr h, uint c);
  [DllImport("kernel32.dll")] public static extern uint WaitForSingleObject(IntPtr h, uint ms);
  [DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr h);
}
'@
function Open([int]$p) {
  $h = [PH]::OpenProcess(0x101001, $false, [uint32]$p)
  if ($h -eq [IntPtr]::Zero) { return @{ h = $null; err = [Runtime.InteropServices.Marshal]::GetLastWin32Error() } }
  return @{ h = $h; err = 0 }
}
function Info($h) {
  $c = 0L; $e = 0L; $k = 0L; $u = 0L
  if (-not [PH]::GetProcessTimes($h, [ref]$c, [ref]$e, [ref]$k, [ref]$u)) { return $null }
  $pbi = New-Object 'PH+PBI'; $r = 0
  $st = [PH]::NtQueryInformationProcess($h, 0, [ref]$pbi, [Runtime.InteropServices.Marshal]::SizeOf([type]'PH+PBI'), [ref]$r)
  if ($st -ne 0) { return $null }
  return @{ ticks = [string]$c; ppid = $pbi.PPid.ToInt64(); pid = $pbi.Pid.ToInt64() }
}
function Close($h) { if ($h -ne $null) { [void][PH]::CloseHandle($h) } }
$sw = [Diagnostics.Stopwatch]::StartNew()
$exclude = @(); if ($in.exclude) { $exclude = @($in.exclude | ForEach-Object { [int]$_ }) }

if ($in.mode -eq 'snapshot') {
  $cim = @(Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId)
  $kids = @{}
  foreach ($p in $cim) { $pp = [int]$p.ParentProcessId; if (-not $kids.ContainsKey($pp)) { $kids[$pp] = New-Object System.Collections.ArrayList }; [void]$kids[$pp].Add([int]$p.ProcessId) }
  $root = [int]$in.rootPid
  $queue = New-Object System.Collections.Queue; $queue.Enqueue($root)
  $seen = @{}; $ticksOf = @{}; $out = New-Object System.Collections.ArrayList
  while ($queue.Count -gt 0) {
    $cur = [int]$queue.Dequeue()
    if ($seen.ContainsKey($cur)) { continue }
    $seen[$cur] = $true
    $o = Open $cur
    if ($o.h -ne $null) {
      $inf = Info $o.h
      Close $o.h
      if ($inf -ne $null -and [int]$inf.pid -eq $cur) {
        $ok = ($cur -eq $root)
        if (-not $ok -and $ticksOf.ContainsKey([int]$inf.ppid) -and [long]$inf.ticks -gt [long]$ticksOf[[int]$inf.ppid]) { $ok = $true }
        if ($ok) {
          $ticksOf[$cur] = $inf.ticks
          [void]$out.Add([pscustomobject]@{ pid = $cur; ppid = [int]$inf.ppid; createdAt = $inf.ticks })
        }
      }
    }
    if ($kids.ContainsKey($cur)) { foreach ($k in $kids[$cur]) { $queue.Enqueue($k) } }
  }
  Write-Output ('SDLCJSON:' + ([pscustomobject]@{ complete = $true; entries = @($out) } | ConvertTo-Json -Compress -Depth 5))
  exit 0
}

# reap / identify
$kill = ($in.mode -eq 'reap')
$deadline = [int]$in.deadlineMs
$ents = @{}; $order = New-Object System.Collections.ArrayList
function Add-Ent($pid2, $created, $ppid, $src) {
  $ents[$pid2] = @{ pid = $pid2; createdAt = [string]$created; ppid = $ppid; src = $src; cls = ''; h = $null; ticks = ''; term = $false; detail = '' }
  [void]$order.Add($pid2)
}
foreach ($e in @($in.entries)) { if (-not $ents.ContainsKey([int]$e.pid)) { Add-Ent ([int]$e.pid) $e.createdAt $e.ppid 'recorded' } }
foreach ($pid2 in @($order)) {
  $x = $ents[$pid2]
  if ($exclude -contains $pid2) { $x.cls = 'SELF'; continue }
  $o = Open $pid2
  if ($o.h -eq $null) { if ($o.err -eq 87) { $x.cls = 'DEAD' } else { $x.cls = 'UNIDENTIFIED'; $x.detail = "open error $($o.err)" }; continue }
  $inf = Info $o.h
  # A signalled handle means the process we opened has exited: nothing to terminate, whatever its identity.
  if ([PH]::WaitForSingleObject($o.h, 0) -eq 0) { Close $o.h; $x.cls = 'DEAD'; continue }
  if ($inf -eq $null -or [int]$inf.pid -ne $pid2) { Close $o.h; $x.cls = 'UNIDENTIFIED'; $x.detail = 'cannot read identity'; continue }
  if ([string]::IsNullOrEmpty($x.createdAt)) { Close $o.h; $x.cls = 'UNIDENTIFIED'; $x.detail = 'no recorded creation time'; continue }
  if ([string]$inf.ticks -ne [string]$x.createdAt) { Close $o.h; $x.cls = 'REUSED'; continue }
  $x.cls = 'HELD'; $x.h = $o.h; $x.ticks = $inf.ticks
}
if ($faults.pauseGate) { while (-not (Test-Path -LiteralPath $faults.pauseGate) -and $sw.ElapsedMilliseconds -lt $deadline) { Start-Sleep -Milliseconds 50 } }

function Expand-Tree() {
  $added = 0
  $held = @($order | Where-Object { $ents[$_].h -ne $null })
  $rootDead = ($in.rootPid -ne $null -and $in.rootExitAt -ne $null -and -not ($held -contains [int]$in.rootPid))
  foreach ($p in @(Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId)) {
    $pid2 = [int]$p.ProcessId; $parent = [int]$p.ParentProcessId
    if ($ents.ContainsKey($pid2) -or ($exclude -contains $pid2)) { continue }
    $viaRoot = ($rootDead -and $parent -eq [int]$in.rootPid)
    if (-not ($held -contains $parent) -and -not $viaRoot) { continue }
    $o = Open $pid2
    if ($o.h -eq $null) { continue }
    $inf = $null; if (-not $faults.ppidFail) { $inf = Info $o.h }
    if ($inf -eq $null -or [int]$inf.pid -ne $pid2) { Close $o.h; Add-Ent $pid2 '' $parent 'adopted'; $ents[$pid2].cls = 'UNIDENTIFIED'; $ents[$pid2].detail = 'cannot read parent/identity'; $added++; continue }
    $ok = $false; $hp = [int]$inf.ppid
    if ($held -contains $hp) { if ([long]$inf.ticks -gt [long]$ents[$hp].ticks) { $ok = $true } }
    elseif ($viaRoot -and $hp -eq [int]$in.rootPid) {
      $ms = [long]([long]$inf.ticks / 10000) - 11644473600000
      if ($ms -ge ([long]$in.spawnStart - 1000) -and $ms -le ([long]$in.rootExitAt + 1000)) { $ok = $true }
    }
    if (-not $ok) { Close $o.h; continue }
    if ([PH]::WaitForSingleObject($o.h, 0) -eq 0) { Close $o.h; continue }
    Add-Ent $pid2 $inf.ticks $hp 'adopted'
    $ents[$pid2].cls = 'HELD'; $ents[$pid2].h = $o.h; $ents[$pid2].ticks = $inf.ticks
    $added++
  }
  return $added
}
function Stop-Held() {
  foreach ($pid2 in @($order)) {
    $x = $ents[$pid2]
    if ($x.cls -ne 'HELD' -or $x.term) { continue }
    $x.term = $true
    $ok = $false
    if ($faults.terminateFail -or (@($faults.terminateFailPids) -contains $pid2)) { $ok = $false } else { $ok = [PH]::TerminateProcess($x.h, 1) }
    if (-not $ok -and [PH]::WaitForSingleObject($x.h, 0) -ne 0) { $x.cls = 'FAILED'; $x.detail = 'TerminateProcess failed' }
  }
  foreach ($pid2 in @($order)) {
    $x = $ents[$pid2]
    if ($x.cls -ne 'HELD') { continue }
    $left = [Math]::Max(200, $deadline - [int]$sw.ElapsedMilliseconds)
    $w = [PH]::WaitForSingleObject($x.h, [uint32][Math]::Min(2000, $left))
    if ($w -eq 0 -and -not $faults.waitFail) { $x.cls = 'TERMINATED' } else { $x.cls = 'FAILED'; $x.detail = 'termination not confirmed' }
  }
}
$finalAdopted = 0
if ($kill) {
  $finalAdopted = -1
  for ($round = 1; $round -le 4; $round++) {
    if ($sw.ElapsedMilliseconds -gt $deadline) { break }
    $added = Expand-Tree
    Stop-Held
    if ($added -eq 0 -and $round -ge 2) { $finalAdopted = 0; break }
    if ($round -eq 4) { $finalAdopted = $added }
  }
}
$outEntries = @(foreach ($pid2 in $order) { $x = $ents[$pid2]; [pscustomobject]@{ pid = $x.pid; createdAt = $x.createdAt; ppid = $x.ppid; src = $x.src; cls = $x.cls; detail = $x.detail } })
foreach ($pid2 in $order) { Close $ents[$pid2].h }
Write-Output ('SDLCJSON:' + ([pscustomobject]@{ complete = $true; entries = @($outEntries); finalAdopted = $finalAdopted; elapsedMs = $sw.ElapsedMilliseconds } | ConvertTo-Json -Compress -Depth 5))
`;

function psExe() {
  return process.env.SystemRoot ? path.join(process.env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe") : "powershell.exe";
}
function psArgs() {
  return ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", Buffer.from(PS_SCRIPT, "utf16le").toString("base64")];
}

// ====================================================================== shared context
let ctx = null;
function context() {
  if (ctx) return ctx;
  const root = projectRoot(import.meta.url);
  const config = loadConfig(import.meta.url);
  const h3 = { ...config.h3 };
  // Keep: hook timeout > owner watchdog > budget + cleanup window, with a 30 s margin before the harness kills us.
  const maxBudget = h3.hookTimeoutMs - 40000;
  const warnings = [];
  if (h3.testBudgetMs > maxBudget) {
    warnings.push(`testBudgetMs ${h3.testBudgetMs} clamped to ${maxBudget} (hook timeout ${h3.hookTimeoutMs})`);
    h3.testBudgetMs = Math.max(1000, maxBudget);
  }
  let faults = {};
  if (h3.testFaults === true && process.env.SDLC_H3_FAULTS) {
    try { faults = JSON.parse(process.env.SDLC_H3_FAULTS); } catch { faults = {}; }
  }
  ctx = { root, config, h3, faults, warnings, lockFile: path.join(tempDir(root, "locks"), "h3-run.lock"), fpFile: path.join(stateDir(root), "h3-fingerprint.json") };
  return ctx;
}

function runHelper(helperMode, payload, timeoutMs, { async: isAsync = false } = {}) {
  const { root, faults } = context();
  const dir = tempDir(root, "h3");
  const inFile = path.join(dir, `helper-${process.pid}-${crypto.randomBytes(4).toString("hex")}.json`);
  fs.writeFileSync(inFile, JSON.stringify({ mode: helperMode, faults, ...payload }));
  const exe = faults.helperExe || psExe();
  const opts = { env: { ...process.env, SDLC_H3_IN: inFile }, windowsHide: true, encoding: "utf8" };
  const parse = (stdout) => {
    const line = String(stdout || "").split(/\r?\n/).find((l) => l.startsWith("SDLCJSON:"));
    if (!line) return null;
    try { return JSON.parse(line.slice(9)); } catch { return null; }
  };
  const cleanupFile = () => { try { fs.unlinkSync(inFile); } catch { /* ignore */ } };
  if (isAsync) {
    return new Promise((resolve) => {
      let out = "";
      let child;
      try { child = spawn(exe, psArgs(), { ...opts, stdio: ["ignore", "pipe", "ignore"] }); } catch { cleanupFile(); return resolve({ ok: false }); }
      runHelper.inflight = child;
      child.stdout.on("data", (d) => (out += d));
      child.on("error", () => { cleanupFile(); resolve({ ok: false }); });
      child.on("close", () => { runHelper.inflight = null; cleanupFile(); const data = parse(out); resolve(data ? { ok: true, data } : { ok: false }); });
    });
  }
  const r = spawnSync(exe, psArgs(), { ...opts, timeout: timeoutMs, stdio: ["ignore", "pipe", "pipe"] });
  cleanupFile();
  const data = parse(r.stdout);
  return data ? { ok: true, data } : { ok: false, error: r.error ? r.error.message : `helper exit ${r.status}: ${String(r.stderr || "").slice(0, 200)}` };
}

const asArray = (x) => (Array.isArray(x) ? x : x == null ? [] : [x]);

/** Entries of a lock record plus its root, deduplicated by pid+creation time. */
function recordedEntries(rec) {
  const seen = new Set();
  const out = [];
  const add = (e) => {
    if (!e || !Number.isInteger(e.pid)) return;
    const k = `${e.pid}:${e.createdAt || ""}`;
    if (!seen.has(k)) { seen.add(k); out.push({ pid: e.pid, createdAt: e.createdAt || "", ppid: e.ppid ?? null }); }
  };
  asArray(rec.entries).forEach(add);
  if (rec.rootPid) add({ pid: rec.rootPid, createdAt: rec.rootCreatedAt || "" });
  return out;
}

/**
 * Reap (kill + verify) everything recorded for a run. Returns {cleanup, detail, entries}:
 * cleanup is "verified" ONLY when every condition of the approved design holds:
 *  - the helper completed and reported every recorded entry,
 *  - every entry is DEAD, REUSED, SELF or TERMINATED (wait signalled on the retained handle),
 *  - none is UNIDENTIFIED or FAILED, and the last sweep adopted nothing.
 */
function reapTree(rec, { exclude = [] } = {}) {
  const { h3 } = context();
  const entries = recordedEntries(rec);
  if (!WIN) return reapPosix(rec);
  if (entries.length === 0 && !rec.rootPid) return { cleanup: "verified", detail: "nothing recorded", entries: [] };
  const res = runHelper("reap", {
    entries,
    exclude,
    rootPid: rec.rootPid ?? null,
    rootExitAt: rec.rootExitAt ?? null,
    spawnStart: rec.spawnStart ?? 0,
    deadlineMs: Math.max(2000, h3.cleanupWindowMs - 2000),
  }, h3.cleanupWindowMs + 2000);
  return judge(res, entries);
}

function judge(res, entries) {
  if (!res.ok || !res.data || res.data.complete !== true) return { cleanup: "unverifiable", detail: `helper did not complete (${res.error || "no result"})`, entries: [] };
  const out = asArray(res.data.entries);
  const byPid = new Map(out.map((e) => [e.pid, e]));
  for (const e of entries) if (!byPid.has(e.pid)) return { cleanup: "unverifiable", detail: `recorded pid ${e.pid} missing from helper result`, entries: out };
  if (out.some((e) => e.cls === "FAILED")) return { cleanup: "failed", detail: out.filter((e) => e.cls === "FAILED").map((e) => `${e.pid}: ${e.detail}`).join("; "), entries: out };
  if (out.some((e) => e.cls === "UNIDENTIFIED" || !["DEAD", "REUSED", "SELF", "TERMINATED"].includes(e.cls))) {
    return { cleanup: "unverifiable", detail: out.filter((e) => e.cls === "UNIDENTIFIED").map((e) => `${e.pid}: ${e.detail}`).join("; ") || "unclassified entry", entries: out };
  }
  if (res.data.finalAdopted !== 0) return { cleanup: "unverifiable", detail: "the final sweep was not clean (new descendants kept appearing, or the deadline passed)", entries: out };
  return { cleanup: "verified", detail: "all recorded processes dead", entries: out };
}

function reapPosix(rec) {
  const g = rec.groupPid;
  if (!g) return { cleanup: "verified", detail: "nothing recorded", entries: [] };
  try { process.kill(-g, "SIGKILL"); } catch (e) { if (e.code !== "ESRCH") return { cleanup: "failed", detail: `kill group failed: ${e.code}`, entries: [] }; }
  for (let i = 0; i < 20; i++) {
    try { process.kill(-g, 0); } catch (e) { return e.code === "ESRCH" ? { cleanup: "verified", detail: "process group gone", entries: [] } : { cleanup: "unverifiable", detail: e.code, entries: [] }; }
    sleepSync(100);
  }
  return { cleanup: "failed", detail: "process group still alive", entries: [] };
}

// ====================================================================== run lock
function readLock(file) {
  let st;
  try { st = fs.statSync(file); } catch { return null; }
  const rec = readJsonIfExists(file);
  return { rec, mtimeMs: st.mtimeMs };
}

/** Are any of the recorded processes of a (dead-owner) lock still alive? Conservative: unknown counts as alive. */
function recordedAlive(rec) {
  const entries = recordedEntries(rec);
  const maybe = entries.filter((e) => pidAlive(e.pid));
  if (maybe.length === 0) return false;
  if (!WIN) return true;
  const res = runHelper("identify", { entries: maybe, exclude: [], deadlineMs: 6000 }, 10000);
  if (!res.ok || !res.data) return true;
  return asArray(res.data.entries).some((e) => !["DEAD", "REUSED"].includes(e.cls));
}

/**
 * LIVE (owner alive) | ORPHAN_RISK (owner dead, cleanup unverified or recorded process alive)
 * | WAIT (owner dead, cleanup verified, heartbeat still fresh) | RECLAIMABLE | UNKNOWN
 */
function classifyLock(info, h3, now = Date.now()) {
  if (!info || !info.rec || typeof info.rec !== "object") return "UNKNOWN";
  const r = info.rec;
  if (r.host !== os.hostname() || !Number.isInteger(r.pid)) return "UNKNOWN";
  if (pidAlive(r.pid)) return "LIVE";
  if (r.cleanup !== "verified") return "ORPHAN_RISK";
  if (recordedAlive(r)) return "ORPHAN_RISK";
  if (now - info.mtimeMs < h3.staleHeartbeatMs) return "WAIT";
  return "RECLAIMABLE";
}

/** Reclaim by atomic rename, verifying the owner id (ABA guard). */
function reclaimLock(file, expectedOwnerId) {
  const away = `${file}.reclaim.${crypto.randomBytes(4).toString("hex")}`;
  try { fs.renameSync(file, away); } catch { return false; }
  const moved = readJsonIfExists(away);
  if (!moved || moved.ownerId !== expectedOwnerId) {
    try { fs.linkSync(away, file); } catch { /* the name is taken again: stand down */ }
    try { fs.unlinkSync(away); } catch { /* ignore */ }
    return false;
  }
  try { fs.unlinkSync(away); } catch { /* ignore */ }
  return true;
}

function gcLocks() {
  const { lockFile, h3 } = context();
  const info = readLock(lockFile);
  if (!info || !info.rec) return;
  const cls = classifyLock(info, h3);
  if (cls === "RECLAIMABLE") { reclaimLock(lockFile, info.rec.ownerId); return; }
  if (cls === "ORPHAN_RISK" && Date.now() - info.mtimeMs > h3.gcAfterMs && !recordedAlive(info.rec)) reclaimLock(lockFile, info.rec.ownerId);
}

// ====================================================================== fingerprint
function walk(dir, out) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    if (e.name === "node_modules" || e.name === ".git") continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.isFile()) out.push(p);
  }
}

function fingerprint(prev) {
  const { root, h3 } = context();
  const files = [];
  for (const w of h3.watched) {
    if (w.endsWith("/")) walk(path.join(root, w), files);
    else if (fs.existsSync(path.join(root, w))) files.push(path.join(root, w));
  }
  if (files.length > h3.maxFiles) return { tooLarge: true };
  const map = {};
  let bytes = 0;
  for (const f of files.sort()) {
    const st = fs.statSync(f);
    bytes += st.size;
    if (bytes > h3.maxBytes) return { tooLarge: true };
    const rel = path.relative(root, f).split(path.sep).join("/");
    const old = prev && prev.files && prev.files[rel];
    map[rel] = old && old.s === st.size && old.m === st.mtimeMs ? old : { s: st.size, m: st.mtimeMs, h: sha256(fs.readFileSync(f)) };
  }
  const digest = sha256(Object.keys(map).map((k) => `${k}\t${map[k].s}\t${map[k].h}`).join("\n"));
  return { files: map, digest };
}
const saveFingerprint = (fp) => atomicWriteFile(context().fpFile, JSON.stringify({ at: Date.now(), digest: fp.digest, files: fp.files }));

// ====================================================================== running the tests
const isTestCommand = (cmd) => typeof cmd === "string" && /(^|[;&|]\s*)(npm\s+(run\s+)?test|node\s+--test)\b/i.test(cmd);

function summarize(output) {
  const n = (k) => { const m = new RegExp(`^ℹ ${k} (\\d+)`, "m").exec(output); return m ? Number(m[1]) : null; };
  const failing = output.split(/\r?\n/).filter((l) => l.startsWith("✖") || /^\s*not ok /.test(l)).slice(0, 8);
  return { tests: n("tests"), pass: n("pass"), fail: n("fail"), todo: n("todo"), failing };
}

/** Run the tests as the lock owner. Returns {status, text, commit}. */
async function runTests() {
  const { root, h3, lockFile } = context();
  const heldRec = { ownerId: crypto.randomBytes(8).toString("hex"), pid: process.pid, host: os.hostname(), createdAt: Date.now(), cleanup: "pending", phase: "starting", rootPid: null, rootCreatedAt: null, entries: [], spawnStart: Date.now(), rootExitAt: null, groupPid: null, budgetMs: h3.testBudgetMs };
  let acquired = false;
  for (let attempt = 0; attempt < 2 && !acquired; attempt++) {
    acquired = tryAcquireFile(lockFile, JSON.stringify(heldRec));
    if (acquired) break;
    const info = readLock(lockFile);
    const cls = classifyLock(info, h3);
    if (cls === "LIVE") return { status: "skipped", text: `tests already running (owner pid ${info.rec.pid}); this change was not tested yet.` };
    if (cls === "WAIT") return { status: "skipped", text: "a previous test run just ended; skipping this one." };
    if (cls === "ORPHAN_RISK") return { status: "disabled", text: `H3 DISABLED (ORPHAN-RISK): a previous test run's processes could not be verified as cleaned up (lock owner pid ${info.rec.pid}, cleanup: ${info.rec.cleanup}). Automatic test feedback is skipped until the lock is reclaimed (SessionStart sweep after ${Math.round(h3.gcAfterMs / 60000)} min with every recorded process dead) or removed by hand: ${lockFile}` };
    if (cls === "UNKNOWN") return { status: "disabled", text: `H3 skipped: the run lock at ${lockFile} is unreadable or belongs to another host.` };
    if (!reclaimLock(lockFile, info.rec.ownerId)) return { status: "skipped", text: "could not take over the run lock safely; skipped." };
  }
  if (!acquired) return { status: "skipped", text: "could not acquire the run lock; skipped." };

  const rec = heldRec;
  const persist = () => { try { atomicWriteFile(lockFile, JSON.stringify(rec)); } catch { /* keep going */ } };
  const beat = setInterval(() => { try { const t = new Date(); fs.utimesSync(lockFile, t, t); } catch { /* ignore */ } }, h3.heartbeatMs);
  let finalized = false;
  let timedOut = false;
  let output = "";
  let exitCode = null;
  let child = null;
  let snapTimer = null;

  const merge = (list) => {
    const seen = new Set(rec.entries.map((e) => `${e.pid}:${e.createdAt}`));
    for (const e of list) if (!seen.has(`${e.pid}:${e.createdAt}`)) { rec.entries.push(e); seen.add(`${e.pid}:${e.createdAt}`); }
    const r = rec.entries.find((e) => e.pid === rec.rootPid);
    if (r && !rec.rootCreatedAt) rec.rootCreatedAt = r.createdAt;
  };

  const finalize = () => {
    if (finalized) return null;
    finalized = true;
    clearInterval(beat);
    clearTimeout(snapTimer);
    try { if (runHelper.inflight) runHelper.inflight.kill(); } catch { /* ignore */ }
    if (rec.rootExitAt == null && exitCode != null) rec.rootExitAt = Date.now();
    if (rec.rootExitAt == null) rec.rootExitAt = Date.now();
    rec.phase = "cleanup";
    persist();
    const res = reapTree(rec);
    rec.cleanup = res.cleanup;
    rec.cleanupDetail = res.detail;
    rec.phase = "done";
    persist();
    if (res.cleanup === "verified") {
      const away = `${lockFile}.rel.${rec.ownerId}`;
      try { fs.renameSync(lockFile, away); fs.unlinkSync(away); } catch { /* ignore */ }
    }
    return res;
  };
  // Last-resort cleanup on any controlled exit (the guardian covers abrupt death).
  process.on("exit", () => { if (!finalized) try { finalize(); } catch { /* ignore */ } });
  process.on("uncaughtException", () => process.exit(0));
  for (const s of ["SIGINT", "SIGTERM", "SIGBREAK", "SIGHUP"]) process.on(s, () => process.exit(0));
  const watchdog = setTimeout(() => { timedOut = true; process.stderr.write("[sdlc-hook] H3 owner watchdog expired\n"); process.exit(0); }, h3.ownerWatchdogMs);
  watchdog.unref();

  persist();
  const testCommand = h3.testCommand;
  const done = new Promise((resolve) => {
    const onExit = (code) => { exitCode = code ?? 1; rec.rootExitAt = Date.now(); resolve(); };
    try {
      if (WIN) {
        child = spawn(process.execPath, [SELF, "guardian", String(process.pid), lockFile, String(h3.testBudgetMs + 5000), rec.ownerId], { env: { ...process.env, SDLC_H3_CMD: testCommand }, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
        rec.rootPid = child.pid;
      } else {
        child = spawn(testCommand, { shell: true, detached: true, cwd: root, stdio: ["ignore", "pipe", "pipe"] });
        rec.rootPid = child.pid;
        rec.groupPid = child.pid;
      }
    } catch (e) {
      output += `could not start tests: ${e.message}\n`;
      exitCode = 1;
      return resolve();
    }
    persist();
    for (const s of [child.stdout, child.stderr]) s.on("data", (d) => { output = (output + d).slice(-65536); });
    child.on("error", (e) => { output += `spawn error: ${e.message}\n`; onExit(1); });
    child.on("exit", onExit);
  });

  // Periodic snapshots of the process tree (Windows), so descendants are known even if the root exits first.
  const faults = context().faults;
  if (WIN && !faults.noSnapshots) {
    const tick = async (delay) => {
      snapTimer = setTimeout(async () => {
        if (finalized || exitCode != null) return;
        const r = await runHelper("snapshot", { rootPid: rec.rootPid }, 0, { async: true });
        if (r.ok && !finalized) { merge(asArray(r.data.entries)); persist(); }
        if (!finalized && exitCode == null) tick(h3.snapshotEveryMs);
      }, delay);
    };
    tick(h3.snapshotFirstMs);
  }
  const budget = setTimeout(() => { timedOut = true; rec.rootExitAt = Date.now(); finishNow(); }, h3.testBudgetMs);
  let finishResolve;
  const finishNow = () => finishResolve && finishResolve();
  await Promise.race([done, new Promise((r) => (finishResolve = r))]);
  clearTimeout(budget);

  const res = finalize();
  const sum = summarize(output);
  const verified = res && res.cleanup === "verified";
  const cleanupNote = verified ? "" : ` CLEANUP NOT VERIFIED (${res ? res.cleanup : "unknown"}: ${res ? res.detail : ""}). The run lock is kept as ORPHAN-RISK and further automatic test runs are skipped until it is cleared.`;
  if (timedOut) {
    return { status: "timeout", commit: false, text: `\`${testCommand}\` TIMED OUT after ${Math.round(h3.testBudgetMs / 1000)} s and its process tree was ${verified ? "terminated and verified" : "NOT verified as terminated"}. Not treated as a result.${cleanupNote}` };
  }
  const head = exitCode === 0 ? "PASSED" : `FAILED (exit code ${exitCode})`;
  const counts = sum.tests != null ? ` ${sum.tests} tests: ${sum.pass} passed, ${sum.fail} failed, ${sum.todo ?? 0} todo.` : "";
  const failing = sum.failing.length ? ` Failing: ${sum.failing.join(" | ")}` : exitCode !== 0 ? ` Output tail: ${output.trim().split(/\r?\n/).slice(-6).join(" | ")}` : "";
  return { status: exitCode === 0 ? "pass" : "fail", commit: verified, text: `\`${testCommand}\` ${head}.${counts}${failing}${cleanupNote}` };
}

// ====================================================================== guardian (internal)
async function guardianMain() {
  const [, , , ownerPidS, lockFile, budgetS, ownerId] = process.argv;
  const ownerPid = Number(ownerPidS);
  const budget = Number(budgetS);
  const { h3 } = context();
  const start = Date.now();
  const child = spawn(process.env.SDLC_H3_CMD, { shell: true, windowsHide: true, stdio: ["ignore", "inherit", "inherit"], cwd: context().root });
  let cleaning = false;
  child.on("exit", (code) => { if (!cleaning) process.exit(code ?? 1); });
  child.on("error", () => process.exit(1));
  const cleanup = (ownerDead) => {
    cleaning = true;
    const rec = readJsonIfExists(lockFile) || {};
    const snap = runHelper("snapshot", { rootPid: process.pid }, 8000);
    const entries = [...asArray(rec.entries), ...(snap.ok ? asArray(snap.data.entries) : [])];
    const merged = { ...rec, entries, rootPid: process.pid, rootCreatedAt: (snap.ok && asArray(snap.data.entries).find((e) => e.pid === process.pid) || {}).createdAt || "", rootExitAt: null, spawnStart: rec.spawnStart };
    const res = reapTree(merged, { exclude: [process.pid] });
    if (ownerDead) {
      const cur = readJsonIfExists(lockFile);
      if (cur && cur.ownerId === ownerId) {
        try { atomicWriteFile(lockFile, JSON.stringify({ ...cur, cleanup: res.cleanup, cleanupDetail: res.detail, cleanupBy: "guardian", guardianEndedAt: Date.now() })); } catch { /* ignore */ }
      }
    }
    process.exit(ownerDead ? 125 : 124);
  };
  setInterval(() => {
    if (cleaning) return;
    if (!pidAlive(ownerPid)) cleanup(true);
    else if (Date.now() - start > budget) cleanup(false);
  }, 1000);
  void h3;
}

// ====================================================================== hook entry points
function emit(event, text, warnings = []) {
  const all = [`AUTO post-change test feedback (automatic; not stage 7 verification evidence; the verification-agent must still run npm test): ${text}`, ...warnings.map((w) => `config warning: ${w}`)];
  warn(event, all.join(" "));
}

async function handleSession(input) {
  const { root, h3 } = context();
  const claim = claimOnce(root, ["h3", "session", input.session_id || "", input.source || ""].join("|"));
  if (!claim.won) return;
  try {
    sweepClaims(root);
    gcLocks();
    const fp = fingerprint(null);
    if (!fp.tooLarge) saveFingerprint(fp);
    const info = readLock(context().lockFile);
    if (info && info.rec) {
      const cls = classifyLock(info, h3);
      if (cls === "ORPHAN_RISK") warn("SessionStart", `H3 automatic test feedback is DISABLED: ORPHAN-RISK run lock (cleanup: ${info.rec.cleanup}). Lock: ${context().lockFile}`);
    }
  } finally {
    claimDone(claim);
  }
}

async function handlePost(input, event) {
  const { root, h3, warnings } = context();
  const tool = input.tool_name;
  if (!FILE_TOOLS.has(tool) && !SHELL_TOOLS.has(tool)) return;
  if (FILE_TOOLS.has(tool)) {
    const rel = toRel(toolFilePath(input), root, input.cwd);
    if (!rel || !h3.watched.some((w) => inArtifact(rel, w))) return;
  }
  const claim = input.tool_use_id ? claimOnce(root, ["h3", event, input.tool_use_id].join("|")) : null;
  if (claim && !claim.won) {
    if (claim.state === "DEAD") emit(event, "a previous H3 invocation for this tool call died before finishing (orphan-claim); no duplicate run was started.");
    return;
  }
  try {
    const prev = readJsonIfExists(context().fpFile);
    const fp = fingerprint(prev);
    if (fp.tooLarge) { emit(event, "the watched files exceed the fingerprint size limits; automatic tests were skipped."); return; }
    if (!prev) { saveFingerprint(fp); return; }
    if (fp.digest === prev.digest) return;
    const cmd = SHELL_TOOLS.has(tool) ? (input.tool_input || {}).command : "";
    if (isTestCommand(cmd)) {
      if (event === "PostToolUse") saveFingerprint(fp); // the command itself ran the tests on this state
      return;
    }
    const r = await runTests();
    if (r.commit) saveFingerprint(fp);
    emit(event, r.text, warnings);
  } finally {
    claimDone(claim);
  }
}

async function main() {
  if (mode === "guardian") return guardianMain();
  startWatchdog(context().h3.ownerWatchdogMs + 15000, "post-edit-tests", 0);
  let input = {};
  try { input = JSON.parse((await readStdin()) || "{}"); } catch { input = {}; }
  if (mode === "session") return handleSession(input);
  if (mode === "pre") {
    if (!fs.existsSync(context().fpFile)) { const fp = fingerprint(null); if (!fp.tooLarge) saveFingerprint(fp); }
    return;
  }
  if (mode === "post") return handlePost(input, "PostToolUse");
  if (mode === "failure") return handlePost(input, "PostToolUseFailure");
}

try {
  await main();
} catch (e) {
  process.stderr.write(`[sdlc-hook] post-edit-tests error (ignored, never blocks): ${e && e.message}\n`);
}
if (mode !== "guardian") process.exit(0);
