# DI Lab @ PNU — Reproducible Atomic Blender Studio Specimen Packs

Every specimen card featured on the [Data Intelligence Lab homepage](https://dilab-pnu.github.io/) can be reproduced 100% identically in **Atomic Blender Studio** (`v0.1+` with Specimen Parity update).

| Pack | Structure | Style Features | Output Asset |
|---|---|---|---|
| `01_li2mno3_c2m` | `01_li2mno3_c2m.extxyz` (+ `01_li2mno3_unitcell.cif`) | Wyckoff `site_colors`, beveled `MnO6` polyhedra + edges, grazing rim strips, `PERSP` DoF | `assets/home_q3.webp` |
| `02_lips_synthesis_md` | `02_lips_synthesis_md.extxyz` | Site labels (`Li`, `S_cryst`, `S_melt`, `P`), selective `P-S` bonds, `PERSP` DoF | `assets/home_argyrodite.webp` |
| `03_con4_graphene_sac` | `03_con4_graphene_sac.extxyz` | Co emitter glow halo, `bicolor_split: "surface"`, `pair_radii`, `MetalPinSpot` | `assets/home_sac.webp` |

## Reproduce Any Pack
1. Install Atomic Blender Studio: `pip install git+https://github.com/polar2251/atomic-blender-studio.git`
2. Open the Desktop GUI (`atomic-blender gui`) and drag any `.extxyz` file onto the window (companion `.style.json` & `.view.json` are detected automatically), **or** run headless CLI:
   ```bash
   atomic-blender render 01_li2mno3_c2m/01_li2mno3_c2m.extxyz --style 01_li2mno3_c2m/01_li2mno3_c2m.style.json --view 01_li2mno3_c2m/01_li2mno3_c2m.view.json --no-cell -o home_q3.png
   ```
