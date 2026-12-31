# SolidCraft account MCP

This downstream integration brings the WebOS account editor to SolidCraft 0.77.0.
Use the viewer files and QCodex application pinned in the target WebOS release.
The WebOS host supplies the signed-in
window, Files and the local editor bridge. Browser actions run in that
window. The model provider receives a tool declaration and tool results.
No desktop control socket or API key belongs in this component.

## Build and check

Build with Rust 1.100.1 and wasm-bindgen 0.2.129. The geometry crates use several GiB each. Limit concurrent compilation on shared machines and build the desktop and browser targets separately. WebOS deploys an isolated account frame with usage statistics disabled. Its loader reads a compiled module, passes it to the workers and keeps the account catalog restricted to eight tools. The independent CLI exposes the full list with `--all-tools`.


```sh
umask 077
export CARGO_BUILD_JOBS=2 CARGO_PROFILE_DEV_DEBUG=0 CARGO_PROFILE_TEST_DEBUG=0 CARGO_INCREMENTAL=0
export CARGO_TARGET_DIR="$PWD/target/naked-builder"
mkdir -p "$CARGO_TARGET_DIR/solidcraft"
export SOLIDCRAFT_TOOLS="$CARGO_TARGET_DIR/solidcraft/mcp-tools.json"
cargo test --locked -p solidcraft-mcp --lib webos
cargo run --locked -p solidcraft-mcp --example webos_tools > "$SOLIDCRAFT_TOOLS"
cargo check --locked -p solidcraft-web --target wasm32-unknown-unknown --no-default-features --features profile,mesh-convert,cadir,solidcore
# WEBOS points to the matching WebOS checkout with qcodex populated.
export CRAFT_CHAT="$WEBOS/assembly/viewer/craft-chat.mjs"
export CRAFT_STORAGE="$WEBOS/assembly/viewer/craft-account-storage.mjs"
export CRAFT_MCP="$WEBOS/apps/qcodex/app-mcp.mjs"
node --test webos/chat-editor.test.mjs
```

The three host tests need the viewer sources, terminal and generated registry.
Check that none were skipped. Compare the generated UTF-8 array with the signed registry at
`solidcraft/mcp-tools.json`. Keep the signed registry unchanged in a viewer-only update. Package the adapter with the matching account
WASM and loader.

## Scope and discovery

The native JSON-RPC server exposes a headless session or an app backend. Its regular control channel includes files, plugins and other operations outside an account design. Account mode keeps the standalone JavaScript API disabled. The generator calls the headless server's `tools/list` and filters whole native definitions. It preserves the title, description, annotations and input schema. Native descriptions describe a wider desktop scope. Publish the following limits to the caller.

* `execute` allows `sketch.create` with XY, XZ or YZ, `sketch.rectangle.two_point` with two numeric points, `sketch.finish`, positive numeric `solid.extrude` distance, `timeline.edit` of one numeric feature's `extent.distance`, `view.front`, `view.isometric`, `edit.undo` and `edit.redo`. The view and history commands take empty parameters. Browser qcodex uses the dedicated undo and redo tools for shared history and declines history aliases inside execute.
* `inspect_design`, `measure`, `undo` and `redo` use the native MCP dispatcher. The scoped backend reaches the same `SolveApp::run` and `Session::execute` as manual commands. The caller cannot supply a control method. A person's selection is temporarily set aside during dispatch. Camera commands explicitly change the shared visible view.
* `new_design {}` opens a new unsaved part. A new design can also have a title, for example `{"name":"Harbor"}`. The title has a 240-byte UTF-8 limit. Folder separators, control characters, directional overrides and leading or trailing whitespace are refused. The title can survive a later Save As. The editor ignores new-design settings when loading existing bytes.
* With the matching WebOS desktop and QCodex bridge, a second `new_design` opens a separate editor. It leaves the existing edits and undo history in the first editor. QCodex can transfer its single writer only after a new authorization and verification of both editors. Only the current conversation's unchanged, unsaved drafts appear in `execute` with `{"command":"document.list","params":{}}`. Use `{"command":"document.activate","params":{"document_id":"ID"}}` with the returned draft ID. These two calls run in the account host. It sends no control token or private window identifier to the model.
* `open {path}` requires an exact relative account `.sc` path. It can reuse the editor for its pinned file version. The paired WebOS desktop and QCodex bridge can also switch from a linked saved design to an unchanged file this conversation already opened or saved. Each switch needs a new authenticated request and a current Files revision. The standalone server still requires disconnection for a file open. `save {}` uses the current file. A fresh design uses the first available title-based name in the account root. A different `save {path}` creates a new file exclusively. After a confirmed save, open the file by path to resume it. A sibling draft keeps its own ID until it is saved, changed outside the link or disconnected. There are no format overrides or import options.
* Other native tools are omitted. `version`, `list_commands`, `describe_command` and `skill_reference` describe a broader installation. `batch`, `set_parameter` and `check_parameters` need separate mutation policies. `body_topology` needs additional inspection commands. `screenshot`, `compare_picture`, `export` and `crash_reports` can access files or private UI data. `running`, `pending` and `cancel` refer to the desktop control queue. Cancellation here uses the host signal and check callback. No plugin discovery.

