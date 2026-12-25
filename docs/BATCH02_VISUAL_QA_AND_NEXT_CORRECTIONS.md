# Batch 02 independent visual review and bounded next corrections

Independent Gemini review of 24 actual Windows playback frames (4 per glyph; two contact sheets) completed for all six newly added glyphs. Cumulative selected-frame independent review: 13 distinct glyphs, not whole-glyph approval.

- 가 U+AC00: stroke 2 completed vertical/tick junction minor dark protrusion, uncertain if intended overlap.
- 고 U+ACE0: no clear defect in samples; tiny stroke 2/3 junction is uncertain.
- 한 U+D55C: stroke 4 completion dark rectangular/jagged protrusion into future horizontal tick (stroke 5).
- 읽 U+C77D: no clear defect in samples; 6-mid corner clip slightly jagged/uncertain.
- 괜 U+AD1C: stroke 4 completion dark wedge into future crossbar (stroke 5); whether intended overlap needs independent mask. Source owner-3 core count has 3 disconnected subregions (1054,156,6 pixels); use as triage, not automatic error.
- 쭈 U+CB48: first stroke completion and second completion show clearly premature ink on future right initial top bar. Independent disjoint font-core evidence at R=360: right initial component area 5288 bbox(151,43)-(286,160), 250 core pixels erroneously assigned to stroke 1, remaining owners 4:1757, 5:2250, 6:1031. Left initial component area 4258 bbox(87,50)-(192,139), owners 1:1887, 2:1551, 3:820; vowel area 9310 bbox(51,163)-(309,321), owners 7:6403,8:2907. Candidate: only guarded right-component owner1→4, fringe cautiously reassigned, normalized left-to-right timing for initial top bars; preserve final union. Do not generalize or approve without actual test.
- 췐 U+CDD0 (previous candidate, not rerun): independent read-only analysis of 2/3 junction x111–143/y116–125 confirmed alternating ownership. More conservative descending seam anchors (111,119),(120,118.5),(130,116.5),(140,115.5),(143,115.5), only old owners 2/3 in window; expected 82 alpha/77 core changes, 2→3 80/75 and 3→2 2/2. Preserve actual alpha-absent y116–117 gap x130–134 and all owner4 pixels. Test stroke 2 completed, 3 mid/completed, 4 completed and final before accepting.
- The resource guard detected high Windows load before writing the CB48 candidate or launching playback, so no new correction was executed. Preserve existing candidate dataset and reports. Next limited safe-load trial only; no restarting whole-glyph scanner or removing original material.
