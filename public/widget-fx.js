/* Вкладки «Снег» и «Гирлянда» на странице «Виджеты»: настройки, готовые варианты, предпросмотр и ссылка для OBS.
   Сами эффекты рисуют snow-fx.js и garland-fx.js — те же файлы подключены в OBS-страницах оверлеев. */
(function () {
  "use strict";
  if (!window.SnowFX || !window.GarlandFX || !window.EmoteFX) return;
  var $ = function (id) { return document.getElementById(id); };

  // ---- описание контролов ----
  function R(key, label, min, max, step, unit) { return { type: "range", key: key, label: label, min: min, max: max, step: step || 1, unit: unit || "" }; }
  function S(key, label, options, num) { return { type: "select", key: key, label: label, options: options, num: Boolean(num) }; }
  function C(key, label) { return { type: "color", key: key, label: label }; }
  function T(key, label, placeholder, wide) { return { type: "text", key: key, label: label, placeholder: placeholder || "", wide: Boolean(wide) }; }
  function K(key, label, wide) { return { type: "check", key: key, label: label, wide: Boolean(wide) }; }

  var snowControls = [
    R("density", "Количество снежинок", 1, 100),
    R("sizeMin", "Минимальный размер", 1, 30),
    R("sizeMax", "Максимальный размер", 1, 40),
    R("speed", "Скорость падения", 1, 100),
    R("wind", "Ветер (← влево · вправо →)", -100, 100),
    R("turb", "Качание и порывы", 0, 100),
    S("shape", "Форма", [["dots", "Мягкие точки"], ["flakes", "Снежинки"], ["mixed", "Смешанные"], ["sparks", "Искры-звёздочки"]]),
    S("dir", "Направление", [["down", "Падает вниз"], ["up", "Поднимается вверх"]]),
    C("color", "Цвет"),
    R("opacity", "Непрозрачность", 10, 100, 1, "%"),
    R("blur", "Размытие ближних и дальних", 0, 100, 1, "%"),
    S("fps", "Частота кадров", [["60", "60 — плавно"], ["30", "30 — для слабых ПК"]], true),
    K("depth", "Глубина: дальние мельче и тусклее, ближние крупнее", true),
    K("variance", "Лёгкие оттенки у снежинок"),
    K("spin", "Вращение снежинок"),
    K("sparkle", "Мерцание")
  ];
  var snowPresets = [
    { name: "Лёгкий снегопад", o: { density: 35, sizeMin: 3, sizeMax: 9, speed: 30, wind: 5, turb: 25, shape: "dots", blur: 30 } },
    { name: "Метель", o: { density: 90, sizeMin: 3, sizeMax: 12, speed: 78, wind: 60, turb: 70, shape: "mixed", blur: 40 } },
    { name: "Крупные хлопья", o: { density: 28, sizeMin: 9, sizeMax: 22, speed: 24, wind: 8, turb: 40, shape: "flakes", blur: 45 } },
    { name: "Пушистый снег", o: { density: 75, sizeMin: 4, sizeMax: 15, speed: 28, wind: 0, turb: 30, shape: "dots", blur: 75 } },
    { name: "Волшебные искры", o: { density: 45, sizeMin: 4, sizeMax: 12, speed: 22, wind: 0, turb: 35, shape: "sparks", color: "#ffe08a", dir: "up", sparkle: true, blur: 25 } }
  ];

  var garlandControls = [
    S("side", "Расположение", [["top", "Сверху"], ["bottom", "Снизу"], ["left", "Слева"], ["right", "Справа"], ["frame", "Рамка по периметру"]]),
    S("rows", "Рядов гирлянды", [["1", "1"], ["2", "2"], ["3", "3"]], true),
    R("swags", "Количество дуг (на длинной стороне)", 1, 16),
    R("sag", "Провисание", 0, 100, 1, "%"),
    R("size", "Размер лампочек", 6, 32),
    R("spacing", "Расстояние между лампочками", 18, 120),
    S("shape", "Форма лампочек", [["round", "Шарики"], ["drop", "Капли"], ["mini", "Мини-огоньки"], ["star", "Звёзды"], ["candle", "Свечи"]]),
    S("anim", "Анимация", [["steady", "Горит постоянно"], ["blink", "Мигание"], ["alternate", "Чередование"], ["chase", "Бегущие огни"], ["twinkle", "Мерцание"], ["fade", "Плавное дыхание"], ["wave", "Волна"], ["cycle", "Смена цветов"]]),
    R("speed", "Скорость анимации", 1, 100),
    R("glow", "Свечение", 0, 100, 1, "%"),
    R("brightness", "Яркость", 20, 100, 1, "%"),
    C("wire", "Цвет провода"),
    R("wireW", "Толщина провода", 1, 8)
  ];

  // скорость не влияет на постоянное свечение
  garlandControls.forEach(function (c) { if (c.key === "speed") c.disabledIf = function (st) { return st.anim === "steady"; }; });

  function load(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (_) { return null; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} }

  function build(cfg) {
    var panel = $(cfg.panel), canvas = $(cfg.canvas), box = $(cfg.box), link = $(cfg.link), status = $(cfg.status), FX = cfg.FX;
    if (!panel || !canvas || !box) return;
    var state = FX.normalize(load(cfg.store) || {}), fx = null, inputs = {}, outs = {}, chips = [], extraSync = null;

    var hintEl = null;
    function updateHint() {
      if (!hintEl || !fx || !fx.info) return;
      var inf = fx.info();
      hintEl.hidden = !inf.capped;
      if (inf.capped) hintEl.textContent = "Лампочек слишком много для плавной анимации — расстояние увеличено автоматически (около " + inf.bulbs + " шт.).";
    }
    function emit() {
      state = FX.normalize(state);
      if (fx) { if (FX === EmoteFX && fx.clear) fx.clear(); fx.update(state); updateHint(); }
      var q = FX.toParams(state).toString();
      link.value = location.origin + cfg.page + (q ? "?" + q : "");
      save(cfg.store, state);
      syncUI();
    }
    function syncUI() {
      cfg.controls.forEach(function (c) {
        var el = inputs[c.key]; if (!el) return;
        var v = state[c.key];
        if (c.type === "check") el.checked = Boolean(v);
        else if (c.type === "text") { if (document.activeElement !== el && el.value !== String(v)) el.value = String(v); }
        else if (el.value !== String(v)) el.value = String(v);
        if (c.showIf) { var hide = !c.showIf(state), box = el.closest(".chat-field, .fx-check"); if (box) box.hidden = hide; }
        if (outs[c.key]) outs[c.key].textContent = v + (c.unit || "");
        if (c.disabledIf) { var off = Boolean(c.disabledIf(state)); el.disabled = off; el.closest(".chat-field").style.opacity = off ? "0.45" : ""; }
      });
      chips.forEach(function (ch) { ch.el.setAttribute("aria-pressed", String(ch.active(state))); });
      if (extraSync) extraSync(state);
    }

    cfg.controls.forEach(function (c) {
      var wrap = document.createElement("div"), id = cfg.box + "_" + c.key, input;
      if (c.type === "check") {
        wrap.className = "fx-check" + (c.wide ? " fx-wide" : "");
        var lb = document.createElement("label"); lb.htmlFor = id;
        input = document.createElement("input"); input.type = "checkbox"; input.id = id;
        lb.append(input, document.createTextNode(" " + c.label)); wrap.append(lb);
        input.addEventListener("change", function () { state[c.key] = input.checked; emit(); });
      } else {
        wrap.className = "chat-field" + (c.wide ? " fx-wide" : "");
        var label = document.createElement("label"); label.htmlFor = id;
        var t = document.createElement("span"); t.textContent = c.label; label.append(t);
        if (c.type === "range") { var out = document.createElement("output"); label.append(out); outs[c.key] = out; }
        if (c.type === "text") {
          input = document.createElement("input"); input.type = "text"; input.maxLength = 25; input.autocomplete = "off"; input.spellcheck = false; input.placeholder = c.placeholder || "";
        } else if (c.type === "select") {
          input = document.createElement("select");
          c.options.forEach(function (op) { var o = document.createElement("option"); o.value = op[0]; o.textContent = op[1]; input.append(o); });
        } else {
          input = document.createElement("input"); input.type = c.type;
          if (c.type === "range") { input.min = c.min; input.max = c.max; input.step = c.step; }
        }
        input.id = id;
        input.addEventListener(c.type === "range" || c.type === "text" ? "input" : "change", function () {
          state[c.key] = (c.type === "range" || c.num) ? Number(input.value) : input.value; emit();
        });
        wrap.append(label, input);
      }
      inputs[c.key] = input; box.append(wrap);
    });
    if (cfg.hintKey && inputs[cfg.hintKey]) {
      hintEl = document.createElement("small"); hintEl.className = "wd-hint"; hintEl.style.margin = "2px 0 0"; hintEl.hidden = true;
      inputs[cfg.hintKey].closest(".chat-field").append(hintEl);
    }
    if (cfg.extra) extraSync = cfg.extra(box, function () { return state; }, function (patch) { state = Object.assign({}, state, patch); emit(); });

    // готовые варианты
    var holder = $(cfg.presets);
    cfg.presetList.forEach(function (p) {
      var b = document.createElement("button"); b.type = "button"; b.className = "fx-chip";
      if (p.swatch) { var sw = document.createElement("span"); sw.className = "sw"; p.swatch.slice(0, 5).forEach(function (col) { var i = document.createElement("i"); i.style.background = col; sw.append(i); }); b.append(sw); }
      b.append(document.createTextNode(p.name));
      b.addEventListener("click", function () { state = p.apply(state); emit(); });
      holder.append(b); chips.push({ el: b, active: p.active || function () { return false; } });
    });

    // фон предпросмотра
    var bg = $(cfg.bg), pv = $(cfg.preview);
    function setBg(v) { pv.className = "wd-preview wd-bg-" + v; }
    bg.addEventListener("change", function () { setBg(bg.value); save(cfg.store + "-bg", bg.value); });
    var sb = load(cfg.store + "-bg"); if (sb) { bg.value = sb; setBg(sb); }

    $(cfg.copy).addEventListener("click", function () {
      var done = function () { status.textContent = "Ссылка скопирована. Добавь её в OBS как источник «Браузер», размер 1920×1080."; };
      var fail = function () { link.focus(); link.select(); status.textContent = "Ссылка выделена — нажми Ctrl+C, чтобы скопировать."; };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(link.value).then(done, fail); else fail();
    });
    if (cfg.testBtn && $(cfg.testBtn)) $(cfg.testBtn).addEventListener("click", function () { if (fx && fx.sample) fx.sample(); });
    $(cfg.reset).addEventListener("click", function () { state = FX.normalize({}); emit(); status.textContent = "Настройки сброшены."; });

    // движок работает только пока вкладка открыта
    function sync() {
      if (!panel.hidden && !fx) { fx = FX.create(canvas, state); updateHint(); if (cfg.demo && fx.demo) fx.demo(true); }
      else if (panel.hidden && fx) { fx.destroy(); fx = null; }
      // пока открыт предпросмотр виджета, праздничный снег самого сайта не мешает оценке
      document.body.classList.toggle("fx-tab-active", ["snowWidgetPanel", "garlandWidgetPanel", "emotesWidgetPanel"].some(function (id) { var el = $(id); return el && !el.hidden; }));
    }
    new MutationObserver(sync).observe(panel, { attributes: true, attributeFilter: ["hidden"] });
    emit(); sync();
  }

  // ---- снег ----
  build({
    panel: "snowWidgetPanel", canvas: "snowCanvas", box: "snowControls", link: "snowLink", status: "snowStatus", copy: "snowCopy", reset: "snowReset",
    bg: "snowBg", preview: "snowPreview", presets: "snowPresets", FX: SnowFX, page: "/snow-overlay.html", store: "ssc-widget-snow",
    controls: snowControls,
    presetList: snowPresets.map(function (p) {
      return { name: p.name, apply: function () { return Object.assign({}, SnowFX.defaults, p.o); },
        active: function (s) { return Object.keys(p.o).every(function (k) { return s[k] === p.o[k]; }); } };
    })
  });

  // ---- гирлянда ----
  var P = GarlandFX.presets;
  build({
    panel: "garlandWidgetPanel", canvas: "garlandCanvas", box: "garlandControls", link: "garlandLink", status: "garlandStatus", copy: "garlandCopy", reset: "garlandReset",
    bg: "garlandBg", preview: "garlandPreview", presets: "garlandPresets", FX: GarlandFX, page: "/garland-overlay.html", store: "ssc-widget-garland",
    controls: garlandControls, hintKey: "spacing",
    presetList: Object.keys(P).map(function (key) {
      return { name: P[key].name, swatch: key === "custom" ? ["#ff3b3b", "#ffd23f", "#35d07f", "#2d9cff"] : P[key].colors,
        apply: function (s) { return Object.assign({}, s, { preset: key }); }, active: function (s) { return s.preset === key; } };
    }),
    // выбор своих цветов (показывается только для пресета «Свои цвета»)
    extra: function (box, getState, setState) {
      var wrap = document.createElement("div"); wrap.className = "chat-field fx-wide"; wrap.hidden = true;
      var label = document.createElement("label"); label.textContent = "Свои цвета лампочек (до 6)"; wrap.append(label);
      var row = document.createElement("div"); row.className = "fx-colors"; wrap.append(row);
      var inputs = [];
      function rebuild(n) {
        row.replaceChildren(); inputs = [];
        for (var i = 0; i < n; i++) { (function (i) {
          var inp = document.createElement("input"); inp.type = "color"; inp.setAttribute("aria-label", "Цвет " + (i + 1));
          inp.addEventListener("input", function () { var cols = inputs.map(function (x) { return x.value; }); setState({ colors: cols, preset: "custom" }); });
          inputs.push(inp); row.append(inp);
        })(i); }
        var add = document.createElement("button"); add.type = "button"; add.className = "fx-chip"; add.textContent = "＋"; add.title = "Добавить цвет";
        add.addEventListener("click", function () { var cols = getState().colors.slice(); if (cols.length < 6) { cols.push("#ffffff"); setState({ colors: cols, preset: "custom" }); } });
        var del = document.createElement("button"); del.type = "button"; del.className = "fx-chip"; del.textContent = "−"; del.title = "Убрать цвет";
        del.addEventListener("click", function () { var cols = getState().colors.slice(); if (cols.length > 1) { cols.pop(); setState({ colors: cols, preset: "custom" }); } });
        row.append(add, del);
      }
      box.append(wrap);
      return function (s) {
        wrap.hidden = s.preset !== "custom";
        if (inputs.length !== s.colors.length) rebuild(s.colors.length);
        inputs.forEach(function (inp, i) { if (inp.value !== s.colors[i]) inp.value = s.colors[i]; });
      };
    }
  });

  // ---- смайлы ----
  var emoteAnims = [["float", "Всплытие"], ["rain", "Дождь"], ["burst", "Салют"], ["bounce", "Прыгуны"], ["rebound", "Отскок"], ["wallbounce", "От стенок"], ["wave", "Волна"], ["pop", "Всплеск"], ["spiral", "Спираль"], ["rocket", "Ракеты"], ["spotlight", "В центре"], ["mix", "Случайная"]];
  var emotesControls = [
    T("channel", "Канал Twitch", "например, rueumur", true),
    S("anim", "Анимация", emoteAnims),
    R("size", "Размер смайлов", 24, 240, 1, " px"),
    R("sizeVar", "Разброс размеров", 0, 60, 1, "%"),
    R("speed", "Скорость", 1, 100),
    R("opacity", "Непрозрачность", 20, 100, 1, "%"),
    R("max", "Максимум на экране", 5, 300),
    R("perMessage", "Смайлов из одного сообщения", 1, 10),
    R("gap", "Пауза между сообщениями зрителя (сек)", 0, 10),
    S("origin", "Откуда вылетает салют", [["center", "Из центра"], ["bottom", "Снизу вверх"], ["random", "Из случайной точки"]]),
    S("wave", "Направление волны", [["ltr", "Слева направо"], ["rtl", "Справа налево"], ["both", "В обе стороны"]]),
    K("unique", "Одинаковые смайлы из одного сообщения показывать один раз", true),
    K("thirdParty", "Смайлы 7TV, BTTV и FFZ", false),
    K("emoji", "Обычные эмодзи 😀", false),
    K("spin", "Вращение и покачивание", false),
    K("glow", "Свечение и тень", false)
  ];
  emotesControls.forEach(function (c) {
    if (c.key === "origin") c.showIf = function (st) { return st.anim === "burst" || st.anim === "mix"; };
    if (c.key === "wave") c.showIf = function (st) { return st.anim === "wave" || st.anim === "mix"; };
  });
  build({
    panel: "emotesWidgetPanel", canvas: "emotesStage", box: "emotesControls", link: "emotesLink", status: "emotesStatus", copy: "emotesCopy", reset: "emotesReset",
    bg: "emotesBg", preview: "emotesPreview", presets: "emotesPresets", FX: EmoteFX, page: "/emotes-overlay.html", store: "ssc-widget-emotes", controls: emotesControls,
    demo: true, testBtn: "emotesTest",
    presetList: emoteAnims.map(function (a) {
      return { name: a[1], apply: function (st) { return Object.assign({}, st, { anim: a[0] }); }, active: function (st) { return st.anim === a[0]; } };
    })
  });
})();
