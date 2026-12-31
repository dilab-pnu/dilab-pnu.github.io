// Your Home Is Here — adapter between the ES modules and the classic-script engine globals.
//
// three.min.js, js/engine/* and js/props.js attach themselves to window. Every module reads them
// through getEngine() when it runs, never while it is being imported, so load order stays free.

const ENGINE = Object.freeze({
  get THREE() {
    return globalThis.THREE;
  },
  get core() {
    return globalThis.YHIHCore;
  },
  get avatar() {
    return globalThis.YHIHAvatar;
  },
  get props() {
    return globalThis.YHIHProps;
  },
  get labObjects() {
    return globalThis.YHIHLabObjects;
  }
});

function getEngine() {
  return ENGINE;
}

// Names of the engine scripts that have not loaded. Boot shows them instead of failing half-way.
function getMissingEngineParts() {
  const required = { THREE: "THREE", core: "YHIHCore", avatar: "YHIHAvatar", props: "YHIHProps" };
  return Object.keys(required).filter((key) => !ENGINE[key]).map((key) => required[key]);
}

// Share of the remaining distance to cover this frame. The result is the same at any frame rate.
function dampFactor(rate, dt) {
  return 1 - Math.exp(-rate * dt);
}

// Signed shortest turn from one yaw to another, in (-PI, PI].
function shortestAngle(from, to) {
  const turn = Math.PI * 2;
  let d = (to - from) % turn;
  if (d > Math.PI) d -= turn;
  else if (d <= -Math.PI) d += turn;
  return d;
}

const TEXTURE_SLOTS = ["map", "normalMap", "roughnessMap", "metalnessMap", "emissiveMap", "alphaMap", "aoMap", "bumpMap"];

function isSharedResource(resource) {
  const flags = resource && resource.userData;
  return Boolean(flags && (flags.shared || flags.sharedPropGeo || flags.sharedPropMat || flags.sharedPbrTex));
}

// Marks a geometry, material or texture that many meshes use, so disposeObject3D leaves it alone.
function markShared(resource) {
  if (resource) {
    if (!resource.userData) resource.userData = {};
    resource.userData.shared = true;
  }
  return resource;
}

// Detaches a subtree and frees what only it uses. Shared geometry, materials and textures stay.
function disposeObject3D(root) {
  if (!root) return;
  if (root.parent) root.parent.remove(root);
  const seen = new Set();
  const release = (resource) => {
    if (!resource || seen.has(resource) || isSharedResource(resource)) return;
    seen.add(resource);
    if (typeof resource.dispose === "function") resource.dispose();
  };
  root.traverse((obj) => {
    const flags = obj.userData || {};
    // Every Sprite shares one geometry inside three.js; freeing it would hit all of them.
    if (obj.geometry && !obj.isSprite && !flags.sharedGeo) release(obj.geometry);
    if (obj.material && !flags.sharedMat) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((mat) => {
        if (!mat || isSharedResource(mat)) return;
        TEXTURE_SLOTS.forEach((slot) => release(mat[slot]));
        release(mat);
      });
    }
    if (obj.isInstancedMesh && typeof obj.dispose === "function") obj.dispose();
  });
}

export {
  getEngine,
  getMissingEngineParts,
  dampFactor,
  shortestAngle,
  markShared,
  isSharedResource,
  disposeObject3D
};
