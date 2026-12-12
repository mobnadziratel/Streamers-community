/* Смайлы из чата на экране — общий движок для виджета OBS (emotes-overlay.html) и предпросмотра во вкладке «Виджеты».
   EmoteFX.create(container, options) -> { update(options), spawn(items), demo(on), sample(), clear(), destroy() }
   items — массив { src } (картинка) или { text } (эмодзи). Настройки хранятся в ссылке: fromParams / toParams.

   Варианты анимации: float (всплытие), rain (дождь), burst (салют), bounce (прыгуны), wave (волна-змейка),
   pop (всплеск), spiral (спираль), rocket (ракеты), spotlight (в центре), mix (случайная для каждого сообщения). */
(function () {
  "use strict";

  var ANIMS = ["float", "rain", "burst", "bounce", "rebound", "wallbounce", "wave", "pop", "spiral", "rocket", "spotlight", "mix"];
  var BASE = ANIMS.slice(0, 10);
  var DEFAULTS = {
    channel: "", anim: "float", size: 72, sizeVar: 25, speed: 50, max: 80, perMessage: 5,
    unique: true, thirdParty: true, emoji: true, spin: true, glow: true,
    origin: "center", wave: "ltr", gap: 0, opacity: 100
  };

  function clamp(v, a, b) { v = Number(v); if (!isFinite(v)) return a; return Math.max(a, Math.min(b, v)); }
  function bool(v, d) { if (typeof v === "boolean") return v; if (v === "1" || v === "true") return true; if (v === "0" || v === "false") return false; return d; }
  function pick(v, list, d) { return list.indexOf(v) >= 0 ? v : d; }

  function normalize(o) {
    var s = Object.assign({}, DEFAULTS, o || {});
    return {
      channel: String(s.channel || "").trim().toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 25),
      anim: pick(s.anim, ANIMS, DEFAULTS.anim), size: Math.round(clamp(s.size, 24, 240)), sizeVar: Math.round(clamp(s.sizeVar, 0, 60)),
      speed: Math.round(clamp(s.speed, 1, 100)), max: Math.round(clamp(s.max, 5, 300)), perMessage: Math.round(clamp(s.perMessage, 1, 10)),
      unique: bool(s.unique, DEFAULTS.unique), thirdParty: bool(s.thirdParty, DEFAULTS.thirdParty), emoji: bool(s.emoji, DEFAULTS.emoji),
      spin: bool(s.spin, DEFAULTS.spin), glow: bool(s.glow, DEFAULTS.glow),
      origin: pick(s.origin, ["center", "bottom", "random"], DEFAULTS.origin), wave: pick(s.wave, ["ltr", "rtl", "both"], DEFAULTS.wave),
      gap: Math.round(clamp(s.gap, 0, 10)), opacity: Math.round(clamp(s.opacity, 20, 100))
    };
  }
  function fromParams(p) {
    var o = {};
    function num(k, n) { if (p.has(k)) o[n || k] = Number(p.get(k)); }
    function str(k, n) { if (p.has(k)) o[n || k] = p.get(k); }
    function flag(k, n) { if (p.has(k)) o[n || k] = p.get(k) === "1" || p.get(k) === "true"; }
    str("channel"); str("anim"); num("size"); num("svar", "sizeVar"); num("speed"); num("max"); num("per", "perMessage");
    flag("uniq", "unique"); flag("tp", "thirdParty"); flag("emoji"); flag("spin"); flag("glow"); str("origin"); str("wave"); num("gap"); num("opacity");
    return normalize(o);
  }
  function toParams(opts) {
    var o = normalize(opts), d = normalize({}), p = new URLSearchParams();
    function put(k, v, def) { if (v !== def) p.set(k, typeof v === "boolean" ? (v ? "1" : "0") : String(v)); }
    if (o.channel) p.set("channel", o.channel);
    put("anim", o.anim, d.anim); put("size", o.size, d.size); put("svar", o.sizeVar, d.sizeVar); put("speed", o.speed, d.speed); put("max", o.max, d.max);
    put("per", o.perMessage, d.perMessage); put("uniq", o.unique, d.unique); put("tp", o.thirdParty, d.thirdParty); put("emoji", o.emoji, d.emoji);
    put("spin", o.spin, d.spin); put("glow", o.glow, d.glow); put("origin", o.origin, d.origin); put("wave", o.wave, d.wave); put("gap", o.gap, d.gap); put("opacity", o.opacity, d.opacity);
    return p;
  }

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function sign() { return Math.random() < 0.5 ? -1 : 1; }
  // кадр анимации: позиция, поворот, масштаб по осям, прозрачность
  function F(x, y, r, sx, sy, op, off, ease) {
    var f = { transform: "translate(" + x.toFixed(1) + "px," + y.toFixed(1) + "px) rotate(" + r.toFixed(1) + "deg) scale(" + sx.toFixed(3) + "," + sy.toFixed(3) + ")", opacity: op, offset: off };
    if (ease) f.easing = ease;
    return f;
  }

  var DEMO_IMG = [25, 425618, 305954156, 9, 41, 354, 245, 86];
  var DEMO_EMOJI = ["😀", "🔥", "❤️", "🎉", "👏", "😂", "✨", "🎄", "⭐", "🥳"];

  function create(container, options) {
    var o = normalize(options), active = new Set(), alive = true, demoTimer = 0, imgs = new Map(), clearGeneration = 0;
    container.style.overflow = "hidden";
    if (!/relative|absolute|fixed/.test(getComputedStyle(container).position)) container.style.position = "relative";

    function dims() { return { W: container.clientWidth || 1280, H: container.clientHeight || 720 }; }
    function dur(mult) { return (9000 - (o.speed / 100) * 7300) * mult * rnd(0.88, 1.12); }

    // ---- элемент смайла ----
    function makeEl(item, s) {
      var el;
      if (item.src) { el = document.createElement("img"); el.src = item.src; el.alt = ""; el.draggable = false; el.decoding = "async"; el.referrerPolicy = "no-referrer"; }
      else { el = document.createElement("span"); el.textContent = item.text; el.style.fontSize = Math.round(s * 0.8) + "px"; el.style.lineHeight = "1"; el.style.display = "flex"; el.style.alignItems = "center"; el.style.justifyContent = "center"; }
      var st = el.style;
      st.position = "absolute"; st.left = "0"; st.top = "0"; st.width = s + "px"; st.height = s + "px"; st.objectFit = "contain"; st.pointerEvents = "none"; st.userSelect = "none";
      st.willChange = "transform,opacity"; st.opacity = "0"; st.transformOrigin = "50% 50%";
      if (o.glow) st.filter = "drop-shadow(0 0 " + Math.round(s * 0.09) + "px rgba(255,255,255,.35)) drop-shadow(0 " + Math.round(s * 0.05) + "px " + Math.round(s * 0.1) + "px rgba(0,0,0,.4))";
      return el;
    }
    function run(el, frames, duration, delay, easing) {
      var maxOp = o.opacity / 100;
      frames.forEach(function (f) { f.opacity = f.opacity * maxOp; });
      var a = el.animate(frames, { duration: duration, delay: delay || 0, fill: "both", easing: easing || "linear" });
      active.add(el);
      function done() { active.delete(el); if (el.parentNode) el.remove(); }
      a.onfinish = done; a.oncancel = done;
      el.__a = a;
    }
    function fade(u, inEnd, outStart) { return u < inEnd ? u / inEnd : (u > outStart ? Math.max(0, (1 - u) / (1 - outStart)) : 1); }
    var spinOn = function () { return o.spin; };

    // ---- варианты анимации: каждая получает элемент и контекст {W,H,s,i,n,g} ----
    var ANIM = {
      // Всплытие: смайлы поднимаются снизу вверх, покачиваясь
      float: function (el, c) {
        var s = c.s, W = c.W, H = c.H, x0 = rnd(s * 0.2, Math.max(s * 0.4, W - s * 1.2)), A = rnd(0.3, 0.9) * s, ph = rnd(0, 6.28), cyc = rnd(1.2, 2.6), rot = spinOn() ? rnd(8, 18) : 0, N = 16, fr = [];
        for (var k = 0; k <= N; k++) {
          var u = k / N, w = Math.sin(ph + u * cyc * 6.283);
          fr.push(F(x0 + w * A, H + s * 0.3 - (H + s * 1.7) * u, w * rot, u < 0.1 ? 0.5 + u * 5 : 1, u < 0.1 ? 0.5 + u * 5 : 1, fade(u, 0.08, 0.78), u));
        }
        run(el, fr, dur(1.05), c.i * 70);
      },
      // Дождь: падают сверху с ускорением и вращением
      rain: function (el, c) {
        var s = c.s, W = c.W, H = c.H, x0 = rnd(0, W - s), drift = rnd(-0.12, 0.12) * W, spin = spinOn() ? rnd(-540, 540) : 0, y0 = -s * 1.3, y1 = H + s * 0.3;
        var fr = [F(x0, y0, 0, 1, 1, 0, 0), F(x0 + drift * 0.05, y0 + (y1 - y0) * 0.05, spin * 0.05, 1, 1, 1, 0.05), F(x0 + drift * 0.93, y0 + (y1 - y0) * 0.93, spin * 0.93, 1, 1, 1, 0.93), F(x0 + drift, y1, spin, 1, 1, 0, 1)];
        run(el, fr, dur(0.8), c.i * 90, "cubic-bezier(.35,0,.9,.55)");
      },
      // Салют: вылетают из одной точки во все стороны и падают под тяжестью
      burst: function (el, c) {
        var s = c.s, W = c.W, H = c.H, g = c.g;
        if (!g.pt) {
          if (o.origin === "bottom") g.pt = [rnd(0.2, 0.8) * W, H * 0.92];
          else if (o.origin === "random") g.pt = [rnd(0.15, 0.85) * W, rnd(0.25, 0.8) * H];
          else g.pt = [W * 0.5 + rnd(-0.12, 0.12) * W, H * 0.5 + rnd(-0.1, 0.1) * H];
        }
        var ang = o.origin === "bottom" ? -Math.PI / 2 + rnd(-1.15, 1.15) : rnd(0, 6.283), R = rnd(0.25, 0.6) * Math.min(W, H) * 1.35, vx = Math.cos(ang) * R, vy = Math.sin(ang) * R, grav = H * 0.7, spin = spinOn() ? rnd(-540, 540) : 0, N = 18, fr = [];
        for (var k = 0; k <= N; k++) {
          var u = k / N, sc = u < 0.12 ? 0.2 + u / 0.12 * 0.95 : (u < 0.3 ? 1.15 - (u - 0.12) / 0.18 * 0.15 : 1 - (u - 0.3) / 0.7 * 0.35);
          fr.push(F(g.pt[0] - s / 2 + vx * u, g.pt[1] - s / 2 + vy * u + 0.5 * grav * u * u, spin * u, sc, sc, fade(u, 0.04, 0.66), u));
        }
        run(el, fr, dur(0.85), c.i * 40);
      },
      // Прыгуны: падают сверху и отскакивают от низа экрана
      bounce: function (el, c) {
        var s = c.s, W = c.W, H = c.H, x0 = rnd(0, W - s), dx = rnd(-0.22, 0.22) * W, floor = H - s * 1.05, top = -s * 1.3, h1 = Math.min(H * 0.46, floor - top) * rnd(0.7, 1), dir = dx < 0 ? -1 : 1, roll = spinOn() ? 540 * dir : 0;
        var DOWN = "cubic-bezier(.5,0,1,.6)", UP = "cubic-bezier(0,.4,.5,1)", pts = [[0, top, DOWN], [0.30, floor, UP], [0.43, floor - h1, DOWN], [0.56, floor, UP], [0.65, floor - h1 * 0.45, DOWN], [0.74, floor, UP], [0.79, floor - h1 * 0.18, DOWN], [0.84, floor, null], [0.9, floor, null], [1, floor, null]], fr = [];
        pts.forEach(function (p, idx) {
          var u = p[0], hit = p[1] === floor && idx > 0 && idx < 8, sy = hit ? 0.84 : 1, sx = hit ? 1.14 : 1, op = idx === 0 ? 0 : (u > 0.9 ? Math.max(0, (1 - u) / 0.1) : 1);
          if (idx === 1) op = 1;
          fr.push(F(x0 + dx * u, p[1], roll * u, sx, sy, op, u, p[2]));
        });
        fr[0].opacity = 0; if (fr[1].opacity === 0) fr[1].opacity = 1;
        run(el, fr, dur(1.15), c.i * 110);
      },
      // Отскок: смайл появляется снизу, подпрыгивает несколько раз с уменьшающейся высотой и мягко затухает.
      rebound: function (el, c) {
        var s = c.s, W = c.W, H = c.H;
        var x = rnd(s * 0.15, Math.max(s * 0.2, W - s * 1.15));
        var floor = H - s * 1.08, start = H + s * 0.35;
        var height = Math.min(H * 0.58, floor * rnd(0.42, 0.68));
        var spin = spinOn() ? rnd(-24, 24) : 0;
        var pts = [
          [0, start, 0.72, 0.72, 0],
          [0.10, floor, 1.16, 0.78, 1],
          [0.25, floor - height, 0.92, 1.08, 1],
          [0.39, floor, 1.12, 0.84, 1],
          [0.50, floor - height * 0.48, 0.96, 1.04, 1],
          [0.61, floor, 1.08, 0.9, 1],
          [0.69, floor - height * 0.22, 0.98, 1.02, 1],
          [0.77, floor, 1.04, 0.94, 1],
          [0.83, floor - height * 0.08, 1, 1, 1],
          [0.89, floor, 1, 1, 1],
          [1, floor + s * 0.25, 1, 1, 0]
        ];
        var fr = pts.map(function (p) {
          return F(x, p[1], spin * p[0], p[2], p[3], p[4], p[0]);
        });
        run(el, fr, dur(1.45), c.i * 95, "cubic-bezier(.22,.7,.25,1)");
      },
      // От стенок: появляется в случайной точке и спокойно отражается от границ.
      wallbounce: function (el, c) {
        var s = c.s, W = Math.max(1, c.W - s), H = Math.max(1, c.H - s);
        var x = rnd(0, W), y = rnd(0, H);
        var angle = rnd(0, Math.PI * 2), pace = 105 * (0.7 + o.speed / 100 * 0.6);
        var vx = Math.cos(angle) * pace, vy = Math.sin(angle) * pace;
        var duration = dur(1.55), N = 64, dt = duration / N, fr = [];
        for (var k = 0; k <= N; k++) {
          var u = k / N, op = fade(u, 0.045, 0.91);
          fr.push(F(x, y, spinOn() ? Math.sin(u * 18) * 7 : 0, 1, 1, op, u));
          x += vx * dt / 1000; y += vy * dt / 1000;
          if (x < 0) { x = 0; vx = Math.abs(vx); }
          else if (x > W) { x = W; vx = -Math.abs(vx); }
          if (y < 0) { y = 0; vy = Math.abs(vy); }
          else if (y > H) { y = H; vy = -Math.abs(vy); }
        }
        run(el, fr, duration, c.i * 90, "linear");
      },
      // Волна: пролетают через экран по синусоиде, сообщение — «змейкой»
      wave: function (el, c) {
        var s = c.s, W = c.W, H = c.H, g = c.g;
        if (g.dir === undefined) g.dir = o.wave === "ltr" ? 1 : o.wave === "rtl" ? -1 : sign();
        if (g.base === undefined) { g.base = rnd(0.2, 0.75) * H; g.amp = rnd(0.07, 0.17) * H; g.cyc = rnd(1.1, 2.1); }
        var N = 30, fr = [], tilt = spinOn() ? 1 : 0;
        for (var k = 0; k <= N; k++) {
          var u = k / N, x = g.dir > 0 ? -s * 1.2 + (W + s * 1.5) * u : W + s * 0.2 - (W + s * 1.5) * u, ph = 6.283 * g.cyc * u, y = g.base + Math.sin(ph) * g.amp - s / 2;
          fr.push(F(x, y, Math.cos(ph) * 14 * tilt * g.dir, 1, 1, fade(u, 0.03, 0.97), u));
        }
        run(el, fr, dur(1.1), c.i * 170);
      },
      // Всплеск: появляются на месте «хлопком», пульсируют и исчезают
      pop: function (el, c) {
        var s = c.s, W = c.W, H = c.H, g = c.g;
        if (!g.pt) g.pt = [rnd(0.15, 0.85) * W, rnd(0.2, 0.75) * H];
        var a = (c.i / Math.max(1, c.n)) * 6.283 + (g.th || (g.th = rnd(0, 6.283))), r = c.n > 1 ? s * 0.95 : 0, x = g.pt[0] + Math.cos(a) * r - s / 2, y = g.pt[1] + Math.sin(a) * r - s / 2, wob = spinOn() ? rnd(8, 20) * sign() : 0;
        var fr = [F(x, y, -wob, 0, 0, 0, 0), F(x, y, wob * 0.6, 1.35, 1.35, 1, 0.12, "ease-out"), F(x, y, 0, 1, 1, 1, 0.22), F(x, y, -wob * 0.3, 1.08, 1.08, 1, 0.45), F(x, y, 0, 1, 1, 1, 0.65), F(x, y - s * 0.25, wob * 0.5, 0.4, 0.4, 0, 1)];
        run(el, fr, dur(0.7), c.i * 120);
      },
      // Спираль: раскручиваются от центра наружу
      spiral: function (el, c) {
        var s = c.s, W = c.W, H = c.H, g = c.g;
        if (g.th === undefined) { g.th = rnd(0, 6.283); g.turns = rnd(0.9, 1.7) * sign(); g.R = Math.min(W, H) * rnd(0.36, 0.52); g.c = [W / 2 + rnd(-0.08, 0.08) * W, H / 2 + rnd(-0.06, 0.06) * H]; }
        var th0 = g.th + (c.i / Math.max(1, c.n)) * 6.283, N = 24, fr = [], spin = spinOn() ? rnd(180, 540) * sign() : 0;
        for (var k = 0; k <= N; k++) {
          var u = k / N, r = g.R * Math.pow(u, 0.85), th = th0 + g.turns * 6.283 * u, sc = u < 0.15 ? 0.2 + u / 0.15 * 0.8 : 1 - (u - 0.15) * 0.25;
          fr.push(F(g.c[0] + Math.cos(th) * r - s / 2, g.c[1] + Math.sin(th) * r - s / 2, spin * u, sc, sc, fade(u, 0.05, 0.7), u));
        }
        run(el, fr, dur(0.95), c.i * 50);
      },
      // Ракеты: стремительно взлетают вверх и «взрываются» у верхнего края
      rocket: function (el, c) {
        var s = c.s, W = c.W, H = c.H, x0 = rnd(s * 0.2, Math.max(s * 0.4, W - s * 1.2)), wob = rnd(0.02, 0.06) * W, ph = rnd(0, 6.28), N = 18, fr = [];
        for (var k = 0; k <= N; k++) {
          var u = k / N * 0.93, x = x0 + Math.sin(ph + u * 9) * wob, y = H + s * 0.3 - (H + s * 0.3 + s * 1.1) * u, stretch = 1 + Math.min(0.28, u * 0.4);
          fr.push(F(x, y, 0, 1 / Math.sqrt(stretch), stretch, u < 0.04 ? u / 0.04 : 1, k / N * 0.93));
        }
        var xe = x0 + Math.sin(ph + 0.93 * 9) * wob, ye = -s * 1.1;
        fr.push(F(xe, ye, 0, 1.9, 1.9, 0, 1));
        run(el, fr, dur(0.62), c.i * 60, "cubic-bezier(.5,0,.95,.55)");
      },
      // В центре: крупный смайл с «тряской», как на хайпе (сообщения — в разных рядах)
      spotlight: function (el, c) {
        var s = c.s, W = c.W, H = c.H, n = c.n, step = s * 1.12, x = W / 2 - (n * step) / 2 + c.i * step + (step - s) / 2, y = H / 2 - s / 2 + (c.g.row - 1) * s * 1.08, a = spinOn() ? 10 : 0, fr = [F(x, y, 0, 0, 0, 0, 0), F(x, y, 0, 1.25, 1.25, 1, 0.14, "ease-out"), F(x, y, 0, 1, 1, 1, 0.24)];
        [0.32, 0.4, 0.48, 0.56, 0.64, 0.72].forEach(function (u, idx) { fr.push(F(x, y, (idx % 2 ? -1 : 1) * a, 1.04, 1.04, 1, u)); });
        fr.push(F(x, y, 0, 1, 1, 1, 0.84)); fr.push(F(x, y - s * 0.15, 0, 1.55, 1.55, 0, 1));
        run(el, fr, Math.max(2200, dur(0.8)), c.i * 80);
      }
    };

    // ---- подготовка картинок: ждём загрузку, чтобы смайлы не «моргали» пустыми ----
    function prep(item) {
      if (!item.src) return Promise.resolve(item);
      var p = imgs.get(item.src);
      if (!p) {
        p = new Promise(function (res) {
          var im = new Image(); var t = setTimeout(function () { res(false); }, 3500);
          im.onload = function () { clearTimeout(t); res(true); }; im.onerror = function () { clearTimeout(t); res(false); }; im.referrerPolicy = "no-referrer"; im.src = item.src;
        });
        imgs.set(item.src, p);
        if (imgs.size > 400) imgs.delete(imgs.keys().next().value);
      }
      return p.then(function (ok) { return ok ? item : null; });
    }

    var spotlights = [];
    function spawn(items) {
      if (!alive || !items || !items.length) return;
      var list = [], seen = {};
      for (var i = 0; i < items.length && list.length < o.perMessage; i++) {
        var key = items[i].src || items[i].text; if (!key) continue;
        if (o.unique && seen[key]) continue;
        seen[key] = 1; list.push(items[i]);
      }
      var generation = clearGeneration;
      Promise.all(list.map(prep)).then(function (ready) {
        if (!alive || generation !== clearGeneration) return;
        ready = ready.filter(Boolean); if (!ready.length) return;
        var d = dims(), kind = o.anim === "mix" ? BASE[Math.floor(Math.random() * BASE.length)] : o.anim, group = {};
        if (kind === "spotlight") {   // не больше трёх «прожекторов» одновременно, каждый в своём ряду
          while (spotlights.length >= 3) { var old = spotlights.shift(); old.forEach(function (e) { if (e.__a) e.__a.cancel(); }); }
          group.row = spotlights.length % 3;
        }
        var made = [];
        ready.forEach(function (it, idx) {
          if (active.size >= o.max) return;
          var s = o.size * (kind === "spotlight" ? 2 : 1) * (1 + rnd(-o.sizeVar, o.sizeVar) / 100);
          if (kind === "spotlight") s = Math.min(s, d.H * 0.6, (d.W * 0.9) / Math.max(1, ready.length) / 1.12);
          var el = makeEl(it, s); container.appendChild(el); made.push(el);
          ANIM[kind](el, { W: d.W, H: d.H, s: s, i: idx, n: ready.length, g: group });
        });
        if (kind === "spotlight" && made.length) spotlights.push(made);
      });
    }

    function randomItems() {
      var n = 1 + Math.floor(Math.random() * 3), items = [];
      for (var i = 0; i < n; i++) {
        if (Math.random() < 0.55) items.push({ src: "https://static-cdn.jtvnw.net/emoticons/v2/" + DEMO_IMG[Math.floor(Math.random() * DEMO_IMG.length)] + "/default/dark/3.0" });
        else items.push({ text: DEMO_EMOJI[Math.floor(Math.random() * DEMO_EMOJI.length)] });
      }
      return items;
    }
    function demo(on) {
      clearTimeout(demoTimer); demoTimer = 0;
      if (!on) return;
      (function tick() {
        if (!alive) return;
        spawn(randomItems());
        demoTimer = setTimeout(tick, 900 + Math.random() * 1100);
      })();
    }
    // несколько сообщений подряд — чтобы быстро посмотреть, как выглядит выбранная анимация
    function sample() { for (var i = 0; i < 5; i++) setTimeout(function () { if (alive) spawn(randomItems()); }, i * 230); }

    return {
      update: function (next) { o = normalize(next); },
      spawn: spawn,
      demo: demo,
      sample: sample,
      clear: function () { clearGeneration++; active.forEach(function (e) { if (e.__a) e.__a.cancel(); e.remove(); }); active.clear(); spotlights.length = 0; },
      count: function () { return active.size; },
      destroy: function () { alive = false; clearTimeout(demoTimer); active.forEach(function (e) { if (e.__a) e.__a.cancel(); e.remove(); }); active.clear(); }
    };
  }

  window.EmoteFX = { create: create, anims: ANIMS, defaults: normalize({}), normalize: normalize, fromParams: fromParams, toParams: toParams };
})();
