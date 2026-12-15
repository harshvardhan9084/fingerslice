"use strict";
var fingerslice = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/sdk/fingerslice.ts
  var fingerslice_exports = {};
  __export(fingerslice_exports, {
    collectSignals: () => collectSignals,
    identify: () => identify
  });

  // src/sdk/collectors/hash.ts
  async function sha256Hex(input) {
    const data = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  // src/sdk/collectors/canvas.ts
  function render() {
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 280;
      canvas.height = 60;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
      grad.addColorStop(0, "#f0f4ff");
      grad.addColorStop(1, "#132a4a");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "rgb(20,60,130)";
      ctx.font = "17px 'Arial'";
      ctx.fillText("fingerslice \u2713 \xE9\xFC\xF1 09/2026", 4, 22);
      ctx.fillStyle = "rgba(180,40,60,0.85)";
      ctx.font = "13px 'Times New Roman'";
      ctx.fillText("g1@LQ | ww il1 O0 mnn \u2260 \u2248", 6, 40);
      ctx.strokeStyle = "rgba(30,120,90,0.9)";
      ctx.beginPath();
      ctx.arc(250, 30, 18, 0, Math.PI * 1.5);
      ctx.stroke();
      ctx.globalCompositeOperation = "multiply";
      ctx.fillStyle = "rgba(90,90,200,0.35)";
      ctx.fillRect(60, 8, 40, 44);
      ctx.globalCompositeOperation = "source-over";
      return canvas.toDataURL();
    } catch (e) {
      return null;
    }
  }
  async function collectCanvas() {
    const first = render();
    const second = render();
    if (!first) return { hash: null, noise: false };
    const noise = second !== null && second !== first;
    return { hash: await sha256Hex(first), noise };
  }

  // src/sdk/collectors/audio.ts
  function getOfflineContext(length = 5e3) {
    const w = window;
    try {
      const Ctor = w.OfflineAudioContext || w.webkitOfflineAudioContext;
      if (!Ctor) return null;
      return new Ctor(1, length, 44100);
    } catch (e) {
      return null;
    }
  }
  async function renderOnce() {
    var _a2, _b;
    const ctx = getOfflineContext();
    if (!ctx) return null;
    try {
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.value = 1e4;
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -50;
      compressor.knee.value = 40;
      compressor.ratio.value = 12;
      compressor.attack.value = 0;
      compressor.release.value = 0.25;
      osc.connect(compressor);
      compressor.connect(ctx.destination);
      osc.start();
      const buffer = await ctx.startRendering();
      const data = buffer.getChannelData(0);
      let sum = 0;
      let max = 0;
      for (let i = 4500; i < 5e3; i++) {
        const v = Math.abs(data[i]);
        sum += v;
        if (v > max) max = v;
      }
      return `${ctx.sampleRate}|${sum.toFixed(8)}|${max.toFixed(8)}|${(_b = (_a2 = data[4500]) == null ? void 0 : _a2.toFixed(6)) != null ? _b : ""}`;
    } catch (e) {
      return null;
    }
  }
  async function collectAudio() {
    const first = await renderOnce();
    if (!first) return { hash: null, noise: false };
    const second = await renderOnce();
    const noise = second !== null && second !== first;
    return { hash: await sha256Hex(first), noise };
  }

  // src/sdk/collectors/fonts.ts
  var BASE_FONTS = ["monospace", "serif", "sans-serif"];
  var PROBE = "mmmmmmmmmmlli WwwiI1l Oo0 \xC9\xE9\xFC";
  var CANDIDATES = [
    "Arial",
    "Arial Black",
    "Calibri",
    "Cambria",
    "Candara",
    "Comic Sans MS",
    "Consolas",
    "Constantia",
    "Corbel",
    "Courier New",
    "Ebrima",
    "Franklin Gothic Medium",
    "Gabriola",
    "Georgia",
    "Impact",
    "Lucida Console",
    "Lucida Sans Unicode",
    "Malgun Gothic",
    "Microsoft Sans Serif",
    "MS Gothic",
    "MS PGothic",
    "MS UI Gothic",
    "MV Boli",
    "Myanmar Text",
    "Nirmala UI",
    "Palatino Linotype",
    "Segoe Print",
    "Segoe Script",
    "Segoe UI",
    "SimSun",
    "Sitka",
    "Sylfaen",
    "Symbol",
    "Tahoma",
    "Times New Roman",
    "Trebuchet MS",
    "Verdana",
    "Webdings",
    "Wingdings",
    "Yu Gothic",
    // macOS
    "American Typewriter",
    "Andale Mono",
    "Apple Chancery",
    "AppleGothic",
    "Avenir",
    "Avenir Next",
    "Baskerville",
    "Big Caslon",
    "Chalkboard",
    "Chalkduster",
    "Cochin",
    "Copperplate",
    "Didot",
    "Futura",
    "Geneva",
    "Helvetica",
    "Helvetica Neue",
    "Hiragino Mincho ProN",
    "Hoefler Text",
    "Menlo",
    "Monaco",
    "Optima",
    "Osaka",
    "SF Pro Text",
    "Zapfino",
    // Linux / common
    "Cantarell",
    "DejaVu Sans",
    "DejaVu Serif",
    "FreeMono",
    "FreeSans",
    "FreeSerif",
    "Liberation Mono",
    "Liberation Sans",
    "Liberation Serif",
    "Nimbus Mono",
    "Nimbus Roman",
    "Nimbus Sans",
    "Noto Sans",
    "Noto Serif",
    "Open Sans",
    "Roboto",
    "Ubuntu"
  ];
  function measure(ctx, font) {
    ctx.font = `72px ${quoteIfNeeded(font)}, monospace`;
    return ctx.measureText(PROBE).width;
  }
  function quoteIfNeeded(font) {
    return /[^a-zA-Z0-9-]/.test(font) ? `"${font.replace(/"/g, "")}"` : font;
  }
  async function collectFonts() {
    try {
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      const base = {};
      for (const b of BASE_FONTS) {
        ctx.font = `72px ${b}`;
        base[b] = ctx.measureText(PROBE).width;
      }
      const detected = [];
      for (const font of CANDIDATES) {
        let hits = 0;
        for (const b of BASE_FONTS) {
          const w = measure(ctx, font);
          if (Math.abs(w - base[b]) > 0.5) hits++;
        }
        if (hits >= 2) detected.push(font);
      }
      return detected;
    } catch (e) {
      return null;
    }
  }

  // src/sdk/collectors/webgl.ts
  async function collectWebGL() {
    var _a2, _b;
    let gl = null;
    try {
      const canvas = document.createElement("canvas");
      gl = canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
    } catch (e) {
      return { vendor: null, renderer: null, paramsHash: null };
    }
    if (!gl) return { vendor: null, renderer: null, paramsHash: null };
    let vendor = null;
    let renderer = null;
    try {
      const dbg = gl.getExtension("WEBGL_debug_renderer_info");
      if (dbg) {
        vendor = gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL);
        renderer = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
      }
      if (!vendor) vendor = (_a2 = gl.getParameter(gl.VENDOR)) != null ? _a2 : null;
      if (!renderer) renderer = (_b = gl.getParameter(gl.RENDERER)) != null ? _b : null;
    } catch (e) {
    }
    let paramsHash = null;
    try {
      const namedParams = [
        gl.MAX_TEXTURE_SIZE,
        gl.MAX_VIEWPORT_DIMS,
        gl.MAX_VERTEX_ATTRIBS,
        gl.MAX_VERTEX_UNIFORM_VECTORS,
        gl.MAX_VARYING_VECTORS,
        gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS,
        gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS,
        gl.MAX_TEXTURE_IMAGE_UNITS,
        gl.MAX_RENDERBUFFER_SIZE,
        gl.MAX_CUBE_MAP_TEXTURE_SIZE,
        gl.ALIASED_LINE_WIDTH_RANGE,
        gl.ALIASED_POINT_SIZE_RANGE
      ];
      const parts = [];
      for (const p of namedParams) {
        try {
          const v = gl.getParameter(p);
          if (v === null || v === void 0) continue;
          parts.push(
            `${p}:${Array.isArray(v) || ArrayBuffer.isView(v) ? Array.from(v).join(",") : String(v)}`
          );
        } catch (e) {
        }
      }
      parts.push(String(gl.getParameter(gl.VERSION)));
      parts.push(String(gl.getParameter(gl.SHADING_LANGUAGE_VERSION)));
      paramsHash = await sha256Hex(parts.join("|"));
    } catch (e) {
      paramsHash = null;
    }
    return { vendor, renderer, paramsHash };
  }

  // src/sdk/collectors/environment.ts
  function collectHardware() {
    const n = navigator;
    return {
      concurrency: typeof navigator.hardwareConcurrency === "number" ? navigator.hardwareConcurrency : null,
      deviceMemory: typeof n.deviceMemory === "number" ? n.deviceMemory : null
    };
  }
  function collectScreen() {
    var _a2;
    try {
      return {
        width: window.screen.width,
        height: window.screen.height,
        depth: window.screen.colorDepth,
        pixelRatio: (_a2 = window.devicePixelRatio) != null ? _a2 : null
      };
    } catch (e) {
      return null;
    }
  }
  function collectTimezone() {
    var _a2;
    try {
      return (_a2 = Intl.DateTimeFormat().resolvedOptions().timeZone) != null ? _a2 : null;
    } catch (e) {
      return null;
    }
  }
  function collectLanguages() {
    try {
      const langs = navigator.languages;
      return langs && langs.length > 0 ? langs.join(",") : navigator.language || null;
    } catch (e) {
      return null;
    }
  }
  function collectPlatform() {
    var _a2;
    try {
      const n = navigator;
      if ((_a2 = n.userAgentData) == null ? void 0 : _a2.platform) return n.userAgentData.platform;
      return navigator.platform || null;
    } catch (e) {
      return null;
    }
  }
  function collectTouchPoints() {
    try {
      return typeof navigator.maxTouchPoints === "number" ? navigator.maxTouchPoints : null;
    } catch (e) {
      return null;
    }
  }

  // src/sdk/fingerslice.ts
  var COLLECTOR_TIMEOUT_MS = 1500;
  function withTimeout(p, ms, fallback) {
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(fallback), ms);
      p.then((v) => {
        clearTimeout(timer);
        resolve(v);
      }).catch(() => {
        clearTimeout(timer);
        resolve(fallback);
      });
    });
  }
  async function collectSignals() {
    const [webgl, canvas, audio, fonts] = await Promise.all([
      withTimeout(collectWebGL(), COLLECTOR_TIMEOUT_MS, { vendor: null, renderer: null, paramsHash: null }),
      withTimeout(collectCanvas(), COLLECTOR_TIMEOUT_MS, { hash: null, noise: false }),
      withTimeout(collectAudio(), COLLECTOR_TIMEOUT_MS, { hash: null, noise: false }),
      withTimeout(collectFonts(), COLLECTOR_TIMEOUT_MS, null)
    ]);
    return {
      webgl,
      canvas,
      audio,
      fonts,
      hardware: collectHardware(),
      screen: collectScreen(),
      timezone: collectTimezone(),
      languages: collectLanguages(),
      platform: collectPlatform(),
      touchPoints: collectTouchPoints()
    };
  }
  function applyToggles(vector, t) {
    let v = vector;
    if (t.simulateOtherBrowser) {
      v = { ...v, canvas: { hash: null, noise: false }, fonts: null };
    }
    if (t.simulateNewDevice) {
      v = {
        ...v,
        webgl: { vendor: null, renderer: null, paramsHash: null },
        audio: { hash: null, noise: false },
        hardware: { concurrency: null, deviceMemory: null }
      };
    }
    return v;
  }
  var _a;
  var SCRIPT_ENDPOINT = typeof document !== "undefined" && document.currentScript instanceof HTMLScriptElement ? (_a = document.currentScript.dataset.endpoint) != null ? _a : null : null;
  function resolveUrl(endpoint) {
    var _a2;
    const base = ((_a2 = endpoint != null ? endpoint : SCRIPT_ENDPOINT) != null ? _a2 : "").replace(/\/+$/, "");
    return base + "/api/identify";
  }
  async function identify({ endpoint, ...toggles } = {}) {
    const vector = applyToggles(await collectSignals(), toggles);
    const url = resolveUrl(endpoint);
    const crossOrigin = typeof location !== "undefined" && new URL(url, location.href).origin !== location.origin;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ vector, ignoreCookie: Boolean(toggles.ignoreCookie) }),
      credentials: crossOrigin ? "omit" : "same-origin"
    });
    if (!res.ok) {
      throw new Error(`identify failed: HTTP ${res.status}`);
    }
    const result = await res.json();
    return { vector, result };
  }
  return __toCommonJS(fingerslice_exports);
})();
