// Inventaire des routes API déclarées dans shared/src/routes (zRoutes) d'un instantané du repo.
// Usage : <repo>/node_modules/.bin/tsx routes-dump.mts <dossier contenant shared/>
// Sortie : JSON [{ method, path, auth, access, resources }] sur stdout.
import path from "node:path"
import { pathToFileURL } from "node:url"

const root = process.argv[2]
if (!root) {
  console.error("usage: tsx routes-dump.mts <dossier contenant shared/>")
  process.exit(2)
}

const { zRoutes } = await import(pathToFileURL(path.join(root, "shared/src/routes/index.ts")).href)
const out: Array<Record<string, unknown>> = []
for (const [method, routes] of Object.entries(zRoutes as Record<string, Record<string, any>>)) {
  for (const [routePath, def] of Object.entries(routes)) {
    const s = def?.securityScheme ?? null
    out.push({
      method: method.toUpperCase(),
      path: def?.path ?? routePath,
      auth: s?.auth ?? null,
      access: s?.access ?? null,
      resources: s ? Object.keys(s.resources ?? {}) : [],
    })
  }
}
process.stdout.write(JSON.stringify(out))
