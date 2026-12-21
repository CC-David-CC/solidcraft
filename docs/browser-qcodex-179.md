# Model a plate with SolidCraft and browser QCodex 0.179

**21 December 2026 · Browser QCodex 0.179.0 · [ksu.codes](https://ksu.codes/)**

Viewer `44d8252d` offered 8 functions under `mcp__solidcraft`. The five-editor profile
offered 236 app functions across eight namespaces. Its terminal tools are counted separately.
The signed checks used Qwen4 on R730 and disposable files. Costs describe individual runs.

A signed chat made an 80 × 50 × 8 mm plate and saved a 10 mm thick copy.
Both heights, the two volumes and the unchanged original were checked. A fresh browser
reopened the saved parts. The two turns used 20 requests including the title and settled at 27,314 CC. The browser exposes a subset of the desktop operations.

## Linux desktop with QCodex

The native server listed **23 tools**. A Linux window opened on demand. The native check measured 32,000 and 40,000 mm³.
Install matching `solidcraft` and `solidcraft-cli` binaries and configure the `solidcraft` MCP
server in your QCodex profile. Use `solidcraft-cli mcp --when-closed launch` as the command
in a graphical session. Use `--allow-path` with `--require-allow-path` for a dedicated project directory.
See the [native MCP guide](mcp.md) for file access and connection options.

Closing the window ends its session. Restart the server to choose a different design. This branch also tests the closed-app launch option and control channel.
The controlled window skips the startup update prompt. Manual update checks remain available.
The desktop tests used the native QCodex app server with scripted calls. They do not establish
that a model will select every listed tool.

## Make and measure two parts

1. In a blank design, choose **New Sketch → XY**. On a narrow screen, tap the exposed XY region.
   The XY and XZ planes partly overlap. Check that Z points out of the screen.
2. Draw a rectangle from the origin to 80 × 50 mm. Finish the sketch and extrude 8 mm. Check front
   and isometric views. Use the four-corner **Fit** control if the part extends outside the window.
3. Measure and save as `Documents/Plate.sc`. Reopen it from **Files**. Double-click the extrusion
   in **History**, enter `10` and press **Enter**. Use **Ctrl+Shift+S** to save the thicker part as
   `Documents/Thick.sc`.
4. Reopen each file independently. Check for one closed solid, then compare the three extents and
   volume.

| File | Dimensions | Volume |
| --- | --- | --- |
| `Plate.sc` | 80 × 50 × 8 mm | 32,000 mm³ |
| `Thick.sc` | 80 × 50 × 10 mm | 40,000 mm³ |

On the site, start a signed-in QCodex session with no editor linked and choose two unused
filenames.

> Create an 80 × 50 mm XY rectangle, extrude it 8 mm, show front and isometric views and measure
> it. Save as Documents/Plate.sc. Reopen it, change only the thickness to 10 mm and save as
> Documents/Thick.sc. Reopen and measure both. Stop if I edit the part or either name exists.

Use **Apps → Edit together** to link an existing design. Confirm the window and file first. Camera
and history are shared. An undo can affect another person’s change. If you intervene, the agent
needs a fresh inspection before editing again. **A confirmed QCodex save ends the link.** Reopen
the design to continue. If confirmation is missing, check Files before another write.

## The eight browser tools

| Functions under [`mcp__solidcraft`](https://github.com/CC-David-CC/webos-qcodex/blob/229c79c2a23d24ddfeeda231e3471c52837414f961e47b0ca9b9a1fe77fafc22/server/solidcraft_catalog.py) | Scope |
| --- | --- |
| `new_design`, `open` | Start unlinked. Use a relative account path such as `Documents/Plate.sc`. |
| `inspect_design`, `measure` | Check the timeline, feature identity, geometry and dimensions. |
| `execute` | Create or finish a sketch, draw a two-point rectangle, extrude, edit the extrusion distance or switch between front and isometric views. |
| `undo`, `redo` | Use the shared history after checking the current design. |
| `save` | Save in place or create a new `.sc` file. A different path must be unused. |

The full measurement name is `mcp__solidcraft__measure`. The
[command example](../webos/README.md#synthetic-plate) shows how `timeline.edit` uses the actual
extrusion feature returned by the editor. The [native dispatcher](../crates/mcp/src/webos.rs)
restricts account commands. The [desktop server](mcp.md) also supports operations outside this
browser scope.

## Build and test evidence

[SolidCraft `389d8aee`](https://github.com/CC-David-CC/solidcraft/tree/389d8aee346318c184c3e7e2857f15549fece8f3)
supplies the tested code. The
[`68c0a276` graphics review](https://github.com/CC-David-CC/solidcraft/commit/68c0a2764fc4d279445883dc63fb7f3537856248)
adds documentation only. Use the [account build and checks](../webos/README.md#build-and-check),
Rust/WASM and the `solidcraft-mcp` example `webos_tools` to pair the engine and loader with
`mcp-tools.json`. The
[WebOS wrapper](https://github.com/CC-David-CC/WebOS/blob/38a69c15b51a9bb9a72193c830382eb7390f1790/assembly/viewer/solidcraft-app.mjs)
connects Desktop, Files and the shared editor bridge. Pair the ARM64 browser client with the
matching signed catalog.

### Isolated results

The [optimized graphics checks](../webos/README.md#webos-browser-results-on-20-december-2026)
passed on Intel UHD 620 WebGPU, NVIDIA GTX 1060 WebGL 2 and SwiftShader software WebGL 2 at desktop
size and on a 390 × 844 emulated phone. Touch and keyboard input were tested together. Manual and
scripted checks reopened both parts. In a separate scripted ARM64 run the editor refused a pending
10 mm edit after the user entered 11 mm. Their manually saved copy reopened at 44,000 mm³ and the 8
mm original stayed intact.

The isolated checks used temporary storage. Physical phones and NVIDIA WebGPU still
need verification. The desktop launch checks passed. The full desktop workspace also has
unrelated failures in existing action, naming, quarantine and compact layout tests that
reproduce on the parent revision.
