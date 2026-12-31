# Operation UNITY
Baseline: material-approved 66571c609fa3ed9423d0e25a8ab6817f4fa59e1f.
Branch: operation-unity. Preview only; not merged or promoted.

Valley, Trail and Leaf each had their own lighting answers. Valley used a
legacy hemisphere blend with no terrain self-shadowing, no shared surface
detail and no wet specular away from the reservoir. The woodland (Trail and
Leaf) derived its beam, dome and sky mist from hand-tuned per-theme
multipliers with no separated ground bounce, and its leaf veins did not
modulate the backlight they were seen against. Highlands — the approved
reference — is not modified by this operation; it never imports the new
module and its code path is byte-identical.

## What changed

`demo/unity-light.js` (new) wires the approved LIGHT / PHOTON / MATERIAL
rigs into the other scenes with per-scene settings. No new renderer, no
global contrast filter, no geometry, placement, water, weather, wind,
flight, UI structure or frame-cap changes.

- **Valley** now builds a Highlands-shaped light rig from its own terrain
  and fir stands: the solar horizon sweep (terrain self-shadowing and long
  low-sun shadows), the baked light field (canopy contact) and an empty
  rock-contact map (Valley has no GeoloJS rocks). The light field is built
  at 512² instead of 768² because Valley's analytic ridge is expensive to
  sample; the field is a low-frequency horizon/contact source. With the
  rig present, Valley takes the same PHOTON branch as Highlands (shared
  sun/sky/ground-bounce irradiance, Beer–Lambert photon air for
  atmospheric depth) and the AgX output scoped to its draw. The terrain
  material samples the shared MATERIAL tile once in world space at
  Valley's own scale (0.30) with a longer distance fade (14–64 m), adds
  exposed-soil mixing, and gains a wet sun/view sheen term.
- **Trail / Leaf (woodland)** keep their own solar depth map, canopy
  transmission and patina detail, but in daylight their beam, dome and sky
  mist are now derived from the shared PHOTON rig: direct beam from the
  rig sun, dome as a sky/ground-bounce blend (the legacy dome never
  separated ground bounce), sky mist from the rig air. Per-scene gains
  (beam ×1.7, dome ×1.9) land the rig in the range the woodland shaders
  were tuned around. Night keeps the legacy moon key; season palettes,
  storm/rain lifts and the lightning key are unchanged. The leaf shader's
  veins now block the backlight transmission (veins stay readable against
  the glow), the thin leaf margin glows at grazing backlight, wet cuticle
  gloss responds harder to sun and viewing angle, and trunks/branches take
  the floor's baked contact shade, not just the floor itself.
- **Comparison controls** follow the existing pattern: Valley now honours
  the same Photon / Material / Shadows before-after controls and URL
  parameters as Highlands (`photon`, `material`, `shadow`), and Trail /
  Leaf gain a matching Unity before/after button and `unity=before`
  parameter. All compare buttons live inside the hideable interface, so
  hiding the UI hides them too.

## Cost

The most expensive change is Valley's light rig: two 512²–768² field
builds and one synchronous solar sweep at scene load, plus the solar
worker sweep on sun changes — the same machinery Highlands already pays,
kept off the frame loop. Per frame, Valley adds the PHOTON branch's
existing texture taps and one MATERIAL tile sample on near terrain. The
woodland change is CPU arithmetic on uniforms only; the leaf and bark
terms are a handful of ALU ops inside shaders that already ran.

## Fix pass (visual-QA response, uncommitted)

Independent visual QA failed the first UNITY captures; this pass made
targeted, per-scene fixes. Highlands' code path is untouched (all shader
changes sit behind `VALLEY` / `FIRVALLEY` defines or `!profile` gates;
the Highlands shader-hash test still passes and Highlands captures are
md5-identical before/after).

- **Valley washout / missing shadows.** Root causes: (a) the PHOTON
  aerial term mixes terrain toward `photonAir`, the *bright* horizon
  colour — over Valley's dark forest that veils every distance, while
  the legacy air it replaced mixed toward a dark cool colour; (b) the
  shared rig tapers its direct term hard at low sun, so the solar
  sweep's shadows (verified present via the `shadow=debug` view) had
  almost no direct light to occlude and the sky fill flattened them.
  Fixes: Valley keeps the legacy aerial extinction coefficients (the
  PHOTON boost stays Highlands-only); Valley's photon air is deepened
  and re-chromated (×0.48, saturation 1.3) in the Valley materials
  only; Valley's own rig instance is rebalanced in `unity-light.js`
  (`valleyPhoton`: direct ×1.15 rising to ×2.65 at low sun, sky/ground
  fill ×0.82 falling to ×0.60); Valley's AgX exposure factor is 0.82;
  Valley terrain/crown albedos restore the chroma the meadow-calibrated
  desaturation removed. Result (WebGL recapture): foreground saturation
  and contrast restored at noon, long raking shadows and warm lit
  slopes at golden, cloud/lake tonal separation back at overcast.
- **Woodland golden warmth.** `photon.js` deliberately neutralises the
  sun colour toward white and desaturates the horizon into `rig.air`;
  fed raw into the woodland beam/skyMist that stripped all low-sun
  warmth (lilac mist). In `woodland/sun.js` (photon path only, scaled
  by `s.sunset`): the beam colour is steered back toward the host
  atmosphere tint at constant magnitude, the dome's channel balance is
  warmed, and skyMist is blended back toward the legacy horizon-based
  mist colour.
- **Trail trunk contact.** The floor's baked contact shade was applied
  to bark at full strength at every height. It now fades with height
  above the ground contact (full at the base, gone by ~1.7 m).
- **Leaf backlight.** Two defects: the transmission term measured
  `-dot(norm, keyDir)` with the *unflipped* orientation normal, which
  zeroes it exactly on backlit leaves (it now uses the view-facing
  side, as `foliage()` does), and its strength was ~10× too weak next
  to the diffuse term (vein blocking 0.32→0.5, transmitted term
  ×0.6→×1.7 with a stronger margin weight). An extra after-only
  capture at 18:30 (sun WNW, behind the hero leaf from the fixed leaf
  camera) was added as `leaf-golden-backlit-{webgl,webgpu}-after.png`.

Capture state at wrap-up: WebGL after-captures and compare composites
were regenerated for Valley, Trail and Leaf from the final code.
WebGPU after-captures for those scenes predate the last two fix rounds
and were not refreshed (wrap-up order); Highlands captures are the
original pair-verified set. Tests: 197/197. Build: `build:pages` OK.

## Verification

See the PASS / FAIL / NOT RUN summary in the operation report. All local
captures are desktop software rendering (headless Chromium, SwiftShader /
software WebGPU, quality Low) and are labelled as such; no iPhone frame
rate is claimed from them.
