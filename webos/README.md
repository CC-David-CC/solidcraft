# SolidCraft account MCP

This adapter targets CC-David-CC/solidcraft at `3d0584e96cef56ba127ed9eb05cc7e44916d414e` on `webos/solidcraft-mcp`. The host reference is WebOS `d962019a05790a475d6e72ffe05a90e4467e1b23`. The host owns registration, authenticated Files, links, and the browser frame. This directory has no server, control socket or credentials.

## Build and check

Run from the repository root with Rust 1.99.1 and at least 3 GiB available. Limit concurrent work on shared machines. The private build used a Cargo home with `profile.dev.opt-level` and `profile.dev.package."*".opt-level` both set to zero. Cargo's test profile inherits these settings.

```sh
umask 077
export CARGO_BUILD_JOBS=2 CARGO_PROFILE_DEV_DEBUG=0 CARGO_PROFILE_TEST_DEBUG=0 CARGO_INCREMENTAL=0
export CARGO_TARGET_DIR="$PWD/target/naked-builder"
mkdir -p "$CARGO_TARGET_DIR/solidcraft"
export SOLIDCRAFT_TOOLS="$CARGO_TARGET_DIR/solidcraft/mcp-tools.json"
cargo test --locked -p solidcraft-mcp --lib webos
cargo run --locked -p solidcraft-mcp --example webos_tools > "$SOLIDCRAFT_TOOLS"
cargo check --locked -p solidcraft-web --target wasm32-unknown-unknown
node --test webos/chat-editor.test.mjs
```

Set `CRAFT_CHAT` and `CRAFT_STORAGE` to the reference viewer's `craft-chat.mjs` and `craft-account-storage.mjs` and `CRAFT_MCP` to the peer's `craft-mcp.mjs` before the Node run for the three host tests. They skip without their inputs. Node 24 works. The generated UTF-8 array goes in the browser build as `solidcraft/mcp-tools.json`. Package `chat-editor.mjs` alongside it. Build the account WASM from this branch. An older frame cannot admit the new packet.

## Scope and discovery

The native JSON-RPC server exposes a headless session or an app backend. Its regular control channel includes files, plugins and other operations outside an account design. Account mode keeps the standalone JavaScript API disabled. The generator calls the headless server's `tools/list` and filters whole native definitions. It preserves the title, description, annotations and input schema. Native descriptions describe a wider desktop scope. Publish the following limits to the caller.

* `execute` allows `sketch.create` with XY, XZ or YZ, `sketch.rectangle.two_point` with two numeric points, `sketch.finish`, positive numeric `solid.extrude` distance, `timeline.edit` of one numeric feature's `extent.distance`, `view.front`, `view.isometric`, `edit.undo` and `edit.redo`. The view and history commands take empty parameters.
* `inspect_design`, `measure`, `undo` and `redo` use the native MCP dispatcher. The scoped backend reaches the same `SolveApp::run` and `Session::execute` as manual commands. The caller cannot supply a control method. A person's selection is temporarily set aside during dispatch. Camera commands explicitly change the shared visible view.
* `new_design {}` and `open {path}` require an unlinked caller. The host must create a fresh window and return its exact new link. Existing designs stay open. Only relative account `.sc` paths are accepted. `save {}` uses the bound file. `save {path}` creates exclusively when the name differs. No format overrides, imports or name options.
* Other native tools are omitted. `version`, `list_commands`, `describe_command` and `skill_reference` describe a broader installation. `batch`, `set_parameter` and `check_parameters` need separate mutation policies. `body_topology` needs additional inspection commands. `screenshot`, `compare_picture`, `export` and `crash_reports` can access files or private UI data. `running`, `pending` and `cancel` refer to the desktop control queue. Cancellation here uses the host signal and check callback. No plugin discovery.

## Peer wiring

The viewer can supply this callback to its signed-in account mount. Keep the existing legacy commands. The wrapper must pass its actual `save(packet)` function, which calls `storage.save(packet,native.acknowledge)`, binds the result and updates observers. It must also supply a live `identity()` returning nonempty string `ownerId`, `workspaceId`, `instanceId` (unique to this window) and `sessionId`. The account mount must track accepted revisions.

```js
const connectEditor = args => connectSolidCraft({...args,bindCraftChat,identity,save});
const handler = solidcraftServer(craftServer,tools,api);
const response = await handler({method:'tools/call',params:{name,arguments:args},link},signal);
```

Use provider `solidcraft`, namespace `mcp__solidcraft` and unprefixed names. `api.linked()` reads the explicit link or returns null. `api.open(pathOrNull,signal)` checks host permission, creates and verifies a new design or uses the account storage's revision-and-digest checked open, then returns `{link,window}`. The new linked record must have matching `app,window,link,path`, with a null path for a blank design. `api.call(link,name,args,signal)` must check the link and issue one private host writer grant for `solidcraft-mcp` and the exact input. Revoke the grant on disconnect, timeout, workspace switch or cancellation. Never infer the document from focus.

For a custom wrapper, `createSolidCraftEditor({frame,state,authorize,files,native,save,refresh})` returns `openWriter(signal,valid,firstCheck)`. Its writer exposes `write(id,input,candidate,check)`. See `connectSolidCraft` for the state mapping. The candidate is consumed once and the permission checked again inside the WASM queue. The host check must throw synchronously if stale. A stale reply carries `status: "document-changed", applied: false`. Reacquire a link and inspect before any further edit. Never replay automatically. A started synchronous command cannot be interrupted. A dropped response after admission has unknown outcome.

Save captures a native ticket and hashes its bytes. In the frame the exact pending ticket, destination, source path, revision and document must still match when the host starts the conditional write. A rejected capture is settled as failed. Existing storage uses the SHA-256 and accepted revision on update and a null digest on create. It must return only after matching native adoption. The adapter checks the receipt against the bytes and re-reads both Files pins. A save retires this writer. The host must deliver the verified result across the file binding change, then unlink. The baseline shared chat wrapper can invalidate its own pending grant on rebinding. Until the owner wires that transition a durable save can surface as unconfirmed. Inspect Files before doing anything else.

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

## Local verification on naked-builder

At the source pin above, native discovery returned 23 tools. The filtered registry was 12,502 bytes with SHA-256 `78e7e80c2b9ec8fb28f774b4e620437104fd487ba3dcaa1656b6d351eb07cf1d`. Both new Rust tests passed. Seven existing MCP tests also passed covering the handshake, schemas, execution replies, expectations, measurement, saved visibility and file encodings. Both plate files reopened as single closed solids with the expected dimensions and volumes. The tests compare hashes at runtime because container metadata may vary.

The 23 adapter cases and three shared peer cases passed under Node 24.19.0 with the generated catalog. Cases include stale grants, cancellation before and after commit, a second document, workspace and identity drift, a human Save As, permit expiration, duplicate create, replaced files and lost adoption receipts. In the lost-receipt case Files accepted the copy, the acknowledgement failed, the storage transaction stayed unknown, the original digest was unchanged and the adapter refused another write. A successful Save As returns the new path only after the frame posts its state, storage receives the exact adoption receipt, the wrapper binds the file and the adapter checks the binding and Files version again.

The wasm32 check passed for the SolidCraft web binary. It reported warnings in unchanged crates. No browser bundle, release or live service was built or changed. The local checkout has read-only Git metadata. The full pre-commit and CI suites were not run.
