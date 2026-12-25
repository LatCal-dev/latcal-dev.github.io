/* The field behind the opening and the products: pebbles (Latin "calculi") drift as noise.
   Each one has a home on a hidden, slowly breathing grid; near the lantern (your pointer, or a
   slow wander in the opening part when there is none) they settle onto it and the grid lines
   appear. Paused when the field is off screen or the tab is hidden; one still frame with
   reduced motion. */
(function () {
  "use strict";
  document.documentElement.classList.add("js");
  var reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  // sections fade in as they come into view
  var items = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window && !reduce) {
    var seen = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add("in"); seen.unobserve(e.target); }
      });
    }, { rootMargin: "0px 0px -8% 0px" });
    items.forEach(function (el) { seen.observe(el); });
  } else {
    items.forEach(function (el) { el.classList.add("in"); });
  }

  var canvas = document.getElementById("field");
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext("2d");
  var scene = canvas.parentElement;              // the field covers the whole scene
  var hero = scene.querySelector(".hero") || scene; // the idle lantern stays in the opening part
  var HH = 1;
  var BUCKETS = 8, MIN_W = 0.02, LINE_W = 0.12;  // lines only where pebbles are nearly home
  var W = 1, H = 1, s = 30, cols = 0, rows = 0, n = 0;
  var gx, gy, amp, f1, f2, f3, p1, p2, p3, wv, px, py;
  var lamp = { x: 0, y: 0, tx: 0, ty: 0, r: 160, last: -1e9 };
  var running = false, onscreen = true, raf = 0, pending = false;

  function build() {
    var rect = scene.getBoundingClientRect();
    W = Math.max(1, rect.width);
    H = Math.max(1, rect.height);
    HH = Math.max(1, hero.getBoundingClientRect().height);
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    s = Math.max(26, Math.sqrt((W * HH) / 1300));  // spacing from the opening part, so a taller scene is not sparser
    cols = Math.ceil(W / s) + 3;
    rows = Math.ceil(H / s) + 3;
    n = cols * rows;
    gx = new Float32Array(n); gy = new Float32Array(n); amp = new Float32Array(n);
    f1 = new Float32Array(n); f2 = new Float32Array(n); f3 = new Float32Array(n);
    p1 = new Float32Array(n); p2 = new Float32Array(n); p3 = new Float32Array(n);
    wv = new Float32Array(n); px = new Float32Array(n); py = new Float32Array(n);
    var seed = 20261225;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    for (var j = 0; j < rows; j++) {
      for (var i = 0; i < cols; i++) {
        var k = j * cols + i;
        gx[k] = (i - 1) * s;
        gy[k] = (j - 1) * s;
        amp[k] = s * (1.2 + 2.4 * rnd());
        f1[k] = 0.05 + 0.12 * rnd(); f2[k] = 0.05 + 0.12 * rnd(); f3[k] = 0.03 + 0.07 * rnd();
        p1[k] = rnd() * 6.2832; p2[k] = rnd() * 6.2832; p3[k] = rnd() * 6.2832;
      }
    }
    lamp.r = Math.max(130, Math.min(W, HH) * 0.24);
    if (lamp.last < 0) { lamp.x = lamp.tx = W * 0.68; lamp.y = lamp.ty = HH * 0.46; }
  }

  function draw(t) {
    ctx.clearRect(0, 0, W, H);
    var lx = lamp.x, ly = lamp.y, R = lamp.r, R2 = R * R, wa = 0.55 * s;

    var glow = ctx.createRadialGradient(lx, ly, 0, lx, ly, R * 1.35);
    glow.addColorStop(0, "rgba(200,169,106,0.11)");
    glow.addColorStop(1, "rgba(200,169,106,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(lx - R * 1.35, ly - R * 1.35, R * 2.7, R * 2.7);

    // every pebble: free drift, pulled home by the lantern; far ones drawn as one faint path
    ctx.fillStyle = "rgba(239,232,218,0.24)";
    ctx.beginPath();
    for (var k = 0; k < n; k++) {
      var hx = gx[k] + wa * Math.sin(gy[k] * 0.012 + t * 0.15);
      var hy = gy[k] + wa * Math.cos(gx[k] * 0.010 + t * 0.12);
      var fx = hx + amp[k] * Math.sin(t * f1[k] + p1[k]) * Math.cos(t * f3[k] + p3[k]);
      var fy = hy + amp[k] * Math.sin(t * f2[k] + p2[k]);
      var dx = hx - lx, dy = hy - ly, d2 = dx * dx + dy * dy, w = 0;
      if (d2 < R2) { var q = 1 - Math.sqrt(d2) / R; w = q * q * (3 - 2 * q); }
      wv[k] = w;
      px[k] = fx + (hx - fx) * w;
      py[k] = fy + (hy - fy) * w;
      if (w < MIN_W) ctx.rect(px[k] - 0.8, py[k] - 0.8, 1.6, 1.6);
    }
    ctx.fill();

    // the revealed grid: lines between neighbours, grouped by strength (few style changes)
    var lines = [], dots = [], b;
    for (b = 0; b < BUCKETS; b++) { lines.push([]); dots.push([]); }
    for (var j = 0; j < rows; j++) {
      for (var i = 0; i < cols; i++) {
        var a = j * cols + i, w0 = wv[a];
        if (w0 < MIN_W) continue;
        dots[Math.min(BUCKETS - 1, (w0 * BUCKETS) | 0)].push(a);
        if (w0 < LINE_W) continue;
        if (i + 1 < cols) link(a, a + 1, w0, lines);
        if (j + 1 < rows) link(a, a + cols, w0, lines);
      }
    }
    ctx.lineWidth = 0.8;
    for (b = 0; b < BUCKETS; b++) {
      var L = lines[b];
      if (!L.length) continue;
      ctx.strokeStyle = "rgba(200,169,106," + (0.08 + 0.55 * (b + 0.5) / BUCKETS).toFixed(3) + ")";
      ctx.beginPath();
      for (var m = 0; m < L.length; m += 2) { ctx.moveTo(px[L[m]], py[L[m]]); ctx.lineTo(px[L[m + 1]], py[L[m + 1]]); }
      ctx.stroke();
    }
    for (b = 0; b < BUCKETS; b++) {
      var D = dots[b];
      if (!D.length) continue;
      var lvl = (b + 0.5) / BUCKETS, r = 1 + 1.5 * lvl;
      ctx.fillStyle = "rgba(236,222,190," + (0.3 + 0.65 * lvl).toFixed(3) + ")";
      ctx.beginPath();
      for (var e = 0; e < D.length; e++) { ctx.moveTo(px[D[e]] + r, py[D[e]]); ctx.arc(px[D[e]], py[D[e]], r, 0, 6.2832); }
      ctx.fill();
    }
  }

  // a grid line between two neighbours, faded by the weaker one; skipped while still stretched
  function link(a, c, w0, lines) {
    var w = Math.min(w0, wv[c]);
    if (w < LINE_W) return;
    var dx = px[a] - px[c], dy = py[a] - py[c];
    if (dx * dx + dy * dy > 4 * s * s) return;
    var f = (w - LINE_W) / (1 - LINE_W);
    lines[Math.min(BUCKETS - 1, (f * f * BUCKETS) | 0)].push(a, c);
  }

  function frame(now) {
    var t = now / 1000;
    if (now - lamp.last > 3500) {  // nobody pointing: the lantern wanders slowly
      lamp.tx = W * (0.64 + 0.2 * Math.sin(t * 0.13));
      lamp.ty = HH * (0.48 + 0.24 * Math.sin(t * 0.21 + 1.3));
    }
    lamp.x += (lamp.tx - lamp.x) * 0.08;
    lamp.y += (lamp.ty - lamp.y) * 0.08;
    draw(t);
    if (running) raf = requestAnimationFrame(frame);
  }

  function still() {  // reduced motion: one frame, redrawn only when the pointer moves
    if (pending) return;
    pending = true;
    requestAnimationFrame(function () { pending = false; lamp.x = lamp.tx; lamp.y = lamp.ty; draw(0); });
  }

  function update() {
    var go = !reduce && onscreen && document.visibilityState !== "hidden";
    if (go && !running) { running = true; raf = requestAnimationFrame(frame); }
    else if (!go && running) { running = false; cancelAnimationFrame(raf); }
  }

  scene.addEventListener("pointermove", function (ev) {
    var rect = scene.getBoundingClientRect();
    lamp.tx = ev.clientX - rect.left;
    lamp.ty = ev.clientY - rect.top;
    lamp.last = performance.now();
    if (reduce) still();
  }, { passive: true });
  scene.addEventListener("pointerleave", function () { lamp.last = -1e9 + 1; }, { passive: true });

  var resizeTimer = 0;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { build(); if (reduce) still(); }, 150);
  });
  document.addEventListener("visibilitychange", update);
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) { onscreen = entries[0].isIntersecting; update(); }).observe(scene);
  }

  build();
  if (reduce) still(); else update();
})();
