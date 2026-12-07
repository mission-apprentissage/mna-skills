#!/usr/bin/env node
// Collecte déterministe des évolutions mergées dans main de La bonne alternance sur une semaine
// (lundi 00:00 → lundi suivant 00:00, heure de Paris) : PR, routes API ajoutées / supprimées /
// dont la sécurité change, pages UI ajoutées / supprimées / modifiées, crons et jobs.
// Aucun appel en écriture : git fetch, git (lecture), gh pr list.
//
// Usage :
//   node collect.mjs --repo <clone labonnealternance> [--date AAAA-MM-JJ] [--out fichier.json] [--work dossier]
//
// Sans --date : semaine en cours jusqu'à maintenant, sauf le lundi (semaine précédente complète).

import { execFileSync, spawnSync } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

const HERE = path.dirname(fileURLToPath(import.meta.url))
const GH_REPO = "mission-apprentissage/labonnealternance"
const TZ = "Europe/Paris"
const TRANSVERSE_THRESHOLD = 15

// ---------------------------------------------------------------- arguments

const args = Object.fromEntries(
  process.argv
    .slice(2)
    .reduce((acc, a, i, all) => (a.startsWith("--") ? [...acc, [a.slice(2), all[i + 1]?.startsWith("--") ? true : (all[i + 1] ?? true)]] : acc), [])
)
const REPO = path.resolve(args.repo ?? process.cwd())
const WORK = path.resolve(args.work ?? path.join(os.tmpdir(), "lba-weekly-features"))
if (!existsSync(path.join(REPO, "shared/src/routes/index.ts")) || !existsSync(path.join(REPO, "ui/app"))) {
  fail(`${REPO} n'est pas un clone de labonnealternance (shared/src/routes/index.ts ou ui/app absent). Passer --repo.`)
}

function fail(msg) {
  console.error(`ERREUR: ${msg}`)
  process.exit(1)
}
function warn(msg) {
  console.error(`attention: ${msg}`)
  WARNINGS.push(msg)
}
const WARNINGS = []

const git = (...a) => execFileSync("git", ["-C", REPO, ...a], { encoding: "utf8", maxBuffer: 512 * 1024 * 1024 })

// ---------------------------------------------------------------- semaine (heure de Paris)

function parisOffset(date) {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: TZ, timeZoneName: "longOffset" }).formatToParts(date).find((p) => p.type === "timeZoneName").value
  const m = name.match(/GMT([+-])(\d{2}):(\d{2})/)
  return m ? `${m[1]}${m[2]}:${m[3]}` : "+00:00"
}
function parisDate(date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date).map((x) => [x.type, x.value]))
  return `${p.year}-${p.month}-${p.day}`
}
function addDays(ymd, n) {
  const [y, m, d] = ymd.split("-").map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}
function dow(ymd) {
  const [y, m, d] = ymd.split("-").map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() // 0 = dimanche
}
// minuit heure de Paris d'un jour calendaire -> ISO avec décalage
function parisMidnight(ymd) {
  const noon = new Date(`${ymd}T12:00:00Z`)
  return `${ymd}T00:00:00${parisOffset(noon)}`
}
function toParisIso(date) {
  const off = parisOffset(date)
  const local = new Date(date.getTime() + (Number(off.slice(0, 3)) * 60 + Math.sign(Number(off.slice(0, 3)) || 1) * Number(off.slice(4))) * 60000)
  return local.toISOString().slice(0, 19) + off
}

const now = new Date()
const today = parisDate(now)
let ref = args.date
let defaultRule = null
if (ref === undefined || ref === true) {
  if (dow(today) === 1) {
    ref = addDays(today, -7)
    defaultRule = "lundi : semaine précédente complète"
  } else {
    ref = today
    defaultRule = "semaine en cours jusqu'à maintenant"
  }
} else if (!/^\d{4}-\d{2}-\d{2}$/.test(ref) || Number.isNaN(Date.parse(ref))) {
  fail(`--date attend AAAA-MM-JJ, reçu « ${ref} »`)
}
const monday = addDays(ref, -((dow(ref) + 6) % 7))
const nextMonday = addDays(monday, 7)
const startIso = parisMidnight(monday)
const endExclusiveIso = parisMidnight(nextMonday)
const partial = new Date(endExclusiveIso) > now
if (new Date(startIso) > now) fail(`la semaine du ${monday} n'a pas commencé`)
const endIso = partial ? toParisIso(now) : endExclusiveIso
const endSearch = partial ? endIso : toParisIso(new Date(new Date(endExclusiveIso).getTime() - 1000))

// ---------------------------------------------------------------- PR mergées

git("fetch", "--quiet", "origin", "main")

const ghOut = execFileSync(
  "gh",
  [
    "pr",
    "list",
    "-R",
    GH_REPO,
    "--state",
    "merged",
    "--base",
    "main",
    "--search",
    `merged:${startIso}..${endSearch}`,
    "--limit",
    "300",
    "--json",
    "number,title,body,mergedAt,mergeCommit,author,url,labels,headRefName",
  ],
  { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }
)
const prs = JSON.parse(ghOut)
  .filter((p) => new Date(p.mergedAt) >= new Date(startIso) && new Date(p.mergedAt) < new Date(endExclusiveIso))
  .sort((a, b) => a.mergedAt.localeCompare(b.mergedAt))
if (prs.length >= 300) warn("300 PR ou plus : la liste gh est peut-être tronquée")

