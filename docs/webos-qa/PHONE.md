# SolidCraft in WebOS

Open **CAD → SolidCraft**. A guest can save a project in My files for the life of the browser tab. Sign in to save to account storage and reopen the file in another session. The editable format is `.sc`. My files also routes `.solidcraft` and `.solvecraft` to SolidCraft.

WebOS builds `apps/solidcraft-web` for `wasm32-unknown-unknown` with the pinned Rust toolchain. The viewer uses the resulting WASM and matching wasm-bindgen JavaScript in account mode. The WebOS host provides the project picker and storage in this mode.

## Workflow coverage

| Workflow | Phone requirement | Desktop requirement |
| --- | --- | --- |
| Draw an XY rectangle and extrude a solid | Required | Required |
| Rotate, fit, and inspect the model and feature tree | Required | Required |
| Edit an existing feature and check the result | | Required |
| Save an editable project, close the app, and reopen from My files | Required | Required |
| Save another revision and reopen it in a fresh signed-in session | Required | Required |
| Download an STL and compare it with the model | Required | Required |
| Import a representative external CAD or mesh file | Required | Required |
| Add another modeling operation and verify undo and redo | | Required |
| Create a drawing view from the solid | | Required |
| Change the model appearance | | Required |

## Hosted baseline

Viewer `b3d7562df2dc` ran SolidCraft `789fce1bf171`. Galaxy S10+ Chrome 158.0.8127.92 on Android 12 at 411 CSS pixels took about 20 seconds to open a new design. Desktop Chromium 158.0.8127.36 took about 9 seconds.

On the S10+, **New Sketch → Origin → XY → Create → Rectangle → 2-Point Rectangle** produced a rectangle. **Finish Sketch → Extrude** made a 10 mm body. Save added `.sc` to a bare project name. After close and reopen through My files, Fit showed the body and the Browser showed Sketch1 and Extrude1. The saved archive contained four editable XY sketch curves and a 10 mm extrusion referencing them.

The sketch palette clips controls on the right in portrait. The Android keyboard reduces the available viewport when numeric controls take focus. The hosted **File → Export STL → Save** flow closes the mesh dialog, and no download appears.

The isolated copy of the hosted viewer also opened the 14 mm project through My files as `.solidcraft` on the S10+. The project bytes matched. With the same contents under `.solvecraft`, Files launched SolidCraft and the account editor rejected the extension. In both desktop Chromium and S10+ Chrome, the same 14 mm archive with the original container and document markers opened as `.solidcraft`. Chromium rejected the renamed `.solvecraft` path before reading those contents.

## Signed-in desktop check

The isolated installation served viewer `b3d7562df2dc` with a disposable account. Chromium 158 opened the rectangle from My files. **History → Edit Feature** changed the extrusion from 10 mm to 12 mm. Save kept the original `.sc` path. A new browser context signed in and opened the edited file through My files. The server returned the exact saved revision, including the 12 mm extrusion in the editable feature list.

At 1360 × 850 CSS pixels, an additional guest check used the axis compass, Fit, and Features to inspect the model. Chamfer applied a 1 mm edge bevel. Undo removed the chamfer from the saved feature list. Redo restored the exact previous project bytes. **File → New Drawing → Base View** placed a 1:1 isometric view on an A3 sheet. My files reopened the exact editable archive, and switching to Drawing displayed the saved sheet and view.

A separate blank design accepted an XY rectangle and a 10 mm extrusion. Save appended `.sc` to the bare name and the archive retained all four editable sketch lines. The Appearance dialog applied a custom body color. My files reopened the exact revised bytes, the color rendered again, and the saved sketch and extrusion features matched the original.

Eight of the ten desktop workflows passed on the baseline. Export and external CAD or mesh import remain open.

## Export preview

An isolated build restored **File → Export STL → Save**. Galaxy S10+ Chrome and desktop Chromium each downloaded `Body1.stl`. The files were byte-identical and contained 108 triangles. The mesh matched the editable solid at 20.5 × 30 × 14 mm and 8,610 mm³. Both browsers retained the exact original editable project bytes through export.

A second Chromium check signed in with a disposable WebOS account, opened the 14 mm project from My files, and downloaded both STEP and STL from the normal File menu. The STEP file contained one solid with six faces and eight vertices in millimetres. Its bounds matched the editable project and the STL. The account file was byte-identical after both exports, and a fresh signed-in Chromium context reopened the same revision.

## Signed-in phone check

The Galaxy S10+ signed in on the same isolated installation, opened the desktop revision from My files, and returned the exact saved bytes. Double-tapping the extrusion in History opened Edit Extrude. The Android keyboard opened and kept both the distance field and OK visible at 411 × 480 CSS pixels. The tester entered 14 mm with scripted keystrokes, tapped OK, and saved to the same account file.

A fresh Chrome context signed in and reopened the exact 14 mm revision from My files. Save As offered the current filename. Cancel kept the original and wrote no copy. A retry with an explicit `.sc` saved a copy with one extension and preserved the original project.

A separate guest check opened Edit Extrude on the physical S10+. Android reported its SwiftKey keyboard visible. With the canvas reduced to 411 × 480 CSS pixels, ADB sent the value `16` through Android's input system and a touch reached OK. The normal Save button wrote the revision in place. After close, My files reopened the exact saved bytes and Edit Extrude showed `16` again. The archive retained the same editable sketch and used millimetres. This check used ADB text entry with the keyboard visible.

## Touch-tablet check

