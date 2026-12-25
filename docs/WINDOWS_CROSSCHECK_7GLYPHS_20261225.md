# 2026-12-25 Windows / independent visual crosscheck results

## Evidence
- GitHub Actions run [51687093220](https://github.com/parkjinsoo8485/hangul-gungseo-engine/actions/runs/51687093220), official Windows Korean font, real Chromium canvas. [Artifact](https://github.com/parkjinsoo8485/hangul-gungseo-engine/actions/runs/51687093220/artifacts/17809926005). 7 glyphs: 값, 웽, 뵀, 닮, 왜, 촐, 췐.
- 128 baseline + 128 candidate PNG frames, all seven final hashes identical; connectivity/fragment review signals 39 → 23. These are triage signals, not exhaustive PASS.
- The independent Gemini subscription-based visual review inspected six before/after pairs for 값, 웽, 뵀, 닮 and six for 왜, 촐, 췐. All seven glyphs have selected-frame independent reviews, not every frame or stroke.

## Findings and next regression rules
| Glyph | Observed improvement | Remaining work |
| --- | --- | --- |
| 값 | stroke 1 detached premature fragment removed | advancing edge roughness |
| 웽 | stroke 2 detached horizontal fragment / specks removed | rough progressing edge |
| 뵀 | stroke 5 premature horizontal fragment removed | inspect fine edge/timing and exact independent target masks |
| 닮 | stroke 6 early ㅁ ink/sliver removed; 8 mid specks reduced | ㄹ lower-left seam/gap and rough boundary |
| 왜 | stroke 2 detached horizontal island removed | no visible defect in this selected pair; other frames not yet cleared |
| 촐 | stroke 5 detached island removed | faint far-left speck remains |
| 췐 | stroke 6 mid bar fill improved, stroke 7 mid scattered shards reduced | stroke 5 complete large white splits/ragged boundary and premature triangular island; stroke 6 mid pinholes and protrusion; stroke 7 mid detached vertical/triangular islands. Stroke 10 complete visually matches baseline. |

New explicit regressions: stroke 5 complete on 췐 must have independently verified ownership and contiguous horizontal fill without premature triangles; inspect stroke 6 mid pinholes, lower protrusions and premature island; stroke 7 mid detached vertical and triangular islands without masking legitimate ink. 촐 stroke 5 tiny speck must be classified against independent true-stroke mask, not blindly removed. Preserve exact final target glyph and previously rendered ink. Do not call a selected-pair visual review a whole-glyph pass.

## Genuine UI playback pilot (local Windows)
Actual `Engine.playDemo()` button clicked at default speed 1x, no loop, no forced stroke/step assignments. Read-only rendering observer sampled midpoint and completion from real animation updates. 뵀: baseline and candidate both captured all 13 stroke completions and 13 midpoints (26 each); elapsed 7902 ms and 7911 ms respectively, identical final PNG SHA256, full UI final screenshot captured. This confirms the natural playback capture method on Windows, not correctness of every stroke. Next: migrate this bounded method to the GitHub runner, inspect independent shape/ownership, expand by known defects and stratified plus seeded random samples, and accumulate only independently accepted SVG stroke data. Other font families are deferred. No full 11,172-glyph completion claim.
