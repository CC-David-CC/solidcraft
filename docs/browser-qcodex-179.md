# Model a plate with SolidCraft and browser QCodex 0.179

**20 December 2026 · Isolated browser review.** Eight SolidCraft functions are in the 274-function
review catalog. The signed `e0108600` profile offered 28 app functions and excluded SolidCraft.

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

In the review build, start a signed-in QCodex session with no editor linked and choose two unused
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

The tests used temporary storage. Physical phones, NVIDIA WebGPU, a live model, production account
storage and charges remain unverified.
