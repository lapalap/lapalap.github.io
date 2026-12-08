(() => {
  // Two directions through a fixed cloud reveal its vehicle and dog silhouettes.
  const TAU = 2 * Math.PI;
  const ink = "#465057", blue = "#4e6f9e", rose = "#a4506a";
  const guide = "#c9c7bc", floor = "#faf9f5";
  const DOT_RADIUS = 1;      // CSS pixels, at every viewing angle
  const WALL = 154;          // projection planes sit at x = WALL (dog) and y = WALL (vehicle)
  const SCREEN_EDGE = 96;    // half-width of each projection plane
  const HEIGHT = 92;         // wall height
  const SPREAD = 46;         // depth spread of each group along its light
  const START_ANGLE = 0.34;  // lights start this far (radians) from the revealing direction
  const LAMP = 162;          // lamp distance from the centre of the cloud
  const LAMP_HEIGHT = 42;
  const CELL = 2.0;          // shadow raster cell (world units)
  const END = 12.6;           // both shadows revealed
  const FADE = [16.5, 18.5];  // lights fade and colours return before the next loop
  const LOOP = 19.5;
  const RINGS = [28, 56, 84, 112];
  const RAYS = 11;            // light rays per lamp, through the silhouette outline
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const mix = (a, b, t) => a + (b - a) * t;
  const ease = (time, start, end) => {
    const t = clamp((time - start) / (end - start), 0, 1);
    return t * t * t * (t * (t * 6 - 15) + 10);
  };
  const mixColor = (a, b, t) => {
    const p = (c, i) => parseInt(c.slice(i, i + 2), 16);
    return "#" + [1, 3, 5].map(i => Math.round(mix(p(a, i), p(b, i), t)).toString(16).padStart(2, "0")).join("");
  };

  function circle(cx, cy, r) {
    const path = new Path2D();
    path.arc(cx, cy, r, 0, TAU);
    return path;
  }

  function makeCloud() {
    // vehicle: body, cabin with two windows, wheels under arches (tested as a union, so overlaps are safe)
    const car = {
      solid: [new Path2D("M10 58 L150 58 Q158 58 158 66 L158 78 Q158 82 154 82 L6 82 Q2 82 2 77 L2 67 Q2 58 10 58 Z"),
              new Path2D("M34 59 L56 36 Q59 33 65 33 L105 33 Q111 33 115 37 L136 59 Z")],
      holes: [new Path2D("M47 56 L62 40 L82 40 L82 56 Z"), new Path2D("M88 40 L104 40 L121 56 L88 56 Z"),
              circle(38, 82, 15), circle(124, 82, 15)],
      wheels: [circle(38, 84, 11.5), circle(124, 84, 11.5)],
    };
    const dog = new Path2D("M5 38 Q13 39 22 48 Q34 55 42 51 Q55 46 78 47 L97 47 Q105 44 111 33 L115 27 Q117 19 123 22 L132 24 Q137 24 139 31 L152 35 Q154 39 149 42 L137 45 Q135 53 130 58 L123 64 L119 87 L121 92 L114 92 Q111 91 111 86 L110 71 L105 85 L105 91 L98 91 L98 84 L101 67 Q86 72 69 68 L61 67 Q62 73 55 80 L54 91 L46 91 L46 80 L49 72 L40 77 L35 90 L27 90 L31 77 Q35 71 36 62 Q23 61 14 52 Q7 46 5 38 Z");
    const mask = document.createElement("canvas").getContext("2d");
    let seed = 417;
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(TAU * random());
    const depth = () => clamp(normal() * SPREAD, -1.9 * SPREAD, 1.9 * SPREAD);
    const has = (path, x, y) => mask.isPointInPath(path, x, y, "evenodd");
    const inCar = (x, y) => car.wheels.some(w => has(w, x, y)) ||
      (car.solid.some(q => has(q, x, y)) && !car.holes.some(q => has(q, x, y)));
    function inside(test, box, bottom, stretch) {
      for (;;) {
        const px = mix(box[0], box[1], random()), py = mix(box[2], box[3], random());
        if (test(px, py)) return [(px - 80) * stretch, (bottom - py) * 1.12];
      }
    }
    const points = [];
    const add = (x, y, z, group) => points.push({x, y, z, group});
    for (let i = 0; i < 3400; i++) {
      const [u, z] = inside(inCar, [1, 159, 32, 96], 96, 1.1);
      add(u, depth(), z, 0);
    }
    for (let i = 0; i < 3400; i++) {
      const [u, z] = inside((x, y) => has(dog, x, y), [4, 155, 20, 93], 93, 1);
      add(depth(), -u, z, 1);
    }
    for (let i = 0; i < 520; i++) add(normal() * 46, normal() * 46, 6 + random() * 62, 2);
    return points;
  }

  // Sample the projected density on a grid. Dense regions form a stippled silhouette.
  function makeShadow(range) {
    const cols = Math.ceil((range[1] - range[0]) / CELL), rows = Math.ceil(HEIGHT / CELL);
    const count = new Float32Array(cols * rows), tmp = new Float32Array(cols * rows);
    function accumulate(us, zs) {
      count.fill(0);
      for (let i = 0; i < us.length; i++) {
        const col = Math.floor((us[i] - range[0]) / CELL), row = rows - 1 - Math.floor(zs[i] / CELL);
        if (col >= 0 && col < cols && row >= 0 && row < rows) count[row * cols + col] += 1;
      }
      for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
        const i = r * cols + q;
        tmp[i] = (count[i] * 2 + (q > 0 ? count[i - 1] : 0) + (q < cols - 1 ? count[i + 1] : 0)) / 4;
      }
      for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
        const i = r * cols + q;
        count[i] = (tmp[i] * 2 + (r > 0 ? tmp[i - cols] : 0) + (r < rows - 1 ? tmp[i + cols] : 0)) / 4;
      }
      return count;
    }
    return {cols, rows, accumulate};
  }

  class Projection extends HTMLElement {
    connectedCallback() {
      if (this.firstElementChild) return;
      const canvas = document.createElement("canvas");
      canvas.tabIndex = 0;
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", "A cloud of gray points floats above concentric rings. A blue light reveals a car. Once the car is fully visible, a rose light turns on and reveals a dog. The scene loops. Drag or use the arrow keys to rotate the scene freely. Press Space to pause.");
      this.append(canvas);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const points = makeCloud();
      const groups = [0, 1, 2].map(g => points.filter(p => p.group === g));
      const reduced = matchMedia("(prefers-reduced-motion: reduce)");
      let time = reduced.matches ? END : 0, clock = 0, paused = false;
      let yaw = Math.PI / 4, pitch = .35, targetYaw = yaw, targetPitch = pitch, orbiting = true;
      let drag = null, frame = 0, last = null, visible = false, dpr = 1;

      function view() {
        const a = yaw + .16 * Math.sin(clock * .21);
        const sinYaw = Math.sin(a), cosYaw = Math.cos(a);
        const sinPitch = Math.sin(pitch), cosPitch = Math.cos(pitch);
        return (x, y, z) => [x * sinYaw - y * cosYaw, -(sinPitch * (x * cosYaw + y * sinYaw) + z * cosPitch)];
      }

      const lights = [
        {color: blue, shadow: "#345684", on: [.55, 1.6], sweep: [.55, 4.7], tint: [1.2, 4.7]},
        {color: rose, shadow: "#84334f", on: [5.8, 6.85], sweep: [5.8, 9.95], tint: [6.45, 9.95]},
      ];
      const coords = (k, p) => k === 0 ? [p.x, p.y] : [-p.y, p.x];         // [across, along] for light k
      const toWorld = (k, across, along, z) => k === 0 ? [across, along, z] : [along, -across, z];
      lights.forEach((L, k) => {
        L.range = [-SCREEN_EDGE, SCREEN_EDGE];
        L.raster = makeShadow(L.range);
        const sample = groups[k];
        const across = Float32Array.from(sample, p => coords(k, p)[0]);
        const travel = Float32Array.from(sample, p => WALL - coords(k, p)[1]);
        const zs = Float32Array.from(sample, p => p.z);
        const us = new Float32Array(sample.length);
        L.project = slope => {
          for (let i = 0; i < us.length; i++) us[i] = across[i] + travel[i] * slope;
          return L.raster.accumulate(us, zs);
        };
        // rays: the outermost point of the silhouette in each of RAYS angular sectors around its centre
        const ca = across.reduce((t, v) => t + v, 0) / across.length, cz = zs.reduce((t, v) => t + v, 0) / zs.length;
        const best = new Array(RAYS).fill(-1), far = new Array(RAYS).fill(0);
        for (let i = 0; i < across.length; i++) {
          const da = across[i] - ca, dz = (zs[i] - cz) * 1.25, r = Math.hypot(da, dz);
          const sector = Math.floor(((Math.atan2(dz, da) + Math.PI) / TAU) * RAYS) % RAYS;
          if (r > far[sector]) { far[sector] = r; best[sector] = i; }
        }
        L.rays = best.filter(i => i >= 0).map(i => ({across: across[i], along: coords(k, sample[i])[1], z: zs[i], p: sample[i]}));
        const aligned = L.aligned = L.project(0).slice();
        const filled = Array.from(aligned).filter(v => v > 0).sort((a, b) => a - b);
        L.reference = filled[Math.floor(.85 * filled.length)];
      });

      function draw() {
        const w = canvas.width, h = canvas.height;
        if (!w || !h) return;
        const P = view();
        const R = RINGS[RINGS.length - 1];
        const corners = Array.from({length: 16}, (_, q) => P(R * Math.cos(q * TAU / 16), R * Math.sin(q * TAU / 16), 0));
        lights.forEach((_, k) => {
          for (const across of [-SCREEN_EDGE, SCREEN_EDGE]) {
            for (const z of [0, HEIGHT]) corners.push(P(...toWorld(k, across, WALL, z)));
          }
          for (const phi of [0, START_ANGLE]) {
            corners.push(P(...toWorld(k, -LAMP * Math.tan(phi), -LAMP, LAMP_HEIGHT)));
          }
        });
        const xs = corners.map(c => c[0]), ys = corners.map(c => c[1]);
        const bw = Math.max(...xs) - Math.min(...xs), bh = Math.max(...ys) - Math.min(...ys);
        const scale = Math.min(w / (bw * 1.09), h / (bh * 1.08));
        const ox = w / 2 - scale * (Math.max(...xs) + Math.min(...xs)) / 2;
        const oy = h / 2 - scale * (Math.max(...ys) + Math.min(...ys)) / 2;
        ctx.resetTransform();
        ctx.clearRect(0, 0, w, h);
        ctx.setTransform(scale, 0, 0, scale, ox, oy);
        const pixel = dpr / scale;
        const radius = DOT_RADIUS * pixel;
        const dot = (path, [x, y]) => {
          path.moveTo(x + radius, y);
          path.arc(x, y, radius, 0, TAU);
        };

        const out = 1 - ease(time, ...FADE);
        const onFloor = (r, angle) => P(r * Math.cos(angle), r * Math.sin(angle), 0);
        const ring = r => {
          ctx.beginPath();
          ctx.moveTo(...onFloor(r, 0));
          for (let step = 1; step < 96; step++) ctx.lineTo(...onFloor(r, step * TAU / 96));
          ctx.closePath();
        };

        // Fine rings and perimeter ticks anchor the cloud as the view rotates.
        ctx.globalAlpha = 1;
        ring(R);
        ctx.fillStyle = floor;
        ctx.fill();
        ctx.lineWidth = .7 * pixel;
        ctx.strokeStyle = guide;
        RINGS.forEach(r => {
          ctx.globalAlpha = r === R ? .88 : .7;
          ring(r);
          ctx.stroke();
        });
        ctx.globalAlpha = .85;
        ctx.beginPath();
        for (let tick = 0; tick < 48; tick++) {
          const angle = tick * TAU / 48;
          const length = tick % 6 === 0 ? 6 : 2.5;
          ctx.moveTo(...onFloor(R - length, angle));
          ctx.lineTo(...onFloor(R, angle));
        }
        ctx.stroke();

        const lamps = [];
        lights.forEach((L, k) => {
          const power = ease(time, ...L.on) * out;
          if (!power) return;
          const alignment = ease(time, ...L.sweep);
          const phi = START_ANGLE * (1 - alignment);
          const sourceU = -LAMP * Math.tan(phi);
          const lamp = P(...toWorld(k, sourceU, -LAMP, LAMP_HEIGHT));
          lamps.push({position: lamp, color: L.color, opacity: power});
          const {cols, rows} = L.raster;
          const density = alignment === 1 ? L.aligned : L.project(Math.tan(phi));
          const soft = new Path2D(), solid = new Path2D();
          for (let row = 0; row < rows; row++) {
            for (let col = 0; col < cols; col++) {
              const strength = density[row * cols + col] / L.reference;
              if (strength < .43) continue;
              const across = L.range[0] + (col + .5) * CELL;
              const z = (rows - row - .5) * CELL;
              dot(strength >= .61 ? solid : soft, P(...toWorld(k, across, WALL, z)));
            }
          }
          // rays: lamp -> silhouette edge point -> wall, drawn out as the light comes on
          const reach = ease(time, L.on[0], L.on[1] + .5), travel = ease(time, L.on[1] - .2, L.on[1] + 1.4);
          const slope = Math.tan(phi);
          ctx.lineWidth = .8 * pixel;
          ctx.strokeStyle = L.color;
          for (const r of L.rays) {
            const at = P(r.p.x, r.p.y, r.p.z);
            const hit = P(...toWorld(k, r.across + (WALL - r.along) * slope, WALL, r.z));
            ctx.globalAlpha = .34 * power;
            ctx.beginPath(); ctx.moveTo(...lamp); ctx.lineTo(mix(lamp[0], at[0], reach), mix(lamp[1], at[1], reach)); ctx.stroke();
            if (travel > 0) {
              ctx.globalAlpha = .6 * power;
              ctx.setLineDash([3 * pixel, 2.5 * pixel]);
              ctx.beginPath(); ctx.moveTo(...at); ctx.lineTo(mix(at[0], hit[0], travel), mix(at[1], hit[1], travel)); ctx.stroke();
              ctx.setLineDash([]);
              if (travel === 1) {
                ctx.globalAlpha = .85 * power; ctx.fillStyle = L.color;
                ctx.beginPath(); ctx.arc(hit[0], hit[1], 1.8 * pixel, 0, TAU); ctx.fill();
              }
            }
          }
          ctx.fillStyle = L.shadow;
          ctx.globalAlpha = .38 * power;
          ctx.fill(soft);
          ctx.globalAlpha = power;
          ctx.fill(solid);
        });

        groups.forEach((group, index) => {
          const light = lights[index];
          const tint = light ? ease(time, ...light.tint) * out : 0;
          const path = new Path2D();
          for (const p of group) dot(path, P(p.x, p.y, p.z));
          ctx.fillStyle = light ? mixColor(ink, light.color, tint) : ink;
          ctx.globalAlpha = mix(.49, .42, tint);
          ctx.fill(path);
        });

        // A bright core and a short falloff keep the light local to the emitter.
        for (const {position, color, opacity} of lamps) {
          ctx.save(); ctx.translate(...position); ctx.scale(pixel, pixel);
          ctx.globalAlpha = opacity;
          const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 14);
          glow.addColorStop(0, "#ffffff");
          glow.addColorStop(.14, "#ffffff");
          glow.addColorStop(.24, color + "ec");
          glow.addColorStop(.40, color + "72");
          glow.addColorStop(.70, color + "25");
          glow.addColorStop(1, color + "00");
          ctx.fillStyle = glow;
          ctx.fillRect(-14, -14, 28, 28);
          ctx.restore();
        }
        ctx.globalAlpha = 1;
      }


      function schedule() {
        if (!frame && visible && !document.hidden) frame = requestAnimationFrame(tick);
      }
      function tick(now) {
        frame = 0;
        if (!visible || document.hidden) { last = null; return; }
        const dt = last === null ? 0 : Math.min((now - last) / 1000, .1);
        last = now;
        if (!paused && !reduced.matches) {
          time = (time + dt) % LOOP;
          if (orbiting) clock += dt;
        }
        const follow = reduced.matches ? 1 : -Math.expm1(-dt * 14);
        yaw = mix(yaw, targetYaw, follow);
        pitch = mix(pitch, targetPitch, follow);
        draw();
        const settling = Math.abs(targetYaw - yaw) + Math.abs(targetPitch - pitch) > .0005;
        if ((!paused && !reduced.matches) || settling) schedule();
        else last = null;
      }
      function resize() {
        const rect = canvas.getBoundingClientRect();
        dpr = Math.min(devicePixelRatio || 1, 2);
        canvas.width = Math.round(rect.width * dpr);
        canvas.height = Math.round(rect.height * dpr);
        draw();
      }
      function turn(horizontal, vertical) {
        orbiting = false;
        targetYaw += horizontal;
        targetPitch += vertical;
        schedule();
      }
      canvas.onpointerdown = event => {
        if (!event.isPrimary || event.button !== 0) return;
        drag = {x: event.clientX, y: event.clientY};
        canvas.setPointerCapture(event.pointerId);
      };
      canvas.onpointermove = event => {
        if (!drag || !event.isPrimary) return;
        const rect = canvas.getBoundingClientRect();
        turn((event.clientX - drag.x) * TAU / rect.width, (event.clientY - drag.y) * .006);
        drag = {x: event.clientX, y: event.clientY};
      };
      canvas.onlostpointercapture = () => { drag = null; };
      canvas.onkeydown = event => {
        const move = {ArrowLeft: [-.1, 0], ArrowRight: [.1, 0], ArrowUp: [0, -.04], ArrowDown: [0, .04]}[event.key];
        if (move) { event.preventDefault(); turn(...move); }
        else if (event.code === "Space") {
          event.preventDefault();
          if (!event.repeat) { paused = !paused; last = null; schedule(); }
        }
      };
      new ResizeObserver(resize).observe(canvas);
      new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; last = null; schedule(); }).observe(canvas);
      document.addEventListener("visibilitychange", () => { last = null; schedule(); });
      reduced.addEventListener("change", () => { if (reduced.matches) { time = END; draw(); } });
      resize();
    }
  }
  customElements.define("pfad-projection", Projection);
})();
