/* Автоскрытие шапки: вниз — прячется, вверх — появляется */
(function(){
  var h;function init(){
    h=document.querySelector('header');if(!h)return;
    var last=window.pageYOffset,acc=0,tick=false,HIDE_AFTER=140;
    function onScroll(){
      if(tick)return;tick=true;
      requestAnimationFrame(function(){
        tick=false;var y=Math.max(0,window.pageYOffset),d=y-last;last=y;
        if(y<=40){h.classList.remove('header-hidden');acc=0;return}
        if(d>0){acc=acc>0?acc+d:d;if(acc>HIDE_AFTER)h.classList.add('header-hidden')}
        else if(d<-3){acc=0;h.classList.remove('header-hidden')}
      });
    }
    addEventListener('scroll',onScroll,{passive:true});
    h.addEventListener('focusin',function(){h.classList.remove('header-hidden')});
    h.addEventListener('mouseenter',function(){if(window.pageYOffset>40&&matchMedia('(hover:hover)').matches&&mouseNearTop)h.classList.remove('header-hidden')});
    var mouseNearTop=false;
    addEventListener('mousemove',function(e){mouseNearTop=e.clientY<8;if(mouseNearTop)h.classList.remove('header-hidden')},{passive:true});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();

/* Строка вкладок на телефоне: активная вкладка всегда видна (прокручиваем строку к ней) */
(function () {
  function center() {
    document.querySelectorAll(".tabs").forEach(function (t) {
      var a = t.querySelector(".tab-button.active, .tab-button[aria-selected=\"true\"]");
      if (!a || t.scrollWidth <= t.clientWidth + 2) return;
      var left = t.scrollLeft + (a.getBoundingClientRect().left - t.getBoundingClientRect().left) - (t.clientWidth - a.offsetWidth) / 2;
      try { t.scrollTo({ left: Math.max(0, left), behavior: "smooth" }); } catch (_) { t.scrollLeft = Math.max(0, left); }
    });
  }
  function init() {
    center();
    document.querySelectorAll(".tabs").forEach(function (t) {
      new MutationObserver(function () { setTimeout(center, 30); }).observe(t, { subtree: true, attributes: true, attributeFilter: ["class", "aria-selected"] });
    });
    window.addEventListener("resize", center);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
