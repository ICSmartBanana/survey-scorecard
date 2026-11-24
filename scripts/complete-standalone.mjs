#!/usr/bin/env node
/**
 * Docker build helper: Next.js output file tracing copies only the files it sees being loaded from each
 * package in .next/standalone/node_modules. It misses files selected by some package.json "exports"
 * conditions (e.g. "module-sync", used by a dependency of exceljs), which breaks the externalized
 * document readers at runtime. This copies the complete package for every package tracing included.
 *
 *   node scripts/complete-standalone.mjs [projectDir]   (after `BUILD_STANDALONE=1 next build`)
 */
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(process.argv[2] ?? ".");
const srcModules = path.join(root, "node_modules");
const outModules = path.join(root, ".next", "standalone", "node_modules");
if (!fs.existsSync(outModules)) {
  console.error(`No ${outModules} — run BUILD_STANDALONE=1 next build first.`);
  process.exit(1);
}
if (fs.lstatSync(outModules).isSymbolicLink()) {
  console.log("standalone node_modules is a symlink (dev setup); nothing to do.");
  process.exit(0);
}

// Next.js traces its own runtime precisely (and the full packages are large); typescript is only probed for.
const SKIP = (pkg) => pkg === "next" || pkg.startsWith("@next/") || pkg === "typescript";
let completed = 0;
/** Packages directly inside a node_modules dir (handles @scope/name), as paths relative to that dir. */
function packagesIn(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!e.isDirectory() || e.name === ".bin") continue;
    if (e.name.startsWith("@")) {
      for (const s of fs.readdirSync(path.join(dir, e.name), { withFileTypes: true })) if (s.isDirectory()) out.push(path.join(e.name, s.name));
    } else out.push(e.name);
  }
  return out;
}

function complete(outDir, srcDir) {
  for (const pkg of packagesIn(outDir)) {
    const from = path.join(srcDir, pkg);
    const to = path.join(outDir, pkg);
    if (SKIP(pkg.split(path.sep).join("/")) || !fs.existsSync(path.join(from, "package.json"))) continue;
    // Copy the package itself; nested node_modules are handled recursively so only traced ones are added.
    fs.cpSync(from, to, { recursive: true, dereference: true, filter: (p) => path.relative(from, p).split(path.sep)[0] !== "node_modules" });
    completed++;
    const nestedOut = path.join(to, "node_modules");
    if (fs.existsSync(nestedOut)) complete(nestedOut, path.join(from, "node_modules"));
  }
}

complete(outModules, srcModules);
console.log(`Completed ${completed} traced packages in ${path.relative(root, outModules)}.`);
