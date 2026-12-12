/* Чтение чата Twitch (анонимно, без авторизации) и выделение смайлов из сообщений.
   EmoteChat.connect({ channel, thirdParty, emoji, onMessage }) -> { close() }
   onMessage получает { user, items } — items: массив { src } (смайл-картинка) или { text } (эмодзи) в порядке появления в сообщении.
   Смайлы Twitch берутся из тега сообщения, сторонние (7TV, BTTV, FFZ) — по словарю канала. */
(function () {
  "use strict";

  var EMOJI_RE = /\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|[\u{1F3FB}-\u{1F3FF}])*/gu;

  function twitchUrl(id) { return "https://static-cdn.jtvnw.net/emoticons/v2/" + encodeURIComponent(id) + "/default/dark/3.0"; }

  // Словарь сторонних смайлов канала: имя -> адрес картинки
  function loadThirdParty(channel, dict) {
    var T = function (u) { return fetch(u, { signal: AbortSignal.timeout(9000) }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); };
    return T("https://api.ivr.fi/v2/twitch/user?login=" + encodeURIComponent(channel)).then(function (users) {
      var user = Array.isArray(users) ? users[0] : users, id = user && user.id;
      var jobs = [
        id ? T("https://api.betterttv.net/3/cached/users/twitch/" + encodeURIComponent(id)) : null,
        id ? T("https://7tv.io/v3/users/twitch/" + encodeURIComponent(id)) : null,
        T("https://api.frankerfacez.com/v1/room/" + encodeURIComponent(channel)),
        T("https://api.frankerfacez.com/v1/set/global"),
        T("https://api.betterttv.net/3/cached/emotes/global"),
        T("https://7tv.io/v3/emote-sets/global")
      ];
      return Promise.all(jobs).then(function (r) {
        var bttv = r[0], seven = r[1], ffz = r[2], ffzG = r[3], bttvG = r[4], sevenG = r[5];
        [].concat((bttv && bttv.channelEmotes) || [], (bttv && bttv.sharedEmotes) || [], Array.isArray(bttvG) ? bttvG : []).forEach(function (e) { if (e && e.code && e.id) dict.set(e.code, "https://cdn.betterttv.net/emote/" + e.id + "/3x"); });
        var list = [].concat((seven && seven.emote_set && seven.emote_set.emotes) || [], (seven && seven.user && seven.user.emote_set && seven.user.emote_set.emotes) || [], (sevenG && sevenG.emotes) || []);
        list.forEach(function (e) { var d = e.data || {}, eid = e.id || d.id, name = e.name || d.name; if (eid && name) dict.set(name, "https://cdn.7tv.app/emote/" + eid + "/3x.webp"); });
        [ffz, ffzG].forEach(function (src) {
          Object.keys((src && src.sets) || {}).forEach(function (k) { ((src.sets[k] && src.sets[k].emoticons) || []).forEach(function (e) { if (e.name && e.id) dict.set(e.name, "https://cdn.frankerfacez.com/emote/" + e.id + "/2"); }); });
        });
      });
    });
  }

  // Разбор сообщения: смайлы Twitch по позициям из тега, затем сторонние смайлы и эмодзи по словам
  function parse(text, emotesTag, opts, dict) {
    var cps = Array.from(text), ranges = [], items = [];
    String(emotesTag || "").split("/").forEach(function (g) {
      var p = g.split(":"), id = p[0];
      if (!id || !p[1]) return;
      p[1].split(",").forEach(function (r) { var ab = r.split("-").map(Number); if (isFinite(ab[0]) && isFinite(ab[1]) && ab[0] >= 0 && ab[1] >= ab[0]) ranges.push({ a: ab[0], b: ab[1], id: id }); });
    });
    ranges.sort(function (x, y) { return x.a - y.a; });

    function flush(buf) {
      if (!buf) return;
      buf.split(/\s+/).forEach(function (word) {
        if (!word) return;
        if (opts.thirdParty && dict.has(word)) { items.push({ src: dict.get(word) }); return; }
        if (opts.emoji) {
          var m = word.match(EMOJI_RE);
          if (m) m.forEach(function (e) { if (e.codePointAt(0) >= 0x203C) items.push({ text: e }); });
        }
      });
    }
    var i = 0, ri = 0, buf = "";
    while (i < cps.length) {
      while (ri < ranges.length && ranges[ri].a < i) ri++;
      if (ri < ranges.length && ranges[ri].a === i) { flush(buf); buf = ""; items.push({ src: twitchUrl(ranges[ri].id) }); i = ranges[ri].b + 1; ri++; continue; }
      buf += cps[i]; i++;
    }
    flush(buf);
    return items;
  }

  function connect(cfg) {
    var channel = String(cfg.channel || "").trim().toLowerCase();
    if (!/^[a-z0-9_]{1,25}$/.test(channel)) return { close: function () {} };
    var opts = { thirdParty: cfg.thirdParty !== false, emoji: cfg.emoji !== false }, dict = new Map();
    var socket = null, stopped = false, retry = null, delay = 1000, lastActivity = 0, connectedAt = 0, watch = 0, lastPing = 0;
    if (opts.thirdParty) loadThirdParty(channel, dict).catch(function () {});

    function schedule() {
      if (stopped) return;
      try { if (socket) { var s = socket; socket = null; s.onclose = s.onerror = s.onmessage = null; s.close(); } } catch (_) {}
      clearTimeout(retry); retry = setTimeout(open, delay); delay = Math.min(delay * 2, 30000);
    }
    function open() {
      if (stopped) return;
      var ws;
      try { ws = new WebSocket("wss://irc-ws.chat.twitch.tv:443"); } catch (_) { schedule(); return; }
      socket = ws; connectedAt = Date.now();
      ws.onopen = function () {
        if (socket !== ws) return;
        delay = 1000; lastActivity = Date.now();
        try { ws.send("CAP REQ :twitch.tv/tags twitch.tv/commands"); ws.send("PASS SCHMOOPIIE"); ws.send("NICK justinfan" + Math.floor(Math.random() * 900000 + 100000)); ws.send("JOIN #" + channel); } catch (_) { schedule(); }
      };
      ws.onmessage = function (e) {
        if (socket !== ws) return;
        lastActivity = Date.now();
        String(e.data || "").split(/\r\n/).forEach(function (line) {
          if (!line) return;
          if (line.indexOf("PING") === 0) { try { ws.send("PONG :" + line.slice(5).trim()); } catch (_) {} return; }
          if (/ RECONNECT\s*$/.test(line)) { schedule(); return; }
          var tags = {};
          if (line.charAt(0) === "@") line.slice(1, line.indexOf(" ")).split(";").forEach(function (x) { var k = x.indexOf("="); if (k >= 0) tags[x.slice(0, k)] = x.slice(k + 1); });
          var m = line.match(/:([a-zA-Z0-9_]{1,25})![^ ]+ PRIVMSG #\S+ :(.*)$/);
          if (!m) return;
          var text = m[2].replace(/[\r\n\t]/g, " ");
          if (text.indexOf("\u0001ACTION ") === 0) text = text.slice(8).replace(/\u0001$/, "");
          var items = parse(text, tags.emotes, opts, dict);
          if (items.length && cfg.onMessage) { try { cfg.onMessage({ user: m[1].toLowerCase(), items: items, text: text }); } catch (_) {} }
        });
      };
      ws.onerror = function () { if (socket === ws) schedule(); };
      ws.onclose = function () { if (socket === ws) { socket = null; schedule(); } };
    }
    watch = setInterval(function () {
      if (stopped) return;
      var now = Date.now();
      if (socket && socket.readyState === 1) {
        if (now - lastPing > 60000) { lastPing = now; try { socket.send("PING :tmi.twitch.tv"); } catch (_) {} }
        if (lastActivity && now - lastActivity > 150000) schedule();
      } else if (socket && socket.readyState === 0 && now - connectedAt > 20000) schedule();
      else if (!socket && !retry) open();
    }, 15000);
    window.addEventListener("online", function () { if (!stopped && (!socket || socket.readyState > 1)) open(); });
    open();
    return { close: function () { stopped = true; clearTimeout(retry); clearInterval(watch); try { if (socket) socket.close(); } catch (_) {} }, parse: function (t, tag) { return parse(t, tag, opts, dict); } };
  }

  window.EmoteChat = { connect: connect, parse: function (text, tag, opts, dict) { return parse(text, tag, opts || { thirdParty: true, emoji: true }, dict || new Map()); } };
})();