// commits de main (premier parent) de la période, pour repérer les poussées directes
const mainCommits = git("log", "origin/main", "--first-parent", `--since=${startIso}`, `--until=${endIso}`, "--format=%H%x09%cI%x09%s")
  .trim()
  .split("\n")
  .filter(Boolean)
  .map((l) => {
    const [sha, date, subject] = l.split("\t")
    return { sha, date, subject }
  })
const prShas = new Set(prs.map((p) => p.mergeCommit?.oid).filter(Boolean))
const directCommits = mainCommits.filter((c) => !prShas.has(c.sha))

// ---------------------------------------------------------------- lecture de fichiers à un commit

const treeCache = new Map()
function listTree(sha, prefix) {
  const key = `${sha}:${prefix}`
  if (!treeCache.has(key)) treeCache.set(key, git("ls-tree", "-r", "--name-only", sha, "--", prefix).split("\n").filter(Boolean))
  return treeCache.get(key)
}
const blobCache = new Map()
function readFiles(sha, paths) {
  const todo = paths.filter((p) => !blobCache.has(`${sha}:${p}`))
  if (todo.length) {
    const res = spawnSync("git", ["-C", REPO, "cat-file", "--batch"], { input: todo.map((p) => `${sha}:${p}`).join("\n") + "\n", maxBuffer: 1024 * 1024 * 1024 })
    const buf = res.stdout
    let pos = 0
    for (const p of todo) {
      const nl = buf.indexOf(10, pos)
      const header = buf.subarray(pos, nl).toString()
      pos = nl + 1
      if (header.endsWith("missing")) {
        blobCache.set(`${sha}:${p}`, null)
        continue
      }
      const size = Number(header.split(" ")[2])
      blobCache.set(`${sha}:${p}`, buf.subarray(pos, pos + size).toString("utf8"))
      pos += size + 1
    }
  }
  return new Map(paths.map((p) => [p, blobCache.get(`${sha}:${p}`)]))
}
const readFile = (sha, p) => readFiles(sha, [p]).get(p)

// ---------------------------------------------------------------- routes API (zRoutes évalué par tsx)

const TSX = path.join(REPO, "node_modules/.bin/tsx")
const routesCache = new Map()
function routesAt(sha) {
  if (routesCache.has(sha)) return routesCache.get(sha)
  const dir = path.join(WORK, "snap", sha.slice(0, 12))
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  const tar = spawnSync("sh", ["-c", `git -C "${REPO}" archive "${sha}" shared | tar -x -C "${dir}"`])
  if (tar.status !== 0) throw new Error(`git archive ${sha} : ${tar.stderr}`)
  symlinkSync(path.join(REPO, "node_modules"), path.join(dir, "node_modules"))
  // shared s'importe lui-même (`shared/constants/...`) via ses exports, qui pointent sur dist/ (non
  // versionné) : on les redirige vers les sources de l'instantané, que tsx sait charger.
  const pkgFile = path.join(dir, "shared/package.json")
  const pkg = JSON.parse(readFileSync(pkgFile, "utf8"))
  pkg.exports = { ".": "./src/index.ts", "./*": "./src/*.ts" }
  writeFileSync(pkgFile, JSON.stringify(pkg))
  const res = spawnSync(TSX, [path.join(HERE, "routes-dump.mts"), dir], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, cwd: dir })
  rmSync(dir, { recursive: true, force: true })
  let routes = null
  if (res.status === 0) routes = JSON.parse(res.stdout)
  else {
    const lines = (res.stderr || "").split("\n")
    const cause = lines.find((l) => /Error|Cannot find/.test(l)) ?? lines.find((l) => l.trim()) ?? "erreur tsx"
    warn(`évaluation des routes impossible à ${sha.slice(0, 9)} (${cause.trim().replace(/ imported from .*/, "")}) : routes déduites du diff (apiRoutes.fromDiff), sécurité à lire dans le diff`)
  }
  routesCache.set(sha, routes)
  return routes
}
const routeKey = (r) => `${r.method} ${r.path}`
const secKey = (r) => JSON.stringify([r.auth, r.access, r.resources])
function diffRoutes(before, after) {
  const b = new Map(before.map((r) => [routeKey(r), r]))
  const a = new Map(after.map((r) => [routeKey(r), r]))
  return {
    added: after.filter((r) => !b.has(routeKey(r))),
    removed: before.filter((r) => !a.has(routeKey(r))),
    securityChanged: after.filter((r) => b.has(routeKey(r)) && secKey(b.get(routeKey(r))) !== secKey(r)).map((r) => ({ ...r, before: b.get(routeKey(r)) })),
  }
}

// route handlers Next (ui/app/**/route.ts)
function nextRouteHandlers(sha, file) {
  const src = readFile(sha, file) ?? ""
  const methods = [...src.matchAll(/export\s+(?:async\s+)?(?:function|const)\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g)].map((m) => m[1])
  return { path: appFileToUrl(file), methods: [...new Set(methods)], file }
}

// ---------------------------------------------------------------- pages UI

