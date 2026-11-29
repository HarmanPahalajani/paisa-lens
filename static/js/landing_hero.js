/* Hero analytics background (hero-70 inspired) + smooth lerp cursor field (hero-46 inspired) */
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

  // Analytics background + fine-pointer cursor ring canvas
  const hero = document.getElementById("heroSection");
  const canvas = document.getElementById("heroAnalyticsCanvas");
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

  // Cursor state (hero-46 lerp following, enabled only for fine pointer + hover)
  const pointer = {
    active: false,
    targetX: 0.5,
    targetY: 0.5,
    x: 0.5,
    y: 0.5,
    radius: 0,
    targetRadius: 0,
  };

  function getPalette() {
    const isDark = document.documentElement.dataset.theme === "dark";
    return isDark
      ? {
          grid: "rgba(242, 240, 234, 0.055)",
          bar: "rgba(38, 166, 131, 0.14)",
          barAlt: "rgba(67, 170, 139, 0.10)",
          line1: "rgba(38, 166, 131, 0.28)",
          line2: "rgba(169, 166, 158, 0.16)",
          ring: "rgba(38, 166, 131, 0.24)",
          ringCore: "rgba(38, 166, 131, 0.08)",
        }
      : {
          grid: "rgba(20, 20, 19, 0.05)",
          bar: "rgba(13, 122, 95, 0.09)",
          barAlt: "rgba(42, 111, 151, 0.07)",
          line1: "rgba(13, 122, 95, 0.22)",
          line2: "rgba(92, 90, 85, 0.13)",
          ring: "rgba(13, 122, 95, 0.18)",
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
    if (reducedMotion) drawFrame(0);
  }

  function drawFrame(t) {
    const pal = getPalette();
    ctx.clearRect(0, 0, width, height);

    // 1. Subtle architectural analytics grid
    const step = width < 640 ? 40 : 56;
    ctx.strokeStyle = pal.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = (width % step) * 0.5; x < width; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let y = (height % step) * 0.5; y < height; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();

    // 2. Subtle vertical cashflow bars along bottom edge
    const barCount = width < 640 ? 12 : 24;
    const barW = Math.max(8, (width / barCount) * 0.42);
    const barGap = width / barCount;
    for (let i = 0; i < barCount; i++) {
      const phase = i * 0.55;
      const norm = 0.35 + 0.3 * Math.sin(t * 0.45 + phase) + 0.2 * Math.cos(i * 1.1);
      const barH = Math.max(24, height * 0.26 * norm);
      const bx = i * barGap + (barGap - barW) * 0.5;
      const by = height - barH;
      ctx.fillStyle = i % 3 === 0 ? pal.barAlt : pal.bar;
      ctx.fillRect(bx, by, barW, barH);
    }

    // 3. Two slow, smooth analytics trend lines
    const drawCurve = (strokeColor, amp, freq, speed, yBase) => {
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      const samples = 48;
      for (let i = 0; i <= samples; i++) {
        const px = (i / samples) * width;
        const wave =
          Math.sin(i * freq + t * speed) * amp +
          Math.cos(i * freq * 0.5 - t * speed * 0.7) * (amp * 0.45);
        const py = height * yBase + wave;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    };

    drawCurve(pal.line1, height * 0.055, 0.18, 0.35, 0.64);
    drawCurve(pal.line2, height * 0.04, 0.14, 0.22, 0.42);

    // 4. Cursor interaction ring field (fine pointer only, lerp-smoothed)
    if (finePointer && !reducedMotion && pointer.radius > 1) {
      const cx = pointer.x * width;
      const cy = pointer.y * height;

      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, pointer.radius * 1.35);
      grad.addColorStop(0, pal.ringCore);
      grad.addColorStop(0.65, pal.ringCore);
      grad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, pointer.radius * 1.35, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = pal.ring;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(cx, cy, pointer.radius * 0.68, 0, Math.PI * 2);
      ctx.stroke();
    }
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
      // Smooth lerp following (hero-46 CURSOR_LERP = 0.12)
      pointer.x += (pointer.targetX - pointer.x) * 0.12;
      pointer.y += (pointer.targetY - pointer.y) * 0.12;
      pointer.radius += (pointer.targetRadius - pointer.radius) * 0.1;
    }

    drawFrame(time);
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
        pointer.targetX = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
        pointer.targetY = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
        pointer.targetRadius = Math.min(width, height) * 0.22;
        pointer.active = true;
      },
      { passive: true }
    );
    hero.addEventListener("pointerleave", () => {
      pointer.active = false;
      pointer.targetRadius = 0;
    });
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

  window.addEventListener("paisaLensThemeChange", () => drawFrame(time));
  window.addEventListener("resize", resize);

  resize();
  drawFrame(0);
  startLoop();
})();
