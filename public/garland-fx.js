/* Гирлянда — общий движок для виджета OBS (garland-overlay.html) и предпросмотра во вкладке «Виджеты».
   GarlandFX.create(canvas, options) -> { update(options), destroy() }
   GarlandFX.fromParams(URLSearchParams) / GarlandFX.toParams(options) — настройки в ссылке виджета. */
(function () {
  "use strict";

  var PRESETS = {
    color:   { name: "Цветная",       colors: ["#ff3b3b", "#ffb020", "#35d07f", "#2d9cff", "#b56bff"] },
    warm:    { name: "Тёплая",        colors: ["#ffd27a", "#ffbf5e", "#ffe3a8", "#ffc46b"] },
    cold:    { name: "Холодная",      colors: ["#e4f6ff", "#9fd8ff", "#7cc4ff", "#f1fbff"] },
    redgold: { name: "Красно-золотая", colors: ["#ff3040", "#ffcc33"] },
    rainbow: { name: "Радужная",      colors: ["#ff3b3b", "#ff9a1f", "#ffe033", "#3fd96b", "#2db8ff", "#5b6bff", "#b86bff"] },
    neon:    { name: "Неоновая",      colors: ["#ff2bd6", "#00f0ff", "#7cff00", "#ffee00"] },
    pastel:  { name: "Пастельная",    colors: ["#ffb3c7", "#b8e0ff", "#c9f7d0", "#fff2a8", "#e0c8ff"] },
    custom:  { name: "Свои цвета",    colors: [] }
  };
  var SIDES = ["top", "bottom", "left", "right", "frame"];
  var SHAPES = ["round", "drop", "mini", "star", "candle"];
  var ANIMS = ["steady", "blink", "alternate", "chase", "twinkle", "fade", "wave", "cycle"];

  var DEFAULTS = {
    preset: "color",
    colors: ["#ff3b3b", "#ffd23f", "#35d07f", "#2d9cff"],   // для пресета «Свои цвета»
    side: "top",
    rows: 1,         // рядов гирлянды, 1–3
    swags: 6,        // дуг на каждой стороне, 1–16
    sag: 55,         // провисание, 0–100
    size: 14,        // размер лампочек, 6–32
    spacing: 46,     // расстояние между лампочками, 18–120
    shape: "round",
    wire: "#0d3b22", // цвет провода
    wireW: 2,        // толщина провода, 1–8
    anim: "twinkle",
    speed: 40,       // скорость анимации, 1–100
    glow: 60,        // свечение, 0–100
    brightness: 100  // яркость, 20–100
  };

  function clamp(v, a, b) { v = Number(v); if (!isFinite(v)) return a; return Math.max(a, Math.min(b, v)); }
  function hex(v, d) { v = String(v || "").trim().replace(/^#/, ""); if (/^[0-9a-f]{3}$/i.test(v)) v = v.replace(/./g, "$&$&"); return /^[0-9a-f]{6}$/i.test(v) ? "#" + v.toLowerCase() : d; }
  function pick(v, list, d) { return list.indexOf(v) >= 0 ? v : d; }

  function normalize(o) {
    var s = Object.assign({}, DEFAULTS, o || {});
    var cols = (Array.isArray(s.colors) ? s.colors : []).map(function (c) { return hex(c, ""); }).filter(Boolean).slice(0, 6);
    if (!cols.length) cols = DEFAULTS.colors.slice();
    return {
      preset: PRESETS[s.preset] ? s.preset : DEFAULTS.preset, colors: cols,
      side: pick(s.side, SIDES, DEFAULTS.side), rows: Math.round(clamp(s.rows, 1, 3)), swags: Math.round(clamp(s.swags, 1, 16)),
      sag: Math.round(clamp(s.sag, 0, 100)), size: Math.round(clamp(s.size, 6, 32)), spacing: Math.round(clamp(s.spacing, 18, 120)),
      shape: pick(s.shape, SHAPES, DEFAULTS.shape), wire: hex(s.wire, DEFAULTS.wire), wireW: Math.round(clamp(s.wireW, 1, 8)),
      anim: pick(s.anim, ANIMS, DEFAULTS.anim), speed: Math.round(clamp(s.speed, 1, 100)), glow: Math.round(clamp(s.glow, 0, 100)), brightness: Math.round(clamp(s.brightness, 20, 100))
    };
  }
  function palette(o) { return o.preset === "custom" ? o.colors : PRESETS[o.preset].colors; }

  function fromParams(p) {
    var o = {};
    function num(k, n) { if (p.has(k)) o[n || k] = Number(p.get(k)); }
    function str(k, n) { if (p.has(k)) o[n || k] = p.get(k); }
    str("preset"); if (p.has("colors")) o.colors = p.get("colors").split(",").map(function (c) { return "#" + c; });
    str("side"); num("rows"); num("swags"); num("sag"); num("size"); num("spacing"); str("shape"); str("wire"); num("wirew", "wireW"); str("anim"); num("speed"); num("glow"); num("brightness");
    return normalize(o);
  }
  function toParams(opts) {
    var o = normalize(opts), d = normalize({}), p = new URLSearchParams();
    function put(k, v, def) { if (v !== def) p.set(k, String(v)); }
    put("preset", o.preset, d.preset);
    if (o.preset === "custom") p.set("colors", o.colors.map(function (c) { return c.slice(1); }).join(","));
    put("side", o.side, d.side); put("rows", o.rows, d.rows); put("swags", o.swags, d.swags); put("sag", o.sag, d.sag); put("size", o.size, d.size);
    put("spacing", o.spacing, d.spacing); put("shape", o.shape, d.shape);
    if (o.wire !== d.wire) p.set("wire", o.wire.slice(1));
    put("wirew", o.wireW, d.wireW); put("anim", o.anim, d.anim); put("speed", o.speed, d.speed); put("glow", o.glow, d.glow); put("brightness", o.brightness, d.brightness);
    return p;
  }

  // ---- цвет ----
  function rgb(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
  function mix(a, b, t) { return [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)]; }
  function css(c, a) { return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + (a === undefined ? 1 : a) + ")"; }
  function smoothstep(a, b, x) { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); }
  function hash(n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

  // Размеры лампочки по форме: длина цоколя, центр колбы и общая длина (вдоль направления «вниз» от провода).
  function metrics(shape, r) {
    if (shape === "mini") return { sl: r * 0.5, center: r * 0.5 + r * 0.7, len: r * 0.5 + r * 1.4, rr: r * 0.7 };
    if (shape === "drop") return { sl: r * 0.75, center: r * 0.75 + r * 1.25, len: r * 0.75 + r * 2.5, rr: r };
    if (shape === "candle") return { sl: r * 0.7, center: r * 0.7 + r * 1.3, len: r * 0.7 + r * 2.7, rr: r * 0.9 };
    if (shape === "star") return { sl: r * 0.7, center: r * 0.7 + r * 1.15, len: r * 0.7 + r * 2.3, rr: r * 1.15 };
    return { sl: r * 0.8, center: r * 0.8 + r, len: r * 0.8 + r * 2, rr: r };
  }

  function bodyPath(g, shape, r, m) {
    g.beginPath();
    if (shape === "drop") {
      g.moveTo(-r * 0.46, m.sl); g.bezierCurveTo(-r * 1.2, m.sl + r * 0.9, -r * 0.95, m.sl + r * 2.0, 0, m.sl + r * 2.5);
      g.bezierCurveTo(r * 0.95, m.sl + r * 2.0, r * 1.2, m.sl + r * 0.9, r * 0.46, m.sl); g.closePath();
    } else if (shape === "candle") {
      var w = r * 0.78, t = m.sl, b = m.sl + r * 2.35;
      g.moveTo(-w * 0.8, t); g.lineTo(-w, t + r * 0.5); g.lineTo(-w, b - w); g.quadraticCurveTo(-w, b, 0, b + r * 0.35); g.quadraticCurveTo(w, b, w, b - w); g.lineTo(w, t + r * 0.5); g.lineTo(w * 0.8, t); g.closePath();
    } else if (shape === "star") {
      var cx = 0, cy = m.center, R = r * 1.15, ri = R * 0.46;
      for (var i = 0; i < 10; i++) { var rad = i % 2 ? ri : R, a = -Math.PI / 2 + i * Math.PI / 5; g[i ? "lineTo" : "moveTo"](cx + Math.cos(a) * rad, cy + Math.sin(a) * rad); }
      g.closePath();
    } else { g.arc(0, m.center, m.rr, 0, 6.2832); }
  }

  function bodySprite(shape, r, col, lit, dpr) {
    var m = metrics(shape, r), half = Math.ceil(r * 1.4 + 2), top = 2, cw = half * 2, ch = Math.ceil(m.len + r * 0.6 + top + 2);
    var cv = document.createElement("canvas"); cv.width = Math.ceil(cw * dpr); cv.height = Math.ceil(ch * dpr);
    var g = cv.getContext("2d"); g.scale(dpr, dpr); g.translate(half, top);   // начало координат — точка на проводе
    // цоколь
    var sw = Math.max(2.5, r * (shape === "mini" ? 0.5 : 0.62)), sg = g.createLinearGradient(-sw, 0, sw, 0);
    sg.addColorStop(0, "#1b1c22"); sg.addColorStop(0.45, "#6b6f7a"); sg.addColorStop(1, "#1b1c22");
    g.fillStyle = sg; g.fillRect(-sw, 0, sw * 2, m.sl + 0.5);
    g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(-sw, m.sl * 0.45, sw * 2, Math.max(1, r * 0.08));
    // колба
    bodyPath(g, shape, r, m);
    var c = rgb(col), base = lit ? c : mix(c, [8, 10, 16], 0.62);
    var cy = m.center, gr = g.createRadialGradient(-r * 0.28, cy - r * 0.32, r * 0.05, 0, cy, r * 1.35);
    gr.addColorStop(0, css(lit ? mix(c, [255, 255, 255], 0.75) : mix(base, [255, 255, 255], 0.18), 1));
    gr.addColorStop(0.42, css(base, 1)); gr.addColorStop(1, css(mix(base, [0, 0, 0], 0.5), 1));
    g.fillStyle = gr; g.fill();
    g.lineWidth = Math.max(0.6, r * 0.05); g.strokeStyle = css(mix(base, [0, 0, 0], 0.55), 0.7); g.stroke();
    // блик
    g.fillStyle = "rgba(255,255,255," + (lit ? 0.55 : 0.28) + ")"; g.beginPath(); g.ellipse(-r * 0.3, cy - r * 0.42, r * 0.2, r * 0.32, -0.5, 0, 6.2832); g.fill();
    return { canvas: cv, ox: half, oy: top, w: cw, h: ch };
  }
  function glowSprite(col, R, dpr) {
    var S = Math.ceil(R * 2 * dpr), cv = document.createElement("canvas"); cv.width = cv.height = S;
    var g = cv.getContext("2d"), c = rgb(col), gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    gr.addColorStop(0, css(mix(c, [255, 255, 255], 0.35), 0.95)); gr.addColorStop(0.22, css(c, 0.55)); gr.addColorStop(0.55, css(c, 0.16)); gr.addColorStop(1, css(c, 0));
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    return cv;
  }

  function create(canvas, options) {
    var o = normalize(options), ctx = canvas.getContext("2d");
    var W = 0, H = 0, dpr = 1, scale = 1, bulbs = [], wireLayer = null, sprites = {}, raf = 0, t = 0, last = 0, dead = false, ro = null;

    function resize() {
      var r = canvas.getBoundingClientRect(), w = Math.max(2, Math.round(r.width)), h = Math.max(2, Math.round(r.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
      W = w; H = h; scale = Math.max(0.35, Math.min(2.2, H / 1080));
      build();
    }

    // ---- геометрия: провод и позиции лампочек ----
    var MAX_BULBS = 520, spacingBoost = 1, capped = false;

    // Одна сторона одного ряда: набор дуг провода и лампочки на них (порядковые номера выставляются позже).
    function buildSide(side, row, out, wirePaths, frame, insets) {
      var r = o.size * scale, m = metrics(o.shape, r), rowGap = m.len + 10 * scale, sp = o.spacing * scale * spacingBoost;
      var horizontal = side === "top" || side === "bottom", full = horizontal ? W : H;
      // В рамке боковые стороны начинаются ниже верхней гирлянды и заканчиваются выше нижней — иначе лампочки сваливаются в углах
      // В режиме рамки все четыре стороны сходятся в одних и тех же угловых точках.
      // Для верхней/нижней стороны оставляем боковые отступы, для вертикальных — общий верхний и нижний уровень.
      var a0s = frame ? (horizontal ? 6 + row * rowGap : insets.top) : 0;
      var a1s = frame ? (horizontal ? full - 6 - row * rowGap : full - insets.bottom) : (!horizontal ? full - m.len * 0.9 : full);
      var span = Math.max(1, a1s - a0s);
      // В рамке длина дуги одинакова на всех сторонах: на коротких сторонах дуг меньше
      var n = (!horizontal && frame) ? Math.max(1, Math.round(o.swags * span / W)) : o.swags;
      var segNom = span / n, phase = (row % 2 === 1 && n > 1) ? 0.5 : 0;   // чётные ряды сдвинуты на пол-дуги — так гирлянды переплетаются, а не слипаются
      var bounds = [a0s];
      for (var k = 1; k <= n; k++) { var pos = a0s + (k - phase) * segNom; if (pos > a0s + 2 && pos < a1s - 2) bounds.push(pos); }
      bounds.push(a1s);
      // Провисание линейно работает во всём диапазоне 0–100%.
      // Ограничиваем только геометрически безопасной долей пролёта, а не обрезаем настройку на малых значениях.
      var sagLimit = Math.min((horizontal ? H : W) * 0.20, segNom * 0.44);
      var sagFull = (o.sag / 100) * sagLimit * (1 - row * 0.08);
      var sagMax = sagFull;
      var inward = side === "top" ? [0, 1] : side === "bottom" ? [0, -1] : side === "left" ? [1, 0] : [-1, 0];
      var anchor;   // координата якорей поперёк стороны
      if (side === "top") anchor = 6 + row * rowGap;
      else if (side === "bottom") anchor = H - 6 - row * rowGap - sagMax - m.len;   // провод провисает вниз — поднимаем якоря, чтобы лампочки остались в кадре
      else if (side === "left") anchor = 6 + row * rowGap;
      else anchor = W - 6 - row * rowGap;
      var sagDir = side === "bottom" ? 1 : inward[horizontal ? 1 : 0];
      for (var si = 0; si < bounds.length - 1; si++) {
        var s0 = bounds[si], s1 = bounds[si + 1], segLen = s1 - s0;
        if (segLen < 4) continue;
        var sagPx = Math.min(sagFull, segLen * 0.3);
        var P0 = horizontal ? [s0, anchor] : [anchor, s0], P1 = horizontal ? [s1, anchor] : [anchor, s1];
        var C = horizontal ? [(s0 + s1) / 2, anchor + sagDir * sagPx * 2] : [anchor + sagDir * sagPx * 2, (s0 + s1) / 2];
        wirePaths.push([P0, C, P1]);
        // дискретизация кривой — лампочки расставляются равномерно по длине провода
        var pts = [], len = 0, N = 90, px = P0[0], py = P0[1];
        for (var i = 0; i <= N; i++) {
          var u = i / N, x = (1 - u) * (1 - u) * P0[0] + 2 * (1 - u) * u * C[0] + u * u * P1[0], y = (1 - u) * (1 - u) * P0[1] + 2 * (1 - u) * u * C[1] + u * u * P1[1];
          if (i) len += Math.hypot(x - px, y - py);
          pts.push([x, y, len]); px = x; py = y;
        }
        var cnt = Math.max(1, Math.round(len / sp)), j = 0;
        for (var b = 0; b < cnt; b++) {
          var target = (b + 0.5) / cnt * len;
          while (j < pts.length - 2 && pts[j + 1][2] < target) j++;
          var seg = pts[j + 1][2] - pts[j][2] || 1, f = (target - pts[j][2]) / seg;
          var x2 = pts[j][0] + (pts[j + 1][0] - pts[j][0]) * f, y2 = pts[j][1] + (pts[j + 1][1] - pts[j][1]) * f;
          // лампочки свисают вниз под действием силы тяжести; на боковых сторонах — с небольшим наклоном от стены
          var dx = horizontal ? 0 : inward[0] * 0.22, dy = 1, dl = Math.hypot(dx, dy);
          dx /= dl; dy /= dl;
          out.push({ x: x2, y: y2, dx: dx, dy: dy, ang: Math.atan2(-dx, dy), seq: 0, row: row });
        }
      }
    }
    function build() {
      var wires, seq, frame = o.side === "frame", sides = frame ? ["top", "right", "bottom", "left"] : [o.side];
      spacingBoost = 1; capped = false;
      for (var pass = 0; pass < 4; pass++) {
        bulbs = []; wires = []; seq = 0;
        // отступы боковых сторон рамки: ниже верхней гирлянды и выше нижней (нижняя приподнята на провисание и длину лампочки)
        var rr = o.size * scale, mm = metrics(o.shape, rr), gap = mm.len + 10 * scale;
        // Тот же расчёт, что и у верхней/нижней стороны: нижние углы
        // вертикальных участков точно совпадают с концами нижней дуги.
        var frameSpan = Math.max(1, W - 12 - 2 * row * gap);
        var frameSeg = frameSpan / Math.max(1, o.swags);
        var sagH = (o.sag / 100) * Math.min(H * 0.20, frameSeg * 0.44) * (1 - row * 0.08);
        for (var row = 0; row < o.rows; row++) {
          // Вертикальные стороны начинаются и заканчиваются точно на уровне проводов
          // верхней и нижней сторон того же ряда — рамка не расползается в углах.
          var insets = {
            top: 6 + row * gap,
            bottom: 6 + row * gap + sagH + mm.len
          };
          for (var si = 0; si < sides.length; si++) {
            var batch = [], side = sides[si];
            buildSide(side, row, batch, wires, frame, insets);
            // в рамке огни обходят экран по часовой стрелке без разрывов: нижнюю и левую стороны нумеруем в обратном порядке
            if (frame && (side === "bottom" || side === "left")) batch.reverse();
            // защита от наложений в углах и на стыках дуг: лампочка, оказавшаяся слишком близко к уже поставленной в этом ряду, пропускается
            var minD = o.spacing * scale * spacingBoost * 0.55;
            for (var bi = 0; bi < batch.length; bi++) {
              var cand = batch[bi], clash = false;
              for (var q = bulbs.length - 1; q >= 0; q--) { var ob = bulbs[q]; if (ob.row === row && Math.abs(ob.x - cand.x) < minD && Math.abs(ob.y - cand.y) < minD && Math.hypot(ob.x - cand.x, ob.y - cand.y) < minD) { clash = true; break; } }
              if (!clash) { cand.seq = seq++; bulbs.push(cand); }
            }
          }
        }
        if (seq <= MAX_BULBS) break;
        spacingBoost *= seq / MAX_BULBS * 1.02; capped = true;   // слишком много лампочек для плавной анимации — раздвигаем
      }
      bulbs.total = seq;
      bulbs.forEach(function (b) { b.c = Math.cos(b.ang); b.s = Math.sin(b.ang); });
      // слой провода рисуем один раз
      wireLayer = document.createElement("canvas"); wireLayer.width = Math.round(W * dpr); wireLayer.height = Math.round(H * dpr);
      var g = wireLayer.getContext("2d"); g.scale(dpr, dpr); g.lineCap = "round"; g.lineJoin = "round";
      var lw = Math.max(1, o.wireW * scale);
      [[lw + 2.2 * scale, "rgba(0,0,0,.32)", 1.4 * scale], [lw, o.wire, 0]].forEach(function (L) {
        g.strokeStyle = L[1]; g.lineWidth = L[0];
        wires.forEach(function (w) { g.beginPath(); g.moveTo(w[0][0], w[0][1] + L[2]); g.quadraticCurveTo(w[1][0], w[1][1] + L[2], w[2][0], w[2][1] + L[2]); g.stroke(); });
      });
      sprites = {};
    }

    function sprite(kind, key, make) { var s = sprites[key]; if (!s) s = sprites[key] = make(); return s; }

    // яркость лампочки 0..1 для выбранной анимации
    function level(b, hz) {
      var a = o.anim, s = b.seq, tt = t;
      if (a === "steady" || a === "cycle") return 1;
      if (a === "blink") return 0.12 + 0.88 * smoothstep(-0.25, 0.25, Math.sin(6.2832 * hz * 0.5 * tt));
      if (a === "alternate") return 0.12 + 0.88 * smoothstep(-0.25, 0.25, Math.sin(6.2832 * hz * 0.5 * tt + (s % 2) * Math.PI));
      if (a === "chase") { var p = (((s - tt * hz * 7) % 4) + 4) % 4; return 0.14 + 0.86 * Math.max(0, 1 - Math.abs(p - 0.6) / 1.25); }
      if (a === "twinkle") { var v = 0.5 + 0.5 * Math.sin(tt * (1.1 + hash(s) * 3.2) * (0.35 + hz * 0.9) + hash(s + 91) * 6.2832); return 0.2 + 0.8 * v * v; }
      if (a === "fade") return 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(6.2832 * hz * 0.3 * tt));
      if (a === "wave") return 0.18 + 0.82 * (0.5 + 0.5 * Math.sin(6.2832 * (s / 16) - 6.2832 * hz * 0.5 * tt));
      return 1;
    }

    function draw() {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      var bright = o.brightness / 100, cols = palette(o), nc = cols.length, hz = 0.25 + (o.speed / 100) * 2.4, r = o.size * scale;
      var glowStrength = o.glow / 100, gR = r * (1.15 + 2.0 * glowStrength), m = metrics(o.shape, r), n = bulbs.length;
      ctx.globalAlpha = Math.min(1, 0.55 + bright * 0.45); ctx.drawImage(wireLayer, 0, 0, W, H); ctx.globalAlpha = 1;
      // «Смена цветов»: цвет каждой лампочки плавно перетекает в следующий по палитре
      var cyc = o.anim === "cycle", ph = cyc ? t * hz * 1.4 : 0, shift = Math.floor(ph), fr = ph - shift;
      // свечение (аддитивно), затем корпус
      if (glowStrength > 0) {
        ctx.globalCompositeOperation = "lighter";
        for (var i = 0; i < n; i++) {
          var b = bulbs[i], lv = level(b, hz); if (lv < 0.03) continue;
          var base = (b.seq + b.row + shift) % nc, cx = b.x + b.dx * m.center, cy = b.y + b.dy * m.center;
          for (var layer = 0; layer < (cyc ? 2 : 1); layer++) {
            var ci = (base + layer) % nc, w = cyc ? (layer ? fr : 1 - fr) : 1; if (w < 0.02) continue;
            var gs = sprite("g", "g|" + ci + "|" + Math.round(gR * dpr) + "|" + cols[ci], function () { return glowSprite(cols[ci], gR, dpr); });
            ctx.globalAlpha = Math.min(1, lv * bright * w * (0.35 + 0.65 * glowStrength));
            ctx.drawImage(gs, cx - gR, cy - gR, gR * 2, gR * 2);
          }
        }
        ctx.globalCompositeOperation = "source-over";
      }
      var alphaOff = Math.min(1, 0.4 + bright * 0.6);
      for (var k = 0; k < n; k++) {
        var bb = bulbs[k], l2 = level(bb, hz), base2 = (bb.seq + bb.row + shift) % nc;
        ctx.setTransform(dpr * bb.c, dpr * bb.s, -dpr * bb.s, dpr * bb.c, dpr * bb.x, dpr * bb.y);   // позиция и поворот одним вызовом
        if (l2 < 0.97) {
          var col0 = cols[base2];
          var off = sprite("o", "o|" + o.shape + "|" + Math.round(r * dpr) + "|" + col0, function () { return bodySprite(o.shape, r, col0, false, dpr); });
          ctx.globalAlpha = alphaOff; ctx.drawImage(off.canvas, -off.ox, -off.oy, off.w, off.h);
        }
        if (l2 > 0.03) {
          for (var ly = 0; ly < (cyc ? 2 : 1); ly++) {
            var col = cols[(base2 + ly) % nc], wt = cyc ? (ly ? fr : 1 - fr) : 1; if (wt < 0.02) continue;
            var on = sprite("l", "l|" + o.shape + "|" + Math.round(r * dpr) + "|" + col, function () { return bodySprite(o.shape, r, col, true, dpr); });
            ctx.globalAlpha = Math.min(1, l2 * bright * wt); ctx.drawImage(on.canvas, -on.ox, -on.oy, on.w, on.h);
          }
        }
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = 1;
    }

    var animated = function () { return o.anim !== "steady"; };
    var frames = 0;
    function frame(now) {
      if (dead) return;
      raf = requestAnimationFrame(frame);
      var dt = Math.min(0.06, (now - last) / 1000); last = now; t += dt;
      if (!animated() && frames > 2 && !frame.dirty) return;   // статичная гирлянда перерисовывается только при изменениях
      frame.dirty = false; frames++; draw();
    }

    resize();
    if (typeof ResizeObserver !== "undefined") { ro = new ResizeObserver(function () { resize(); frame.dirty = true; }); ro.observe(canvas); } else window.addEventListener("resize", resize);
    raf = requestAnimationFrame(function (n) { last = n; frame(n); });

    return {
      update: function (next) { o = normalize(next); build(); frame.dirty = true; frames = 0; },
      info: function () { return { bulbs: bulbs.length, capped: capped }; },
      // позиции лампочек (центр колбы, номер в обходе, ряд) — для проверок и отладки
      positions: function () { var r = o.size * scale, m = metrics(o.shape, r); return bulbs.map(function (b) { return { x: b.x + b.dx * m.center, y: b.y + b.dy * m.center, seq: b.seq, row: b.row }; }); },
      destroy: function () { dead = true; cancelAnimationFrame(raf); if (ro) ro.disconnect(); else window.removeEventListener("resize", resize); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); }
    };
  }

  window.GarlandFX = { create: create, presets: PRESETS, defaults: normalize({}), normalize: normalize, fromParams: fromParams, toParams: toParams, palette: palette };
})();