const LAYOUT_FILES = /\/(layout|template|loading|error|not-found|default)\.(t|j)sx?$/
function appFileToUrl(file) {
  const segs = path.posix.dirname(file).split("/").slice(2) // retire ui/app
  const url = []
  for (const s of segs) {
    if (s.startsWith("(") && s.endsWith(")")) continue
    if (s.startsWith("@")) continue
    const dyn = s.match(/^\[\[?\.{0,3}(.+?)\]?\]$/)
    url.push(dyn ? (s.startsWith("[...") || s.startsWith("[[...") ? "*" : `:${dyn[1]}`) : s)
  }
  return `/${url.join("/")}`.replace(/\/+$/, "") || "/"
}
const zoneOf = (url) => (url.startsWith("/espace-pro/administration") ? "administration" : url.startsWith("/espace-pro") ? "espace pro" : url.startsWith("/test-widget") ? "interne" : "public")
const isPageFile = (f) => /^ui\/app\/.*page\.(t|j)sx?$/.test(f) && path.posix.basename(f).startsWith("page.") && !f.split("/").some((s) => s.startsWith("_"))
function pagesAt(sha) {
  const map = new Map()
  for (const f of listTree(sha, "ui/app")) if (isPageFile(f)) map.set(appFileToUrl(f), f)
  return map
}

