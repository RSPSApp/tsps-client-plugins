// Only icons also used in the sidebar are needed in the client.
import "./check.mjs";
import { readFileSync, copyFileSync, cpSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";

const client = process.argv[2];
assert.ok(client && existsSync(join(client, "runelite/client/plugins/Plugin.ts")), "Expected path to tsps/client");
const target = join(client, "game/plugins");
const tests = new Set();
const catalogue = JSON.parse(readFileSync("catalogue.json", "utf8"));
for (const {directory, sidebarIcon} of catalogue.plugins) {
    const source = join("plugins", directory);
    for (const file of readdirSync(source)) {
        if (file === "tests") {
            for (const test of readdirSync(join(source, file))) {
                assert.ok(test.endsWith(".test.ts") && !tests.has(test), test);
                tests.add(test);
                copyFileSync(join(source, file, test), join(client, "tests", test));
            }
        } else if (file !== "ICON.md" && (file !== "icon.png" || sidebarIcon)) {
            // The host reads the HD switch before the downloaded code can run.
            if (directory === "hd" && file === "HdWireframe.ts"
                && existsSync(join(target, directory, file))) continue;
            cpSync(join(source, file), join(target, directory, file), { recursive: true });
        }
    }
}
cpSync("tests", join(client, "tests"), { recursive: true });
cpSync("shared", target, { recursive: true });
copyFileSync("catalogue.json", join(target, "hub-catalogue.json"));
console.log("Staged " + tests.size + " tests");
