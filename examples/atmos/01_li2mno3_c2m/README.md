# 01 — Monoclinic Li₂MnO₃ (C2/m) Layered Cathode

Deterministic **ATMOS** Cycles visualization rendered from atomic coordinates reported by DI Lab (Son et al., *Chem. Mater.* **2024**, *36*, 11065–11074).

## Highlights
- Wyckoff site-specific coloring (`Li_4h` blue, `Li_2c` orange, `Li_2b` green) via `site_label` + `site_colors`
- Glossy beveled `MnO6` coordination octahedra (`ior=1.64`, `bevel_width=0.032`, dark edge cylinders & internal `Mn-O` bonds)
- Off-axis grazing rim strip lighting + AgX color management + perspective camera (`PERSP`, f/3.2 DoF)

## Quick Reproduce

### Option A — 1-Drag Desktop GUI
```bash
atmos gui 01_li2mno3_c2m.extxyz
```
*(Or drag & drop `01_li2mno3_c2m.extxyz` onto the ATMOS window — companion `.style.json` and `.view.json` load automatically.)*

### Option B — 1-Line Headless CLI
```bash
atmos render 01_li2mno3_c2m.extxyz --style 01_li2mno3_c2m.style.json --view 01_li2mno3_c2m.view.json --no-cell -o li2mno3_c2m.png
```
