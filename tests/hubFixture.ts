import { registerHubRelease } from "@runelite/client/plugins/hub";
import catalogue from "../game/plugins/hub-catalogue.json";

// The integration test runner stages hub sources outside the client checkout.
const revision = "a".repeat(40);
registerHubRelease({
    api: 2, revision, build: revision, preview: false,
    base: "https://raw.githubusercontent.com/RSPSApp/tsps-client-plugins/" + revision,
    plugins: catalogue.plugins.map(item => ({ ...item, sha256: "0".repeat(64), deps: [] })),
    load: async item => require(`../game/plugins/${item.directory}/${item.entry}`)[item.entry],
});