const SRC_EXT = /\.(ts|tsx|js|jsx|mjs)$/
const isTestFile = (f) => /(\.test\.|\.spec\.|\/e2e\/|\/tests?\/|__tests__)/.test(f)
function extractSpecifiers(src) {
  const specs = new Set()
  for (const re of [/(?:import|export)\s[^'";]*?from\s*["']([^"']+)["']/g, /import\(\s*["']([^"']+)["']\s*\)/g, /^\s*import\s*["']([^"']+)["']/gm, /require\(\s*["']([^"']+)["']\s*\)/g]) {
    for (const m of src.matchAll(re)) specs.add(m[1])
  }
  return [...specs]
}
function resolver(fileSet, aliases) {
  const tryFile = (base) => {
    const cands = [base, ...[".ts", ".tsx", ".js", ".jsx", ".mjs"].map((e) => base + e), ...["/index.ts", "/index.tsx", "/index.js"].map((e) => base + e)]
    if (/\.(js|mjs|jsx)$/.test(base)) cands.push(base.replace(/\.(js|mjs|jsx)$/, ".ts"), base.replace(/\.(js|mjs|jsx)$/, ".tsx"))
    return cands.find((c) => fileSet.has(c)) ?? null
  }
  return (from, spec) => {
    if (spec.startsWith(".")) return tryFile(path.posix.normalize(path.posix.join(path.posix.dirname(from), spec)))
    for (const [prefix, target] of aliases) if (spec.startsWith(prefix)) return tryFile(target + spec.slice(prefix.length))
    return null
  }
}
const graphCache = new Map()
// graphe inverse des imports d'un dossier (ui ou server/src) à un commit
function reverseGraph(sha, root, aliases) {
  const key = `${sha}:${root}`
  if (graphCache.has(key)) return graphCache.get(key)
  const files = listTree(sha, root).filter((f) => SRC_EXT.test(f) && !f.includes("node_modules"))
  const fileSet = new Set(files)
  const resolve = resolver(fileSet, aliases)
  const contents = readFiles(sha, files)
  const rev = new Map()
  const fwd = new Map()
  for (const f of files) {
    const deps = new Set()
    for (const spec of extractSpecifiers(contents.get(f) ?? "")) {
      const r = resolve(f, spec)
      if (r && r !== f) deps.add(r)
    }
    fwd.set(f, deps)
    for (const d of deps) {
      if (!rev.has(d)) rev.set(d, new Set())
      rev.get(d).add(f)
    }
  }
  const g = { rev, fwd, fileSet, resolve, contents }
  graphCache.set(key, g)
  return g
}
const UI_ALIASES = [["@/", "ui/"]]
const SERVER_ALIASES = [["@/", "server/src/"]]

function pagesImpactedBy(sha, changedFile, pages) {
  const { rev } = reverseGraph(sha, "ui", UI_ALIASES)
  const pageFiles = new Map([...pages].map(([url, f]) => [f, url]))
  const seen = new Set([changedFile])
  const queue = [changedFile]
  const hit = new Set()
  while (queue.length) {
    const f = queue.shift()
    if (pageFiles.has(f)) hit.add(pageFiles.get(f))
    if (LAYOUT_FILES.test(f) && f.startsWith("ui/app/")) {
      const dir = path.posix.dirname(f) + "/"
      for (const [pf, url] of pageFiles) if (pf.startsWith(dir)) hit.add(url)
    }
    for (const imp of rev.get(f) ?? []) {
      if (!seen.has(imp) && !isTestFile(imp)) {
        seen.add(imp)
        queue.push(imp)
      }
    }
  }
  return [...hit].sort()
}

// ---------------------------------------------------------------- crons et jobs

// découpe d'objet : position de l'accolade fermante correspondant à `open`, en ignorant chaînes et commentaires
function matchBrace(src, open) {
  let depth = 0
  for (let i = open; i < src.length; i++) {
    const c = src[i]
    if (c === "/" && src[i + 1] === "/") {
      i = src.indexOf("\n", i)
      if (i < 0) return -1
      continue
    }
    if (c === "/" && src[i + 1] === "*") {
      i = src.indexOf("*/", i) + 1
      continue
    }
    if (c === '"' || c === "'" || c === "`") {
      for (i++; i < src.length && src[i] !== c; i++) if (src[i] === "\\") i++
      continue
    }
    if (c === "{") depth++
    else if (c === "}" && --depth === 0) return i
  }
  return -1
}
// propriétés de premier niveau d'un corps d'objet (texte entre accolades)
function topLevelProps(body) {
  const props = {}
  let depth = 0
  let start = 0
  const parts = []
  for (let i = 0; i < body.length; i++) {
    const c = body[i]
    if (c === "/" && body[i + 1] === "/") {
      const e = body.indexOf("\n", i)
      i = e < 0 ? body.length : e
      continue
    }
    if (c === "/" && body[i + 1] === "*") {
      i = body.indexOf("*/", i) + 1
      continue
    }
    if (c === '"' || c === "'" || c === "`") {
      for (i++; i < body.length && body[i] !== c; i++) if (body[i] === "\\") i++
      continue
    }
    if ("{([".includes(c)) depth++
    else if ("})]".includes(c)) depth--
    else if (c === "," && depth === 0) {
      parts.push(body.slice(start, i))
      start = i + 1
    }
  }
  parts.push(body.slice(start))
  for (const p of parts) {
    const t = p.replace(/^\s*(\/\/[^\n]*\n\s*)*/g, "").trim()
    const m = t.match(/^([A-Za-z_$][\w$]*)\s*:\s*([\s\S]*)$/)
    if (m) props[m[1]] = m[2].trim()
  }
  return props
}
const KEY_RE = /(?:"([^"\n]+)"|'([^'\n]+)'|`([^`\n]+)`|\[([^\]\n]+)\]|\b([A-Za-z_$][\w$]*))\s*:\s*\{/g
function objectEntries(src) {
  const out = []
  for (const m of src.matchAll(KEY_RE)) {
    const open = m.index + m[0].length - 1
    const close = matchBrace(src, open)
    if (close < 0) continue
    const name = m[1] ?? m[2] ?? (m[3] !== undefined ? `\`${m[3]}\`` : undefined) ?? (m[4] !== undefined ? `[${m[4]}]` : undefined) ?? m[5]
    out.push({ name, dynamic: m[3] !== undefined || m[4] !== undefined, body: src.slice(open + 1, close), raw: src.slice(m.index, close + 1) })
  }
  return out
}
function parseImports(src) {
  const map = new Map()
  for (const m of src.matchAll(/import\s+(?:type\s+)?([\s\S]*?)\s+from\s+["']([^"']+)["']/g)) {
    const clause = m[1]
    const named = clause.match(/\{([\s\S]*)\}/)
    if (named)
      for (const part of named[1].split(",")) {
        const [orig, alias] = part.replace(/\btype\s+/, "").trim().split(/\s+as\s+/)
        if (orig) map.set((alias ?? orig).trim(), m[2])
      }
    const def = clause.replace(/\{[\s\S]*\}/, "").replace(/,/g, " ").trim()
    if (def && !def.startsWith("*")) map.set(def.split(/\s+/)[0], m[2])
  }
  return map
}
const JS_WORDS = new Set("async await return const let function new true false null undefined void typeof config env production Promise resolve job payload as any parseInt Number String ObjectId".split(" "))
function handlerFiles(sha, file, src, handlerExpr) {
  const imports = parseImports(src)
  const { resolve } = reverseGraph(sha, "server/src", SERVER_ALIASES)
  const files = new Set()
  for (const id of new Set(handlerExpr.match(/[A-Za-z_$][\w$]*/g) ?? [])) {
    if (JS_WORDS.has(id)) continue
    const spec = imports.get(id)
    if (spec) {
      const r = resolve(file, spec)
      if (r) files.add(r)
    } else if (new RegExp(`(?:function|const)\\s+${id}\\b`).test(src)) files.add(file)
  }
  return [...files]
}
// valeur d'une constante (chaîne ou nombre) déclarée dans le fichier ou dans un module qu'il importe
function constValue(sha, file, src, id) {
  const local = src.match(new RegExp(`(?:export\\s+)?const\\s+${id}\\s*(?::[^=]+)?=\\s*(?:(\\d[\\d_]*)|["'\`]([^"'\`$]*)["'\`])`))
  if (local) return local[1] !== undefined ? local[1].replace(/_/g, "") : local[2]
  const spec = parseImports(src).get(id)
  if (!spec) return null
  const { resolve } = reverseGraph(sha, "server/src", SERVER_ALIASES)
  const target = resolve(file, spec) ?? (spec.startsWith("shared/") ? `shared/src/${spec.slice(7)}.ts` : null)
  const tsrc = target && readFile(sha, target)
  if (!tsrc) return null
  const m = tsrc.match(new RegExp(`export\\s+const\\s+${id}\\s*(?::[^=]+)?=\\s*(?:(\\d[\\d_]*)|["'\`]([^"'\`$]*)["'\`])`))
  return m ? (m[1] !== undefined ? m[1].replace(/_/g, "") : m[2]) : null
}
function resolveCron(expr, src, sha, file) {
  const tpl = expr.match(/^`([^`]*)`$/)
  if (tpl) {
    let unresolved = false
    const v = tpl[1].replace(/\$\{\s*([A-Za-z_$][\w$]*)\s*\}/g, (_, id) => constValue(sha, file, src, id) ?? ((unresolved = true), `\${${id}}`))
    return unresolved ? null : v
  }
  const lit = expr.match(/^["']([^"']*)["']$/)
  if (lit) return lit[1]
  if (/^[A-Z_][A-Z0-9_]*$/.test(expr)) return constValue(sha, file, src, expr)
  const t = expr.match(/^timings\.(\w+)$/)
  if (t) {
    const m = src.match(new RegExp(`const\\s+timings\\s*=\\s*\\{[\\s\\S]*?\\b${t[1]}\\s*:\\s*["'\`]([^"'\`]+)["'\`]`))
    if (m) return m[1]
  }
  return null
}
function jobsAt(sha) {
  const crons = new Map()
  const commands = new Map()
  const cronFiles = git("grep", "-l", "cron_string", sha, "--", "server/src")
    .split("\n")
    .filter(Boolean)
    .map((l) => l.slice(sha.length + 1))
    .filter((f) => !isTestFile(f))
  for (const f of cronFiles) {
    const src = readFile(sha, f) ?? ""
    for (const e of objectEntries(src)) {
      const props = topLevelProps(e.body)
      if (!props.cron_string || !props.handler) continue
      const computed = e.name.match(/^\[([A-Za-z_$][\w$]*)\]$/)
      const name = (computed && constValue(sha, f, src, computed[1])) ?? e.name
      crons.set(name, {
        name,
        dynamic: e.dynamic,
        file: f,
        cronExpr: props.cron_string,
        cron: resolveCron(props.cron_string, src, sha, f),
        tag: props.tag?.replace(/["']/g, "") ?? null,
        handler: props.handler.replace(/\s+/g, " ").slice(0, 160),
        handlerIds: (props.handler.match(/[A-Za-z_$][\w$]*/g) ?? []).filter((id) => !JS_WORDS.has(id)),
        handlerFiles: handlerFiles(sha, f, src, props.handler),
        raw: e.raw,
      })
    }
  }
  // jobs déclenchables à la demande : handlers de jobs.ts sans cron, et simpleJobDefinitions
  const jobsFile = "server/src/jobs/jobs.ts"
  const jobsSrc = readFile(sha, jobsFile) ?? ""
  for (const e of objectEntries(jobsSrc)) {
    const props = topLevelProps(e.body)
    if (props.handler && !props.cron_string && !e.dynamic && !crons.has(e.name))
      commands.set(e.name, {
        name: e.name,
        file: jobsFile,
        description: null,
        handlerIds: (props.handler.match(/[A-Za-z_$][\w$]*/g) ?? []).filter((id) => !JS_WORDS.has(id)),
        handlerFiles: handlerFiles(sha, jobsFile, jobsSrc, props.handler),
        raw: e.raw,
      })
  }
  const simpleFile = "server/src/jobs/simple-job-definitions.ts"
  const simpleSrc = readFile(sha, simpleFile) ?? ""
  const arr = simpleSrc.indexOf("simpleJobDefinitions")
  if (arr >= 0) {
    for (const m of simpleSrc.slice(arr).matchAll(/\{\s*fct:\s*([A-Za-z_$][\w$]*)\s*,\s*description:\s*(["'`])([\s\S]*?)\2/g)) {
      commands.set(m[1], { name: m[1], file: simpleFile, description: m[3].replace(/\s+/g, " "), handlerFiles: handlerFiles(sha, simpleFile, simpleSrc, m[1]), raw: m[0] })
    }
  }
  for (const c of commands.values()) {
    const ids = new Set([c.name, ...(c.handlerIds ?? [])])
    c.alsoCron = [...crons.values()].filter((k) => k.handlerIds.some((id) => ids.has(id))).map((k) => k.name)
  }
  // commandes CLI du serveur (yarn cli <commande>)
  const cli = new Map()
  const cliFile = "server/src/commands.ts"
  const cliSrc = readFile(sha, cliFile) ?? ""
  for (const m of cliSrc.matchAll(/\.command\(\s*["'`]([^"'`]+)["'`]/g)) {
    const desc = cliSrc.slice(m.index, m.index + 400).match(/\.description\(\s*["'`]([^"'`]+)["'`]/)
    cli.set(m[1], { name: m[1], file: cliFile, description: desc?.[1] ?? null, handlerFiles: [], raw: m[1] })
  }
  const declarationFiles = new Set([...cronFiles, jobsFile, simpleFile, cliFile])
  return { crons, commands, cli, declarationFiles }
}
const jobsCache = new Map()
const jobsAtCached = (sha) => {
  if (!jobsCache.has(sha)) jobsCache.set(sha, jobsAt(sha))
  return jobsCache.get(sha)
}
function diffJobs(parent, sha, changed) {
  const before = jobsAtCached(parent)
  const after = jobsAtCached(sha)
  const { fwd } = reverseGraph(sha, "server/src", SERVER_ALIASES)
  // implémentation modifiée : le fichier du handler, ou un fichier qu'il importe dans son propre
  // dossier (les utilitaires communs importés de plus loin marqueraient tous les jobs). Le fichier
  // qui déclare les crons (jobs.ts…) ne compte pas : seule la définition de l'entrée compte.
  // Portée : pour un handler sous server/src/jobs/<module>/, les fichiers de ce module qu'il importe
  // (transitivement) ; pour un handler ailleurs (services…), son seul fichier.
  const scopeOf = (f) => f.match(/^server\/src\/jobs\/[^/]+\//)?.[0] ?? null
  const touched = (files, declFile) => {
    const hits = new Set()
    for (const f of files) {
      if (f === declFile) continue
      if (changed.has(f)) hits.add(f)
      const scope = scopeOf(f)
      if (!scope) continue
      const seen = new Set([f])
      const queue = [f]
      while (queue.length) {
        for (const d of fwd.get(queue.shift()) ?? []) {
          if (seen.has(d) || !d.startsWith(scope)) continue
          seen.add(d)
          queue.push(d)
          if (changed.has(d)) hits.add(d)
        }
      }
    }
    return [...hits]
  }
  const res = (kind) => {
    const b = before[kind]
    const a = after[kind]
    const out = { added: [], removed: [], modified: [] }
    for (const [name, j] of a) {
      const { raw, handlerFiles: hf, handlerIds, ...pub } = j
      if (!b.has(name)) out.added.push(pub)
      else {
        const prev = b.get(name)
        const definitionChanged = prev.raw.replace(/\s+/g, " ") !== raw.replace(/\s+/g, " ")
        const implementation = touched(hf, j.file)
        if (definitionChanged || implementation.length)
          out.modified.push({
            ...pub,
            ...(kind === "crons" && prev.cron !== j.cron ? { cronBefore: prev.cron ?? prev.cronExpr } : {}),
            definitionChanged,
            implementationFiles: implementation,
          })
      }
    }
    for (const [name, j] of b) if (!a.has(name)) {
      const { raw, handlerFiles: hf, handlerIds, ...pub } = j
      out.removed.push(pub)
    }
    return out
  }
  const declarationFilesTouched = [...new Set([...before.declarationFiles, ...after.declarationFiles])].filter((f) => changed.has(f))
  return { crons: res("crons"), commands: res("commands"), cli: res("cli"), declarationFilesTouched }
}

// routes déclarées en direct dans Fastify (hors zRoutes) : lignes ajoutées / retirées du diff de server/src/http.
// Un enregistrement dont l'URL n'est pas littérale (boucle sur une constante…) part dans `dynamic`, à lire.
function rawServerRoutes(parentSha, sha) {
  const diff = git("diff", "-U0", parentSha, sha, "--", "server/src/http", ":(exclude)*.test.ts")
  const found = { "+": new Set(), "-": new Set() }
  const dynamic = []
  let file = null
  const REG = /\b[\w$]*(?:server|app|fastify|instance|router)\.(get|post|put|patch|delete|all|head)\s*(?:<[^>]*>)?\(\s*(?:["'`](\/[^"'`]*)["'`]|([A-Za-z_$][\w$.]*))/i
  for (const line of diff.split("\n")) {
    if (line.startsWith("--- a/")) file = line.slice(6)
    if (line.startsWith("+++ b/")) file = line.slice(6)
    if (!/^[+-](?![+-])/.test(line)) continue
    const sign = line[0]
    const reg = line.match(REG)
    if (reg) {
      if (reg[2]) found[sign].add(`${reg[1].toUpperCase()} ${reg[2]}`)
      else dynamic.push({ change: sign === "+" ? "ajout" : "retrait", file, line: line.slice(1).trim().slice(0, 160) })
      continue
    }
    const url = line.match(/\burl:\s*["'`](\/[^"'`]*)["'`]/)
    if (url) found[sign].add(url[1])
  }
  const added = [...found["+"]].filter((x) => !found["-"].has(x))
  const removed = [...found["-"]].filter((x) => !found["+"].has(x))
  return added.length || removed.length || dynamic.length ? { added, removed, dynamic } : null
}

// ---------------------------------------------------------------- modèles de messages (emails)

const TPL_DIR = "server/static/templates/"
const tplName = (f) => f.slice(TPL_DIR.length).replace(/\.ejs$/, "").replace(/\.mjml$/, "")
const isTemplateFile = (f) => f.startsWith(TPL_DIR) && f.endsWith(".ejs") && !f.startsWith(TPL_DIR + "partials/")
const isPartialFile = (f) => f.startsWith(TPL_DIR + "partials/") && f.endsWith(".ejs")
const templatesCache = new Map()
// modèles et partials d'un commit, avec les partials inclus (transitivement) par chaque modèle
function templatesAt(sha) {
  if (templatesCache.has(sha)) return templatesCache.get(sha)
  const files = listTree(sha, TPL_DIR).filter((f) => f.endsWith(".ejs"))
  const contents = readFiles(sha, files)
  const includes = new Map()
  for (const f of files) {
    const deps = new Set()
    for (const m of (contents.get(f) ?? "").matchAll(/include\(\s*["'`]([^"'`]+)["'`]/g)) {
      const target = path.posix.normalize(TPL_DIR + m[1] + (m[1].endsWith(".ejs") ? "" : ".ejs"))
      if (files.includes(target)) deps.add(target)
    }
    includes.set(f, deps)
  }
  const closure = (f, seen = new Set()) => {
    for (const d of includes.get(f) ?? []) if (!seen.has(d)) closure(d, seen.add(d))
    return seen
  }
  const templates = files.filter(isTemplateFile)
  const title = (f) => {
    const src = contents.get(f) ?? ""
    const m = src.match(/partials\/head["'`]\s*,\s*\{\s*title:\s*["'`]([^"'`]+)["'`]/) ?? src.match(/<mj-title>([^<]+)<\/mj-title>/) ?? src.match(/<title>([^<]+)<\/title>/)
    return m ? m[1].trim() : null
  }
  const res = { templates, partials: files.filter(isPartialFile), uses: new Map(templates.map((t) => [t, closure(t)])), title }
  templatesCache.set(sha, res)
  return res
}
// fichiers du serveur qui envoient un modèle (référence à son nom)
function templateCallers(sha, name) {
  try {
    return git("grep", "-l", "-F", name, sha, "--", "server/src", ":(exclude)*.test.ts", ":(exclude)**/__snapshots__/**")
      .split("\n")
      .filter(Boolean)
      .map((l) => l.slice(sha.length + 1))
      .slice(0, 5)
  } catch {
    return []
  }
}
function diffTemplates(parentSha, sha, nameStatus) {
  const changed = nameStatus.filter((f) => f.path.startsWith(TPL_DIR) || f.oldPath?.startsWith(TPL_DIR))
  if (!changed.length) return null
  const before = templatesAt(parentSha)
  const after = templatesAt(sha)
  const describe = (t, at, snap) => ({ name: tplName(t), title: snap.title(t), file: t, sentBy: templateCallers(at, tplName(t).split("/").pop()) })
  const added = after.templates.filter((t) => !before.templates.includes(t)).map((t) => describe(t, sha, after))
  const removed = before.templates.filter((t) => !after.templates.includes(t)).map((t) => describe(t, parentSha, before))
  const changedPartials = changed.filter((f) => isPartialFile(f.path)).map((f) => f.path)
  const partials = changedPartials.map((p) => {
    const users = after.templates.filter((t) => after.uses.get(t).has(p))
    const except = after.templates.filter((t) => !users.includes(t)).map(tplName)
    return { name: tplName(p).replace(/^partials\//, ""), status: nameStatus.find((f) => f.path === p).status, usedBy: users.length, total: after.templates.length, allTemplates: except.length === 0, except: except.length <= 3 ? except : null }
  })
  const modified = []
  for (const t of after.templates) {
    if (!before.templates.includes(t)) continue
    const direct = changed.some((f) => f.path === t && f.status !== "A")
    const via = changedPartials.filter((p) => after.uses.get(t).has(p)).map((p) => tplName(p).replace(/^partials\//, ""))
    if (direct || via.length) modified.push({ name: tplName(t), title: after.title(t), file: t, direct, viaPartials: via })
  }
  const directOnly = modified.filter((m) => m.direct)
  const existing = after.templates.filter((t) => before.templates.includes(t))
  const untouched = existing.filter((t) => !modified.some((m) => m.file === t)).map(tplName)
  return {
    total: after.templates.length,
    added,
    removed,
    partials,
    // tous les modèles existants modifiés (directement ou par un partial) : ne pas les lister un par un
    allModified: modified.length > 0 && modified.length === after.templates.filter((t) => before.templates.includes(t)).length,
    modifiedCount: modified.length,
    // modèles existants non modifiés, quand il y en a 3 au plus : écrire « tous les modèles sauf … »
    notModified: modified.length && untouched.length && untouched.length <= 3 ? untouched : null,
    // modifiés directement (leur fichier change), avec les appelants pour situer l'email
    modifiedDirect: directOnly.map((m) => ({ ...m, sentBy: directOnly.length <= 10 ? templateCallers(sha, m.name) : [] })),
    // modifiés seulement par un partial : nombre, liste seulement s'il y en a peu
    modifiedViaPartialsOnly: modified.filter((m) => !m.direct).length,
    modifiedViaPartialsList: modified.filter((m) => !m.direct).length <= 5 ? modified.filter((m) => !m.direct).map((m) => m.name) : null,
  }
}

// ---------------------------------------------------------------- analyse par PR

const TYPE_RE = /^\s*(\w+)(?:\(([^)]*)\))?!?\s*:/
function analyse(pr) {
  const sha = pr.mergeCommit?.oid
  const base = { number: pr.number, title: pr.title, url: pr.url, author: pr.author?.login ?? null, mergedAt: pr.mergedAt, mergedAtParis: toParisIso(new Date(pr.mergedAt)), sha, labels: (pr.labels ?? []).map((l) => l.name) }
  const t = pr.title.match(TYPE_RE)
  base.type = t ? t[1].toLowerCase() : "autre"
  base.scope = t?.[2] ?? null
  base.issues = [...new Set([...pr.title.matchAll(/#(\d+)/g), ...(pr.body ?? "").matchAll(/(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s+(?:[\w-]+\/[\w-]+)?#(\d+)/gi)].map((m) => Number(m[1])))].filter((n) => n !== pr.number)
  base.body = (pr.body ?? "").slice(0, 4000)
  if (!sha) {
    warn(`PR #${pr.number} sans commit de merge connu`)
    return base
  }
  try {
    git("cat-file", "-e", `${sha}^{commit}`)
  } catch {
    warn(`commit ${sha.slice(0, 9)} de la PR #${pr.number} absent du clone (git fetch ?)`)
    return base
  }
  const parent = `${sha}^1`
  const parentSha = git("rev-parse", parent).trim()
  const nameStatus = git("diff", "--name-status", "-M", parentSha, sha)
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      const [st, a, b] = l.split("\t")
      return { status: st[0], path: b ?? a, oldPath: b ? a : null }
    })
  const stat = git("diff", "--shortstat", parentSha, sha).trim()
  base.diffstat = stat
  base.files = nameStatus
  const changed = new Set(nameStatus.flatMap((f) => [f.path, f.oldPath]).filter(Boolean))

  // routes API
  if (nameStatus.some((f) => /^shared\/src\/(routes|security)\//.test(f.path) || /^shared\/src\/(routes|security)\//.test(f.oldPath ?? ""))) {
    const before = routesAt(parentSha)
    const after = routesAt(sha)
    if (before && after) base.apiRoutes = diffRoutes(before, after)
    else {
      // repli : lignes `path: "..."` ajoutées / retirées dans les fichiers de routes (sécurité inconnue)
      const diff = git("diff", "-U0", parentSha, sha, "--", "shared/src/routes")
      const plus = new Set([...diff.matchAll(/^\+\s*path:\s*["'`]([^"'`]+)["'`]/gm)].map((m) => m[1]))
      const minus = new Set([...diff.matchAll(/^-\s*path:\s*["'`]([^"'`]+)["'`]/gm)].map((m) => m[1]))
      base.apiRoutes = {
        error: "évaluation impossible (dépendances du commit absentes des node_modules du clone) : liste déduite du diff, méthode et sécurité à lire",
        fromDiff: { added: [...plus].filter((x) => !minus.has(x)), removed: [...minus].filter((x) => !plus.has(x)) },
      }
    }
  }
  // configuration d'environnement : crons construits depuis une variable (cycle de journée…), feature flags
  const configFiles = nameStatus.map((f) => f.path).filter((f) => /^\.infra\/.*(env|vault|compose)|^server\/src\/config\.ts$|(^|\/)\.env/.test(f))
  if (configFiles.length) base.configFilesTouched = configFiles
  if (nameStatus.some((f) => f.path.startsWith("server/src/http/"))) {
    const raw = rawServerRoutes(parentSha, sha)
    if (raw) base.serverRawRoutes = raw
  }
  const handlers = nameStatus.filter((f) => /^ui\/app\/.*\/route\.(t|j)sx?$/.test(f.path))
  if (handlers.length)
    base.nextRouteHandlers = handlers.map((f) =>
      f.status === "D" ? { ...nextRouteHandlers(parentSha, f.path), status: "supprimée" } : { ...nextRouteHandlers(sha, f.path), status: { R: "renommée", A: "ajoutée", M: "modifiée" }[f.status] ?? f.status }
    )

  // pages UI
  const uiChanged = nameStatus.filter((f) => f.path.startsWith("ui/") || f.oldPath?.startsWith("ui/"))
  if (uiChanged.length) {
    const pBefore = pagesAt(parentSha)
    const pAfter = pagesAt(sha)
    const added = [...pAfter.keys()].filter((u) => !pBefore.has(u))
    const removed = [...pBefore.keys()].filter((u) => !pAfter.has(u))
    const pageDirs = new Set([...pAfter.values()].map((f) => path.posix.dirname(f)))
    const modified = new Map()
    const transverse = []
    const otherUi = []
    for (const f of uiChanged) {
      if (f.status === "D" || isTestFile(f.path)) continue
      if (!SRC_EXT.test(f.path) || /\/route\.(t|j)sx?$/.test(f.path)) {
        if (/\/route\.(t|j)sx?$/.test(f.path)) continue // dans nextRouteHandlers
        otherUi.push(f.path)
        continue
      }
      const hitAll = pagesImpactedBy(sha, f.path, pAfter)
      const hit = hitAll.filter((u) => !added.includes(u))
      if (!hit.length) {
        if (!hitAll.length) otherUi.push(f.path) // sinon : fichier propre à une page ajoutée
        continue
      }
      // direct : fichier dont la page « propriétaire » (dossier de page.tsx le plus proche) est cette page
      let owner = path.posix.dirname(f.path)
      while (owner.startsWith("ui/app") && !pageDirs.has(owner)) owner = path.posix.dirname(owner)
      const direct = (url) => owner === path.posix.dirname(pAfter.get(url))
      if (hit.length > TRANSVERSE_THRESHOLD) {
        transverse.push({ file: f.path, pages: hit.length })
        for (const u of hit.filter(direct)) (modified.get(u) ?? modified.set(u, { direct: [], indirect: [] }).get(u)).direct.push(f.path)
        continue
      }
      for (const u of hit) {
        const m = modified.get(u) ?? modified.set(u, { direct: [], indirect: [] }).get(u)
        ;(direct(u) ? m.direct : m.indirect).push(f.path)
      }
    }
    base.uiPages = {
      added: added.map((u) => ({ url: u, zone: zoneOf(u), file: pAfter.get(u) })),
      removed: removed.map((u) => ({ url: u, zone: zoneOf(u), file: pBefore.get(u) })),
      modified: [...modified].sort(([a], [b]) => a.localeCompare(b)).map(([url, v]) => ({ url, zone: zoneOf(url), file: pAfter.get(url), direct: v.direct, indirect: v.indirect })),
      transverse,
      otherUiFiles: otherUi,
    }
  }

  // modèles de messages
  const tpl = diffTemplates(parentSha, sha, nameStatus)
  if (tpl) base.messageTemplates = tpl

  // crons et jobs
  if (nameStatus.some((f) => f.path.startsWith("server/src/") || f.oldPath?.startsWith("server/src/"))) {
    const j = diffJobs(parentSha, sha, changed)
    const empty = (d) => !d.added.length && !d.removed.length && !d.modified.length
    if (!empty(j.crons) || !empty(j.commands) || !empty(j.cli) || j.declarationFilesTouched.length) base.jobs = j
  }
  return base
}

mkdirSync(WORK, { recursive: true })
const analysed = prs.map((pr) => {
  process.stderr.write(`#${pr.number} `)
  return analyse(pr)
})
process.stderr.write("\n")

const result = {
  repo: GH_REPO,
  generatedAt: toParisIso(now),
  week: { reference: ref, defaultRule, monday, sunday: addDays(monday, 6), start: startIso, end: endIso, partial },
  counts: Object.fromEntries(Object.entries(analysed.reduce((acc, p) => ({ ...acc, [p.type]: (acc[p.type] ?? 0) + 1 }), {})).sort()),
  prs: analysed,
  directCommits,
  warnings: WARNINGS,
}
const json = JSON.stringify(result, null, 2)
if (args.out && args.out !== true) {
  writeFileSync(args.out, json)
  console.error(`écrit : ${args.out} (${analysed.length} PR, ${directCommits.length} commit(s) direct(s), ${WARNINGS.length} avertissement(s))`)
} else process.stdout.write(json)
