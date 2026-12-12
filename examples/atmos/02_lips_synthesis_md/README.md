# 02 — Li₂S + PₓSᵧ Reactive Melt Synthesis MD

Deterministic **ATMOS** Cycles visualization rendered from MLIP MD atomic coordinates reported by DI Lab (Park & Kang, *Chem. Eng. J.* **2026**, *549*, 183130).

## Highlights
- Physical Ångström coordinates with `site_label` differentiation (`Li`, crystalline `S_cryst`, melt `S_melt`/`S_bridge`, `P`)
- Selective table bond cutoff (`P-S` golden bonds without cluttering ionic `Li-S` contacts)
- Perspective camera (`PERSP`, lens `58 mm`) with subtle shallow depth-of-field bokeh + 3-point soft area lighting

## Quick Reproduce

### Option A — 1-Drag Desktop GUI
```bash
atmos gui 02_lips_synthesis_md.extxyz
```

### Option B — 1-Line Headless CLI
```bash
atmos render 02_lips_synthesis_md.extxyz --style 02_lips_synthesis_md.style.json --view 02_lips_synthesis_md.view.json --no-cell -o lips_md.png
```
