/* Сворачивание и разворачивание отделов со стримерами и модераторами.
   Нажатие на заголовок раздела прячет/показывает его карточки; состояние запоминается в браузере.
   Пока в строке поиска что-то введено, свёрнутые разделы временно раскрываются, чтобы результаты были видны. */
(function () {
  "use strict";
  var KEY = "ssc-collapsed-categories";
  var panels = ["streamersPanel", "moderatorsPanel"];

  function load() { try { var v = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(v) ? v : []; } catch (_) { return []; } }
  function save(list) { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (_) {} }

  function init() {
    var collapsed = load(), uid = 0;

    panels.forEach(function (pid) {
      var panel = document.getElementById(pid);
      if (!panel) return;
      var list = [];
      panel.querySelectorAll(".category").forEach(function (cat) {
        var title = cat.querySelector(".category-title"), grid = cat.querySelector(".grid");
        if (!title || !grid) return;
        if (!cat.id) cat.id = pid + "-cat-" + (++uid);
        if (!grid.id) grid.id = cat.id + "-grid";
        if (title.querySelector(".category-toggle")) return;

        // заголовок превращаем в кнопку (содержимое переносим внутрь, значок ❄ остаётся стилем h2)
        var label = (title.textContent || "").trim() || title.getAttribute("aria-label") || "Раздел";
        var btn = document.createElement("button");
        btn.type = "button"; btn.className = "category-toggle";
        btn.setAttribute("aria-controls", grid.id);
        while (title.firstChild) btn.appendChild(title.firstChild);
        var count = document.createElement("span"); count.className = "cat-count"; count.setAttribute("aria-hidden", "true");
        var chev = document.createElement("span"); chev.className = "cat-chev"; chev.setAttribute("aria-hidden", "true");
        btn.append(count, chev); title.appendChild(btn);
        title.classList.add("is-toggle");

        var c = { cat: cat, grid: grid, btn: btn, label: label };
        function updateCount() { var n = grid.querySelectorAll(".streamer").length || grid.children.length; count.textContent = n ? String(n) : ""; }
        new MutationObserver(updateCount).observe(grid, { childList: true });
        updateCount();
        function apply(state, animate) {
          cat.classList.toggle("is-collapsed", state);
          btn.setAttribute("aria-expanded", String(!state));
          btn.setAttribute("aria-label", label + (state ? " — развернуть" : " — свернуть"));
          if (!state && animate) { cat.classList.add("cat-expanding"); setTimeout(function () { cat.classList.remove("cat-expanding"); }, 260); }
        }
        c.apply = apply;
        apply(collapsed.indexOf(cat.id) >= 0, false);
        title.addEventListener("click", function (e) {
          if (e.target.closest && e.target.closest("a")) return;
          var next = !cat.classList.contains("is-collapsed");
          apply(next, true);
          var set = load().filter(function (x) { return x !== cat.id; }); if (next) set.push(cat.id); save(set);
          collapsed = set;
        });
        list.push(c);
      });

      // «Свернуть все / Развернуть все»
      if (list.length > 1) {
        var tools = document.createElement("div"); tools.className = "category-tools";
        function animateToolsMove(element, before) {
          if (!element || !before || !element.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
          var after = element.getBoundingClientRect();
          var dx = before.left - after.left, dy = before.top - after.top;
          if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
          element.animate(
            [{ transform: "translate(" + dx + "px," + dy + "px)" }, { transform: "translate(0,0)" }],
            { duration: 460, easing: "cubic-bezier(.22,.75,.2,1)" }
          );
        }
        function bulk(state) {
          var before = tools.getBoundingClientRect();
          var set = [];
          list.forEach(function (c) { c.apply(state, !state); if (state) set.push(c.cat.id); });
          var others = load().filter(function (id) { return !list.some(function (c) { return c.cat.id === id; }); });
          save(others.concat(set)); collapsed = others.concat(set);
          requestAnimationFrame(function () {
            requestAnimationFrame(function () { animateToolsMove(tools, before); });
          });
        }
        [["Свернуть все", true], ["Развернуть все", false]].forEach(function (d) {
          var b = document.createElement("button"); b.type = "button"; b.className = "category-tool"; b.textContent = d[0];
          b.addEventListener("click", function () { bulk(d[1]); }); tools.append(b);
        });
        list[0].cat.parentNode.insertBefore(tools, list[0].cat);
      }
    });

    // пока идёт поиск — показываем результаты даже в свёрнутых разделах
    var boxes = ["search", "moderatorSearch"].map(function (id) { return document.getElementById(id); }).filter(Boolean);
    function mark() { document.body.classList.toggle("is-searching", boxes.some(function (el) { return Boolean(el.value && el.value.trim()); })); }
    boxes.forEach(function (el) { el.addEventListener("input", mark); }); mark();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
