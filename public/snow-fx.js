/* Падающий снег — общий движок для виджета OBS (snow-overlay.html) и предпросмотра во вкладке «Виджеты».
   SnowFX.create(canvas, options) -> { update(options), destroy() }
   SnowFX.fromParams(URLSearchParams) / SnowFX.toParams(options) — настройки в ссылке виджета. */
(function () {
  "use strict";

  var DEFAULTS = {
    density: 55,     // количество снежинок, 1–100
    sizeMin: 3,      // минимальный радиус снежинки, px (для экрана 1080p)
    sizeMax: 11,     // максимальный радиус
    speed: 40,       // скорость падения, 1–100
    wind: 10,        // ветер: −100 (влево) … 100 (вправо)
    turb: 35,        // качание и порывистость, 0–100
    shape: "mixed",  // dots | flakes | mixed | sparks
    color: "#ffffff",
    variance: true,  // лёгкие оттенки у снежинок
    opacity: 90,     // общая непрозрачность, 10–100
    depth: true,     // глубина: дальние мельче, ближние крупнее и размытее
    blur: 35,        // сила размытия при глубине, 0–100
    dir: "down",     // down | up
    spin: true,      // вращение снежинок
    sparkle: false,  // мерцание
    fps: 60          // 30 или 60
  };
  var SHAPES = ["dots", "flakes", "mixed", "sparks"];

  function clamp(v, a, b) { v = Number(v); if (!isFinite(v)) return a; return Math.max(a, Math.min(b, v)); }
  function bool(v, d) { if (typeof v === "boolean") return v; if (v === "1" || v === "true") return true; if (v === "0" || v === "false") return false; return d; }
  function hex(v, d) { v = String(v || "").trim().replace(/^#/, ""); if (/^[0-9a-f]{3}$/i.test(v)) v = v.replace(/./g, "$&$&"); return /^[0-9a-f]{6}$/i.test(v) ? "#" + v.toLowerCase() : d; }

  function normalize(o) {
    var s = Object.assign({}, DEFAULTS, o || {});
    var out = {
      density: Math.round(clamp(s.density, 1, 100)),
      sizeMin: clamp(s.sizeMin, 1, 30),
      sizeMax: clamp(s.sizeMax, 1, 40),
      speed: Math.round(clamp(s.speed, 1, 100)),
      wind: Math.round(clamp(s.wind, -100, 100)),
      turb: Math.round(clamp(s.turb, 0, 100)),
      shape: SHAPES.indexOf(s.shape) >= 0 ? s.shape : DEFAULTS.shape,
      color: hex(s.color, DEFAULTS.color),
      variance: bool(s.variance, DEFAULTS.variance),
      opacity: Math.round(clamp(s.opacity, 10, 100)),
      depth: bool(s.depth, DEFAULTS.depth),
      blur: Math.round(clamp(s.blur, 0, 100)),
      dir: s.dir === "up" ? "up" : "down",
      spin: bool(s.spin, DEFAULTS.spin),
      sparkle: bool(s.sparkle, DEFAULTS.sparkle),
      fps: Number(s.fps) === 30 ? 30 : 60
    };
    if (out.sizeMax < out.sizeMin) out.sizeMax = out.sizeMin;
    return out;
  }

  function fromParams(p) {
    var o = {};
    function num(k, name) { if (p.has(k)) o[name || k] = Number(p.get(k)); }
    function str(k, name) { if (p.has(k)) o[name || k] = p.get(k); }
    function flag(k, name) { if (p.has(k)) o[name || k] = p.get(k) === "1" || p.get(k) === "true"; }
    num("density"); num("smin", "sizeMin"); num("smax", "sizeMax"); num("speed"); num("wind"); num("turb"); str("shape"); str("color");
    flag("var", "variance"); num("opacity"); flag("depth"); num("blur"); str("dir"); flag("spin"); flag("sparkle"); num("fps");
    return normalize(o);
  }
  function toParams(opts) {
    var o = normalize(opts), d = normalize({}), p = new URLSearchParams();
    function put(k, v, def) { if (v !== def) p.set(k, typeof v === "boolean" ? (v ? "1" : "0") : String(v)); }
    put("density", o.density, d.density); put("smin", o.sizeMin, d.sizeMin); put("smax", o.sizeMax, d.sizeMax); put("speed", o.speed, d.speed);
    put("wind", o.wind, d.wind); put("turb", o.turb, d.turb); put("shape", o.shape, d.shape);
    if (o.color !== d.color) p.set("color", o.color.slice(1));
    put("var", o.variance, d.variance); put("opacity", o.opacity, d.opacity); put("depth", o.depth, d.depth); put("blur", o.blur, d.blur);
    put("dir", o.dir, d.dir); put("spin", o.spin, d.spin); put("sparkle", o.sparkle, d.sparkle); put("fps", o.fps, d.fps);
    return p;
  }

  // ---- цвет ----
  function rgb(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
  function mix(a, b, t) { return [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)]; }
  function css(c, a) { return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + (a === undefined ? 1 : a) + ")"; }
  function variants(base) {   // 4 близких оттенка: базовый, ледяной, светлее, холоднее
    var c = rgb(base);
    return [c, mix(c, [196, 226, 255], 0.55), mix(c, [255, 255, 255], 0.5), mix(c, [168, 205, 255], 0.38)];
  }

  // ---- спрайты ----
  function drawSprite(kind, S, col, soft) {
    var cv = document.createElement("canvas"); cv.width = cv.height = S;
    var g = cv.getContext("2d"), c = S / 2, R = S / 2 - 1;
    if (soft > 0 && g.filter !== undefined) g.filter = "blur(" + (soft * S * 0.045).toFixed(2) + "px)";
    if (kind === "dots") {
      var hard = Math.max(0.12, 0.62 - soft * 0.1);
      var gr = g.createRadialGradient(c, c, 0, c, c, R);
      gr.addColorStop(0, css(col, 1)); gr.addColorStop(hard, css(col, 0.92)); gr.addColorStop(1, css(col, 0));
      g.fillStyle = gr; g.beginPath(); g.arc(c, c, R, 0, 6.2832); g.fill();
    } else if (kind === "flakes") {
      g.translate(c, c); g.strokeStyle = css(col, 0.96); g.lineCap = "round";
      var lw = Math.max(1, S * 0.05), arm = R * 0.9;
      g.lineWidth = lw;
      for (var i = 0; i < 6; i++) {
        g.save(); g.rotate(i * Math.PI / 3);
        g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -arm); g.stroke();
        [0.42, 0.68].forEach(function (p, k) {
          var y = -arm * p, len = arm * (k ? 0.2 : 0.3);
          g.beginPath(); g.moveTo(0, y); g.lineTo(len * 0.82, y - len * 0.7); g.moveTo(0, y); g.lineTo(-len * 0.82, y - len * 0.7); g.stroke();
        });
        g.restore();
      }
      g.fillStyle = css(col, 0.95); g.beginPath(); g.arc(0, 0, lw * 1.2, 0, 6.2832); g.fill();
    } else {   // sparks — четырёхконечная блестящая звёздочка со свечением
      var gl = g.createRadialGradient(c, c, 0, c, c, R);
      gl.addColorStop(0, css(col, 0.55)); gl.addColorStop(0.35, css(col, 0.14)); gl.addColorStop(1, css(col, 0));
      g.fillStyle = gl; g.beginPath(); g.arc(c, c, R, 0, 6.2832); g.fill();
      g.translate(c, c); g.fillStyle = css(col, 1);
      g.beginPath();
      g.moveTo(0, -R * 0.92); g.quadraticCurveTo(R * 0.09, -R * 0.09, R * 0.92, 0); g.quadraticCurveTo(R * 0.09, R * 0.09, 0, R * 0.92); g.quadraticCurveTo(-R * 0.09, R * 0.09, -R * 0.92, 0); g.quadraticCurveTo(-R * 0.09, -R * 0.09, 0, -R * 0.92);
      g.fill();
      g.rotate(Math.PI / 4); g.beginPath();
      g.moveTo(0, -R * 0.5); g.quadraticCurveTo(R * 0.06, -R * 0.06, R * 0.5, 0); g.quadraticCurveTo(R * 0.06, R * 0.06, 0, R * 0.5); g.quadraticCurveTo(-R * 0.06, R * 0.06, -R * 0.5, 0); g.quadraticCurveTo(-R * 0.06, -R * 0.06, 0, -R * 0.5);
      g.fill();
    }
    return cv;
  }

  function create(canvas, options) {
    var o = normalize(options), ctx = canvas.getContext("2d");
    var W = 0, H = 0, dpr = 1, scale = 1, flakes = [], cache = {}, raf = 0, last = 0, t = 0, acc = 0, dead = false, ro = null, palette = variants(o.color);

    function resize() {
      var r = canvas.getBoundingClientRect(), w = Math.max(2, Math.round(r.width)), h = Math.max(2, Math.round(r.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
      var ow = W, oh = H; W = w; H = h; scale = Math.max(0.35, Math.min(2.2, H / 1080));
      if (ow && oh) flakes.forEach(function (f) { f.x *= W / ow; f.y *= H / oh; });
      fit();
    }
    function targetCount() { return Math.round(o.density * 8 * Math.max(0.3, Math.min(2.5, (W * H) / (1920 * 1080)))); }
    function smooth(a, b, x) { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); }

    function spec(f) {   // свойства снежинки, зависящие от настроек
      var z = o.depth ? Math.pow(Math.random(), 1.35) : Math.random();
      f.z = z;
      f.r = (o.sizeMin + (o.sizeMax - o.sizeMin) * (o.depth ? z : Math.random())) * scale;
      f.sf = o.depth ? 0.5 + z * 0.85 : 0.6 + Math.random() * 0.8;
      f.alpha = (o.opacity / 100) * (o.depth ? 0.42 + z * 0.58 : 0.6 + Math.random() * 0.4);
      var b = o.blur / 100 * (z > 0.7 ? (z - 0.7) / 0.3 : (z < 0.22 ? (0.22 - z) / 0.22 * 0.45 : 0));
      f.soft = o.depth ? Math.round(b * 4) : 0;
      f.kind = o.shape === "mixed" ? (Math.random() < 0.55 ? "dots" : (Math.random() < 0.8 ? "flakes" : "sparks")) : (o.shape === "flakes" ? "flakes" : o.shape === "sparks" ? "sparks" : "dots");
      f.v = o.variance ? Math.floor(Math.random() * 4) : 0;
      f.phase = Math.random() * 6.2832; f.sway = 0.6 + Math.random() * 1.4; f.tw = 1.5 + Math.random() * 3;
      f.rot = Math.random() * 6.2832; f.rs = (Math.random() - 0.5) * 1.4;
    }
    function place(f, initial) {
      f.x = Math.random() * (W + 80) - 40;
      f.y = initial ? Math.random() * H : (o.dir === "up" ? H + f.r * 2 + Math.random() * 40 : -f.r * 2 - Math.random() * 40);
    }
    function fit() {
      var n = targetCount();
      while (flakes.length < n) { var f = {}; spec(f); place(f, true); flakes.push(f); }
      if (flakes.length > n) flakes.length = n;
    }
    function respec() { cache = {}; palette = variants(o.color); flakes.forEach(function (f) { var x = f.x, y = f.y; spec(f); f.x = x; f.y = y; }); fit(); }

    function sprite(f) {
      var px = Math.max(6, Math.min(256, Math.round(f.r * 2 * dpr))), bucket = px <= 24 ? px : Math.round(px / 4) * 4;
      var key = f.kind + "|" + bucket + "|" + f.soft + "|" + f.v, s = cache[key];
      if (!s) s = cache[key] = drawSprite(f.kind, bucket, palette[f.v], f.soft);
      return s;
    }

    function frame(now) {
      if (dead) return;
      raf = requestAnimationFrame(frame);
      var dt = (now - last) / 1000;
      if (dt < 1 / o.fps - 0.002) return;
      last = now; dt = Math.min(dt, 0.06); t += dt;
      var dirY = o.dir === "up" ? -1 : 1, base = (30 + o.speed * 3.6) * scale * dirY;
      var windBase = o.wind * 2.8 * scale, gust = (Math.sin(t * 0.33) * 0.6 + Math.sin(t * 0.87 + 1.3) * 0.4) * o.turb * 1.4 * scale, sw = o.turb * 0.55 * scale;
      var mX = 60;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      for (var i = 0; i < flakes.length; i++) {
        var f = flakes[i];
        f.phase += dt * f.sway; f.rot += f.rs * dt;
        f.x += (windBase * (0.55 + f.z * 0.9) + gust * (0.4 + f.z) + Math.sin(f.phase) * sw * (0.5 + f.z * 0.7)) * dt;
        f.y += base * f.sf * dt;
        if (f.y > H + f.r * 2 + 10 || f.y < -f.r * 2 - 50) { if ((dirY > 0 && f.y > 0) || (dirY < 0 && f.y < 0)) { spec(f); place(f, false); } }
        if (f.x > W + mX) f.x -= W + mX * 2; else if (f.x < -mX) f.x += W + mX * 2;
        var a = f.alpha; if (o.sparkle) a *= 0.45 + 0.55 * Math.abs(Math.sin(t * f.tw + f.phase));
        if (a < 0.01) continue;
        ctx.globalAlpha = a;
        var s = sprite(f), r = f.r;
        if (o.spin && f.kind !== "dots") { ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.rot); ctx.drawImage(s, -r, -r, r * 2, r * 2); ctx.restore(); }
        else ctx.drawImage(s, f.x - r, f.y - r, r * 2, r * 2);
      }
      ctx.globalAlpha = 1;
    }

    resize();
    if (typeof ResizeObserver !== "undefined") { ro = new ResizeObserver(resize); ro.observe(canvas); } else window.addEventListener("resize", resize);
    raf = requestAnimationFrame(function (n) { last = n; frame(n); });

    return {
      update: function (next) {
        var prev = o; o = normalize(next);
        var rebuild = prev.shape !== o.shape || prev.color !== o.color || prev.variance !== o.variance || prev.depth !== o.depth || prev.blur !== o.blur || prev.sizeMin !== o.sizeMin || prev.sizeMax !== o.sizeMax || prev.opacity !== o.opacity || prev.dir !== o.dir;
        if (rebuild) respec(); else fit();
      },
      destroy: function () { dead = true; cancelAnimationFrame(raf); if (ro) ro.disconnect(); else window.removeEventListener("resize", resize); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); }
    };
  }

  window.SnowFX = { create: create, defaults: normalize({}), normalize: normalize, fromParams: fromParams, toParams: toParams };
})();