At 820 × 1050 CSS pixels, Chromium touch emulation opened the exact 14 mm account project from My files. Fit brought the entire solid into view. A tap expanded the Features tree and showed Extrude1. The File menu fit down to Quit, and the WebOS app bar opened the launcher while SolidCraft stayed open.

## Combined browser preview

An isolated preview with the combined export, import and portrait changes uses the linked and bound WebAssembly before the final release optimization passes.

Desktop Chromium opened the native chooser from **File → Insert Mesh**, selected a known STL, and confirmed millimetres without translating the source. Save added `.sc` to the bare project name. After close and Open from My files, the exact archive retained an imported mesh feature with 108 triangles and the expected 8,610 mm³ volume.

A disposable signed-in Chromium session saved the same imported geometry to its account. A fresh sign-in on the physical S10+ reopened the byte-identical project from My files and Fit showed the solid. An initial signed-in File-menu attempt missed the chooser. The ribbon opened it, and the File menu opened it on retry and on the first attempt in a fresh Chromium session.

On the Galaxy S10+ at 411 CSS pixels, both the Browser and Sketch panels fit across the viewport. The rightmost construction checkbox responded to touch. All five rectangle modes and four line modes were visible. The tester committed a two-point XY rectangle using Android Enter input. Finish Sketch was reachable in the panel while the Browser was expanded. Extrude produced a 10 mm solid. A bare-name save and Open from My files retained the exact file with four editable sketch curves and the extrusion.

In the reopened design, the normal Export STL flow downloaded the 20 × 30 × 10 mm solid. The 116 triangles bounded the expected volume of 6,000 mm³. Export left the editable project byte-identical. Fit showed the entire solid with the Browser collapsed. A swipe reached Quit at the bottom of File, and tapping the ribbon overflow opened the Insert Library submenu.

In a fresh guest session on the S10+, **File → Insert Mesh** opened Android's Downloads picker. Android Back returned to the same project. On retry, touch selected the test STL and confirmed millimetres. Saving as `Phone imported plate` added `.sc`. After closing SolidCraft and reopening the file through My files, the archive matched the saved bytes. The mesh matched the desktop import with 108 triangles, bounds of 20.5 × 30 × 14 mm and volume of 8,610 mm³.

At 820 × 1050 CSS pixels in Chromium touch emulation, the signed-in tablet reopened the exact imported project. Touch Fit showed the complete solid. The File menu reached Quit, and the WebOS app bar opened the launcher with SolidCraft still open. The project bytes matched the desktop save after those checks.

### Physical S10+ preview screens

- [Rectangle and compact sketch controls](s10-preview-sketch.png) shows all five rectangle tools and four line modes above Finish Sketch.
- [Imported project reopened and fitted](s10-preview-imported-project.png) shows the project saved in Chromium and opened from My files on the phone.

The asset attribution and icon checks passed, including all 18 icon-tool tests. The optimized desktop and physical-phone replay is recorded below.

## Pre-rename account filename

The WebOS account editor's path check now accepts `.solvecraft` on this branch. The format reader still validates its contents, and the editor keeps the account-relative filename during Save. An engine regression covers editing and saving a legacy filename as well as rejecting invalid contents and traversal.

The desktop control used the same old-format 14 mm fixture with the supported `.solidcraft` extension. Chromium edited the extrusion to 16 mm, saved at the original path, and closed the editor. Open from My files returned the exact revised bytes. The saved archive used the current format tags and retained the editable sketch. The branch passed the scoped `wasm32-unknown-unknown` Cargo check with the filename change.

The linked browser preview from the binding step opened the original archive as `Legacy prism.solvecraft` from My files. In the signed-in Chromium session, Edit Feature changed the extrusion from 14 mm to 16 mm. Save kept the full original filename and the editable sketch. The fresh signed-in Galaxy S10+ reopened that revision from My files. The exact reopened bytes matched the signed desktop save, SHA-256 `ada29925a5a152fc890ff71ad3e44578004f2238a452af90c3dfaabd8f89dff3`. The optimized browser preview also passed this legacy flow. The release build produced
a 187,194,292-byte WASM module against the 206,671,926-byte allowance.
Chromium changed the extrusion from 14 to 16 mm, kept the original
`.solvecraft` path, and left the sketch unchanged. Fresh signed Chrome
on the S10+ reopened the byte-identical account file. SHA-256
`3acc9959cab4b96eeccc1da7d14c93087c58a897edbeae245439f32492bb18dd`.
The optimized payload SHA-256 was
`a70d811501b3355d0acf08e0a3042a47b2340be4f456fd793fa5e89ed16acb32`.

## Optimized import and export

- Desktop Chromium and the S10+ used the native **File → Insert Mesh**
  picker. On the phone, Back canceled the picker and retry reached the same
  command. Both selected the synthetic STL and confirmed mm without moving
  it to origin. Each saved a bare name as `.sc`, closed the editor, and
  reopened the file through My files. Pre-close and reopened bytes matched.
  Both editable projects retained 108 imported triangles, with dimensions
  20.5 × 30 × 14 mm and volume 8,610 mm³.
- Signed desktop Chromium and S10+ Chrome exported the same edited 16 mm
  solid to STL and STEP. Both formats matched byte for byte between devices.
  The STL had 130 triangles and enclosed 9,840 mm³. STEP represented one
  millimetre-based solid with six faces and eight vertices. Both formats
  matched the 20.5 × 30 × 16 mm model. The signed project stayed byte-identical
  through both exports on both devices.

[Optimized S10+ imported project](s10-optimized-import-reopened.png)

This completes the optimized isolated input, edit and output replay. Hosted
verification follows the branded distribution decision.
