# Operation MATERIAL
Baseline: photon-approved fae4dcd0f86add0112c33b39e0d96a913cd6e755.

The approved terrain used low-frequency noise with no fine normal modulation. GeoloJS's visible rock shape and vertex pigment are preserved but its previous small grain only varied colour. The native grass already has thin-leaf forward scattering and a wet cuticle, so this change only adjusts optical response between roots and tips. Trees retain the original atlas and gain a material-local cavity term.

A deterministic periodic 256² RGBA data tile stores two signed height derivatives, mineral pigment and roughness. Terrain uses a single world-space lookup, rock uses three triplanar lookups, with explicit mip filtering and near-camera distance fade. No geometry, placement, shadow fields, water, animation, renderer, weather or frame caps changed. The material switch is independent of the PHOTON comparison; material detail operates with PHOTON enabled and is bypassed when PHOTON is off. Only Highlands allocates the texture. The original licensing is untouched, and the new tile is generated in code. This is inexpensive surface detail, not physically measured photographic textures or full PBR.
