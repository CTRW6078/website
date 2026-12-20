/* Cut the Red Wire · FTC 6078 · site behavior
   1. Mobile nav toggle
   2. Header condenses after scrolling
   3. Legacy section links
   4. Balloon <-> parts-list highlighting
   5. The red wire: routed down the left gutter, drawn as you scroll */

(function () {
  "use strict";

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var header = document.querySelector("[data-header]");

  /* ---------- 1. mobile nav ---------- */
  var toggle = document.querySelector("[data-nav-toggle]");
  var nav = document.querySelector("[data-nav]");
  function setNav(open) {
    if (!open) closeMenus();
    header.classList.toggle("is-open", open);
    toggle.setAttribute("aria-expanded", String(open));
  }
  function closeMenus(except) {
    nav.querySelectorAll("details[open]").forEach(function (menu) {
      if (menu !== except) menu.open = false;
    });
  }
  if (toggle && nav) {
    function dismiss(event) {
      closeMenus(event.target.closest("details"));
      if (!header.contains(event.target)) setNav(false);
    }
    document.addEventListener("click", dismiss);
    document.addEventListener("focusin", dismiss);
    toggle.addEventListener("click", function () {
      setNav(toggle.getAttribute("aria-expanded") !== "true");
    });
    nav.addEventListener("click", function (e) {
      if (e.target.closest("a")) setNav(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      var menu = nav.querySelector("details[open]");
      if (menu) {
        menu.open = false;
        menu.querySelector("summary").focus();
      } else if (header.classList.contains("is-open")) {
        setNav(false);
        toggle.focus();
      }
    });
  }

  /* ---------- 2. header condense ---------- */
  function onScrollHeader() {
    header.classList.toggle("is-condensed", window.scrollY > 24);
  }

  // Preserve bookmarks from the single-page site.
  function followSection() {
    var section = location.hash.slice(1);
    if (document.querySelector(".hero") &&
        /^(scrimmage|robot|record|team|outreach|rookies|blog|sponsor)$/.test(section)) {
      location.replace(section + ".html");
    }
  }
  followSection();
  window.addEventListener("hashchange", followSection);

  /* ---------- 4. balloons <-> parts list ---------- */
  var balloons = document.querySelectorAll(".balloon[data-item]");
  var rows = document.querySelectorAll(".bom tr[data-item]");
  var pick = document.querySelector("[data-robot-pick]");
  function hot(item, on) {
    balloons.forEach(function (b) { if (b.dataset.item === item) b.classList.toggle("is-hot", on); });
    rows.forEach(function (r) {
      if (r.dataset.item !== item) return;
      r.classList.toggle("is-hot", on);
      if (on && pick) {
        var cells = r.querySelectorAll("td");
        pick.innerHTML = "<b>" + item + "</b>" + cells[1].textContent.replace(/^[^:]*:\s*/, "").trim() +
          " · " + cells[2].textContent.trim();
      }
    });
  }
  [balloons, rows].forEach(function (list) {
    list.forEach(function (el) {
      var item = el.dataset.item;
      el.addEventListener("mouseenter", function () { hot(item, true); });
      el.addEventListener("mouseleave", function () { hot(item, false); });
      el.addEventListener("focus", function () { hot(item, true); });
      el.addEventListener("blur", function () { hot(item, false); });
    });
  });
  // Taps: Safari doesn't focus buttons on click, so handle it directly.
  balloons.forEach(function (b) {
    b.addEventListener("click", function () {
      balloons.forEach(function (o) { hot(o.dataset.item, false); });
      hot(b.dataset.item, true);
    });
  });

  /* ---------- 5. the red wire ---------- */
  var host = document.querySelector("[data-wire-host]");
  var svg = document.querySelector("[data-wire]");
  var NS = "http://www.w3.org/2000/svg";
  var wire = null; // { len, samples[], nodes[], cutY }

  function el(name, attrs) {
    var n = document.createElementNS(NS, name);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    return n;
  }

  function buildWire() {
    if (!host || !svg) return;
    var hostRect = host.getBoundingClientRect();
    var wrap = host.querySelector(".wrap");
    if (!wrap) return;
    var wrapRect = wrap.getBoundingClientRect();
    var inset = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--wire-inset")) || 16;
    var gutter = parseFloat(getComputedStyle(wrap).paddingLeft) || 32;

    var x0 = Math.round(wrapRect.left - hostRect.left + inset) + 0.5;
    var jog = Math.max(8, Math.min(14, inset * 0.55));
    var x1 = x0 + jog;
    var contentX = wrapRect.left - hostRect.left + gutter;

    var nodeEls = Array.prototype.slice.call(host.querySelectorAll("[data-wire-node]"));
    var pts = nodeEls.map(function (n) {
      var r = n.getBoundingClientRect();
      var fs = parseFloat(getComputedStyle(n).fontSize) || 32;
      var firstLine = Math.min(r.height, fs * 0.95);
      return { y: Math.round(r.top - hostRect.top + firstLine / 2), el: n };
    });
    if (!pts.length) return;

    var end = host.querySelector("[data-wire-end]");
    var endY = end
      ? Math.round(end.getBoundingClientRect().top - hostRect.top + 56)
      : host.offsetHeight - 40;

    // Route: vertical in the gutter, one 45-degree jog between each pair of sections.
    var d = "M " + x0 + " " + pts[0].y;
    var cx = x0;
    var nodeXs = [x0];
    var vias = [];
    for (var i = 1; i <= pts.length; i++) {
      var a = pts[i - 1].y, b = i === pts.length ? endY : pts[i].y;
      // Detour: if the section has [data-wire-via] points (timeline balloons),
      // jog 45 degrees over to them, run straight through, then jog back.
      var sec = pts[i - 1].el.closest("section");
      var viaEls = sec ? Array.prototype.slice.call(sec.querySelectorAll("[data-wire-via]")) : [];
      if (viaEls.length) {
        var vp = viaEls.map(function (v) {
          var r = v.getBoundingClientRect();
          return { el: v, x: Math.round(r.left - hostRect.left + r.width / 2) + 0.5, y: Math.round(r.top - hostRect.top + r.height / 2) };
        });
        var vx = vp[0].x, dx = Math.abs(vx - cx);
        var firstY = vp[0].y, lastY = vp[vp.length - 1].y;
        if (firstY - dx > a + 8 && lastY + dx < b - 24) {
          d += " L " + cx + " " + (firstY - dx) + " L " + vx + " " + firstY + " L " + vx + " " + lastY + " L " + cx + " " + (lastY + dx);
          vp.forEach(function (v) { vias.push(v); });
          a = lastY + dx;
        }
      }
      if (i === pts.length) break;
      var mid = Math.round(a + (b - a) * 0.5);
      var nx = cx === x0 ? x1 : x0;
      d += " L " + cx + " " + (mid - jog / 2) + " L " + nx + " " + (mid + jog / 2) + " L " + nx + " " + b;
      cx = nx;
      nodeXs.push(cx);
    }
    var cutAt = endY - 18;
    d += " L " + cx + " " + cutAt;

    svg.classList.add("is-building"); // no fill transitions while terminals are recreated
    svg.setAttribute("viewBox", "0 0 " + host.offsetWidth + " " + host.offsetHeight);
    var ghost = svg.querySelector("[data-wire-ghost]");
    var trace = svg.querySelector("[data-wire-trace]");
    var nodesG = svg.querySelector("[data-wire-nodes]");
    var cutG = svg.querySelector("[data-wire-cut]");
    ghost.setAttribute("d", d);
    trace.setAttribute("d", d);

    // Terminals and stubs to each heading.
    while (nodesG.firstChild) nodesG.removeChild(nodesG.firstChild);
    var nodes = pts.map(function (p, idx) {
      var nx = nodeXs[idx];
      var stub = el("path", { "class": "wire-stub", d: "M " + nx + " " + p.y + " L " + (contentX - 6) + " " + p.y });
      var dot = el("circle", { "class": "wire-node", cx: nx, cy: p.y, r: 5 });
      nodesG.appendChild(stub);
      nodesG.appendChild(dot);
      return { y: p.y, stub: stub, dot: dot };
    });

    // The cut: the wire stops, a gap, then a short snipped end.
    while (cutG.firstChild) cutG.removeChild(cutG.firstChild);
    cutG.appendChild(el("path", { d: "M " + cx + " " + (cutAt + 12) + " L " + cx + " " + (cutAt + 40) }));
    cutG.appendChild(el("path", { d: "M " + (cx - 5) + " " + (cutAt + 3) + " L " + (cx + 5) + " " + (cutAt - 3), "stroke-width": "1.5" }));
    cutG.appendChild(el("path", { d: "M " + (cx - 5) + " " + (cutAt + 15) + " L " + (cx + 5) + " " + (cutAt + 9), "stroke-width": "1.5" }));

    // Length samples so scroll position maps to a drawn length.
    var len = trace.getTotalLength();
    var samples = [];
    var step = 6;
    for (var s = 0; s <= len; s += step) samples.push({ l: s, y: trace.getPointAtLength(s).y });
    samples.push({ l: len, y: trace.getPointAtLength(len).y });

    trace.style.strokeDasharray = len + " " + len;
    wire = { len: len, samples: samples, nodes: nodes, vias: vias, cutY: cutAt, cut: cutG, trace: trace, top: hostRect.top + window.scrollY };
    drawWire();
    window.requestAnimationFrame(function () {
      window.requestAnimationFrame(function () { svg.classList.remove("is-building"); });
    });
  }

  function lengthAtY(y) {
    var s = wire.samples;
    if (y <= s[0].y) return 0;
    for (var i = 1; i < s.length; i++) {
      if (s[i].y >= y) {
        var a = s[i - 1], b = s[i];
        var t = b.y === a.y ? 1 : (y - a.y) / (b.y - a.y);
        return a.l + (b.l - a.l) * t;
      }
    }
    return wire.len;
  }

  function drawWire() {
    if (!wire) return;
    var target = reduceMotion
      ? Infinity
      : window.scrollY + window.innerHeight * 0.68 - wire.top;
    var atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
    if (atBottom) target = Infinity;
    var drawn = target === Infinity ? wire.len : lengthAtY(target);
    wire.trace.style.strokeDashoffset = String(wire.len - drawn);
    var tipY = target === Infinity ? Infinity : target;
    wire.nodes.forEach(function (n) {
      var live = n.y <= tipY;
      n.dot.classList.toggle("is-live", live);
      n.stub.classList.toggle("is-live", live);
    });
    wire.vias.forEach(function (v) { v.el.classList.toggle("is-live", v.y <= tipY); });
    wire.cut.classList.toggle("is-live", tipY >= wire.cutY);
  }

  /* ---------- wiring it up ---------- */
  var ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(function () {
      onScrollHeader();
      drawWire();
      ticking = false;
    });
  }
  var resizeTimer = null;
  function onResize() {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(buildWire, 120);
  }

  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onResize);
  window.addEventListener("load", buildWire);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(buildWire);
  if ("ResizeObserver" in window && host) new ResizeObserver(onResize).observe(host);
  onScrollHeader();
  buildWire();
})();

// Both the directory and guide library remain browsable without JavaScript.
(function () {
  var form = document.querySelector(".filters");
  if (!form) return;
  var results = document.querySelectorAll("[data-topic]");
  var count = document.querySelector(".result-count");
  var query = form.elements.q;
  var topic = form.elements.topic;
  function filter() {
    var words = query.value.trim().toLowerCase().split(/\s+/);
    var shown = 0;
    results.forEach(function (item) {
      var text = (item.dataset.topic + " " + item.textContent).toLowerCase();
      item.hidden = (topic && topic.value && topic.value !== item.dataset.topic) ||
        !words.every(function (word) { return text.includes(word); });
      if (!item.hidden) shown++;
    });
    count.textContent = shown ? shown + " of " + results.length + (topic ? " guides" : " results") :
      "No matches. Try another word or clear the filters.";
  }
  form.hidden = false;
  form.addEventListener("input", filter);
  form.addEventListener("submit", function (event) { event.preventDefault(); filter(); });
  form.addEventListener("reset", function () { requestAnimationFrame(filter); query.focus(); });
  window.addEventListener("pageshow", filter);
  filter();
})();
