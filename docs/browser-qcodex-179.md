# Model a plate with SolidCraft and browser QCodex 0.179

**21 December 2026 · Browser QCodex 0.179.0 · [ksu.codes](https://ksu.codes/)**

Viewer `44d8252d` offered 8 functions under `mcp__solidcraft`. The five-editor profile
offered 236 app functions across eight namespaces. Its terminal tools are counted separately.
The signed checks used Qwen4 on R730 and disposable files. Costs describe individual runs.

A signed chat made an 80 × 50 × 8 mm plate and saved a 10 mm thick copy.
Both heights, the two volumes and the unchanged original were checked. A fresh browser
reopened the saved parts. The two turns used 20 requests including the title and settled at 27,314 CC. The browser exposes a subset of the desktop operations.

## Linux desktop with QCodex

The Linux server advertised **23 tools**. To edit a file, tell the launcher which project
folder it can use. Install matching `solidcraft` and `solidcraft-cli` binaries side by side.
For example, create a folder and use the following command and arguments in a graphical
QCodex session. Replace `/absolute/path/to` with the actual installation directory. If your
client stores the arguments in a configuration file, supply absolute paths there.

```sh
project="$HOME/Documents/ArtCraft/Agents/SolidCraft"
mkdir -p "$project"
/absolute/path/to/solidcraft-cli mcp --when-closed launch --allow-path "$project" --require-allow-path
```

The first design operation opens or attaches to a window. In the Linux test, a full path
in the prompt alone did not give the server access to the plate. The explicit folder
grant did. See the [native MCP guide](mcp.md) for scope and connection options.

### What happened in the desktop tests

* QCodex 0.179.0 with Qwen4 on R730 opened an 80 × 50 × 8 mm plate. The model first
  passed `set_parameter` to the engine dispatcher. It used the dedicated
  `mcp__solidcraft__set_parameter` tool after the error, then saved and reopened the
  10 mm copy. A separate check confirmed both volumes and the unchanged original.
* The first launcher also closed the window when the QCodex client exited. In a separate
  scripted test of the Linux fix, client one left the change unsaved and disconnected.
  A second QCodex app server attached to the same window, measured 40,000 mm³, undid
  to 32,000 mm³, redid to 40,000 mm³ and saved a copy. The editor stayed visible after
  both clients exited. This check used Ubuntu 26.04, Xvfb and software Vulkan.
* Closing the editor ends its session. The controlled window skips the startup update
  prompt. Manual update checks remain available.

### Rechecking the fixed launcher with a model

On 21 December 2026 we tested native QCodex 0.179.0 with Qwen4 on R730 in an isolated
Linux profile. The model used only SolidCraft tools. The app window stayed open after the turn.
The window appeared after 145.10 seconds and the task took 448.39 seconds, including
generation and the final reply. These are measurements of one test. See the [tested source](https://github.com/CC-David-CC/solidcraft/tree/9bb405edca9dc210dfd81ddcc98d76d1aa9d46b4)
and the [five-editor comparison](https://github.com/CC-David-CC/WebOS/blob/ea67331656c7a2cb06c04cb483dbb44394aac1d7/docs/QCODEX-EDITOR-RELEASES.md#linux-desktop-checks-with-qcodex).

A second model run used the fixed launcher. QCodex retried `open` after passing options
for another file type. Nine calls completed, including `mcp__solidcraft__save`. The original
plate kept its digest. The saved copy contained a `10 mm` extrusion. An independent
rebuild without cached geometry confirmed volumes of 32,000 and 40,000 mm³.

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
