(function () {
  const state = {
    config: null,
    catalog: null,
    probeCache: {
      url: null,
      ok: null,
      expiresAt: 0
    }
  };

  const defaultConfig = {
    primaryBaseUrl: "https://cdn.emulatorjs.org/4.1.1/data/",
    fallbackBaseUrl: "https://cdn.emulatorjs.org/4.1.1/data/",
    probeTtlMs: 120000,
    cores: {}
  };

  async function loadJsonSafe(path, fallbackValue) {
    try {
      const response = await fetch(path, { cache: "no-store" });
      if (!response.ok) return fallbackValue;
      return await response.json();
    } catch (_err) {
      return fallbackValue;
    }
  }

  async function checkUrlReachable(url, timeoutMs = 4000) {
    const now = Date.now();
    if (
      state.probeCache.url === url &&
      state.probeCache.expiresAt > now &&
      typeof state.probeCache.ok === "boolean"
    ) {
      return state.probeCache.ok;
    }

    const tryMethod = async (method) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(url, {
          method,
          signal: controller.signal,
          cache: "no-store"
        });
        clearTimeout(timer);
        return res.ok;
      } catch (_err) {
        clearTimeout(timer);
        return false;
      }
    };

    let ok = await tryMethod("HEAD");
    if (!ok) {
      ok = await tryMethod("GET");
    }

    const ttl = Number((state.config && state.config.probeTtlMs) || defaultConfig.probeTtlMs);
    state.probeCache = {
      url,
      ok,
      expiresAt: now + Math.max(10000, ttl)
    };
    return ok;
  }

  async function init() {
    state.config = await loadJsonSafe("./cores-config.json", defaultConfig);
    state.catalog = await loadJsonSafe("./catalog.json", { playLinks: [] });
    return state;
  }

  function mapCore(coreKey) {
    const cleanKey = String(coreKey || "").toLowerCase().trim();
    const entry = state.config && state.config.cores ? state.config.cores[cleanKey] : null;
    if (entry && entry.ejsCore) return entry.ejsCore;
    if (cleanKey === "ppsspp") return "psp";
    if (cleanKey === "gbc") return "gb";
    if (cleanKey === "arcade") return "fbneo";
    return cleanKey || "nes";
  }

  async function prepareCore(coreKey) {
    if (!state.config) {
      await init();
    }

    const mappedCore = mapCore(coreKey);
    const primaryBase = (state.config && state.config.primaryBaseUrl) || defaultConfig.primaryBaseUrl;
    const fallbackBase = (state.config && state.config.fallbackBaseUrl) || defaultConfig.fallbackBaseUrl;

    const normalizedPrimary = primaryBase.endsWith("/") ? primaryBase : `${primaryBase}/`;
    const normalizedFallback = fallbackBase.endsWith("/") ? fallbackBase : `${fallbackBase}/`;

    const primaryProbe = `${normalizedPrimary}loader.js`;
    const primaryOk = await checkUrlReachable(primaryProbe);
    const chosenBase = primaryOk ? normalizedPrimary : normalizedFallback;

    window.EJS_pathtodata = chosenBase;
    window.EJS_core = mappedCore;

    return {
      core: mappedCore,
      dataPath: window.EJS_pathtodata,
      usedFallback: !primaryOk
    };
  }

  window.SimboxxLoader = {
    init,
    prepareCore,
    getCatalog: () => state.catalog || { playLinks: [] },
    getConfig: () => state.config || defaultConfig
  };

  init();
})();
