(() => {
  // Interactive figures for the PFAD page. Data files in ./data are exported from the PFAD fits shown on the page.
  //   <pfad-method data-src="./data/synthetic">          how a fit grows experts, on a synthetic neuron
  //   <pfad-plane data-src="./data/inceptionv1_417">     two expert directions of a real neuron, with example images
  //   <pfad-umap3d data-src="./data/inceptionv1_55">     UMAP floor, activation as height, one fit per number of experts
  // Optional: data-names="a;b" (pfad-plane) overrides expert names; data-k (pfad-umap3d) sets the initial number of experts.
  const TAU = 2 * Math.PI;
  const INK = "#49423d", MUTED = "#66615f", LINE = "#d5d0cc", GREY = "#a39b95";
  const COPPER = "#b36332", TEAL = "#357981", GREEN = "#5f7f3a", PLUM = "#7b5a92";
  const FIT_COLORS = ["#c0453a", "#d9a21f", "#4f8f3a"];   // method figure: K = 1, 2, 3 (red, yellow, green)
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const fmt = v => `${v.toFixed(1)}σ`;
  const ease = t => t * t * (3 - 2 * t);
  const allocAlpha = c => .06 + .84 * c ** 3;     // routing confidence (0 = tie, 1 = certain) -> opacity

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function hexRgb(hex) { return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); }
  function mixHex(a, b, t) {
    const p = hexRgb(a), q = hexRgb(b);
    return `rgb(${p.map((v, i) => Math.round(v + (q[i] - v) * t)).join(",")})`;
  }
  function quantile(arr, p) {
    const s = Float32Array.from(arr).sort();
    return s[Math.floor(p * (s.length - 1))];
  }

  async function loadJSON(src) {
    const r = await fetch(`${src}.json`);
    if (!r.ok) throw new Error(`could not load ${src}.json`);
    return r.json();
  }
  // Square thumbnails come from one sprite per figure: tile t sits at column t % cols, row floor(t / cols).
  function sprite(src, data) {
    const img = new Image();
    img.src = `${src}.webp`;
    const ready = img.decode ? img.decode().catch(() => {}) : new Promise(r => { img.onload = r; });
    return {img, ready, cols: data.sprite_cols, size: data.tile};
  }
  function tileDiv(sp, t, rows) {
    const d = el("div", "nf-tile");
    d.style.backgroundImage = `url(${sp.img.src})`;
    d.style.backgroundSize = `${sp.cols * 100}% ${rows * 100}%`;
    d.style.backgroundPosition = `${(t % sp.cols) / (sp.cols - 1) * 100}% ${Math.floor(t / sp.cols) / Math.max(rows - 1, 1) * 100}%`;
    return d;
  }
  function drawTile(c, sp, t, x, y, s) {
    const n = sp.size;
    c.drawImage(sp.img, (t % sp.cols) * n, Math.floor(t / sp.cols) * n, n, n, x, y, s, s);
  }
  function spriteRows(data, tiles) { return Math.ceil((1 + Math.max(...tiles)) / data.sprite_cols); }

  // A canvas that tracks its CSS size and device pixel ratio, and redraws through draw(ctx, w, h).
  function stage(parent, cls, draw) {
    const canvas = el("canvas", cls);
    parent.append(canvas);
    const ctx = canvas.getContext("2d");
    const s = {canvas, ctx, w: 0, h: 0, draw: () => {
      if (!s.w) return;
      ctx.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
      ctx.clearRect(0, 0, s.w, s.h);
      ctx.font = `${s.w < 420 ? 12 : 13.5}px Pagella, Palatino, Georgia, serif`;
      draw(ctx, s.w, s.h);
    }};
    new ResizeObserver(() => {
      const r = canvas.getBoundingClientRect();
      s.dpr = Math.min(devicePixelRatio || 1, 2);
      canvas.width = Math.round(r.width * s.dpr);
      canvas.height = Math.round(r.height * s.dpr);
      s.w = r.width; s.h = r.height;
      s.draw();
    }).observe(canvas);
    return s;
  }
  function chipBar(items, onPick) {
    const bar = el("div", "nf-chips");
    bar.setAttribute("role", "group");
    const chips = items.map((it, k) => {
      const b = el("button", "nf-chip");
      b.type = "button";
      b.style.setProperty("--c", it.color);
      b.setAttribute("aria-pressed", "false");
      b.append(el("i"), el("span", "", it.label));
      if (it.note) b.append(el("small", "", it.note));
      b.onclick = () => onPick(k);
      bar.append(b);
      return b;
    });
    return {bar, set: k => { chips.forEach((b, j) => b.setAttribute("aria-pressed", String(j === k))); bar.classList.toggle("nf-picking", k >= 0); }};
  }
  function halo(c, text, x, y, color, weight = "", alpha = 1) {
    const font = c.font;
    if (weight) c.font = `${weight} ${font}`;
    c.globalAlpha = alpha; c.lineJoin = "round"; c.lineWidth = 4; c.strokeStyle = "rgba(255,255,255,.92)";
    c.strokeText(text, x, y); c.fillStyle = color; c.fillText(text, x, y);
    c.font = font;
  }
  function arrow(c, x0, y0, x1, y1, color, width = 2.2, alpha = 1) {
    const a = Math.atan2(y1 - y0, x1 - x0), h = 4 + 2.6 * width;
    const bx = x1 - h * Math.cos(a), by = y1 - h * Math.sin(a);
    c.globalAlpha = alpha; c.lineCap = "round";
    c.strokeStyle = "rgba(255,255,255,.85)"; c.lineWidth = width + 3;
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(bx, by); c.stroke();
    c.strokeStyle = color; c.lineWidth = width;
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(bx, by); c.stroke();
    c.fillStyle = color;
    c.beginPath(); c.moveTo(x1, y1);
    c.lineTo(x1 - h * Math.cos(a - .4), y1 - h * Math.sin(a - .4));
    c.lineTo(x1 - h * Math.cos(a + .4), y1 - h * Math.sin(a + .4)); c.closePath(); c.fill();
  }
  function dot(c, x, y, r, color, alpha) {
    c.globalAlpha = alpha; c.fillStyle = color;
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
  }
  // Fits a data box into a pixel box with equal scale on both axes.
  function fitBox(box, px) {
    const [x0, x1, y0, y1] = box, [l, t, w, h] = px;
    const s = Math.min(w / (x1 - x0), h / (y1 - y0));
    const cx = l + w / 2, cy = t + h / 2, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    return {s, P: (x, y) => [cx + (x - mx) * s, cy - (y - my) * s],
            frame: [cx - (x1 - x0) * s / 2, cx + (x1 - x0) * s / 2, cy - (y1 - y0) * s / 2, cy + (y1 - y0) * s / 2]};
  }
  function animate(duration, step, done) {
    if (reduced.matches) { step(1, 1); done?.(); return () => {}; }
    let start = null, id = 0;
    const tick = now => {
      if (start === null) start = now;
      const t = clamp((now - start) / duration, 0, 1);
      step(ease(t), t);
      if (t < 1) id = requestAnimationFrame(tick); else done?.();
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }

  class Figure extends HTMLElement {
    connectedCallback() {
      if (this.started) return;
      this.started = true;
      this.build().catch(err => { this.textContent = "This figure could not be loaded."; console.error(err); });
    }
  }

  // ------------------------------------------------------------------ how PFAD fits: a synthetic neuron
  // Each image has one measured activation and one estimate per expert.
  // The K-dimensional view uses the estimates themselves as coordinates.
  class Method extends Figure {
    async build() {
      const D = this.data = await loadJSON(this.dataset.src);
      const order = ["dog", "car", "bridge", "all"];
      this.n = D.a.length;
      this.amax = Math.max(...D.a);
      this.hover = -1;
      this.cur = -1; this.prev = -1; this.t = 1; this.appear = 0;
      this.yaw = -.75; this.pitch = .42;
      // experts of each fit in a fixed order (dog, car, bridge), so axes A, B, C keep their meaning
      this.fits = D.fits.map(f => {
        const slots = f.concept_of.map((name, k) => [order.indexOf(name), k]).sort((p, q) => p[0] - q[0]).map(p => p[1]);
        const colors = f.concept_of.map(name => ({dog: TEAL, car: COPPER, bridge: PLUM})[name] || "#8c837d");
        const est = f.pred.map(row => slots.map(k => row[k]));         // estimates in axis order
        const letters = slots.map(k => ({dog: "A", car: "B", bridge: "C"})[f.concept_of[k]] || "A");
        return {...f, slots, colors, est, letters};
      });
      const flat = this.fits.flatMap(f => f.est.flat()).sort((p, q) => p - q);
      this.lo = Math.min(0, flat[Math.floor(.002 * flat.length)]); this.hi = flat[Math.floor(.995 * flat.length)];

      const bar = el("div", "nf-bar nf-method-bar");
      this.chips = chipBar(this.fits.map((f, j) => ({label: `K = ${f.K}`, color: FIT_COLORS[j]})), j => this.goTo(j));
      this.play = el("button", "nf-plane-playback", "Replay");
      this.play.type = "button";
      this.play.onclick = () => this.run();
      bar.append(this.chips.bar, this.play);

      const grid = el("div", "nf-method-grid");
      const pane = (title, note) => {
        const p = el("div", "nf-pane nf-stage");
        const head = el("div", "nf-side-head");
        const span = el("span", "", title), small = el("small", "", note);
        head.append(span, small); p.append(head); grid.append(p);
        return {p, span, small};
      };
      const target = pane("Target", "activation of every image");
      this.hist = stage(target.p, "nf-method-hist", (c, w, h) => this.drawHist(c, w, h));
      this.hist.canvas.setAttribute("role", "img");
      this.hist.canvas.setAttribute("aria-label", "Histogram of the synthetic neuron's activations, split by the expert each image is assigned to.");
      this.viewPane = pane("PFAD", "");
      this.viewPane.p.classList.add("nf-kpane");
      this.view = stage(this.viewPane.p, "nf-method-view", (c, w, h) => this.drawView(c, w, h));
      this.view.canvas.setAttribute("role", "img");
      this.view.screen = new Float32Array(2 * this.n).fill(-1e4);
      this.view.canvas.addEventListener("pointermove", e => this.pick(e));
      this.view.canvas.addEventListener("pointerenter", () => { this.paused = true; });
      this.view.canvas.addEventListener("pointerleave", () => { this.paused = false; this.setHover(-1); this.spin(); });
      this.tip = el("div", "nf-tip nf-tip-text");
      this.tip.hidden = true;
      grid.append(this.tip);

      const fitBox = el("div", "nf-method-fit");
      this.bars = stage(fitBox, "nf-method-bars", (c, w, h) => this.drawBars(c, w, h));
      this.bars.canvas.setAttribute("role", "img");
      this.bars.canvas.setAttribute("aria-label", `Held-out R² for one, two and three experts: ${this.fits.map(f => f.val_r2.toFixed(2)).join(", ")}. The target is ${D.tau}.`);
      this.bars.canvas.addEventListener("click", e => {
        const r = this.bars.canvas.getBoundingClientRect(), j = Math.floor((e.clientY - r.top - this.barTop) / this.barRow);
        if (j >= 0 && j < this.fits.length) this.goTo(j);
      });
      this.legend = el("div", "nf-method-legend");
      this.append(bar, grid, fitBox, this.legend);
      this.setTitle();

      new IntersectionObserver(([e]) => {
        this.onscreen = e.isIntersecting;
        if (this.onscreen && !this.seen) { this.seen = true; this.run(); }
        this.spin();
      }, {threshold: .3}).observe(this);
      this.draw();
    }
    setTitle() {
      const j = this.cur, f = this.fits[Math.max(j, 0)];
      this.chips.set(j);
      this.viewPane.span.textContent = j < 0 ? "PFAD" : `K = ${f.K}`;
      this.viewPane.small.textContent = j < 0 ? "" : ["one expert: every image on one line", "two experts: every image in a plane",
        "three experts: every image in 3-D"][j];
      this.view.canvas.setAttribute("aria-label", j < 0 ? "PFAD view, empty until the animation starts." : f.K === 1
        ? "Every image placed by the single expert's estimate." : `Every image placed by its ${f.K} expert estimates, colored by assigned expert.`);
      this.legend.replaceChildren();
      if (j < 1) { const s = el("span", "", "one expert, all images"), mark = el("i"); mark.style.background = "#8c837d"; s.prepend(mark); this.legend.append(s); return; }
      f.slots.forEach((k, a) => {
        const s = el("span", "", `expert ${f.letters[a]}`), mark = el("i");
        mark.style.background = f.colors[k]; s.prepend(mark); this.legend.append(s);
      });
    }
    // K = 1, then morph to K = 2, then to K = 3, which keeps turning
    run() {
      this.cancel?.(); clearTimeout(this.timer);
      this.cur = -1; this.prev = -1; this.t = 1; this.appear = 0;
      if (reduced.matches) { this.cur = 2; this.appear = 1; this.setTitle(); this.draw(); return; }
      this.setTitle(); this.draw();
      this.timer = setTimeout(() => {
        this.cur = 0; this.setTitle();
        this.cancel = animate(700, t => { this.appear = t; this.draw(); });
        this.timer = setTimeout(() => { this.goTo(1, true);
          this.timer = setTimeout(() => this.goTo(2, true), 2600); }, 2200);
      }, 400);
    }
    goTo(j, auto) {
      if (!auto) clearTimeout(this.timer);
      if (j === this.cur && this.appear === 1) return;
      this.cancel?.();
      this.prev = this.appear > 0 ? this.cur : -1; this.cur = j; this.appear = 1;
      this.setTitle();
      this.cancel = animate(1100, t => { this.t = t; this.draw(); }, () => this.spin());
    }
    spin() {
      if (this.spinReq || !this.onscreen || this.paused || reduced.matches) return;
      let last = performance.now();
      const tick = now => {
        this.spinReq = 0;
        if (!this.onscreen || this.paused || this.cur !== 2) return;
        this.yaw += Math.min(now - last, 50) * 2.2e-4; last = now;
        this.view.draw();
        this.spinReq = requestAnimationFrame(tick);
      };
      this.spinReq = requestAnimationFrame(tick);
    }
    draw() { this.hist.draw(); this.view.draw(); this.bars.draw(); }
    pick(e) {
      const s = this.view, r = s.canvas.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      let best = -1, bd = (e.pointerType === "touch" ? 20 : 10) ** 2;
      for (let i = 0; i < this.n; i++) {
        const d = (s.screen[2 * i] - x) ** 2 + (s.screen[2 * i + 1] - y) ** 2;
        if (d < bd) { bd = d; best = i; }
      }
      this.setHover(best, x + s.canvas.offsetLeft + this.viewPane.p.offsetLeft, y + s.canvas.offsetTop + this.viewPane.p.offsetTop);
    }
    setHover(i, x, y) {
      if (i === this.hover && i < 0) return;
      this.hover = i;
      this.view.draw();
      if (i < 0 || this.cur < 0) { this.tip.hidden = true; return; }
      const f = this.fits[this.cur];
      this.tip.replaceChildren(el("b", "", `activation ${this.data.a[i].toFixed(2)}`));
      f.est[i].forEach((v, a) => {
        const k = f.slots[a];
        const line = el("span", "", `${f.K === 1 ? "estimate" : `expert ${f.letters[a]}`}  ${v.toFixed(2)}${f.K > 1 && f.assign[i] === k ? "  · assigned" : ""}`);
        line.style.color = f.K > 1 ? f.colors[k] : INK;
        this.tip.append(line);
      });
      placeTip(this.tip, x, y, this.clientWidth, this.clientHeight);
    }
    // screen positions of every image under fit j, plus a function drawing that fit's axes
    layout(j, w, h) {
      const f = this.fits[j], E = f.est, lo = this.lo, hi = this.hi, pos = new Float32Array(2 * this.n);
      const c0 = () => this.ctx;
      let P, axes, floor = null;
      if (f.K === 1) {
        if (!f.swarm) {
          const nb = 90, stacks = new Map();
          f.swarm = E.map(([v]) => { const b = Math.floor((clamp(v, lo, hi) - lo) / (hi - lo) * nb); const q = stacks.get(b) || 0; stacks.set(b, q + 1); return (q % 2 ? 1 : -1) * Math.ceil(q / 2); });
          f.swarmMax = Math.max(...stacks.values()) / 2 + 1;
        }
        const L = 24, R = 24, y0 = h * .55;
        P = i => [L + (E[i][0] - lo) / (hi - lo) * (w - L - R), y0 - f.swarm[i] * Math.min(3, h * .4 / f.swarmMax)];
        axes = a => {
          const c = c0(); arrow(c, L - 4, y0, w - R + 6, y0, INK, 1.3, a * .8);
          c.textAlign = "right"; c.textBaseline = "top"; halo(c, "estimate of expert A", w - R + 6, y0 + 10, INK, "600", a);
        };
      } else if (f.K === 2) {
        const pad = 26, side = Math.min(w, h) - 2 * pad, ox = (w - side) / 2, oy = (h + side) / 2;
        const X = v => ox + (v - lo) / (hi - lo) * side, Y = v => oy - (v - lo) / (hi - lo) * side;
        P = i => [X(E[i][0]), Y(E[i][1])];
        axes = a => f.slots.forEach((k, ax) => {
          const c = c0(), col = f.colors[k];
          const [x0, y0, x1, y1] = ax === 0 ? [X(lo), Y(0), X(hi) + 8, Y(0)] : [X(0), Y(lo), X(0), Y(hi) - 8];
          arrow(c, x0, y0, x1, y1, col, 1.5, a);
          c.textAlign = ax === 0 ? "right" : "left"; c.textBaseline = ax === 0 ? "top" : "middle";
          halo(c, f.letters[ax], ax === 0 ? x1 : x1 + 6, ax === 0 ? y1 + 5 : y1 + 2, col, "600", a);
        });
      } else {
        const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
        const span = Math.max(hi, -lo) * 1.05, sc = Math.min(w, h) * .44 / span;
        const pr = (x, y, z) => [w / 2 + (x * cy - y * sy) * sc, h * .56 - (z * cp - (x * sy + y * cy) * sp) * sc];
        P = i => pr(...E[i]);
        floor = a => {                       // faint grid on the A-B floor, so the turning reads as depth
          const c = c0(), g = hi * 1.05, n = 4;
          c.globalAlpha = .5 * a; c.strokeStyle = LINE; c.lineWidth = 1;
          for (let q = 0; q <= n; q++) {
            const v = lo + (g - lo) * q / n;
            for (const [p0, p1] of [[[v, lo, 0], [v, g, 0]], [[lo, v, 0], [g, v, 0]]]) {
              const [x0, y0] = pr(...p0), [x1, y1] = pr(...p1);
              c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
            }
          }
          c.globalAlpha = 1;
        };
        axes = a => f.slots.forEach((k, ax) => {
          const c = c0(), col = f.colors[k], e = [0, 0, 0], m = [0, 0, 0];
          e[ax] = hi * 1.05; m[ax] = lo;
          const [x0, y0] = pr(...m), [x1, y1] = pr(...e);
          arrow(c, x0, y0, x1, y1, col, 1.5, a);
          c.textAlign = "center"; c.textBaseline = "bottom";
          halo(c, f.letters[ax], x1, y1 - 4, col, "600", a);
        });
      }
      for (let i = 0; i < this.n; i++) { const [x, y] = P(i); pos[2 * i] = x; pos[2 * i + 1] = y; }
      return {pos, axes, floor};
    }
    color(j, i) { const f = this.fits[j]; return f.K === 1 ? "#8c837d" : f.colors[f.assign[i]]; }
    drawView(c, w, h) {
      const s = this.view;
      this.ctx = c;
      if (this.cur < 0) { s.screen.fill(-1e4); return; }
      const A = this.layout(this.cur, w, h), t = this.prev >= 0 ? this.t : 1;
      const B = t < 1 ? this.layout(this.prev, w, h) : null;
      B?.floor?.(1 - t); A.floor?.(t * this.appear);
      for (let i = 0; i < this.n; i++) {
        let x = A.pos[2 * i], y = A.pos[2 * i + 1], col = this.color(this.cur, i);
        if (B) { x = B.pos[2 * i] + (x - B.pos[2 * i]) * t; y = B.pos[2 * i + 1] + (y - B.pos[2 * i + 1]) * t; col = mixHex(this.color(this.prev, i), col, t); }
        s.screen[2 * i] = x; s.screen[2 * i + 1] = y;
        if (x < -4 || x > w + 4 || y < -4 || y > h + 4) continue;
        dot(c, x, y, this.fits[this.cur].K === 1 && !B ? 1.6 : 1.8, col, .55 * this.appear);
      }
      if (B) B.axes(1 - t);
      A.axes(t * this.appear);
      if (this.hover >= 0) ring(c, [s.screen[2 * this.hover], s.screen[2 * this.hover + 1]]);
      c.globalAlpha = 1;
    }
    // target distribution, stacked by the experts of the current fit
    drawHist(c, w, h) {
      const D = this.data, nb = 30, top = Math.ceil(this.amax);
      const L = 30, R = 8, T = 22, B = h - 26, pw = w - L - R;
      const bin = v => Math.min(nb - 1, Math.floor(v / top * nb));
      const f = this.cur >= 0 ? this.fits[this.cur] : null, show = f ? this.appear * (this.prev >= 0 ? this.t : 1) : 0;
      const K = f ? f.K : 0;
      const counts = Array.from({length: Math.max(K, 1)}, () => new Array(nb).fill(0)), all = new Array(nb).fill(0);
      for (let i = 0; i < this.n; i++) {
        const b = bin(D.a[i]); all[b]++;
        if (f) counts[f.assign[i]][b]++;
      }
      const ymax = Math.max(...all);
      const X = b => L + b / nb * pw, Y = v => B - (B - T) * v / ymax;
      c.strokeStyle = LINE; c.lineWidth = 1; c.globalAlpha = 1;
      c.beginPath(); c.moveTo(L, T); c.lineTo(L, B); c.lineTo(w - R, B); c.stroke();
      c.fillStyle = MUTED; c.textAlign = "left"; c.textBaseline = "bottom"; c.fillText("images", L, T - 6);
      c.textAlign = "right"; c.textBaseline = "middle"; c.fillText(String(ymax), L - 4, Y(ymax)); c.fillText("0", L - 4, B);
      for (let b = 0; b < nb; b++) {
        c.fillStyle = "#e2ddd8"; c.globalAlpha = 1;
        c.fillRect(X(b) + .5, Y(all[b]), pw / nb - 1, B - Y(all[b]));
        if (!f || show <= 0 || K === 1) continue;
        let y = B;
        f.slots.forEach(k => {
          const v = counts[k][b]; if (!v) return;
          const hh = (B - T) * v / ymax;
          c.fillStyle = f.colors[k]; c.globalAlpha = .85 * show;
          c.fillRect(X(b) + .5, y - hh, pw / nb - 1, hh); y -= hh;
        });
      }
      c.globalAlpha = 1; c.fillStyle = MUTED; c.textAlign = "center"; c.textBaseline = "top";
      for (let v = 0; v <= top; v += 2) c.fillText(String(v), L + v / top * pw, B + 4);
      c.fillText("activation", L + pw / 2, B + 4 + 13);
    }
    // held-out R² of each fit; a bar appears once PFAD reaches that K, and clicking a bar jumps there
    drawBars(c, w, h) {
      const tau = this.data.tau, n = this.fits.length;
      const L = 58, R = 46, T = 20, row = this.barRow = (h - T - 6) / n, pw = w - L - R;
      this.barTop = T;
      const X = v => L + v * pw;
      c.fillStyle = MUTED; c.textAlign = "left"; c.textBaseline = "bottom"; c.globalAlpha = 1;
      c.fillText("held-out R²", L, T - 4);
      this.fits.forEach((f, j) => {
        const y = T + j * row, bh = Math.min(16, row * .62), yb = y + (row - bh) / 2;
        const grow = this.cur < 0 || j > this.cur ? 0 : j < this.cur ? 1 : this.appear * (this.prev >= 0 && this.prev < j ? this.t : 1);
        const on = j === this.cur;
        c.globalAlpha = 1; c.fillStyle = "#efebe7";
        c.beginPath(); c.roundRect(L, yb, pw, bh, bh / 2); c.fill();
        if (grow > 0) {
          c.globalAlpha = on ? 1 : .55; c.fillStyle = FIT_COLORS[j];
          c.beginPath(); c.roundRect(L, yb, Math.max(bh, X(f.val_r2 * grow) - L), bh, bh / 2); c.fill();
          c.globalAlpha = on ? 1 : .7; c.fillStyle = INK; c.textAlign = "left"; c.textBaseline = "middle";
          c.fillText(f.val_r2.toFixed(2), X(f.val_r2 * grow) + 6, yb + bh / 2);
        }
        const font = c.font;
        if (on) c.font = `600 ${font}`;
        c.globalAlpha = 1; c.fillStyle = on ? INK : MUTED; c.textAlign = "right"; c.textBaseline = "middle";
        c.fillText(`K = ${f.K}`, L - 10, yb + bh / 2);
        c.font = font;
      });
      const tx = X(tau);
      c.globalAlpha = 1; c.strokeStyle = INK; c.lineWidth = 1; c.setLineDash([3, 3]);
      c.beginPath(); c.moveTo(tx, T - 2); c.lineTo(tx, h - 4); c.stroke(); c.setLineDash([]);
      c.fillStyle = INK; c.textAlign = "center"; c.textBaseline = "bottom";
      c.fillText(`τ = ${tau}`, tx, T - 4);
    }
  }

  // ------------------------------------------------------------------ the plane of two expert directions
  class Plane extends Figure {
    async build() {
      const D = this.data = await loadJSON(this.dataset.src);
      const names = (this.dataset.names || "").split(";").filter(Boolean);
      D.experts.forEach((e, k) => { e.label = names[k] || e.name; e.color = [TEAL, COPPER][k] || INK; });
      this.sp = sprite(this.dataset.src, D);
      const P = D.points;
      this.hoverTiles = new Map(P.hover || []);      // point index -> sprite tile, for the sampled points that show their image
      this.spRows = spriteRows(D, [...D.top, ...D.experts.flatMap(e => e.examples), ...(D.anchors || []).flat()].map(t => t.tile)
        .concat([...this.hoverTiles.values()]));
      this.n = P.a.length;
      this.amax = Math.max(...P.a);
      this.order = Array.from({length: this.n}, (_, i) => i).sort((i, j) => P.c[i] - P.c[j]);
      const [dog, vehicle] = D.experts.map((_, k) => this.order.filter(i => P.e[i] === k));
      this.colorOrder = [...this.order.filter(i => P.e[i] < 0), ...vehicle, ...dog];
      this.byAct = Array.from({length: this.n}, (_, i) => i).sort((i, j) => P.a[i] - P.a[j]);
      this.box = [quantile(P.x, .001), quantile(P.x, .9995), quantile(P.y, .001), quantile(P.y, .9995)];
      this.threshold = 0;
      this.isolated = -1;
      this.reveal = [0, 0];
      this.histSplit = 0;
      this.hover = -1;
      this.sx = new Float32Array(this.n).fill(-1e4); this.sy = new Float32Array(this.n).fill(-1e4);

      const layout = el("div", "nf-plane-layout");
      const rows = el("div", "nf-plane-rows");
      const stageWrap = el("div", "nf-stage nf-plane-field");
      const playback = this.playback = el("button", "nf-plane-playback", "Show experts");
      playback.type = "button";

      const bar = el("div", "nf-bar");
      const wrap = el("label", "nf-slider nf-kslider");
      const out = el("output", "", "0σ");
      const input = el("input");
      Object.assign(input, {type: "range", min: 0, max: Math.floor(this.amax - 1), step: .5, value: 0});
      input.oninput = () => { this.threshold = +input.value;
        out.textContent = `${input.value}σ`;
        this.redraw();
        this.targetHist?.draw();
        this.expertHists?.forEach(plot => plot.draw()); };
      wrap.append("Activation above ", input, out);
      bar.append(wrap, playback);
      this.expertHeading = el("small", "nf-r2 nf-plane-reveal");
      this.expertHeading.append("held-out R² ", el("strong", "", D.val_r2.toFixed(2)), " · EDR ", el("strong", "", D.edr.toFixed(2)));
      bar.append(this.expertHeading);
      layout.append(rows, stageWrap);
      this.append(bar, layout);

      this.canvasStage = stage(stageWrap, "nf-plane", (c, w, h) => this.render(c, w, h));
      this.canvasStage.canvas.setAttribute("role", "img");
      if (this.hoverTiles.size) {
        this.tip = el("div", "nf-tip");
        this.tip.hidden = true;
        stageWrap.append(this.tip);
        this.canvasStage.canvas.addEventListener("pointermove", e => this.pick(e));
        this.canvasStage.canvas.addEventListener("pointerleave", () => this.setHover(-1));
      }
      const [a, b] = D.experts;
      this.planeDescription = `The same images colored by expert. The ${a.label} and ${b.label} directions are about ${Math.round(D.plane.angle)} degrees apart.`;
      await this.sp.ready;
      const target = this.card("Target neuron", "Top 5 activations", null, D.top, null);
      rows.append(target);
      this.targetHist = this.distributionPlot(target, D.top);
      this.expertHists = [];
      this.rows = D.experts.map((e, k) => {
        const row = this.distribution(e.label, e.examples, k);
        row.classList.add("nf-plane-reveal");
        return row;
      });
      rows.append(...this.rows);
      const initial = reduced.matches ? 1 : 0;
      this.setReveal(initial, initial, initial);

      const observer = new IntersectionObserver(([entry]) => {
        if (entry.intersectionRatio < .4) return;
        observer.disconnect();
        this.playExplanation();
      }, {threshold: .4});
      if (!reduced.matches) observer.observe(target);
      playback.onclick = () => {
        observer.disconnect();
        if (this.histSplit === 1) this.playExplanation();
        else {
          this.cancelIntro?.();
          this.setReveal(1, 1, 1);
        }
      };
    }
    card(...args) { return Umap3d.prototype.card.apply(this, args); }
    distribution(title, items, index = -1) {
      const expert = this.data.experts[index];
      const row = this.card(title, expert ? `${Math.round(expert.share * 100)}%` : "",
        expert?.texts.map(t => t[0]), items, expert?.color, expert ? () => this.isolate(index) : null);
      this.expertHists.push(this.distributionPlot(row, items, index));
      return row;
    }
    distributionPlot(parent, items, index = -1) {
      const plot = stage(parent, "nf-hist", (c, w, h) => this.renderHist(c, w, h, items, index));
      plot.canvas.setAttribute("role", "img");
      plot.canvas.setAttribute("aria-label", index >= 0
        ? `Activation distribution for the ${this.data.experts[index].label} expert, compared with the full neuron. Image counts are on a log scale.`
        : "Target neuron's activation distribution on a log scale, with its five highest activating images marked.");
      return plot;
    }
    playExplanation() {
      this.cancelIntro?.();
      this.isolate(-1);
      this.setReveal(0, 0, 0);
      if (reduced.matches) return;
      const duration = 3600;
      this.cancelIntro = animate(duration, (_, t) => {
        const elapsed = t * duration;
        this.setReveal(ease(clamp((elapsed - 1100) / 800, 0, 1)),
          ease(clamp((elapsed - 2050) / 850, 0, 1)),
          ease(clamp((elapsed - 2900) / 700, 0, 1)));
      });
    }
    setReveal(dog, vehicle, split) {
      const plot = this.canvasStage.canvas;
      const described = plot.hasAttribute("aria-label");
      if (!described || dog !== this.reveal[0] || vehicle !== this.reveal[1]) {
        const wasComplete = this.reveal[1] === 1;
        this.reveal = [dog, vehicle];
        const [dogRow, vehicleRow] = this.rows;
        for (const [element, progress] of [[this.expertHeading, dog], [dogRow, dog], [vehicleRow, vehicle]]) {
          element.style.setProperty("--reveal", progress);
          element.classList.toggle("nf-revealed", progress > 0);
          element.inert = progress < 1;
        }
        if (!described || wasComplete !== (vehicle === 1)) {
          plot.setAttribute("aria-label", vehicle === 1 ? this.planeDescription :
            "Images shown as gray points in a two-dimensional SigLIP2 projection before the experts are revealed.");
        }
        this.redraw();
      }
      if (split !== this.histSplit) {
        const complete = split === 1;
        if (complete !== (this.histSplit === 1)) {
          this.playback.textContent = complete
            ? (reduced.matches ? "Show target only" : "Replay explanation") : "Show experts";
          const names = this.data.experts.map(expert => expert.label).join(" and ");
          this.targetHist.canvas.setAttribute("aria-label", complete
            ? `Target activation distribution with the top five images marked. Each bin of the total is split by the share assigned to ${names}.`
            : "Target neuron's activation distribution on a log scale, with its five highest activating images marked.");
        }
        this.histSplit = split;
        this.targetHist.draw();
      }
    }
    isolate(k) {
      this.isolated = this.isolated === k ? -1 : k;
      this.rows.forEach((r, j) => {
        r.classList.toggle("nf-dim", this.isolated >= 0 && j !== this.isolated);
        r.querySelector("button")?.setAttribute("aria-pressed", String(j === this.isolated));
      });
      this.redraw();
    }
    redraw() { this.canvasStage.draw(); }
    renderHist(c, w, h, items, index) {
      const {hist, experts} = this.data;
      const total = hist.n, values = index < 0 ? total : hist.experts[index];
      const color = experts[index]?.color || "#746f6b";
      const split = index < 0 ? this.histSplit : 0;
      const L = 35, R = 8, T = 16, B = 20, pw = w - L - R, ph = h - T - B;
      if (pw <= 0 || ph <= 0) return;
      const x0 = hist.lo, x1 = x0 + total.length * hist.w;
      const X = v => L + (v - x0) / (x1 - x0) * pw;
      const top = Math.log10(Math.max(...total) + 1);
      const Y = cnt => T + ph - Math.log10(cnt + 1) / top * ph;
      const trace = counts => {
        c.beginPath();
        c.moveTo(X(x0), Y(counts[0]));
        counts.forEach((v, i) => c.lineTo(X(x0 + (i + .5) * hist.w), Y(v)));
        c.lineTo(X(x1), Y(counts[counts.length - 1]));
      };
      c.lineWidth = 1;
      c.strokeStyle = LINE;
      c.fillStyle = MUTED;
      c.textAlign = "right";
      c.textBaseline = "middle";
      for (const [count, text] of [[1, "1"], [100, "100"], [10000, "10k"]]) {
        const y = Y(count);
        c.beginPath(); c.moveTo(L, y); c.lineTo(w - R, y); c.stroke();
        c.fillText(text, L - 5, y);
      }
      const area = (counts, shade, opacity) => {
        c.globalAlpha = opacity;
        trace(counts);
        c.lineTo(X(x1), T + ph); c.lineTo(X(x0), T + ph); c.closePath();
        c.fillStyle = shade + "20";
        c.fill();
        trace(counts);
        c.strokeStyle = shade; c.lineWidth = 1.6;
        c.stroke();
        c.globalAlpha = 1;
      };
      if (split < 1) area(values, color, 1 - split);
      if (split > 0) {
        const bw = pw / total.length;
        c.globalAlpha = split;
        total.forEach((count, i) => {
          if (!count) return;
          let bottom = T + ph;
          for (const [k, expert] of experts.entries()) {
            const height = (T + ph - Y(count)) * hist.experts[k][i] / count;
            c.fillStyle = expert.color;
            c.fillRect(L + i * bw + .5, bottom - height, Math.max(.5, bw - 1), height);
            bottom -= height;
          }
        });
        c.globalAlpha = 1;
      }
      if (index >= 0 || split > 0) {
        c.globalAlpha = index >= 0 ? 1 : .65 * split;
        c.strokeStyle = index >= 0 ? LINE : color; c.lineWidth = 1;
        c.setLineDash([3, 3]);
        trace(total);
        c.stroke();
        c.setLineDash([]);
        c.globalAlpha = 1;
      }
      items.forEach((item, i) => {
        const bin = clamp((item.x - x0) / hist.w - .5, 0, total.length - 1);
        const low = Math.floor(bin), part = bin - low;
        const x = X(item.x), y = (1 - part) * Y(values[low]) + part * Y(values[Math.ceil(bin)]);
        c.lineWidth = .75; c.strokeStyle = color + "73";
        c.beginPath(); c.moveTo((i + .5) * w / items.length, 1); c.lineTo(x, y); c.stroke();
        dot(c, x, y, 2.6, color, 1);
      });
      if (this.threshold > x0) {
        const cut = X(this.threshold);
        c.fillStyle = getComputedStyle(this).getPropertyValue("--surface").trim() || "#fff";
        c.globalAlpha = .8; c.fillRect(L,T,cut-L,ph);
        c.globalAlpha = 1; c.lineWidth = 1; c.strokeStyle = MUTED; c.setLineDash([2,3]);
        c.beginPath(); c.moveTo(cut,T); c.lineTo(cut,T+ph); c.stroke(); c.setLineDash([]);
      }
      c.fillStyle = MUTED; c.textAlign = "center"; c.textBaseline = "top";
      for (let v = Math.ceil(x0 / 2) * 2; v <= x1; v += 2) c.fillText(`${v}σ`, X(v), T + ph + 5);
    }
    visible(i) {
      const P = this.data.points;
      return (this.isolated < 0 || P.e[i] === this.isolated) && P.a[i] >= this.threshold;
    }
    render(c, w, h) {
      const D = this.data, P = D.points;
      const m = {l: 22, r: 22, t: w < 480 ? 58 : 44, b: 22}, scale = clamp(w / 520, .55, 1);
      const {P: S, frame} = fitBox([this.box[0] - .04, this.box[1] + .04, this.box[2] - .04, this.box[3] + .04],
        [m.l, m.t, w - m.l - m.r, h - m.t - m.b]);
      const [fx0, fx1, fy0, fy1] = frame;
      const font = c.font, small = font.replace(/[\d.]+px/, v => `${parseFloat(v) - 2}px`);
      c.fillStyle = INK; c.textAlign = "left"; c.textBaseline = "top";
      c.fillText("Every image in the plane of the two experts", 16, 13);
      c.font = small; c.fillStyle = MUTED;
      c.fillText("SigLIP2 embedding · dot size = activation", 16, 31);
      c.font = font;
      // faint grid in place of axes: the coordinates themselves carry no meaning
      c.strokeStyle = LINE; c.lineWidth = 1; c.globalAlpha = .45; c.setLineDash([1, 4]);
      for (let t = -.4; t <= 1.2; t += .2) {
        const [x, y] = S(t, t);
        if (x > fx0 + 2 && x < fx1 - 2) { c.beginPath(); c.moveTo(x, fy0); c.lineTo(x, fy1); c.stroke(); }
        if (y > fy0 + 2 && y < fy1 - 2) { c.beginPath(); c.moveTo(fx0, y); c.lineTo(fx1, y); c.stroke(); }
      }
      c.setLineDash([]); c.globalAlpha = 1;

      c.save(); c.beginPath(); c.rect(fx0, fy0, fx1 - fx0, fy1 - fy0); c.clip();
      const palette = D.experts.map((e, k) => mixHex(GREY, e.color, this.reveal[k]));
      for (const i of this.byAct) {
        if (!this.visible(i)) continue;
        const [x, y] = S(P.x[i], P.y[i]);
        this.sx[i] = x; this.sy[i] = y;
        dot(c, x, y, scale * (.8 + 2.6 * (P.a[i] / this.amax) ** 1.6), palette[P.e[i]] || GREY, allocAlpha(P.c[i]) * .9);
      }
      if (this.hover >= 0 && this.visible(this.hover)) ring(c, [this.sx[this.hover], this.sy[this.hover]]);
      const span = Math.hypot(fx1 - fx0, fy1 - fy0), labels = [];
      D.plane.experts.forEach((g, k) => {
        const progress = this.reveal[k];
        if (!progress || (this.isolated >= 0 && this.isolated !== k)) return;
        const col = D.experts[k].color, v = g.v, d = [-v[1], -v[0]];
        for (const L of [2, 4, 6]) {
          const s0 = (L - g.base) / g.gain;
          if (s0 > g.ext * 1.05 || s0 < 0) continue;
          const [ax, ay] = S(s0 * v[0], s0 * v[1]);
          c.globalAlpha = .45 * progress; c.strokeStyle = col; c.lineWidth = 1; c.setLineDash([3, 4]);
          c.beginPath(); c.moveTo(ax - d[0] * span, ay - d[1] * span); c.lineTo(ax + d[0] * span, ay + d[1] * span); c.stroke();
          c.setLineDash([]);
          const off = k === 0 ? 14 : -14;
          labels.push([`${L}σ`, ax + d[0] * off, ay + d[1] * off, col, "600", progress]);
        }
      });
      c.restore();
      c.textAlign = "center"; c.textBaseline = "middle"; c.font = small;
      labels.forEach(t => halo(c, ...t));
      c.font = font;
      const [ox, oy] = S(0, 0);
      const both = this.isolated < 0 ? this.reveal[1] : 0;
      if (both) {
        const a1 = Math.atan2(D.plane.experts[1].v[1], D.plane.experts[1].v[0]);
        const rad = .16 * (fx1 - fx0);
        c.globalAlpha = both; c.strokeStyle = INK; c.lineWidth = 1;
        c.beginPath(); c.arc(ox, oy, rad, -a1, 0); c.stroke();
        c.textAlign = "left"; c.textBaseline = "middle";
        halo(c, `${Math.round(a1 * 180 / Math.PI)}°`, ox + rad * 1.1 * Math.cos(-a1 / 2), oy + rad * 1.1 * Math.sin(-a1 / 2), INK, "600", both);
        c.globalAlpha = 1;
      }
      D.plane.experts.forEach((g, k) => {
        const progress = this.reveal[k];
        if (progress < .12 || (this.isolated >= 0 && this.isolated !== k)) return;
        const [tx, ty] = S(g.v[0] * g.ext * progress, g.v[1] * g.ext * progress);
        arrow(c, ox, oy, tx, ty, D.experts[k].color, 2.6, progress);
        const labelAlpha = clamp((progress - .7) / .3, 0, 1);
        if (labelAlpha) this.pill(c, D.experts[k].label, tx, ty, g.v, D.experts[k].color, labelAlpha, [fx0, fx1, fy0, fy1]);
      });
      const origin = this.isolated < 0 ? Math.max(...this.reveal) : this.reveal[this.isolated];
      if (origin) dot(c, ox, oy, 3.2, INK, origin);
    }
    // hover: the nearest sampled point that carries an image
    pick(ev) {
      const r = this.canvasStage.canvas.getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top;
      let best = -1, bd = (ev.pointerType === "touch" ? 22 : 14) ** 2;
      for (const i of this.hoverTiles.keys()) {
        if (!this.visible(i)) continue;
        const d = (this.sx[i] - mx) ** 2 + (this.sy[i] - my) ** 2;
        if (d < bd) { bd = d; best = i; }
      }
      this.setHover(best);
    }
    setHover(i) {
      if (i === this.hover) return;
      this.hover = i;
      this.redraw();
      if (i < 0) { this.tip.hidden = true; return; }
      const P = this.data.points, k = P.e[i], expert = this.data.experts[k];
      this.tip.replaceChildren(tileDiv(this.sp, this.hoverTiles.get(i), this.spRows));
      const text = el("div");
      text.append(el("b", "", `activation ${P.a[i].toFixed(1)}σ`));
      if (expert && this.reveal[k] === 1) {
        const who = el("span", "", "expert: ");
        who.append(Object.assign(el("em", "", expert.label), {style: `color:${expert.color}`}));
        text.append(el("br"), who);
      }
      this.tip.append(text);
      placeTip(this.tip, this.sx[i], this.sy[i], this.canvasStage.w, this.canvasStage.h);
    }
    // expert name in a filled pill just past the arrow tip, kept inside the frame
    pill(c, text, tx, ty, v, color, alpha, [x0, x1, y0, y1]) {
      const font = c.font;
      c.font = font.replace(/^(italic )?/, "$1600 ");
      const tw = c.measureText(text).width, ph = 20, pw = tw + 18;
      const len = Math.hypot(v[0], v[1]) || 1, ux = v[0] / len, uy = -v[1] / len;
      let cx = tx + ux * (pw / 2 + 8), cy = ty + uy * (ph / 2 + 8);
      if (Math.abs(uy) < .5) { cx = tx - pw / 2; cy = ty + ph / 2 + 10; }     // flat arrow: label sits under its tip
      cx = clamp(cx, x0 + pw / 2, x1 - pw / 2); cy = clamp(cy, y0 + ph / 2, y1 - ph / 2);
      c.globalAlpha = alpha;
      c.fillStyle = color;
      c.beginPath(); c.roundRect(cx - pw / 2, cy - ph / 2, pw, ph, ph / 2); c.fill();
      c.fillStyle = "#fff"; c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText(text, cx, cy + .5);
      c.globalAlpha = 1; c.font = font;
    }
  }

  // ------------------------------------------------------------------ UMAP floor, activation as height, 1..K_max experts
  // Expert colours by slot: an expert keeps its slot (and name) as the number of experts grows.
  const PALETTE = [COPPER, TEAL, GREEN, PLUM, "#c0912c", "#46689e", "#a8434f", "#2f8f6f", "#8a6a4a", "#c06b8f",
                   "#6b7f99", "#8f8f2a", "#3e4f7a", "#d08a5c", "#5a9bb0", "#7a3e5c", "#88a35a", "#9b6fb3", "#4a8a8a", "#a0522d"];
  // ------------------------------------------------------------------ effective decomposition rank of two experts
  class EDR extends Figure {
    async build() {
      this.angle = 90; this.share = .5;
      const PRESETS = [
        ["Same direction", 0, .5], ["Orthogonal", 90, .5], ["One rare expert", 90, .06],
        ["Dogs and vans", Math.acos(.678) * 180 / Math.PI, .322],
      ];
      const bar = el("div", "nf-bar nf-presets");
      this.presetButtons = PRESETS.map(([name, ang, share]) => {
        const b = el("button", "nf-chip nf-preset", name);
        b.type = "button";
        b.onclick = () => this.set(ang, share);
        return b;
      });
      bar.append(...this.presetButtons);
      const panes = el("div", "nf-edr");
      const geo = el("div", "nf-pane"), mat = el("div", "nf-pane"), spec = el("div", "nf-pane");
      geo.append(el("p", "nf-pane-title", "Representatives"));
      mat.append(el("p", "nf-pane-title", "Weighted similarity S"));
      spec.append(el("p", "nf-pane-title", "Normalized eigenvalues"));
      panes.append(geo, mat, spec);
      this.geo = stage(geo, "nf-square", (c, w, h) => this.drawGeo(c, w, h));
      this.mat = stage(mat, "nf-square", (c, w, h) => this.drawMat(c, w, h));
      this.spec = stage(spec, "nf-square", (c, w, h) => this.drawSpec(c, w, h));
      this.geo.canvas.setAttribute("role", "img");
      this.geo.canvas.setAttribute("aria-label", "Two representative directions; drag the second arrow to change the angle between them.");
      const sliders = el("div", "nf-bar");
      const mk = (label, min, max, step, get, set, show) => {
        const wrap = el("label", "nf-slider");
        const input = el("input"), out = el("output");
        Object.assign(input, {type: "range", min, max, step});
        input.oninput = () => { set(+input.value); this.update(); };
        wrap.append(label, input, out);
        sliders.append(wrap);
        return () => { input.value = get(); out.textContent = show(get()); };
      };
      this.syncs = [
        mk("Angle ", 0, 90, 1, () => this.angle, v => { this.angle = v; }, v => `${Math.round(v)}°`),
        mk("Share of expert 1 ", .02, .98, .01, () => this.share, v => { this.share = v; }, v => `${Math.round(100 * v)}%`),
      ];
      this.result = el("p", "nf-edr-result");
      this.append(bar, panes, sliders, this.result);
      let drag = false;
      const c = this.geo.canvas;
      c.addEventListener("pointerdown", ev => { drag = true; c.setPointerCapture(ev.pointerId); this.dragTo(ev); });
      c.addEventListener("pointermove", ev => { if (drag) this.dragTo(ev); });
      c.addEventListener("lostpointercapture", () => { drag = false; });
      this.update();
    }
    set(angle, share) { this.angle = angle; this.share = share; this.update(); }
    dragTo(ev) {
      const r = this.geo.canvas.getBoundingClientRect(), [ox, oy] = this.origin;
      const a = Math.atan2(-(ev.clientY - r.top - oy), ev.clientX - r.left - ox) * 180 / Math.PI;
      this.angle = clamp(a, 0, 90);
      this.update();
    }
    compute() {
      const p1 = this.share, p2 = 1 - p1, cs = Math.cos(this.angle * Math.PI / 180);
      const off = Math.sqrt(p1 * p2) * cs;
      const disc = Math.sqrt(((p1 - p2) / 2) ** 2 + off ** 2);
      const lam = [.5 + disc, .5 - disc].map(v => Math.max(v, 0));
      const H = -lam.reduce((s, l) => s + (l > 1e-12 ? l * Math.log(l) : 0), 0);
      return {S: [[p1, off], [off, p2]], lam, edr: Math.exp(H), cs};
    }
    update() {
      this.syncs.forEach(f => f());
      this.r = this.compute();
      this.result.replaceChildren("EDR = exp(entropy of p) = ", el("strong", "", this.r.edr.toFixed(2)));
      this.geo.draw(); this.mat.draw(); this.spec.draw();
    }
    drawGeo(c, w, h) {
      const R = Math.min(w, h) * .62, ox = w * .2, oy = h * .8;
      this.origin = [ox, oy];
      c.strokeStyle = LINE; c.lineWidth = 1; c.globalAlpha = 1;
      c.beginPath(); c.arc(ox, oy, R, -Math.PI / 2, 0); c.stroke();
      const a = this.angle * Math.PI / 180;
      const w1 = 1.2 + 7 * this.share, w2 = 1.2 + 7 * (1 - this.share);
      arrow(c, ox, oy, ox + R, oy, TEAL, w1);
      arrow(c, ox, oy, ox + R * Math.cos(a), oy - R * Math.sin(a), COPPER, w2);
      c.strokeStyle = INK; c.lineWidth = 1;
      c.beginPath(); c.arc(ox, oy, R * .28, -a, 0); c.stroke();
      c.textAlign = "left"; c.textBaseline = "middle";
      halo(c, `${Math.round(this.angle)}°`, ox + R * .32 * Math.cos(a / 2), oy - R * .32 * Math.sin(a / 2), INK);
      halo(c, "e₁", ox + R + 6, oy + 12, TEAL, "bold");
      halo(c, "e₂", ox + (R + 12) * Math.cos(a), oy - (R + 12) * Math.sin(a), COPPER, "bold");
      c.fillStyle = MUTED; c.textAlign = "left"; c.textBaseline = "bottom";
      c.fillText("thickness: share of images", 4, h - 2);
    }
    drawMat(c, w, h) {
      const S = this.r.S, s = Math.min(w, h) * .34, x0 = (w - 2 * s) / 2, y0 = (h - 2 * s) / 2 - 6;
      const cols = [[TEAL, null], [null, COPPER]];
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
        const v = S[i][j], x = x0 + j * s, y = y0 + i * s;
        c.globalAlpha = .1 + .85 * clamp(v / .98, 0, 1);
        c.fillStyle = cols[i][j] || INK;
        c.fillRect(x + 2, y + 2, s - 4, s - 4);
        c.globalAlpha = 1;
        c.fillStyle = v > .45 ? "#fff" : INK; c.textAlign = "center"; c.textBaseline = "middle";
        c.fillText(v.toFixed(2), x + s / 2, y + s / 2);
      }
    }
    drawSpec(c, w, h) {
      const lam = this.r.lam, bw = w * .22, base = h * .8, top = h * .14;
      lam.forEach((l, j) => {
        const x = w * (.3 + .4 * j) - bw / 2, hh = (base - top) * l;
        c.globalAlpha = 1; c.fillStyle = j === 0 ? INK : GREY;
        c.fillRect(x, base - hh, bw, hh);
        c.fillStyle = INK; c.textAlign = "center"; c.textBaseline = "bottom";
        c.fillText(l.toFixed(2), x + bw / 2, base - hh - 3);
        c.fillStyle = MUTED; c.textBaseline = "top";
        c.fillText(`p${j ? "₂" : "₁"}`, x + bw / 2, base + 4);
      });
      c.strokeStyle = LINE; c.beginPath(); c.moveTo(w * .08, base); c.lineTo(w * .92, base); c.stroke();
    }
  }

  class Umap3d extends Figure {
    async build() {
      const D = this.data = await loadJSON(this.dataset.src);
      this.sp = sprite(this.dataset.src, D);
      const P = D.points;
      this.n = P.a.length;
      this.amax = Math.max(...P.a);
      this.isolated = -1; this.hover = -1;
      this.yaw = -.42; this.pitch = .5; this.zTop = Math.ceil(this.amax / 2) * 2; this.ZH = .62;
      this.half = [D.umap3d.extent[0] / 2, D.umap3d.extent[1] / 2];
      this.sx = new Float32Array(this.n); this.sy = new Float32Array(this.n); this.depth = new Float32Array(this.n);
      this.idx = Uint32Array.from({length: this.n}, (_, i) => i);
      this.hoverTiles = new Map(P.hover);
      // per point: routed expert (one base-36 digit) and routing confidence (one digit, 0-9)
      // one fit list per variant (e.g. usage-balancing strength); a file without variants has a single list
      const decode = f => ({...f, assign: Uint8Array.from(f.assign, ch => parseInt(ch, 36)),
                               conf: Float32Array.from(f.conf, ch => +ch / 9)});
      this.variants = (D.variants || [{value: null, fits: D.fits}]).map(v => ({value: v.value, fits: v.fits.map(decode)}));
      const want = this.dataset.strength !== undefined ? +this.dataset.strength : D.variant_default;
      const vi = Math.max(0, this.variants.findIndex(v => v.value === want));
      this.fits = this.variants[vi].fits;
      const tiles = [...D.top.map(t => t.tile), ...this.variants.flatMap(v => v.fits.flatMap(f => f.examples.flat().map(t => t.tile))),
                     ...P.hover.map(h => h[1])];
      this.spRows = spriteRows(D, tiles);

      const bar = el("div", "nf-bar");
      const wrapK = el("label", "nf-slider nf-kslider");
      const input = el("input");
      const K0 = clamp(+(this.dataset.k || 4), 1, this.fits.length);
      Object.assign(input, {type: "range", min: 1, max: this.fits.length, step: 1, value: K0});
      this.kOut = el("output");
      input.oninput = () => this.setK(+input.value);
      wrapK.append("Experts ", input, this.kOut);
      this.r2 = el("span", "nf-r2");
      bar.append(wrapK);
      if (this.variants.length > 1) {
        const wrapS = el("label", "nf-slider nf-kslider");
        const sIn = el("input");
        Object.assign(sIn, {type: "range", min: 0, max: this.variants.length - 1, step: 1, value: vi});
        const sOut = el("output", "", String(this.variants[vi].value));
        sIn.setAttribute("aria-valuetext", String(this.variants[vi].value));
        sIn.oninput = () => {
          const v = this.variants[+sIn.value];
          sOut.textContent = String(v.value);
          sIn.setAttribute("aria-valuetext", String(v.value));
          this.fits = v.fits;
          this.setK(this.K);
        };
        wrapS.append(D.variant_param || "Variant", " ", sIn, sOut);
        bar.append(wrapS);
      }
      bar.append(this.r2);
      const wrap = el("div", "nf-stage");
      // two columns when the figure is wide: the 3-D view (with the highest activations below it) and the experts
      const layout = el("div", "nf-layout"), main = el("div", "nf-main"), side = el("div", "nf-side");
      this.topBox = el("div", "nf-topbox");
      this.cards = el("div", "nf-cards");
      this.cards.addEventListener("scroll", () => this.fade(), {passive: true});
      new ResizeObserver(() => this.fade()).observe(this.cards);
      const sideHead = el("div", "nf-side-head");
      sideHead.append(el("span", "", "Experts"), el("small", "", "name · share of images · nearest vocabulary terms"));
      const sideIn = el("div", "nf-side-in");
      sideIn.append(sideHead, this.cards);
      side.append(sideIn);
      const hwrap = el("div", "nf-stage nf-hist-wrap");
      main.append(bar, wrap, hwrap, this.topBox);
      layout.append(main, side);
      this.append(layout);
      this.view = stage(wrap, "nf-3d", (c, w, h) => this.render(c, w, h));
      this.histView = stage(hwrap, "nf-hist", (c, w, h) => this.renderHist(c, w, h));
      this.histView.canvas.setAttribute("role", "img");
      this.histView.canvas.setAttribute("aria-label", "Histogram of the neuron's activation over all training images on a log scale; each bar is split by the experts its images are assigned to.");
      const cv = this.view.canvas;
      cv.tabIndex = 0;
      cv.setAttribute("role", "img");
      cv.setAttribute("aria-label", `A rotatable 3-D view: a map of image embeddings on the floor; images with activation above ${D.umap3d.min_sigma} standard deviations rise to their activation, colored by expert. A slider sets the number of experts.`);
      this.tip = el("div", "nf-tip"); this.tip.hidden = true;
      wrap.append(this.tip);

      // drag / keys rotate; hover shows a sampled image
      let drag = null;
      cv.addEventListener("pointerdown", ev => {
        if (!ev.isPrimary || ev.button !== 0) return;
        drag = {x: ev.clientX, y: ev.clientY, moved: false};
        cv.setPointerCapture(ev.pointerId);
        this.pick(ev);
      });
      cv.addEventListener("pointermove", ev => {
        if (drag) {
          const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
          if (!drag.moved && Math.hypot(dx, dy) < 3) return;
          drag.moved = true; this.setHover(-1);
          this.turn(dx * 3 / this.view.w, dy * .006);
          drag.x = ev.clientX; drag.y = ev.clientY;
        } else this.pick(ev);
      });
      cv.addEventListener("lostpointercapture", () => { drag = null; });
      cv.addEventListener("pointerleave", () => { if (!drag) this.setHover(-1); });
      cv.addEventListener("keydown", ev => {
        const m = {ArrowLeft: [-.12, 0], ArrowRight: [.12, 0], ArrowUp: [0, -.06], ArrowDown: [0, .06]}[ev.key];
        if (m) { ev.preventDefault(); this.turn(...m); }
      });
      // slow turntable while the view is on screen; pointer or keyboard focus on the view pauses it
      this.paused = false;
      new IntersectionObserver(([e]) => { this.onscreen = e.isIntersecting; this.spin(); }, {threshold: .2}).observe(cv);
      const pause = p => { this.paused = p; this.spin(); };
      cv.addEventListener("pointerenter", () => pause(true));
      cv.addEventListener("pointerleave", () => pause(false));
      cv.addEventListener("focus", () => pause(true));
      cv.addEventListener("blur", () => pause(false));

      await this.sp.ready;
      this.topBox.append(this.card("Highest activations", "", null, D.top, null));
      this.setK(K0);
    }
    // One card per expert (and one for the highest activations): colour, name, share, vocabulary terms, images.
    card(name, share, terms, items, color, onPick) {
      const r = el("div", "nf-card");
      if (color) r.style.setProperty("--c", color);
      const hd = el(onPick ? "button" : "div", "nf-card-head");
      hd.append(el("span", "nf-card-name", name));
      if (share) hd.append(el("small", "", share));
      if (onPick) { hd.type = "button"; hd.setAttribute("aria-pressed", "false"); hd.title = "Show this expert alone"; hd.onclick = onPick; }
      r.append(hd);
      if (terms?.length) {
        const v = el("div", "nf-terms");
        v.append(el("span", "nf-terms-label", "vocabulary"), terms.join(" · "));
        r.append(v);
      }
      const imgs = el("div", "nf-card-imgs");
      imgs.style.setProperty("--n", items.length);
      for (const t of items) {
        const f = el("figure");
        f.append(tileDiv(this.sp, t.tile, this.spRows), el("figcaption", "", fmt(t.x)));
        imgs.append(f);
      }
      r.append(imgs);
      return r;
    }
    setK(K) {
      const prev = this.col;
      this.K = K; this.fit = this.fits[K - 1]; this.isolated = -1;
      const f = this.fit;
      this.kOut.textContent = String(K);
      this.r2.replaceChildren("held-out R² ", el("strong", "", f.val_r2.toFixed(2)));
      if (f.edr !== undefined) this.r2.append(" · EDR ", el("strong", "", f.edr.toFixed(2)));
      this.col = Array.from(f.assign, k => PALETTE[f.slot[k] % PALETTE.length]);
      this.alpha = K === 1 ? new Float32Array(this.n).fill(.7) : f.conf.map(allocAlpha);
      // expert rows in slot order; a row's head shows that expert alone
      const order = f.slot.map((s, k) => [s, k]).sort((a, b) => a[0] - b[0]).map(p => p[1]);
      this.rows = new Map();
      const rows = order.map(k => {
        const r = this.card(this.label(k), `${Math.round(100 * f.usage[k])}%`, f.vocab?.[k],
          f.examples[k], PALETTE[f.slot[k] % PALETTE.length], () => this.isolate(k));
        this.rows.set(k, r);
        return r;
      });
      this.cards.replaceChildren(...rows);
      this.histView.draw();
      this.cards.scrollTop = 0;
      this.fade();
      if (this.hover >= 0) { const h = this.hover; this.hover = -1; this.setHover(h); }
      if (!prev) { this.view.draw(); return; }
      this.prevCol = prev;
      this.cancel?.();
      this.cancel = animate(450, t => { this.t = t; this.view.draw(); }, () => { this.prevCol = null; });
    }
    label(k) { return this.fit.names?.[k] || `Expert ${this.fit.slot[k] + 1}`; }
    // fade the bottom of the expert list while more cards are hidden below
    fade() {
      const c = this.cards;
      c.classList.toggle("nf-more", c.scrollHeight - c.scrollTop - c.clientHeight > 4);
    }
    isolate(k) {
      this.isolated = this.isolated === k ? -1 : k;
      for (const [j, r] of this.rows) {
        r.classList.toggle("nf-dim", this.isolated >= 0 && j !== this.isolated);
        r.querySelector("button").setAttribute("aria-pressed", String(j === this.isolated));
      }
      this.setHover(-1);
      this.view.draw();
      this.histView.draw();
    }
    spin() {
      if (this.spinReq || !this.onscreen || this.paused || reduced.matches) return;
      let last = performance.now();
      const tick = now => {
        this.spinReq = 0;
        if (!this.onscreen || this.paused) return;
        this.yaw += Math.min(now - last, 50) * 1.5e-4;      // about 40 s per turn
        last = now;
        if (this.fit) this.view.draw();
        this.spinReq = requestAnimationFrame(tick);
      };
      this.spinReq = requestAnimationFrame(tick);
    }
    turn(dyaw, dpitch) {
      this.yaw += dyaw;
      this.pitch = clamp(this.pitch + dpitch, .12, 1.2);
      if (!this.frameReq) this.frameReq = requestAnimationFrame(() => { this.frameReq = 0; this.view.draw(); });
    }
    visible(i) { return this.isolated < 0 || this.fit.assign[i] === this.isolated; }
    pick(ev) {
      if (!this.fit) return;
      const r = this.view.canvas.getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top;
      let best = -1, bd = (ev.pointerType === "touch" ? 22 : 13) ** 2;
      for (const [i] of this.data.points.hover) {
        if (!this.visible(i)) continue;
        const d = (this.sx[i] - mx) ** 2 + (this.sy[i] - my) ** 2;
        if (d < bd) { bd = d; best = i; }
      }
      this.setHover(best);
    }
    setHover(i) {
      if (i === this.hover) return;
      this.hover = i;
      this.view.draw();
      if (i < 0) { this.tip.hidden = true; return; }
      const P = this.data.points, k = this.fit.assign[i], s = this.fit.slot[k];
      this.tip.replaceChildren(tileDiv(this.sp, this.hoverTiles.get(i), this.spRows));
      const text = el("div");
      const who = el("span", "", "assigned to ");
      who.append(Object.assign(el("em", "", this.label(k)), {style: `color:${PALETTE[s % PALETTE.length]}`}));
      text.append(el("b", "", `activation ${fmt(P.a[i])}`), who);
      this.tip.append(text);
      placeTip(this.tip, this.sx[i], this.sy[i], this.view.w, this.view.h);
    }
    // Activation distribution of all training images (log count); each bar is split by the experts of its images.
    renderHist(c, w, h) {
      if (!this.fit || !this.data.hist) return;
      const Hd = this.data.hist, n = Hd.n, nb = n.length, f = this.fit;
      const L = 48, R = 8, T = 18, B = 24, pw = w - L - R, ph = h - T - B;
      const x0 = Hd.lo, x1 = Hd.lo + nb * Hd.w;
      const X = v => L + (v - x0) / (x1 - x0) * pw;
      const top = Math.log10(Math.max(...n) + 1);
      const Y = cnt => T + ph - Math.log10(cnt + 1) / top * ph;
      c.lineWidth = 1; c.strokeStyle = LINE; c.fillStyle = MUTED; c.textAlign = "right"; c.textBaseline = "middle";
      const cnt = v => v >= 1e6 ? `${v / 1e6}M` : v >= 1e3 ? `${v / 1e3}k` : String(v);
      for (let e = 0; 10 ** e <= Math.max(...n); e += 2) {
        const y = Y(10 ** e);
        c.beginPath(); c.moveTo(L, y); c.lineTo(w - R, y); c.stroke();
        c.fillText(cnt(10 ** e), L - 6, y);
      }
      c.textAlign = "right"; c.textBaseline = "alphabetic";
      c.fillText(w < 560 ? "images, log scale" : "images per 0.25σ bin, log scale", w - R, T - 6);
      const order = f.slot.map((s, k) => [s, k]).sort((a, b) => a[0] - b[0]).map(p => p[1]);
      const bw = pw / nb;
      for (let b = 0; b < nb; b++) {
        const tot = n[b];
        if (!tot) continue;
        const colH = T + ph - Y(tot);
        let yb = T + ph;
        for (const k of order) {
          const v = f.hist[k][b];
          if (!v) continue;
          const hh = colH * v / tot;
          c.fillStyle = this.isolated < 0 || this.isolated === k ? PALETTE[f.slot[k] % PALETTE.length] : "#e6e2de";
          c.fillRect(L + b * bw + .5, yb - hh, Math.max(bw - 1, .5), hh);
          yb -= hh;
        }
      }
      // threshold of the raised points in the 3-D view
      const ms = this.data.umap3d.min_sigma, xs = X(ms);
      c.strokeStyle = INK; c.setLineDash([3, 3]);
      c.beginPath(); c.moveTo(xs, T); c.lineTo(xs, T + ph); c.stroke();
      c.setLineDash([]);
      c.fillStyle = MUTED; c.textAlign = "left"; c.textBaseline = "alphabetic";
      c.fillText(w < 560 ? `3-D view: above ${ms}σ` : `raised in the 3-D view above ${ms}σ`, xs + 4, T - 6);
      c.textAlign = "center"; c.textBaseline = "top";
      for (let v = Math.ceil(x0 / 2) * 2; v <= x1; v += 2) c.fillText(`${v}σ`, X(v), T + ph + 5);
    }
    render(c, w, h) {
      if (!this.fit) return;
      const D = this.data, P = D.points, F = D.floor, H = this.ZH, [hx, hy] = this.half;
      const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
      const R = Math.hypot(hx, hy);
      const s = Math.min((w - 90) / (2 * R), (h - 40) / (H * cp + 2 * R * sp));
      const ox = w / 2 + 20, oy = (h - (H * cp + 2 * R * sp) * s) / 2 + H * cp * s + R * sp * s;
      const Pj = (x, y, z) => {
        const xr = x * cy - y * sy, yr = x * sy + y * cy;
        return [ox + xr * s, oy - z * cp * s - yr * sp * s, yr * cp - z * sp];
      };
      const z = a => Math.min(a, this.zTop) / this.zTop * H;
      const corners = [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]];
      const line = pts => { c.beginPath(); pts.forEach((q, j) => { const [x, y] = Pj(...q); j ? c.lineTo(x, y) : c.moveTo(x, y); }); c.stroke(); };
      c.lineWidth = 1; c.strokeStyle = LINE; c.globalAlpha = 1;
      line([...corners, corners[0]].map(q => [...q, 0]));
      // Fade a back wall as it turns edge-on. Its opposite then comes into view.
      const facing = [-cy, sy, cy, -sy].map(d => ease(clamp(d / .2, 0, 1)));
      corners.forEach((q, i) => {
        const next = corners[(i + 1) % 4];
        c.globalAlpha = Math.max(facing[i], facing[(i + 3) % 4]);
        line([[...q, 0], [...q, H]]);
        c.globalAlpha = .55 * facing[i];
        for (let v = 2; v <= this.zTop; v += 2) line([[...q, z(v)], [...next, z(v)]]);
      });
      // Follow the left silhouette, sliding along an edge as its two
      // corners exchange order. The anchor stays on the box perimeter.
      const edge = d => 2 * ease(clamp(.5 + d / .52, 0, 1)) - 1;
      const left = [-hx * edge(cy), hy * edge(sy)];
      c.globalAlpha = .75;
      line([[...left, 0], [...left, H]]);
      c.globalAlpha = 1; c.fillStyle = MUTED; c.textAlign = "right"; c.textBaseline = "middle";
      for (let v = 0; v <= this.zTop; v += 2) { const [x, y] = Pj(left[0], left[1], z(v)); c.fillText(`${v}σ`, x - 6, y); }
      const [lx, ly] = Pj(left[0], left[1], H);
      c.textBaseline = "bottom"; c.fillText("activation", lx - 6, ly - 12);
      c.fillStyle = GREY; c.globalAlpha = .3;
      c.beginPath();
      for (let j = 0; j < F.x.length; j++) { const [x, y] = Pj(F.x[j], F.y[j], 0); c.rect(x - .6, y - .6, 1.2, 1.2); }
      c.fill();
      for (let i = 0; i < this.n; i++) {
        const [x, y, d] = Pj(P.x[i], P.y[i], z(P.a[i]));
        this.sx[i] = x; this.sy[i] = y; this.depth[i] = d;
      }
      this.idx.sort((i, j) => this.depth[j] - this.depth[i]);
      const fading = this.prevCol && this.t < 1;
      for (const i of this.idx) {
        if (!this.visible(i)) continue;
        const col = fading && this.prevCol[i] !== this.col[i] ? mixHex(this.prevCol[i], this.col[i], this.t) : this.col[i];
        dot(c, this.sx[i], this.sy[i], (.7 + 2.6 * (P.a[i] / this.amax) ** 1.6) * .9, col, this.alpha[i]);
      }
      ring(c, this.hover >= 0 ? [this.sx[this.hover], this.sy[this.hover]] : null);
    }
  }

  function ring(c, p) {
    if (!p) return;
    c.globalAlpha = 1; c.lineWidth = 1.6; c.strokeStyle = INK;
    c.beginPath(); c.arc(p[0], p[1], 5.5, 0, TAU); c.stroke();
  }
  function placeTip(tip, x, y, w, h) {
    tip.hidden = false;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    const left = x + 14 + tw > w ? x - 14 - tw : x + 14;
    tip.style.left = `${clamp(left, 0, w - tw)}px`;
    tip.style.top = `${clamp(y - th / 2, 0, h - th)}px`;
  }

  customElements.define("pfad-method", Method);
  customElements.define("pfad-plane", Plane);
  customElements.define("pfad-umap3d", Umap3d);
  customElements.define("pfad-edr", EDR);
})();
