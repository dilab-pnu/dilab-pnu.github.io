// Shared YHIH auth personas, action payload builders, block-ID lists, FX/Three.js test harnesses.
import assert from "node:assert/strict";
import vm from "node:vm";
import { readRepoFile, loadFunctionFromSource } from "./repo_sources.mjs";

export const memberAuth = (login) => ({ authKind: "github", verifiedGhLogin: login, verifiedName: login, verifiedOwnerKey: login });
export const visitorAuth = (key) => ({ authKind: "guest", verifiedGhLogin: "", verifiedName: "Visitor", verifiedOwnerKey: key });
export const ADMIN = { ...memberAuth("polar2251"), isAdmin: true, verifiedIsAdmin: true };
export const ALICE = memberAuth("alice");
export const BOB = memberAuth("bob");
export const CAROL = memberAuth("carol");
export const VISITOR = visitorAuth("gabc123");
export const setBlock = (x, y, z, blockId, extra) => ({ action: "block", op: "set", x, y, z, blockId, ...extra });
export const delBlock = (x, y, z, extra) => ({ action: "block", op: "del", x, y, z, ...extra });
export const putProp = (id, typeId, x, y, z, extra) => ({ action: "prop_upsert", prop: { id, typeId, x, y, z, rotY: 0, ...extra } });

export const ARCHITECTURAL_BLOCK_IDS = [
  "exposed_concrete", "polished_concrete", "aluminum_panel", "wall_slate_blue", "wall_teal",
  "tile_white", "tile_gray", "tile_black", "terrazzo", "lab_epoxy", "oak_floor",
  "frosted_glass", "steel_grating", "led_panel", "acoustic_ceiling",
  "asphalt", "road_line_h", "road_line_v"
];
export const HIDDEN_LEGACY_BLOCK_IDS = [
  "dirt", "sand", "moss_stone", "wood", "planks", "terracotta", "gold_block", "copper_block",
  "lantern", "door_block", "bookshelf", "ore_iron", "ore_lithium", "ore_gold"
];

export function loadFxSystem() {
  const coreSrc = readRepoFile("your-home-is-here/js/engine/yhih_core.js");
  const stats = { sprites: 0, disposedMaterials: 0, disposedTextures: 0 };
  class Vec3 {
    constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    copy(v) { return this.set(v.x, v.y, v.z); }
  }
  class Color {
    constructor(hex = 0) { this.hex = hex; }
    setHex(hex) { this.hex = hex; return this; }
  }
  const THREE = {
    Color,
    CanvasTexture: class { dispose() { stats.disposedTextures++; } },
    SpriteMaterial: class {
      constructor(params) { Object.assign(this, params, { color: new Color(params.color) }); }
      dispose() { stats.disposedMaterials++; }
    },
    Sprite: class {
      constructor(material) {
        stats.sprites++;
        this.material = material;
        this.position = new Vec3();
        this.scale = new Vec3(1, 1, 1);
        this.visible = true;
      }
    }
  };
  const ctx2d = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} };
  const document = { createElement: () => ({ getContext: () => ctx2d }) };
  const children = new Set();
  const scene = { add: (o) => children.add(o), remove: (o) => children.delete(o) };
  const code = [/function makeCanvasTex\(/, /function createFxSystem\(/]
    .map((signature) => loadFunctionFromSource(coreSrc, signature))
    .join("\n");
  const createFxSystem = vm.runInNewContext(`${code}\ncreateFxSystem;`, { THREE, document, Math });
  return { createFxSystem, scene, children, stats, Vec3 };
}

export const assertNear = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} should be close to ${expected}`);

export function createPixelCanvasFactory() {
  return () => {
    let w = 0;
    let h = 0;
    let buf = new Uint8ClampedArray(0);
    const ensure = () => {
      if (buf.length !== w * h * 4) buf = new Uint8ClampedArray(w * h * 4);
    };
    const cv = {
      get width() { return w; },
      set width(v) { w = v | 0; ensure(); },
      get height() { return h; },
      set height(v) { h = v | 0; ensure(); },
      getContext() {
        return {
          fillStyle: "#000",
          strokeStyle: "#000",
          lineWidth: 1,
          font: "",
          textAlign: "left",
          textBaseline: "top",
          createImageData: (cw, ch) => ({ width: cw, height: ch, data: new Uint8ClampedArray(cw * ch * 4) }),
          putImageData: (im) => { buf = new Uint8ClampedArray(im.data); },
          getImageData: (x, y, cw, ch) => ({ width: cw, height: ch, data: new Uint8ClampedArray(buf) }),
          createLinearGradient: () => ({ addColorStop() {} }),
          createRadialGradient: () => ({ addColorStop() {} }),
          clearRect() {},
          fillRect() {},
          strokeRect() {},
          fillText() {},
          measureText: (s) => ({ width: String(s || "").length * 10 }),
          beginPath() {},
          moveTo() {},
          lineTo() {},
          arc() {},
          arcTo() {},
          closePath() {},
          fill() {},
          stroke() {},
          save() {},
          restore() {},
          translate() {},
          rotate() {},
          clip() {},
          drawImage() {}
        };
      }
    };
    return cv;
  };
}

export function loadThreeWithCoreAndProps(opts = {}) {
  const makeCanvas = createPixelCanvasFactory();
  const store = new Map(Object.entries(opts.storage || {}));
  const isTouch = Boolean(opts.isTouch);
  const win = {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k)
    },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    matchMedia: (q) => ({
      matches: q.includes("pointer: coarse") ? isTouch : q.includes("any-pointer: fine") ? !isTouch : false
    })
  };
  const ctx = {
    window: win,
    self: win,
    document: { createElement: (tag) => (tag === "canvas" ? makeCanvas() : {}) },
    Image: class MockImage { set src(v) { this._src = v; } },
    FileReader: class MockFileReader {},
    Math,
    Float32Array,
    Uint8ClampedArray,
    Int32Array,
    Uint16Array,
    Uint32Array,
    ArrayBuffer,
    Map,
    Set,
    console
  };
  ctx.globalThis = ctx;
  vm.runInNewContext(readRepoFile("js/three.min.js"), ctx);
  win.THREE = ctx.THREE;
  vm.runInNewContext(readRepoFile("your-home-is-here/js/engine/yhih_core.js"), ctx);
  if (opts.withProps) {
    vm.runInNewContext(readRepoFile("your-home-is-here/js/props.js"), ctx);
  }
  return { THREE: ctx.THREE, core: win.YHIHCore, props: win.YHIHProps, store };
}
