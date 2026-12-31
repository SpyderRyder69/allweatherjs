# Highlands development notes — current approved baseline

Updated 2026-12-31.

## Current working baseline: MATERIAL
- Frozen branch: [material-approved](https://github.com/SpyderRyder69/allweatherjs/tree/material-approved)
- Exact commit: `66571c609fa3ed9423d0e25a8ab6817f4fa59e1f`
- Owner approval on iPhone 15 Pro Max: “Looks great and runs great”.
- Visual quality and smooth performance: owner approved. Measured FPS was not supplied; 60 FPS remains the target, not a verified measurement.
- Approved preview: https://tempest-original-f6vfa7wda-ronorencreative-5651.vercel.app/

MATERIAL adds Highlands surface microdetail, mineral roughness, soil variation, native WeedsJS blade optics and crown shading. PHOTON illumination, terrain geometry, wind, lake, flight, weather and frame caps remain intact.

## Verification
- 191 automated tests, local and Vercel builds: PASS.
- WebGPU and WebGL Low-mode noon/sunset/overcast comparisons and continuous animation: PASS.
- Interface comparison control and hide/restore: PASS.
- Measured iPhone FPS, extended flight and winter testing: NOT RUN.
- Existing dependency audit warning: FAIL (unresolved, dependencies unchanged).

## Rules for future work
- Create new operation branches from the exact material-approved commit. Never commit to the approved branches.
- Preserve photon-approved at fae4dcd0f86add0112c33b39e0d96a913cd6e755 and all earlier approved branches.
- Preserve original licenses, features and other scenes. Preview only; no merge or production promotion without explicit approval.
- Report tests as PASS, FAIL, or NOT RUN. Distinguish owner-reported performance from measured FPS.

This file lives on the separate development-notes branch so the approved application commit remains unchanged.
