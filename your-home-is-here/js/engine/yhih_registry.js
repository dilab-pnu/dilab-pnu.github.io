// Unified YHIH Engine — Shared Asset, Block, Prop, Item, Vehicle & Object Registry
// Any asset registered in one game (props.js, yhih_lab_objects.js, game.js, etc.)
// becomes immediately discoverable and instantiable across all DI Lab Playground games.

(function () {
  if (typeof window === "undefined") return;
  if (window.YHIHRegistry) return;

  const stores = {
    blocks: new Map(),
    props: new Map(),
    items: new Map(),
    vehicles: new Map(),
    objects: new Map(),
    effects: new Map()
  };

  function matchFilter(def, filter) {
    if (!filter) return true;
    if (filter.cat && def.cat !== filter.cat) return false;
    if (filter.tag && (!Array.isArray(def.tags) || !def.tags.includes(filter.tag))) return false;
    if (filter.game) {
      const games = def.games;
      if (Array.isArray(games) && !games.includes("all") && !games.includes(filter.game)) return false;
    }
    return true;
  }

  function registerEntry(storeName, def, factory) {
    if (!def || !def.id) return null;
    const store = stores[storeName];
    if (!store) return null;
    const prev = store.get(def.id);
    const mergedDef = Object.assign(
      { tags: [], games: ["all"] },
      prev ? prev.def : null,
      def
    );
    const next = {
      id: def.id,
      def: mergedDef,
      factory: typeof factory === "function" ? factory : (prev ? prev.factory : null)
    };
    store.set(def.id, next);
    return next;
  }

  function listStore(storeName, filter) {
    const out = [];
    const store = stores[storeName];
    if (!store) return out;
    store.forEach((entry) => {
      if (matchFilter(entry.def, filter)) out.push(entry.def);
    });
    return out;
  }

  const YHIHRegistry = {
    version: "1.0.0",

    // Blocks
    registerBlock(def, matBuilder) {
      return registerEntry("blocks", def, matBuilder);
    },
    getBlock(id) {
      const e = stores.blocks.get(id);
      return e ? e.def : null;
    },
    listBlocks(filter) {
      return listStore("blocks", filter);
    },

    // Props (furniture, outdoor structures, decorations)
    registerProp(def, factory) {
      return registerEntry("props", def, factory);
    },
    getPropDef(id) {
      const e = stores.props.get(id);
      return e ? e.def : null;
    },
    listProps(filter) {
      return listStore("props", filter);
    },
    createProp(id, ctx) {
      const e = stores.props.get(id);
      if (!e || typeof e.factory !== "function") return null;
      return e.factory(ctx || {}, e.def);
    },

    // Items (consumables, tools, collectibles)
    registerItem(def) {
      return registerEntry("items", def, null);
    },
    getItem(id) {
      const e = stores.items.get(id);
      return e ? e.def : null;
    },
    listItems(filter) {
      return listStore("items", filter);
    },

    // Vehicles (bike, scooter, rocket_chair, future mounts)
    registerVehicle(def, meshBuilder) {
      return registerEntry("vehicles", def, meshBuilder);
    },
    getVehicle(id) {
      const e = stores.vehicles.get(id);
      return e ? e.def : null;
    },
    listVehicles(filter) {
      return listStore("vehicles", filter);
    },
    createVehicleMesh(id, ctx) {
      const e = stores.vehicles.get(id);
      if (!e || typeof e.factory !== "function") return null;
      return e.factory(ctx || {}, e.def);
    },

    // Complex Interactive Objects (lab zones, hangar door, stadium structures, etc.)
    registerObject(def, factory) {
      return registerEntry("objects", def, factory);
    },
    getObjectDef(id) {
      const e = stores.objects.get(id);
      return e ? e.def : null;
    },
    listObjects(filter) {
      return listStore("objects", filter);
    },
    createObject(id, ctx) {
      const e = stores.objects.get(id);
      if (!e || typeof e.factory !== "function") return null;
      return e.factory(ctx || {}, e.def);
    },

    // Effects
    registerEffect(id, handler) {
      if (!id || typeof handler !== "function") return null;
      stores.effects.set(id, handler);
      return handler;
    },
    getEffect(id) {
      return stores.effects.get(id) || null;
    },

    // Diagnostics summary
    summary() {
      return {
        blocks: stores.blocks.size,
        props: stores.props.size,
        items: stores.items.size,
        vehicles: stores.vehicles.size,
        objects: stores.objects.size,
        effects: stores.effects.size
      };
    }
  };

  // Pre-register canonical YHIH items so all games share item metadata immediately
  [
    { id: "vita500", name: "비타파워 500", cat: "소모품", icon: "⚡", tier: 1, price: 80, tags: ["buff", "consumable"] },
    { id: "vita1000", name: "비타파워 1000", cat: "소모품", icon: "🔋", tier: 2, price: 200, tags: ["buff", "consumable"] },
    { id: "vitamax", name: "비타파워 맥스", cat: "소모품", icon: "🌈", tier: 3, price: 500, tags: ["buff", "consumable", "rainbow"] },
    { id: "medkit", name: "구급상자", cat: "소모품", icon: "🩹", price: 120, tags: ["heal", "consumable"] },
    { id: "cigarettes", name: "담배 1갑", cat: "소모품", icon: "🚬", price: 100, tags: ["smoke", "consumable"] },
    { id: "pebble", name: "짱돌", cat: "도구", icon: "🪨", tags: ["tool", "throwable"] }
  ].forEach((item) => YHIHRegistry.registerItem(item));

  window.YHIHRegistry = YHIHRegistry;
})();
