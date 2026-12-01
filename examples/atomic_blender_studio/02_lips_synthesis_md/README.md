# 02 — Li2S + PxSy Reactive Melt Synthesis MD

MLIP molecular dynamics snapshot from **Chem. Eng. J. 2026** reproduced cleanly via **Atomic Blender Studio**.

## Highlights
- Physical Ångström coordinates with `site_label` differentiation (`Li`, crystalline `S_cryst`, melt `S_melt`/`S_bridge`, `P`)
- Selective table bond cutoff (`P-S` golden bonds without cluttering ionic `Li-S` contacts)
- Perspective camera (`PERSP`, lens `58 mm`) with subtle shallow depth-of-field bokeh + 3-point soft area lighting

## Quick Reproduce

### Option A — 1-Drag Desktop GUI
```bash
atomic-blender-gui 02_lips_synthesis_md.extxyz
```

### Option B — 1-Line Headless CLI
```bash
atomic-blender render 02_lips_synthesis_md.extxyz --style 02_lips_synthesis_md.style.json --view 02_lips_synthesis_md.view.json --no-cell -o lips_md.png
```
