# TSPS client plugins

Browse the [catalogue](catalogue.json) or [contribute a plugin](CONTRIBUTING.md). Each [plugin folder](plugins/) contains its source, documentation and any assets, tests and hub icon. Common helpers live in [shared](shared/).

Open **Configuration → Plugin hub**, find a plugin and select **Install**. Switch to **All plugins** and turn it on. The client selects which plugins are installed and enabled by default. Removing a plugin keeps its settings.

- [Optimal Quest Guide](plugins/optimalquestguide) tracks progress in wiki order. It works without a service.
- [Quest Helper](plugins/questhelper) gives step-by-step directions. Most guides require the Quest Helper bridge.
- [Isometric Camera](plugins/isometric) switches to a diagonal view and rotates in quarter turns.

## Releases

GitHub Actions checks each PR against a pinned TSPS client. On main it builds the
plugins, loads every entry, signs the catalogue and publishes a [GitHub Release](https://github.com/RSPSApp/tsps-client-plugins/releases).
The same packages and assets are mirrored on `packages-v2` because browsers cannot
read GitHub release redirects cross-origin. No additional service is required.

Compatible clients check the signed catalogue on startup. They verify each package
before importing it. If the catalogue is unavailable, the client starts without hub plugins. Updates to plugin
code and new plugins using existing client APIs do not need a client build. See
[local preview and tests](CONTRIBUTING.md#test-locally).

The publishing job signs with the repository secret `PLUGIN_SIGNING_KEY` (P-256 PKCS#8).
The verification key is shipped with TSPS. Rotate it in coordination with a client release.
Treat merges to main and workflow edits as client code releases. Plugins run with the
same access as the game client. To roll back, revert the source change on main and let
the checks publish a new signed build. Never force-push the mirror.

The hub reads card icons directly from this repository at the reviewed revision. Plugins without an icon share one [placeholder](missingicon.png) from [RuneLite](https://runelite.net/img/plugin-hub/missingicon.png). The [RuneLite Plugin Hub](https://github.com/runelite/plugin-hub) identifies the upstream repositories and revisions. See each ICON.md for the source and licence. TSPS code is covered by [LICENSE](LICENSE) with upstream notices retained in the plugin directories.
