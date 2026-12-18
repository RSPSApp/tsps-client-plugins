// Keep game state, React, the injector and renderer-owned
// singletons in the client. Every plugin entry is a separate, lazy package.
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, cpSync, existsSync, realpathSync, mkdtempSync, rmSync } from "node:fs";
import { resolve, relative, dirname, join } from "node:path";
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import "./check.mjs";

const client = resolve(process.argv[2]);
const out = resolve(process.argv[3] ?? join(client, ".plugin-preview"));
const require = createRequire(join(client, "package.json"));
const { build } = require("esbuild");
const catalogue = JSON.parse(readFileSync("catalogue.json"));
// Mirror the client import layout without overwriting the developer's checkout.
const scratch = mkdtempSync(join(realpathSync(tmpdir()), "plugin-build-"));
process.on("exit", () => rmSync(scratch, { recursive: true, force: true }));
const root = join(scratch, "game/plugins");
cpSync("plugins", root, { recursive: true, filter: file => !file.endsWith("/tests") });
cpSync("shared", root, { recursive: true });
cpSync("catalogue.json", join(root, "hub-catalogue.json"));
const entries = new Map(catalogue.plugins.map(p => [join(root, p.directory, p.entry), p.id]));
const shared = new Set(["attacktimer/attackTimerState",
    "shortestpath/pathfinder/WorkerSearchBackend", "osrstranslate/workerLoadFiles",
    "puzzlesolver/solver/PuzzleSolveBackend", "hd/HdWireframe", "shaderfx/ShaderFxState",
    "hdps/src/HdosMapMetadata", "hdps/src/HdpsCacheOffer", "hdps/src/HdpsEnvironmentDefaults",
    "hdps/src/HdpsUnderwaterShader"]);
function shader(file) {
    const source = readFileSync(file, "utf8");
    return source.replace(/^\s*#include "([^"]+)";/gm, (_, name) => {
        const target = resolve(dirname(file), name);
        return shader(existsSync(target) ? target : resolve(client, relative(scratch, target)));
    });
}
const api = new Set();
const options = {
    absWorkingDir: client, nodePaths: [join(client, "node_modules")], tsconfig: join(client, "tsconfig.json"), platform: "browser", target: "es2020", format: "cjs", bundle: true,
    supported: { "dynamic-import": false }, jsx: "automatic", minify: true, write: false, metafile: true, logLevel: "silent",
    define: { "process.env.NODE_ENV": '"production"', "process.env.PUBLIC_URL": "pluginBase" },
    loader: { ".png": "dataurl", ".jpg": "dataurl", ".webp": "dataurl", ".glsl": "text" },
    plugins: [{ name: "client-api", setup(ctx) {
        ctx.onResolve({filter: /.*/}, ({path, resolveDir, kind, pluginData}) => {
            if (pluginData === "host" || resolveDir.startsWith(client + "/") || kind === "entry-point" || resolveDir.includes("/node_modules/")) return;
            if (path.startsWith("@runelite/")) path = join(scratch, path.slice(1));
            if (path.startsWith(".") || path.startsWith("/")) {
                const file = resolve(resolveDir, path);
                const local = relative(root, file);
                if (entries.has(file) && !resolveDir.startsWith(dirname(file))) return { path: "plugin:" + entries.get(file), external: true };
                if (!local.startsWith("../") && !shared.has(local) &&
                    (existsSync(join(root, local.split("/")[0])) || local === "hub-catalogue.json")) return;
                path = relative(scratch, file);
                if (path.startsWith("runelite/api/gameval/") || path.endsWith(".json")) {
                    return ctx.resolve(resolve(client, path), { kind, resolveDir: client, pluginData: "host" });
                }
            }
            if (path === "jszip" || path === "gl-matrix") return;
            api.add(path);
            return { path, external: true };
        });
        ctx.onLoad({filter: /\.glsl$/}, ({path}) => ({ loader: "text", contents: shader(path) }));
        ctx.onLoad({filter: /\.css$/}, ({path}) => ({
            loader: "js",
            contents: `if(typeof document!=="undefined"){const style=document.createElement("style");style.textContent=${JSON.stringify(readFileSync(path,"utf8"))};document.head.append(style);}`,
        }));
    }}],
};
mkdirSync(out, { recursive: true });
const packages = [];
for (const plugin of catalogue.plugins) {
    const entry = join(root, plugin.directory, plugin.entry);
    const result = await build({ ...options, entryPoints: [entry], logLevel: "warning" });
    assert.equal(result.outputFiles.length, 1, plugin.id);
    const code = result.outputFiles[0].text;
    assert.doesNotMatch(code, /#include\s+["<]/, plugin.id + " has unresolved shader includes");
    const deps = [...new Set(Object.values(result.metafile.outputs)[0].imports.map(i => {
        assert.equal(i.kind, "require-call", i.path);
        return i.path;
    }))].sort();
    const source = `export default function(require, pluginBase) { const module = {exports:{}};\n${code}\nreturn module.exports; }\n`;
    const sha256 = createHash("sha256").update(source).digest("hex");
    writeFileSync(join(out, plugin.id + ".mjs"), source);
    if (plugin.icon) cpSync(join(root, plugin.directory, "icon.png"), join(out, "icons", plugin.id + ".png"));
    const assets = join("plugins", plugin.directory, "assets");
    if (existsSync(assets)) cpSync(assets, join(out, plugin.directory), { recursive: true });
    packages.push({ ...plugin, sha256, deps });
}
cpSync("missingicon.png", join(out, "missingicon.png"));
const interfaces = [...api].sort();
const apiPath = new URL("./client-api.json", import.meta.url);
if (process.argv.includes("--record-api")) writeFileSync(apiPath, JSON.stringify(interfaces, null, 2) + "\n");
const allowed = new Set(JSON.parse(readFileSync(apiPath)));
for (const name of interfaces) assert(allowed.has(name), "Requires new client API: " + name);
writeFileSync(join(out, "catalogue.json"), JSON.stringify({ api: 2, plugins: packages }) + "\n");
console.log("Built", packages.length, "packages against", interfaces.length, "client modules");
