import "./browser-self";
import { strict as assert } from "node:assert";
import { ConfigManager } from "@runelite/client/config/ConfigManager";
import { CLIENT_TOKEN, PluginInjector } from "@runelite/client/plugins/PluginInjector";
import { ClientToolbar } from "@runelite/client/ui/ClientToolbar";

require.extensions[".glsl"] = module => { module.exports = ""; };
const { BugReportPlugin } = require("../game/plugins/bugreport/BugReportPlugin") as typeof import("../game/plugins/bugreport/BugReportPlugin");
let clientReads = 0;

const plugin = new PluginInjector(new ConfigManager(undefined))
    .provide(CLIENT_TOKEN, new Proxy({}, { get() { clientReads++; } }))
    .provide(ClientToolbar, new ClientToolbar())
    .runWith(() => new BugReportPlugin());
assert.equal(plugin.getState().includeDiagnostics, true);
plugin.setDescription("The gate is stuck");
plugin.setIncludeDiagnostics(false);
let target = "";
Object.assign(globalThis, { window: { open(url: string) { target = url; } } });
plugin.openIssue();
assert.equal(clientReads, 0);
const params = new URL(target).searchParams;
assert.equal(params.get("description"), "The gate is stuck");
assert.equal(params.get("diagnostics"), "");