## Browser integration

`assembly/viewer/solidcraft-app.mjs` supplies the private editor to
`mountCraftAccount`. The host registers it only for an authenticated
account. Use the eight `mcp__solidcraft__<function>` tools. The window
keeps its existing manual commands. The model cannot select the private
writer as an ordinary Desktop command.

Before running a mutation, check the link and inspect the design. A human
edit invalidates outstanding arguments. Another `inspect_design` can read a
newer revision of the same design while the owner, workspace, instance,
document and original file version still match. A stale operation consumes
its grant. The edit is never replayed automatically.

A confirmed save retires this writer. The host compares the bytes and
the Files receipt, checks that the editor adopted the target and verifies
the saved version before reporting success. Open the saved design again
to continue. If confirmation is lost, look in Files before starting
another write.

## Synthetic plate

Start with a fresh design. Inspect first. Call `execute` with these native argument objects in order.

```json
[
  {"command":"sketch.create","params":{"plane":"XY"}},
  {"command":"sketch.rectangle.two_point","params":{"p0":[0,0],"p1":[80,50]}},
  {"command":"sketch.finish"},
  {"command":"solid.extrude","params":{"distance":8}},
  {"command":"view.front"},
  {"command":"view.isometric"}
]
```

Keep the returned extrusion feature ID. Check `measure {}` for one closed solid, bounding extents 80 × 50 × 8 mm and volume 32,000 mm³. Save to `Documents/Plate.sc`, close or unlink and reopen it. Measure again. Use `execute` with `command` set to `timeline.edit` and `params` set to `{"feature":ID,"set":{"extent.distance":10}}`, substituting the numeric ID. Save to `Documents/Copy.sc`. Independently reopen both files, compare extents and volumes (40,000 mm³ for the copy) and verify both hashes, including the original hash from before the edit.

The Rust tests exercise real geometry, file bytes and history. The Node fixtures simulate the frame and Files service. They do not prove browser rendering, live Desktop registration, manual input in a real window or QCodex inference.

## Check two designs

1. Start two parts with the same title and record both IDs. Build the first part before creating the second. Leave both unsaved.
2. Switch to the first part by ID. Inspect and measure it. Save it with no path. An empty account folder should now contain `Harbor.sc`.
3. List the drafts. Select the remaining ID, inspect the second part and measure it. Save it without a path and check for `Harbor 2.sc`. Both internal titles should still read Harbor.
4. Reopen each file in a fresh session. Compare the measured dimensions with each requested design. Repeat with an existing file to check the automatic name skips it.

A human can select another editor in Apps. A stopped session, replaced editor, changed owner or new conversation cannot use a previous draft ID to attach. The model sees only the drafts it created in this conversation. Each selection still requires its own authenticated request.

## Compatibility with final format 108

A design from a finalized format 108 build can have fields that the earlier 0.77 pending format did not know. This build uses the newer-file reader for that case. It retains the finalized header for subsequent saves. Check the result in the version that authored the design. The older editor cannot edit an unknown feature.

## Earlier verification

The account adapter passed 26 Node checks with the WebOS bridge and
terminal registry loaded. This includes a stale human edit followed by
a fresh inspection, a repeated operation, a replaced file, a lost save
receipt and a different document under the same window.

In an isolated Chromium session with software rendering, both mouse
and keyboard input and scripted tool calls produced parts in the real
account editor. The WebOS test double stored the bytes in memory.
The model, live billing, physical phone and production GPU paths still
need separate verification.
