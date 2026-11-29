/* 3D interactive letters + animated analytics backdrop + smooth lerp cursor field */
(() => {
  const menuBtn = document.getElementById("mobileMenuBtn");
  const mobileDrawer = document.getElementById("mobileDrawer");
  if (menuBtn && mobileDrawer) {
    menuBtn.addEventListener("click", () => {
      const open = mobileDrawer.classList.toggle("is-open");
      menuBtn.setAttribute("aria-expanded", open ? "true" : "false");
    });
    mobileDrawer.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => {
        mobileDrawer.classList.remove("is-open");
        menuBtn.setAttribute("aria-expanded", "false");
      });
    });
  }

  // Scroll-reveal observer for lower sections
  const revealItems = document.querySelectorAll(".reveal-item");
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    revealItems.forEach((el) => io.observe(el));
  } else {
    revealItems.forEach((el) => el.classList.add("is-visible"));
  }

  const hero = document.getElementById("heroSection");
  const canvas = document.getElementById("heroAnalyticsCanvas");
  const letters = Array.from(document.querySelectorAll("#heroTitle3D .letter-3d"));
  if (!hero || !canvas) return;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  let width = 0;
  let height = 0;
  let dpr = 1;
  let rafId = 0;
  let isHeroVisible = true;
  let isTabVisible = !document.hidden;
  let time = 0;

  // Pointer tracking (used for both letter physics and background parallax on fine pointer)
  const pointer = {
    inside: false,
    clientX: 0,
    clientY: 0,
    normX: 0.5,
    normY: 0.5,
    lerpX: 0.5,
    lerpY: 0.5,
    ringRadius: 0,
    targetRingRadius: 0,
    touchPulse: 0,
    touchCenterIdx: 4,
  };

  // Per-letter spring/lerp physics state
  const letterStates = letters.map((el, idx) => ({
    el,
    idx,
    cx: 0,
    cy: 0,
    rx: 0,
    ry: 0,
    lift: 0,
    scale: 1,
    prox: 0,
  }));

  function measureLetters() {
    letterStates.forEach((st) => {
      const r = st.el.getBoundingClientRect();
      st.cx = r.left + r.width * 0.5;
      st.cy = r.top + r.height * 0.5;
    });
  }

  function getPalette() {
    const isDark = document.documentElement.dataset.theme === "dark";
    return isDark
      ? {
          grid: "rgba(242, 240, 234, 0.06)",
          bar: "rgba(38, 166, 131, 0.16)",
          barAlt: "rgba(56, 189, 248, 0.11)",
          line1: "rgba(52, 211, 153, 0.42)",
          line2: "rgba(56, 189, 248, 0.28)",
          dotGlow: "rgba(52, 211, 153, 0.9)",
          dotAltGlow: "rgba(56, 189, 248, 0.85)",
          ring: "rgba(52, 211, 153, 0.28)",
          ringCore: "rgba(52, 211, 153, 0.09)",
        }
      : {
          grid: "rgba(20, 20, 19, 0.055)",
          bar: "rgba(13, 122, 95, 0.11)",
          barAlt: "rgba(42, 111, 151, 0.08)",
          line1: "rgba(13, 122, 95, 0.30)",
          line2: "rgba(42, 111, 151, 0.22)",
          dotGlow: "rgba(13, 122, 95, 0.85)",
          dotAltGlow: "rgba(42, 111, 151, 0.78)",
          ring: "rgba(13, 122, 95, 0.22)",
          ringCore: "rgba(13, 122, 95, 0.06)",
        };
  }

  function resize() {
    const rect = hero.getBoundingClientRect();
    width = Math.max(300, rect.width);
    height = Math.max(360, rect.height);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    measureLetters();
    if (reducedMotion) drawBackground(1.5);
  }

  function easeOutCubic(x) {
    return 1 - Math.pow(1 - x, 3);
  }

  function drawBackground(t) {
    const pal = getPalette();
    ctx.clearRect(0, 0, width, height);

    const parallaxX = finePointer && !reducedMotion ? (pointer.lerpX - 0.5) * 18 : 0;
    const parallaxY = finePointer && !reducedMotion ? (pointer.lerpY - 0.5) * 12 : 0;

    // 1. Slowly drifting & pulsing architectural analytics grid
    const step = width < 640 ? 40 : 54;
    const driftX = reducedMotion ? 0 : (t * 7) % step;
    const driftY = reducedMotion ? 0 : (t * 4) % step;
    ctx.strokeStyle = pal.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = -step + driftX + parallaxX * 0.35; x < width + step; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let y = -step + driftY + parallaxY * 0.35; y < height + step; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();

    // 2. Staggered growing bars + continuous subtle breathing
    const barCount = width < 640 ? 12 : 24;
    const barW = Math.max(8, (width / barCount) * 0.42);
    const barGap = width / barCount;
    for (let i = 0; i < barCount; i++) {
      const enterProgress = reducedMotion
        ? 1
        : easeOutCubic(Math.min(1, Math.max(0, (t - i * 0.025) / 0.75)));
      const breath = reducedMotion
        ? 0
        : Math.sin(t * 0.95 + i * 0.65) * 0.09 + Math.cos(t * 0.5 + i * 1.1) * 0.05;
      const baseRatio = 0.25 + 0.34 * (0.5 + 0.5 * Math.sin(i * 0.85 + 0.7));
      const barH = Math.max(18, height * 0.3 * (baseRatio + breath) * enterProgress);
      const bx = i * barGap + (barGap - barW) * 0.5 + parallaxX * 0.5;
      const by = height - barH + parallaxY * 0.25;
      ctx.fillStyle = i % 3 === 0 ? pal.barAlt : pal.bar;
      ctx.fillRect(bx, by, barW, barH);
    }

    // 3. Self-drawing looping line charts + travelling glowing data points
    const drawAnimatedLine = (strokeColor, dotColor, amp, freq, speed, yBase, phaseOffset) => {
      const cycle = reducedMotion ? 0.6 : ((t * 0.11 + phaseOffset) % 1);
      // Draw from 0..0.48, hold 0.48..0.85, fade out 0.85..1.0
      const drawFrac = cycle < 0.48 ? easeOutCubic(cycle / 0.48) : 1;
      const alpha = cycle > 0.85 ? 1 - (cycle - 0.85) / 0.15 : 1;

      ctx.save();
      ctx.globalAlpha = Math.max(0.08, alpha);
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 1.75;
      ctx.beginPath();

      const samples = 64;
      const maxIdx = Math.max(2, Math.floor(samples * drawFrac));
      let headX = 0;
      let headY = 0;

      for (let i = 0; i <= maxIdx; i++) {
        const px = (i / samples) * width + parallaxX * 0.8;
        const wave =
          Math.sin(i * freq + t * speed) * amp +
          Math.cos(i * freq * 0.55 - t * speed * 0.65) * (amp * 0.45);
        const py = height * yBase + wave + parallaxY * 0.8;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
        headX = px;
        headY = py;
      }
      ctx.stroke();

      // Glowing data point travelling along the drawn curve
      if (!reducedMotion && drawFrac > 0.05) {
        const dotGrad = ctx.createRadialGradient(headX, headY, 0, headX, headY, 12);
        dotGrad.addColorStop(0, dotColor);
        dotGrad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = dotGrad;
        ctx.beginPath();
        ctx.arc(headX, headY, 12, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = dotColor;
        ctx.beginPath();
        ctx.arc(headX, headY, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };

    drawAnimatedLine(pal.line1, pal.dotGlow, height * 0.06, 0.14, 0.42, 0.66, 0.0);
    drawAnimatedLine(pal.line2, pal.dotAltGlow, height * 0.045, 0.11, 0.28, 0.4, 0.35);

    // 4. Cursor halo on fine pointer devices
    if (finePointer && !reducedMotion && pointer.ringRadius > 1) {
      const cx = pointer.lerpX * width;
      const cy = pointer.lerpY * height;
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, pointer.ringRadius * 1.35);
      grad.addColorStop(0, pal.ringCore);
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, pointer.ringRadius * 1.35, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = pal.ring;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(cx, cy, pointer.ringRadius * 0.62, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function updateLetters(t) {
    if (reducedMotion || !letterStates.length) return;

    if (!finePointer) {
      // Touch / mobile: gentle continuous idle wave + subtle touch pulse
      pointer.touchPulse = Math.max(0, pointer.touchPulse - 0.025);
      letterStates.forEach((st) => {
        const wave = Math.sin(t * 1.35 + st.idx * 0.55);
        const touchDist = Math.abs(st.idx - pointer.touchCenterIdx);
        const touchBoost = pointer.touchPulse * Math.max(0, 1 - touchDist / 3.2);

        const targetLift = wave * 3.5 + touchBoost * 10;
        const targetRx = Math.cos(t * 1.1 + st.idx * 0.5) * 6 + touchBoost * 10;
        const targetRy = wave * 7;
        const targetScale = 1 + touchBoost * 0.06;

        st.lift += (targetLift - st.lift) * 0.1;
        st.rx += (targetRx - st.rx) * 0.1;
        st.ry += (targetRy - st.ry) * 0.1;
        st.scale += (targetScale - st.scale) * 0.1;

        st.el.style.transform = `translate3d(0, ${-st.lift.toFixed(2)}px, 0) rotateX(${st.rx.toFixed(
          2
        )}deg) rotateY(${st.ry.toFixed(2)}deg) scale(${st.scale.toFixed(3)})`;

        const active = touchBoost > 0.25 || wave > 0.72;
        st.el.classList.toggle("is-active", active && st.idx % 2 === 0);
        st.el.classList.toggle("is-active-alt", active && st.idx % 2 === 1);
      });
      return;
    }

    // Desktop fine pointer: smooth distance-based 3D cursor proximity physics
    const maxDist = Math.max(180, Math.min(280, width * 0.22));
    letterStates.forEach((st) => {
      let targetRx = 0;
      let targetRy = 0;
      let targetLift = 0;
      let targetScale = 1;
      let targetProx = 0;

      if (pointer.inside) {
        const dx = pointer.clientX - st.cx;
        const dy = pointer.clientY - st.cy;
        const dist = Math.hypot(dx, dy);
        if (dist < maxDist) {
          targetProx = Math.pow(1 - dist / maxDist, 1.45);
          targetLift = targetProx * 14;
          targetScale = 1 + targetProx * 0.085;
          targetRy = Math.max(-22, Math.min(22, (dx / maxDist) * 26 * targetProx));
          targetRx = Math.max(-20, Math.min(20, (-dy / maxDist) * 24 * targetProx));
        }
      }

      const ease = 0.14;
      st.rx += (targetRx - st.rx) * ease;
      st.ry += (targetRy - st.ry) * ease;
      st.lift += (targetLift - st.lift) * ease;
      st.scale += (targetScale - st.scale) * ease;
      st.prox += (targetProx - st.prox) * ease;

      st.el.style.transform = `translate3d(0, ${-st.lift.toFixed(2)}px, 0) rotateX(${st.rx.toFixed(
        2
      )}deg) rotateY(${st.ry.toFixed(2)}deg) scale(${st.scale.toFixed(3)})`;

      const isNear = st.prox > 0.28;
      st.el.classList.toggle("is-active", isNear && st.idx % 2 === 0);
      st.el.classList.toggle("is-active-alt", isNear && st.idx % 2 === 1);
    });
  }

  let lastTs = 0;
  function loop(ts) {
    if (!isHeroVisible || !isTabVisible || reducedMotion) {
      rafId = 0;
      return;
    }
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    time += dt;

    if (finePointer) {
      pointer.lerpX += (pointer.normX - pointer.lerpX) * 0.12;
      pointer.lerpY += (pointer.normY - pointer.lerpY) * 0.12;
      pointer.ringRadius += (pointer.targetRingRadius - pointer.ringRadius) * 0.1;
    }

    drawBackground(time);
    updateLetters(time);
    rafId = requestAnimationFrame(loop);
  }

  function startLoop() {
    if (!rafId && !reducedMotion && isHeroVisible && isTabVisible) {
      lastTs = 0;
      rafId = requestAnimationFrame(loop);
    }
  }

  if (finePointer && !reducedMotion) {
    hero.addEventListener(
      "pointermove",
      (e) => {
        if (e.pointerType && e.pointerType !== "mouse" && e.pointerType !== "pen") return;
        const rect = hero.getBoundingClientRect();
        pointer.clientX = e.clientX;
        pointer.clientY = e.clientY;
        pointer.normX = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
        pointer.normY = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
        pointer.targetRingRadius = Math.min(width, height) * 0.2;
        pointer.inside = true;
      },
      { passive: true }
    );
    hero.addEventListener("pointerleave", () => {
      pointer.inside = false;
      pointer.targetRingRadius = 0;
    });
  } else if (!reducedMotion) {
    // Touch response for mobile/tablet
    hero.addEventListener(
      "touchstart",
      (e) => {
        const touch = e.touches?.[0];
        if (!touch || !letterStates.length) return;
        let closest = 0;
        let bestD = Infinity;
        letterStates.forEach((st, idx) => {
          const d = Math.abs(touch.clientX - st.cx);
          if (d < bestD) {
            bestD = d;
            closest = idx;
          }
        });
        pointer.touchCenterIdx = closest;
        pointer.touchPulse = 1;
      },
      { passive: true }
    );
  }

  if ("IntersectionObserver" in window) {
    const heroObserver = new IntersectionObserver(
      (entries) => {
        isHeroVisible = entries[0]?.isIntersecting ?? true;
        if (isHeroVisible) startLoop();
      },
      { threshold: 0.02 }
    );
    heroObserver.observe(hero);
  }

  document.addEventListener("visibilitychange", () => {
    isTabVisible = !document.hidden;
    if (isTabVisible) startLoop();
  });

  window.addEventListener("paisaLensThemeChange", () => drawBackground(time));
  window.addEventListener("resize", resize);
  window.addEventListener("scroll", measureLetters, { passive: true });

  resize();
  drawBackground(0.9);
  startLoop();
})();
