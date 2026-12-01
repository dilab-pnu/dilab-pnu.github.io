# 03 — Planar Co-N4 Single-Atom Catalyst on Graphene

Spin-polarized active site figure from **Nanoscale 2026** / **Adv. Sci. 2025** reproduced cleanly via **Atomic Blender Studio**.

## Highlights
- Central `Co` atom highlighted with metallic clearcoat + dedicated pin-spotlight + soft blue radial emitter halo
- Surface-balanced bicolor bonds (`bicolor_split: "surface"`) and pair-specific bond radii (`Co-N` 0.098 Å, `C-H` 0.068 Å, monochrome `C-C`)
- Top-down orthographic framing (`ortho_scale: 12.72`) with realistic periodic graphene stubs exiting all four frame edges

## Quick Reproduce

### Option A — 1-Drag Desktop GUI
```bash
atomic-blender-gui 03_con4_graphene_sac.extxyz
```

### Option B — 1-Line Headless CLI
```bash
atomic-blender render 03_con4_graphene_sac.extxyz --style 03_con4_graphene_sac.style.json --view 03_con4_graphene_sac.view.json --no-cell -o con4_sac.png
```
