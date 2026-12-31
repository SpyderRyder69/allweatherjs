# Operation PHOTON — Highlands lighting

Base: `light-approved` / `753d62628551bfaba25e4c9e03c64ff4f35d1887`.

Visual benchmark (reference images only, no copied photography or textures):
- [Scotland360°: Glencoe Reflection](https://www.scotland360.co.uk/collection_02_landscapes.html) — grey mineral tones, soft shadow fill, patches of light on slopes.
- [Stephen Beecroft: Autumn Reflections in Glencoe](https://www.stephenbeecroft.com/Blog/Glencoe-October-24th-2016) — warm dry vegetation, restrained surface colour, distant atmospheric separation.

## Audit

The landscape shader uses a hard-coded saturated blue hemisphere with a direct-light floor, including on faces facing away from the sun. Terrain pigments and seasonal grading amplify green, orange and blue. Native WeedsJS uses a distinct lighting rig and leaf response with high fixed intensity; its geometry and wind are already approved. WateryJS receives the host weather and uses independent surface optics. The output uses fixed ACES exposure, and the curated seasonal composite adds strong colour timing. Both GLSL and WGSL landscape shaders share the same material source, but the native meadow only exists on WebGPU (the approved WebGL classic path remains distinct).

## Changes

PHOTON creates scene-linear sky, direct sun, ground bounce and horizon radiance from the existing AllWeather state. It applies normal-oriented diffuse lighting, direct-only occlusion, foliage scattering, mineral and vegetation reflectance calibration, neutral snow, wet surface response and Beer–Lambert atmospheric perspective to Highlands. Native WeedsJS receives the same incident lighting quantities via its original hemispherical and directional lights; only material nodes and lights are changed. WateryJS receives a copied weather object with calibrated sun energy and tint, never modifies the original clock/weather. The existing solar shadow and rock contact fields, wind, terrain, flight and all content remain intact.

The existing colour-composite pass bypasses seasonal colour timing in PHOTON; AgX is scoped to the Highlands draw and the original ACES transform is restored afterwards. No new renderer, shadow texture, full-screen pass, geometry, or frame cap is added. The existing water and sky passes remain.

The PHOTON comparison button switches between this lighting and the approved lighting, independently of the shadow control. `photon=before` opens the approved comparison state. The other three scenes retain their original rendering.

This is physically inspired, not a calibrated spectral path tracer; no light-bounce trace, actual terrain material scans, or physically measured exposure is claimed. GPU performance and photographic realism require device/owner review.
