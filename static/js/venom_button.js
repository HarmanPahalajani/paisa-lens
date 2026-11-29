/* Vanilla JS port of OriginKit VenomButton (WebGL SDF goo + Verlet strands, native cursor preset) */
(() => {
  const MS = 7;
  const NP = 12;
  const MSPK = 8;
  const MDROP = 6;

  const NATIVE_GRIPS = [
    [0, 0],
    [5, 7],
    [-4, 6],
    [8, 13],
    [-2, 12],
    [3, 3],
    [6, 18],
    [0, 16],
  ];

  const VERT = `attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;

  const FRAG = `precision highp float;
uniform vec2 uRes;
uniform float uDpr;
uniform vec4 uPill;
uniform vec4 uPts[${MS * NP}];
uniform vec4 uBox[${MS}];
uniform float uCount;
uniform vec4 uSpk[${MSPK}];
uniform vec4 uSpkR[${MSPK}];
uniform vec4 uDrop[${MDROP}];
uniform vec4 uMound;
uniform vec2 uMoundR;
uniform float uLean;
uniform vec3 uBase;
uniform vec3 uShine;
uniform float uRim;
uniform float uGlint;
uniform float uShadow;

vec2 smin(vec2 a, vec2 b, float k){
  float h = clamp(0.5 + 0.5 * (b.x - a.x) / k, 0.0, 1.0);
  return vec2(mix(b.x, a.x, h) - k * h * (1.0 - h), mix(b.y, a.y, h));
}
float cone(vec2 p, vec2 a, vec2 b, float ra, float rb, out float r){
  vec2 pb = b - a;
  p -= a;
  float h = dot(pb, pb);
  float t = clamp(dot(p, pb) / (h + 1e-4), 0.0, 1.0);
  r = mix(ra, rb, t);
  float bb = ra - rb;
  if (h <= bb * bb + 1e-3) {
    return ra > rb ? length(p) - ra : length(p - pb) - rb;
  }
  vec2 q = vec2(dot(p, vec2(pb.y, -pb.x)), dot(p, pb)) / h;
  q.x = abs(q.x);
  vec2 c = vec2(sqrt(h - bb * bb), bb);
  float k = c.x * q.y - c.y * q.x;
  float m = dot(c, q);
  float n = dot(q, q);
  if (k < 0.0) return sqrt(h * n) - ra;
  if (k > c.x) return sqrt(h * (n + 1.0 - 2.0 * q.y)) - rb;
  return m - ra;
}
vec2 field(vec2 p){
  float rr = uPill.w * 0.5;
  vec2 c = vec2(uPill.x + uPill.z * 0.5, uPill.y + rr);
  float a = max(0.0, uPill.z * 0.5 - rr);
  vec2 q = p - c;
  vec2 body = vec2(length(q - vec2(clamp(q.x, -a, a), 0.0)) - rr, rr);
  float r;
  if (uMoundR.x > 0.01) {
    float dm = cone(p, uMound.xy, uMound.zw, uMoundR.x, uMoundR.y, r);
    body = smin(body, vec2(dm, rr), 14.0);
  }
  vec2 st = vec2(1e5, 2.0);
  for (int s = 0; s < ${MS}; s++) {
    if (float(s) >= uCount) break;
    vec4 bx = uBox[s];
    vec2 ob = max(max(bx.xy - p, p - bx.zw), 0.0);
    if (dot(ob, ob) > 400.0) continue;
    vec2 one = vec2(1e5, 2.0);
    for (int i = 0; i < ${NP - 1}; i++) {
      vec4 A = uPts[s * ${NP} + i];
      vec4 B = uPts[s * ${NP} + i + 1];
      if (length(p - (A.xy + B.xy) * 0.5) - 0.5 * length(B.xy - A.xy) - max(A.z, B.z) > one.x) continue;
      float d = cone(p, A.xy, B.xy, A.z, B.z, r);
      if (d < one.x) one = vec2(d, r + 0.3);
    }
    st = smin(st, one, 3.5);
  }
  for (int k = 0; k < ${MSPK}; k++) {
    if (uSpkR[k].y < 0.5) continue;
    float d = cone(p, uSpk[k].xy, uSpk[k].zw, uSpkR[k].x, 0.35, r);
    st = smin(st, vec2(d, r + 1.0), 3.0);
  }
  for (int k = 0; k < ${MDROP}; k++) {
    if (uDrop[k].w < 0.5) continue;
    st = smin(st, vec2(length(p - uDrop[k].xy) - uDrop[k].z, uDrop[k].z), 5.0);
  }
  vec2 res = smin(body, st, 11.0);
  res.y = max(res.y, body.y * clamp(-body.x / 6.0, 0.0, 1.0));
  return res;
}
float dist(vec2 p){ return field(p).x; }

float env(vec3 R){
  R.x += uLean * 0.18;
  float up = -R.y;
  float e = 0.015;
  e += smoothstep(0.3, 0.5, up) * smoothstep(0.75, 0.55, up) * smoothstep(0.8, 0.5, abs(R.x)) * 2.6;
  e += smoothstep(0.8, 0.95, up) * 0.6;
  e += smoothstep(-0.5, -0.7, R.x) * smoothstep(0.5, 0.25, abs(R.y)) * 1.1;
  e += smoothstep(0.6, 0.85, R.x) * smoothstep(0.6, 0.2, abs(R.y)) * 0.5;
  e += smoothstep(0.25, 0.7, R.y) * 1.25;
  return e;
}

void main(){
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uDpr;
  vec2 f = field(p);
  float d = f.x;
  float aa = clamp(0.5 - d * uDpr, 0.0, 1.0);

  float sh = 0.0;
  if (aa < 1.0 && uShadow > 0.0 && d < 30.0) {
    float ds = dist(p - vec2(2.0, 9.0));
    sh = (1.0 - smoothstep(-4.0, 16.0, ds)) * uShadow;
  }

  vec3 col = vec3(0.0);
  if (aa > 0.0) {
    float B = max(f.y, 0.8);
    float s = clamp(-d, 0.0, B);
    float z = sqrt(max(1e-3, s * (2.0 * B - s)));
    float slope = min((B - s) / z, 6.0);
    float e = 0.5;
    vec2 g = vec2(dist(p + vec2(e, 0.0)) - d, dist(p + vec2(0.0, e)) - d);
    g = length(g) > 1e-6 ? normalize(g) : vec2(0.0);
    vec3 n = normalize(vec3(g * slope, 1.0));
    vec3 R = reflect(vec3(0.0, 0.0, -1.0), n);
    float fres = 0.05 + 0.95 * pow(1.0 - max(n.z, 0.0), 3.0);
    col = uBase + min(env(R) * fres * uRim, 1.0) * uShine;
    col += pow(max(dot(R, normalize(vec3(-0.35, -0.75, 0.56))), 0.0), 70.0) * 1.2 * uGlint;
    col += pow(max(dot(R, normalize(vec3(0.55, -0.35, 0.76))), 0.0), 140.0) * 0.55 * uGlint;
  }
  float alpha = aa + (1.0 - aa) * sh;
  gl_FragColor = vec4(col * aa, alpha);
}`;

  function hexToRgb(hex, fallback) {
    const m = /^#?([0-9a-f]{6})$/i.exec((hex || "").trim());
    if (!m) return fallback;
    const n = parseInt(m[1], 16);
    return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
  }

  function initVenomButton() {
    const stage = document.getElementById("venomStage");
    const btn = document.getElementById("tryNowBtn");
    const glc = document.getElementById("venomGlCanvas");
    if (!stage || !btn || !glc) return;

    const reduced = !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const finePointer = !!window.matchMedia?.("(hover: hover) and (pointer: fine)").matches;

    const gl = glc.getContext("webgl", { premultipliedAlpha: true, antialias: false, alpha: true });
    let prog = null;
    if (gl) {
      const sh = (t, src) => {
        const s = gl.createShader(t);
        if (!s) return null;
        gl.shaderSource(s, src);
        gl.compileShader(s);
        return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
      };
      const vs = sh(gl.VERTEX_SHADER, VERT);
      const fs = sh(gl.FRAGMENT_SHADER, FRAG);
      const p = gl.createProgram();
      if (p && vs && fs) {
        gl.attachShader(p, vs);
        gl.attachShader(p, fs);
        gl.linkProgram(p);
        if (gl.getProgramParameter(p, gl.LINK_STATUS)) prog = p;
      }
    }

    if (!gl || !prog) {
      stage.classList.add("is-fallback");
      return;
    }

    gl.useProgram(prog);
    const uni = (n) => gl.getUniformLocation(prog, n);
    const U = {
      uRes: uni("uRes"),
      uDpr: uni("uDpr"),
      uPill: uni("uPill"),
      uPts: uni("uPts"),
      uBox: uni("uBox"),
      uCount: uni("uCount"),
      uSpk: uni("uSpk"),
      uSpkR: uni("uSpkR"),
      uDrop: uni("uDrop"),
      uMound: uni("uMound"),
      uMoundR: uni("uMoundR"),
      uLean: uni("uLean"),
      uBase: uni("uBase"),
      uShine: uni("uShine"),
      uRim: uni("uRim"),
      uGlint: uni("uGlint"),
      uShadow: uni("uShadow"),
    };

    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    const aLoc = gl.getAttribLocation(prog, "a");
    gl.enableVertexAttribArray(aLoc);
    gl.vertexAttribPointer(aLoc, 2, gl.FLOAT, false, 0, 0);

    const quadData = new Float32Array(8);
    const pts = new Float32Array(MS * NP * 4);
    const box = new Float32Array(MS * 4);
    const spk = new Float32Array(MSPK * 4);
    const spkR = new Float32Array(MSPK * 4);
    const drp = new Float32Array(MDROP * 4);

    let w = 0;
    let h = 0;
    let dpr = 1;
    let lastGlKey = "";
    let pressed = false;
    let press = 1;
    let pressV = 0;

    const pill = { x: 0, y: 0, w: 0, h: 0, r: 0, ls: 0, P: 1 };
    function measure() {
      const bw = btn.offsetWidth;
      const bh = btn.offsetHeight;
      pill.w = bw * press;
      pill.h = bh * press;
      pill.x = btn.offsetLeft + (bw - pill.w) / 2;
      pill.y = btn.offsetTop + (bh - pill.h) / 2;
      pill.r = pill.h / 2;
      pill.ls = Math.max(0, pill.w - pill.h);
      pill.P = 2 * pill.ls + 2 * Math.PI * pill.r || 1;
    }

    function at(s) {
      const { x, y, w: W, h: H, r, ls, P } = pill;
      s = ((s % P) + P) % P;
      if (s < ls) return { x: x + r + s, y, nx: 0, ny: -1 };
      s -= ls;
      if (s < Math.PI * r) {
        const a = -Math.PI / 2 + s / r;
        return { x: x + W - r + Math.cos(a) * r, y: y + r + Math.sin(a) * r, nx: Math.cos(a), ny: Math.sin(a) };
      }
      s -= Math.PI * r;
      if (s < ls) return { x: x + W - r - s, y: y + H, nx: 0, ny: 1 };
      s -= ls;
      const a = Math.PI / 2 + s / r;
      return { x: x + r + Math.cos(a) * r, y: y + r + Math.sin(a) * r, nx: Math.cos(a), ny: Math.sin(a) };
    }

    function nearest(qx, qy) {
      const { x, w: W, r, ls } = pill;
      const cy = pill.y + r;
      const cx = Math.max(x + r, Math.min(x + W - r, qx));
      const dist = Math.hypot(qx - cx, qy - cy) - r;
      let s;
      if (qx > x + W - r) s = ls + (Math.atan2(qy - cy, qx - cx) + Math.PI / 2) * r;
      else if (qx < x + r) {
        let a = Math.atan2(qy - cy, qx - cx);
        if (a < -Math.PI / 2) a += Math.PI * 2;
        s = 2 * ls + Math.PI * r + (a - Math.PI / 2) * r;
      } else s = qy < cy ? qx - (x + r) : ls + Math.PI * r + (x + W - r - qx);
      return { s, dist };
    }

    function loopDiff(a, b) {
      const P = pill.P;
      let d = (b - a) % P;
      if (d > P / 2) d -= P;
      if (d < -P / 2) d += P;
      return d;
    }

    function fit() {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = stage.offsetWidth;
      h = stage.offsetHeight;
      glc.width = Math.max(1, Math.round(w * dpr));
      glc.height = Math.max(1, Math.round(h * dpr));
      gl.viewport(0, 0, glc.width, glc.height);
      lastGlKey = "";
      measure();
    }

    const ptr = { x: -999, y: -999, inside: false };
    const place = (e) => {
      const rect = stage.getBoundingClientRect();
      ptr.x = e.clientX - rect.left;
      ptr.y = e.clientY - rect.top;
      ptr.inside = ptr.x >= 0 && ptr.y >= 0 && ptr.x <= w && ptr.y <= h;
    };

    if (finePointer && !reduced) {
      stage.addEventListener("pointermove", place, { passive: true });
      stage.addEventListener("pointerleave", () => {
        ptr.inside = false;
      });
    }
    btn.addEventListener("pointerdown", () => {
      if (!reduced) pressed = true;
    });
    window.addEventListener("pointerup", () => {
      pressed = false;
    });
    window.addEventListener("pointercancel", () => {
      pressed = false;
    });
    btn.addEventListener("keydown", (e) => {
      if ((e.key === " " || e.key === "Enter") && !reduced) pressed = true;
    });
    btn.addEventListener("keyup", () => {
      pressed = false;
    });
    btn.addEventListener("blur", () => {
      pressed = false;
    });

    let mode = "idle";
    let grow = 0;
    let seekF = 0;
    let list = [];
    const spikes = [];
    let near = { s: 0, dist: 999 };
    let mound = 0;
    let moundV = 0;
    let moundS = 0;
    let moundDir = { x: 0, y: 1 };
    let lean = 0;

    function spawn() {
      list = [];
      const main = 6;
      const root = at(near.s);
      for (let k = 0; k < main; k++) {
        list.push({
          x: new Float32Array(NP).fill(root.x),
          y: new Float32Array(NP).fill(root.y),
          px: new Float32Array(NP).fill(root.x),
          py: new Float32Array(NP).fill(root.y),
          spread: (k / (main - 1)) * 2 - 1 + (Math.random() - 0.5) * 0.15,
          s: near.s,
          slack: 1.04 + Math.random() * 0.12,
          width: 0.8 + Math.random() * 0.4,
          grip: NATIVE_GRIPS[k % NATIVE_GRIPS.length],
          reachK: 0.55 + Math.random() * 0.35,
          ex: root.x,
          ey: root.y,
          follow: 10 + Math.random() * 7,
          seg: 0,
          phase: Math.random() * 10,
        });
      }
      grow = 0;
      mode = "seek";
    }

    function snap(violent) {
      if (mode === "idle" || mode === "snap") return;
      mode = "snap";
      if (!violent) return;
      moundV -= 90;
      const seen = new Set();
      for (const st of list) {
        const key = Math.round(st.s / 8);
        if (seen.has(key) || spikes.length >= MSPK) continue;
        seen.add(key);
        spikes.push({
          s: st.s,
          tilt: (Math.random() - 0.5) * 0.8,
          len: 10 + Math.random() * 14,
          age: 0,
          life: 1.1 + Math.random() * 0.5,
        });
      }
    }

    let raf = 0;
    let prev = -1;
    let t0 = -1;

    function draw(now) {
      if (document.hidden) {
        raf = requestAnimationFrame(draw);
        return;
      }
      const dt = prev < 0 ? 0 : Math.min(0.033, (now - prev) / 1000);
      prev = now;
      if (t0 < 0) t0 = now;
      if (!w || !h) {
        raf = requestAnimationFrame(draw);
        return;
      }

      const isDark = document.documentElement.dataset.theme === "dark";
      const goo = isDark ? hexToRgb("#0891B2", [0.03, 0.57, 0.70]) : hexToRgb("#2457FF", [0.14, 0.34, 1.0]);
      const shine = isDark ? hexToRgb("#67E8F9", [0.4, 0.91, 0.98]) : hexToRgb("#6B8EFF", [0.42, 0.56, 1.0]);

      const pressTo = pressed ? 0.97 : 1;
      for (let i = 0; i < 4; i++) {
        const q = dt / 4;
        pressV += (420 * (pressTo - press) - 18 * pressV) * q;
        press += pressV * q;
      }
      if (Math.abs(press - 1) < 1e-4 && Math.abs(pressV) < 1e-3) {
        press = 1;
        pressV = 0;
      }
      const tr = press === 1 ? "" : `scale(${press})`;
      if (btn.style.transform !== tr) btn.style.transform = tr;
      measure();

      const time = (now - t0) / 1000;
      const present = finePointer && ptr.inside && !reduced;
      near = nearest(ptr.x, ptr.y);
      const D = Math.max(0, near.dist);
      const sn = 180;
      const rc = 88;
      const rl = 165;
      const cx = pill.x + pill.w / 2;
      lean += ((present ? Math.max(-1, Math.min(1, (ptr.x - cx) / (pill.w * 1.4))) : 0) - lean) * Math.min(1, dt * 4);

      if (!reduced) {
        if (mode === "idle" && present && D < sn) spawn();
        else if (mode === "snap" && present && D < sn) mode = "seek";
        else if (mode === "seek" && (!present || D > sn + 20)) snap(false);
        else if (mode === "seek" && D < rc) {
          mode = "grow";
          grow = 0;
        } else if ((mode === "grow" || mode === "hold") && (!present || D > rl)) snap(true);
      }

      const holding = mode === "hold" || mode === "grow";
      const seeking = mode === "seek";
      const fT = seeking ? Math.max(0, Math.min(1, (sn - D) / Math.max(1, sn - rc))) : holding ? 1 : 0;
      seekF += (fT - seekF) * Math.min(1, dt * 5);
      const stretch = holding ? Math.min(1, D / Math.max(1, rl)) : 0;
      if (mode === "grow") {
        grow = Math.min(1, grow + dt / 0.3);
        if (grow >= 1) mode = "hold";
      }

      const spreadPx = Math.max(14, Math.min(pill.w * 0.3, D * 0.4 + 14)) * (seeking ? 0.65 : 1);
      let alive = 0;
      for (const st of list) {
        const target = near.s + st.spread * spreadPx;
        st.s += loopDiff(st.s, target) * Math.min(1, dt * (mode === "snap" ? 1.5 : 6));
        const root = at(st.s);
        const rx = root.x - root.nx * 3;
        const ry = root.y - root.ny * 3;
        let pinTip = false;
        const gx = ptr.x + st.grip[0];
        const gy = ptr.y + st.grip[1];

        if (seeking) {
          const vx = gx - rx;
          const vy = gy - ry;
          const vl = Math.hypot(vx, vy) || 1;
          const ease = seekF * seekF * (3 - 2 * seekF);
          const len = Math.max(3, vl * st.reachK * 0.82 * ease);
          const sway = Math.sin(time * 2.7 + st.phase) * (3 + 7 * ease);
          const tx = rx + (vx / vl) * len - (vy / vl) * sway;
          const ty = ry + (vy / vl) * len + (vx / vl) * sway;
          const k = 1 - Math.exp(-dt * 6);
          st.ex += (tx - st.ex) * k;
          st.ey += (ty - st.ey) * k;
          pinTip = true;
          st.seg = (Math.hypot(st.ex - rx, st.ey - ry) * (st.slack + 0.06)) / (NP - 1);
        } else if (holding) {
          const k = 1 - Math.exp(-dt * (mode === "grow" ? 20 + st.follow : st.follow * 1.4));
          st.ex += (gx - st.ex) * k;
          st.ey += (gy - st.ey) * k;
          pinTip = true;
          st.seg = (Math.hypot(st.ex - rx, st.ey - ry) * st.slack) / (NP - 1);
        } else {
          st.seg *= Math.exp(-dt * 5.5);
          if (st.seg * (NP - 1) > 1.5) alive++;
        }

        const damp = mode === "snap" ? 0.86 : 0.92;
        for (let i = 1; i < NP; i++) {
          const vx = (st.x[i] - st.px[i]) * damp;
          const vy = (st.y[i] - st.py[i]) * damp;
          st.px[i] = st.x[i];
          st.py[i] = st.y[i];
          const mid = Math.sin((i / (NP - 1)) * Math.PI);
          const wx = Math.sin(time * 1.6 + st.phase + i * 0.55) * 14 * mid;
          const wy = Math.cos(time * 1.3 + st.phase * 1.3 + i * 0.45) * 14 * mid;
          st.x[i] += vx + wx * dt * dt;
          st.y[i] += vy + (240 + wy) * dt * dt;
        }
        st.x[0] = st.px[0] = rx;
        st.y[0] = st.py[0] = ry;
        if (pinTip) {
          st.x[NP - 1] = st.ex;
          st.y[NP - 1] = st.ey;
        }
        const len = Math.max(0.01, st.seg);
        for (let it = 0; it < 12; it++) {
          for (let i = 0; i < NP - 1; i++) {
            const dx = st.x[i + 1] - st.x[i];
            const dy = st.y[i + 1] - st.y[i];
            const d = Math.hypot(dx, dy) || 0.0001;
            const diff = (d - len) / d;
            const a = i === 0 ? 0 : 0.5;
            const b = pinTip && i + 1 === NP - 1 ? 0 : i === 0 ? 1 : 0.5;
            const m = a + b || 1;
            st.x[i] += dx * diff * (a / m);
            st.y[i] += dy * diff * (a / m);
            st.x[i + 1] -= dx * diff * (b / m);
            st.y[i + 1] -= dy * diff * (b / m);
          }
        }
      }
      if (mode === "snap" && alive === 0) {
        mode = "idle";
        list = [];
      }

      const moundTarget = holding ? 5 + 14 * stretch : seeking ? 3 + 8 * seekF : 0;
      moundV += ((moundTarget - mound) * 150 - moundV * 9) * dt;
      mound += moundV * dt;
      if (holding || seeking) {
        moundS += loopDiff(moundS, near.s) * Math.min(1, dt * 6);
        const e = at(moundS);
        const tx = ptr.x - e.x;
        const ty = ptr.y - e.y;
        const tl = Math.hypot(tx, ty) || 1;
        moundDir = { x: e.nx * 0.55 + (tx / tl) * 0.45, y: e.ny * 0.55 + (ty / tl) * 0.45 };
      }

      for (let k = spikes.length - 1; k >= 0; k--) {
        spikes[k].age += dt;
        if (spikes[k].age > spikes[k].life) spikes.splice(k, 1);
      }

      const thin = 1 - 0.5 * stretch;
      const grow2 = seeking ? 0.55 + 0.45 * seekF : 1;
      let minX = pill.x;
      let minY = pill.y;
      let maxX = pill.x + pill.w;
      let maxY = pill.y + pill.h;

      list.forEach((st, si) => {
        let bx0 = Infinity;
        let by0 = Infinity;
        let bx1 = -Infinity;
        let by1 = -Infinity;
        for (let i = 0; i < NP; i++) {
          const f = i / (NP - 1);
          let r = st.width * (3.0 - 1.9 * f) * thin * grow2;
          if (holding) r *= 1 + 0.24 * Math.sin(f * 9 - time * 6 + st.phase) * Math.sin(f * Math.PI);
          if (mode === "snap") r *= 1.15;
          const o = (si * NP + i) * 4;
          const rr = Math.max(0.55, r);
          pts[o] = st.x[i];
          pts[o + 1] = st.y[i];
          pts[o + 2] = rr;
          pts[o + 3] = 1;
          bx0 = Math.min(bx0, st.x[i] - rr);
          bx1 = Math.max(bx1, st.x[i] + rr);
          by0 = Math.min(by0, st.y[i] - rr);
          by1 = Math.max(by1, st.y[i] + rr);
        }
        box[si * 4] = bx0;
        box[si * 4 + 1] = by0;
        box[si * 4 + 2] = bx1;
        box[si * 4 + 3] = by1;
        minX = Math.min(minX, bx0);
        maxX = Math.max(maxX, bx1);
        minY = Math.min(minY, by0);
        maxY = Math.max(maxY, by1);
      });

      spk.fill(0);
      spkR.fill(0);
      spikes.forEach((sp, k) => {
        const p = sp.age / sp.life;
        const up = p < 0.15 ? 1 - Math.pow(1 - p / 0.15, 3) : p > 0.45 ? Math.max(0, 1 - (p - 0.45) / 0.55) : 1;
        const len = sp.len * (p > 0.45 ? up * up * (3 - 2 * up) : up);
        const b = at(sp.s);
        const sway = Math.sin(sp.age * 14) * Math.exp(-sp.age * 3) * 0.35;
        const ang = Math.atan2(b.ny, b.nx) + sp.tilt + sway;
        const tx = b.x + Math.cos(ang) * len;
        const ty = b.y + Math.sin(ang) * len;
        spk[k * 4] = b.x - b.nx * 2;
        spk[k * 4 + 1] = b.y - b.ny * 2;
        spk[k * 4 + 2] = tx;
        spk[k * 4 + 3] = ty;
        spkR[k * 4] = 2.6 * Math.min(1, up + 0.2);
        spkR[k * 4 + 1] = len > 0.6 ? 1 : 0;
        minX = Math.min(minX, tx);
        maxX = Math.max(maxX, tx);
        minY = Math.min(minY, ty);
        maxY = Math.max(maxY, ty);
      });

      const me = at(moundS);
      const mlen = Math.max(0, mound);
      const mr = mlen > 0.3 ? (9 + spreadPx * 0.3) * Math.min(1, mound / 6) : 0;
      const mtx = me.x + moundDir.x * mlen;
      const mty = me.y + moundDir.y * mlen;

      const shadowK = isDark ? 0.0 : 0.22;
      const still = mode === "idle" && spikes.length === 0 && mr === 0;
      const glKey = still ? [w, h, pill.x, pill.y, pill.w, pill.h, lean.toFixed(3), goo, shine, shadowK].join("|") : "";

      if (!still || glKey !== lastGlKey) {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform2f(U.uRes, glc.width, glc.height);
        gl.uniform1f(U.uDpr, dpr);
        gl.uniform4f(U.uPill, pill.x, pill.y, pill.w, pill.h);
        gl.uniform4fv(U.uPts, pts);
        gl.uniform4fv(U.uBox, box);
        gl.uniform1f(U.uCount, list.length);
        gl.uniform4fv(U.uSpk, spk);
        gl.uniform4fv(U.uSpkR, spkR);
        gl.uniform4fv(U.uDrop, drp);
        gl.uniform4f(U.uMound, me.x - me.nx * 6, me.y - me.ny * 6, mtx, mty);
        gl.uniform2f(U.uMoundR, mr, mr * 0.45);
        gl.uniform1f(U.uLean, lean);
        gl.uniform3f(U.uBase, goo[0], goo[1], goo[2]);
        gl.uniform3f(U.uShine, shine[0], shine[1], shine[2]);
        gl.uniform1f(U.uRim, 1.0);
        gl.uniform1f(U.uGlint, 1.0);
        gl.uniform1f(U.uShadow, shadowK);

        const pad = 34;
        const x0 = Math.max(0, minX - pad);
        const x1 = Math.min(w, maxX + pad);
        const y0 = Math.max(0, minY - pad);
        const y1 = Math.min(h, maxY + pad + 10);
        const X = (v) => (v / w) * 2 - 1;
        const Y = (v) => 1 - (v / h) * 2;
        quadData.set([X(x0), Y(y0), X(x1), Y(y0), X(x0), Y(y1), X(x1), Y(y1)]);
        gl.bufferData(gl.ARRAY_BUFFER, quadData, gl.DYNAMIC_DRAW);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      lastGlKey = glKey;
      raf = requestAnimationFrame(draw);
    }

    const ro = new ResizeObserver(fit);
    ro.observe(stage);
    ro.observe(btn);
    window.addEventListener("paisaLensThemeChange", () => {
      lastGlKey = "";
    });
    fit();
    raf = requestAnimationFrame(draw);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initVenomButton);
  } else {
    initVenomButton();
  }
})();
