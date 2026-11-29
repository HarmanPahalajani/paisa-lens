/* Real Three.js 3D TextGeometry letters + Single Cursor-Controlled Grid Spline Graph */
import * as THREE from "three";
import { FontLoader } from "three/addons/loaders/FontLoader.js";
import { TextGeometry } from "three/addons/geometries/TextGeometry.js";

(() => {
  // Top bar scroll state + Accessible Left Side Drawer
  const topNav = document.getElementById("topNav");
  const menuBtn = document.getElementById("menuToggleBtn");
  const sideDrawer = document.getElementById("sideDrawer");
  const drawerScrim = document.getElementById("drawerScrim");
  const mainEl = document.querySelector("main");
  const footerEl = document.querySelector("footer");

  if (topNav) {
    const syncNavScroll = () => {
      topNav.classList.toggle("is-scrolled", window.scrollY > 12);
    };
    syncNavScroll();
    window.addEventListener("scroll", syncNavScroll, { passive: true });
  }

  let isDrawerOpen = false;
  let closeTimer = 0;

  function setBackgroundInert(inertVal) {
    [mainEl, footerEl].forEach((el) => {
      if (!el) return;
      if (inertVal) el.setAttribute("inert", "");
      else el.removeAttribute("inert");
    });
  }

  function openDrawer() {
    if (!menuBtn || !sideDrawer || !drawerScrim || isDrawerOpen) return;
    clearTimeout(closeTimer);
    isDrawerOpen = true;

    const scrollbarW = Math.max(0, window.innerWidth - document.documentElement.clientWidth);
    if (scrollbarW > 0) document.body.style.paddingRight = `${scrollbarW}px`;
    document.body.style.overflow = "hidden";

    drawerScrim.hidden = false;
    sideDrawer.hidden = false;
    setBackgroundInert(true);

    requestAnimationFrame(() => {
      drawerScrim.classList.add("is-open");
      sideDrawer.classList.add("is-open");
    });

    menuBtn.setAttribute("aria-expanded", "true");
    menuBtn.setAttribute("aria-label", "Close navigation menu");

    const firstLink = sideDrawer.querySelector("a, button");
    if (firstLink) firstLink.focus({ preventScroll: true });
  }

  function closeDrawer(restoreFocus = true) {
    if (!menuBtn || !sideDrawer || !drawerScrim || !isDrawerOpen) return;
    isDrawerOpen = false;

    drawerScrim.classList.remove("is-open");
    sideDrawer.classList.remove("is-open");
    menuBtn.setAttribute("aria-expanded", "false");
    menuBtn.setAttribute("aria-label", "Open navigation menu");
    setBackgroundInert(false);

    document.body.style.overflow = "";
    document.body.style.paddingRight = "";

    closeTimer = window.setTimeout(() => {
      if (!isDrawerOpen) {
        drawerScrim.hidden = true;
        sideDrawer.hidden = true;
      }
    }, 280);

    if (restoreFocus) menuBtn.focus({ preventScroll: true });
  }

  if (menuBtn && sideDrawer && drawerScrim) {
    menuBtn.addEventListener("click", () => {
      if (isDrawerOpen) closeDrawer(true);
      else openDrawer();
    });

    drawerScrim.addEventListener("click", () => closeDrawer(true));

    sideDrawer.querySelectorAll(".drawer-link").forEach((link) => {
      link.addEventListener("click", () => closeDrawer(false));
    });

    document.addEventListener("keydown", (e) => {
      if (!isDrawerOpen) return;
      if (e.key === "Escape") {
        e.preventDefault();
        closeDrawer(true);
        return;
      }
      if (e.key === "Tab") {
        const focusables = [menuBtn, ...sideDrawer.querySelectorAll("a[href], button:not(:disabled)")];
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    });
  }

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

  // "How Paisa Lens works" sequential scroll-triggered flow
  const flowList = document.getElementById("howItWorksFlow");
  if (flowList) {
    const flowNodes = Array.from(flowList.children);
    const reducedPref = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedPref || !("IntersectionObserver" in window)) {
      flowNodes.forEach((n) => n.classList.add("is-revealed"));
    } else if (window.innerWidth >= 1200) {
      // Desktop horizontal sequence: Card -> Arrow -> Card (~2.7s total, plays ONCE)
      const flowObs = new IntersectionObserver(
        (entries) => {
          if (entries[0]?.isIntersecting) {
            flowObs.disconnect();
            let delay = 0;
            flowNodes.forEach((node) => {
              const isArrow = node.classList.contains("flow-arrow-item");
              setTimeout(() => node.classList.add("is-revealed"), delay);
              delay += isArrow ? 260 : 340;
            });
          }
        },
        { threshold: 0.30 }
      );
      flowObs.observe(flowList);
    } else {
      // Vertical flow (< 1200px): observe each step & arrow individually as user scrolls
      const stepObs = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add("is-revealed");
              stepObs.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.25 }
      );
      flowNodes.forEach((n) => stepObs.observe(n));
    }
  }

  // Side Feature Tiles: tap-to-reveal for mobile & keyboard Escape
  const tileWraps = Array.from(document.querySelectorAll(".tile-wrap"));
  tileWraps.forEach((wrap) => {
    const btn = wrap.querySelector(".feature-tile");
    if (!btn) return;
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = !wrap.classList.contains("is-open");
      tileWraps.forEach((w) => w.classList.remove("is-open"));
      if (willOpen) wrap.classList.add("is-open");
    });
  });
  document.addEventListener("click", () => {
    tileWraps.forEach((w) => w.classList.remove("is-open"));
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") tileWraps.forEach((w) => w.classList.remove("is-open"));
  });
  const hero = document.getElementById("heroSection");
  const bgCanvas = document.getElementById("heroBgCanvas");
  const stage = document.getElementById("hero3DStage");
  const canvas3D = document.getElementById("hero3DCanvas");
  const fallbackEl = document.getElementById("heroTextFallback");

  if (!hero || !stage || !canvas3D) return;

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  function showFallback() {
    canvas3D.classList.add("is-hidden");
    if (fallbackEl) fallbackEl.classList.remove("is-hidden");
  }

  // ── 1. Three.js 3D Letters Setup ──────────────────────────────────────────
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: canvas3D, antialias: true, alpha: true });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
  } catch {
    showFallback();
    return;
  }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 4, 0.1, 100);
  camera.position.set(0, 0.06, 10);

  // Bright studio lighting so vivid purple & pinkish-red bevels pop cleanly
  const ambientLight = new THREE.AmbientLight(0xffffff, 1.25);
  scene.add(ambientLight);

  const hemiLight = new THREE.HemisphereLight(0xffffff, 0xe4defc, 0.85);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xffffff, 1.75);
  keyLight.position.set(4, 7, 8);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xff3d71, 1.1);
  rimLight.position.set(-6, -2, 5);
  scene.add(rimLight);

  const wordGroup = new THREE.Group();
  scene.add(wordGroup);

  // Soft low-opacity contact shadow beneath the letters
  const shadowCanvas = document.createElement("canvas");
  shadowCanvas.width = 512;
  shadowCanvas.height = 128;
  const sCtx = shadowCanvas.getContext("2d");
  if (sCtx) {
    const grad = sCtx.createRadialGradient(256, 64, 16, 256, 64, 240);
    grad.addColorStop(0, "rgba(45, 27, 143, 0.18)");
    grad.addColorStop(0.6, "rgba(45, 27, 143, 0.06)");
    grad.addColorStop(1, "rgba(45, 27, 143, 0)");
    sCtx.fillStyle = grad;
    sCtx.fillRect(0, 0, 512, 128);
  }
  const shadowTex = new THREE.CanvasTexture(shadowCanvas);
  const shadowGeo = new THREE.PlaneGeometry(8.5, 1.4);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.55,
  });
  const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
  shadowPlane.rotation.x = -Math.PI * 0.44;
  shadowPlane.position.set(0, -0.78, -0.2);
  scene.add(shadowPlane);

  const letterMeshes = [];
  const geometries = [];
  const materials = [];
  let totalWordWidth = 6.5;

  const themeCfg = {
    restColor: new THREE.Color(0x2457ff),
    hoverColor: new THREE.Color(0xff4d6d),
    restEmissive: new THREE.Color(0x0b2580),
    hoverEmissive: new THREE.Color(0x8c122d),
    emissiveIntensity: 0.30,
    shadowOpacity: 0.48,
    gridLine: "rgba(20, 20, 19, 0.07)",
  };

  function fitCameraToStage() {
    const w = stage.clientWidth || 320;
    const h = stage.clientHeight || 140;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    const aspect = w / Math.max(1, h);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();

    const targetFill = w < 640 ? 0.84 : 0.78;
    const fovRad = THREE.MathUtils.degToRad(camera.fov);
    const neededDist =
      totalWordWidth / (2 * targetFill * aspect * Math.tan(fovRad / 2));
    camera.position.z = Math.max(4.4, Math.min(18, neededDist));
  }

  const pointer = {
    inside: false,
    clientX: 0,
    ndcX: 0,
    ndcY: 0,
    touchPulse: 0,
    touchWorldX: 0,
    touchActive: false,
    touchScreenX: 0,
  };

  const FONT_URL =
    "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/fonts/helvetiker_bold.typeface.json";

  const loader = new FontLoader();
  loader.load(
    FONT_URL,
    (font) => {
      const text = "Paisa Lens";
      const letterSize = 1.0;
      const extrudeDepth = 0.30;
      const letterGap = 0.085;
      const spaceAdvance = 0.42;

      const tempEntries = [];
      let cursorX = 0;

      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (ch === " ") {
          cursorX += spaceAdvance;
          continue;
        }
        const geo = new TextGeometry(ch, {
          font,
          size: letterSize,
          depth: extrudeDepth,
          curveSegments: 12,
          bevelEnabled: true,
          bevelThickness: 0.055,
          bevelSize: 0.036,
          bevelOffset: 0,
          bevelSegments: 4,
        });
        geo.computeBoundingBox();
        const bb = geo.boundingBox;
        const w = bb.max.x - bb.min.x;
        const h = bb.max.y - bb.min.y;

        geo.translate(-(bb.min.x + w * 0.5), -(bb.min.y + h * 0.5), -extrudeDepth * 0.5);
        geometries.push(geo);

        const mat = new THREE.MeshPhysicalMaterial({
          color: themeCfg.restColor.clone(),
          emissive: themeCfg.restEmissive.clone(),
          emissiveIntensity: themeCfg.emissiveIntensity,
          roughness: 0.20,
          metalness: 0.05,
          clearcoat: 0.85,
          clearcoatRoughness: 0.12,
        });
        materials.push(mat);

        const mesh = new THREE.Mesh(geo, mat);
        const posX = cursorX + w * 0.5;
        mesh.position.set(posX, 0, 0);
        wordGroup.add(mesh);

        tempEntries.push({
          mesh,
          material: mat,
          baseX: posX,
          idx: tempEntries.length,
          prox: 0,
          rx: 0,
          ry: 0,
          rz: 0,
          pz: 0,
          py: 0,
        });

        cursorX += w + letterGap;
      }

      totalWordWidth = Math.max(1, cursorX - letterGap);
      const centerOffset = totalWordWidth * 0.5;
      tempEntries.forEach((entry) => {
        entry.baseX -= centerOffset;
        entry.mesh.position.x = entry.baseX;
        letterMeshes.push(entry);
      });

      shadowPlane.scale.x = totalWordWidth / 6.5;
      fitCameraToStage();
      renderer.render(scene, camera);
    },
    undefined,
    () => {
      showFallback();
    }
  );

  // ── 2. Crisp --cell Grid + Single Cursor-Controlled Catmull-Rom Graph ─────
  const bgCtx = bgCanvas ? bgCanvas.getContext("2d") : null;
  let bgWidth = 0;
  let bgHeight = 0;
  let cellPx = 32;
  let colHeights = [];

  function readCellSize() {
    const raw = getComputedStyle(hero).getPropertyValue("--cell").trim();
    const parsed = parseFloat(raw);
    return Number.isFinite(parsed) && parsed >= 16 ? parsed : 32;
  }

  function resizeBg() {
    if (!bgCanvas || !bgCtx) return;
    const rect = hero.getBoundingClientRect();
    bgWidth = Math.max(300, rect.width);
    bgHeight = Math.max(360, rect.height);
    cellPx = readCellSize();

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    bgCanvas.width = Math.floor(bgWidth * dpr);
    bgCanvas.height = Math.floor(bgHeight * dpr);
    bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const numCols = Math.ceil(bgWidth / cellPx) + 2;
    if (colHeights.length !== numCols) {
      colHeights = new Array(numCols).fill(bgHeight * 0.08);
    }
    if (reducedMotion) drawBgGraph(0);
  }

  function drawRoundedTopBar(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w * 0.5, h);
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
  }

  function drawBgGraph(t) {
    if (!bgCtx || bgWidth === 0 || bgHeight === 0) return;
    const ctx = bgCtx;
    ctx.clearRect(0, 0, bgWidth, bgHeight);

    const numCols = colHeights.length;
    const maxBarH = Math.floor((bgHeight * 0.35) / cellPx) * cellPx; // Bottom 35% max, snapped to grid
    const baseRestingH = cellPx * 2;

    // Determine horizontal focus (cursor on desktop, slow rolling wave on touch)
    let focusX = -9999;
    let focusStrength = 0;
    if (!reducedMotion) {
      if (finePointer && pointer.inside) {
        focusX = pointer.clientX;
        focusStrength = 1;
      } else if (!finePointer) {
        if (pointer.touchActive) {
          focusX = pointer.touchScreenX;
          focusStrength = 0.9;
        } else {
          focusX = bgWidth * (0.5 + 0.38 * Math.sin(t * 0.38));
          focusStrength = 0.68;
        }
      }
    }

    const sigma = Math.max(cellPx * 3.5, bgWidth * 0.14);

    // 1. Crisp 1px --cell grid lines
    ctx.strokeStyle = themeCfg.gridLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= bgWidth; x += cellPx) {
      const px = Math.floor(x) + 0.5;
      ctx.moveTo(px, 0);
      ctx.lineTo(px, bgHeight);
    }
    for (let y = bgHeight; y >= 0; y -= cellPx) {
      const py = Math.floor(y) + 0.5;
      ctx.moveTo(0, py);
      ctx.lineTo(bgWidth, py);
    }
    ctx.stroke();

    // 2. Vertical bar graph: each bar is 1 --cell wide, snaps to whole grid cells, smoothly interpolated
    const gap = 2;
    const barW = Math.max(6, cellPx - gap);

    for (let i = 0; i < numCols; i++) {
      const colX = i * cellPx + gap * 0.5;
      const colCenter = (i + 0.5) * cellPx;

      const idleWave = reducedMotion
        ? 0
        : Math.sin(t * 0.85 + i * 0.45) * (cellPx * 0.45);

      let prox = 0;
      let gaussianLift = 0;
      if (focusStrength > 0) {
        const dx = colCenter - focusX;
        prox = Math.exp(-(dx * dx) / (2 * sigma * sigma)) * focusStrength;
        gaussianLift = prox * (maxBarH - baseRestingH);
      }

      // Snap target height to whole --cell multiples
      const rawTarget = Math.min(maxBarH, Math.max(cellPx, baseRestingH + idleWave + gaussianLift));
      const snappedTarget = Math.max(cellPx, Math.round(rawTarget / cellPx) * cellPx);

      if (reducedMotion) {
        colHeights[i] = snappedTarget;
      } else {
        colHeights[i] += (snappedTarget - colHeights[i]) * 0.10;
      }

      const h = colHeights[i];
      const topY = bgHeight - h;

      // Blend subtly from --hero-letter toward --hero-letter-hover near cursor
      const barCol = themeCfg.restColor.clone().lerp(themeCfg.hoverColor, prox * 0.35);
      const r = Math.round(barCol.r * 255);
      const g = Math.round(barCol.g * 255);
      const b = Math.round(barCol.b * 255);

      const grad = ctx.createLinearGradient(0, topY, 0, bgHeight);
      grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.70)`);
      grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0.04)`);

      ctx.fillStyle = grad;
      drawRoundedTopBar(ctx, colX, topY, barW, h, 4);
      ctx.fill();
    }

    // 3. Horizontal fade mask at left and right ends
    ctx.save();
    ctx.globalCompositeOperation = "destination-in";
    const hMask = ctx.createLinearGradient(0, 0, bgWidth, 0);
    hMask.addColorStop(0, "rgba(0, 0, 0, 0)");
    hMask.addColorStop(0.14, "rgba(0, 0, 0, 1)");
    hMask.addColorStop(0.86, "rgba(0, 0, 0, 1)");
    hMask.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = hMask;
    ctx.fillRect(0, 0, bgWidth, bgHeight);
    ctx.restore();
  }

  // ── 3. Main 60fps Loop ────────────────────────────────────────────────────
  let isHeroVisible = true;
  let isTabVisible = !document.hidden;
  let rafId = 0;
  let lastTs = 0;
  let time = 0;

  function animate(ts) {
    if (!isHeroVisible || !isTabVisible || reducedMotion) {
      rafId = 0;
      return;
    }
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    time += dt;

    drawBgGraph(time);

    const damp = 0.10;
    if (!finePointer) {
      pointer.touchPulse = Math.max(0, pointer.touchPulse - 0.022);
      letterMeshes.forEach((item) => {
        const wave = Math.sin(time * 1.25 + item.idx * 0.55);
        const touchDist = Math.abs(item.baseX - pointer.touchWorldX);
        const touchBoost = pointer.touchPulse * Math.max(0, 1 - touchDist / 1.8);

        const targetRy = wave * 0.16;
        const targetRx = Math.cos(time * 0.95 + item.idx * 0.45) * 0.12 - touchBoost * 0.25;
        const targetPz = touchBoost * 0.45;
        const targetPy = wave * 0.045 + touchBoost * 0.08;
        const targetProx = Math.min(1, touchBoost * 0.9 + Math.max(0, wave) * 0.22);

        item.rx += (targetRx - item.rx) * damp;
        item.ry += (targetRy - item.ry) * damp;
        item.pz += (targetPz - item.pz) * damp;
        item.py += (targetPy - item.py) * damp;
        item.prox += (targetProx - item.prox) * damp;

        item.mesh.rotation.set(item.rx, item.ry, 0);
        item.mesh.position.set(item.baseX, item.py, item.pz);
        item.material.color.copy(themeCfg.restColor).lerp(themeCfg.hoverColor, item.prox);
        item.material.emissive.copy(themeCfg.restEmissive).lerp(themeCfg.hoverEmissive, item.prox);
      });
    } else {
      const halfVisH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
      const halfVisW = halfVisH * camera.aspect;
      const worldX = pointer.ndcX * halfVisW;
      const worldY = pointer.ndcY * halfVisH;
      const influenceRadius = Math.max(1.8, totalWordWidth * 0.26);

      letterMeshes.forEach((item) => {
        let targetRx = 0;
        let targetRy = 0;
        let targetRz = 0;
        let targetPz = 0;
        let targetPy = 0;
        let targetProx = 0;

        if (pointer.inside) {
          const dx = worldX - item.baseX;
          const dy = worldY;
          const dist = Math.hypot(dx, dy);
          if (dist < influenceRadius) {
            targetProx = Math.pow(1 - dist / influenceRadius, 1.35);
            targetRy = THREE.MathUtils.clamp((dx / influenceRadius) * 0.55 * targetProx, -0.45, 0.45);
            targetRx = THREE.MathUtils.clamp((-dy / influenceRadius) * 0.48 * targetProx, -0.40, 0.40);
            targetRz = THREE.MathUtils.clamp((-dx / influenceRadius) * 0.12 * targetProx, -0.14, 0.14);
            targetPz = targetProx * 0.55;
            targetPy = targetProx * 0.08;
          }
        }

        item.rx += (targetRx - item.rx) * damp;
        item.ry += (targetRy - item.ry) * damp;
        item.rz += (targetRz - item.rz) * damp;
        item.pz += (targetPz - item.pz) * damp;
        item.py += (targetPy - item.py) * damp;
        item.prox += (targetProx - item.prox) * damp;

        item.mesh.rotation.set(item.rx, item.ry, item.rz);
        item.mesh.position.set(item.baseX, item.py, item.pz);
        item.material.color.copy(themeCfg.restColor).lerp(themeCfg.hoverColor, item.prox);
        item.material.emissive.copy(themeCfg.restEmissive).lerp(themeCfg.hoverEmissive, item.prox);
      });
    }

    renderer.render(scene, camera);
    rafId = requestAnimationFrame(animate);
  }

  function startLoop() {
    if (!rafId && !reducedMotion && isHeroVisible && isTabVisible) {
      lastTs = 0;
      rafId = requestAnimationFrame(animate);
    }
  }

  // Listen on #heroSection so the graph & letters react even though #heroBgCanvas has pointer-events: none
  if (finePointer && !reducedMotion) {
    hero.addEventListener(
      "pointermove",
      (e) => {
        if (e.pointerType && e.pointerType !== "mouse" && e.pointerType !== "pen") return;
        const heroRect = hero.getBoundingClientRect();
        pointer.clientX = e.clientX - heroRect.left;

        const stageRect = stage.getBoundingClientRect();
        pointer.ndcX = ((e.clientX - stageRect.left) / Math.max(1, stageRect.width)) * 2 - 1;
        pointer.ndcY = -(((e.clientY - stageRect.top) / Math.max(1, stageRect.height)) * 2 - 1);
        pointer.inside = true;
      },
      { passive: true }
    );
    hero.addEventListener("pointerleave", () => {
      pointer.inside = false;
    });
  } else if (!reducedMotion) {
    const onTouch = (e) => {
      const touch = e.touches?.[0];
      if (!touch) return;
      const heroRect = hero.getBoundingClientRect();
      pointer.touchScreenX = touch.clientX - heroRect.left;
      pointer.touchActive = true;

      const stageRect = stage.getBoundingClientRect();
      const normX = ((touch.clientX - stageRect.left) / Math.max(1, stageRect.width)) * 2 - 1;
      pointer.touchWorldX = normX * (totalWordWidth * 0.55);
      pointer.touchPulse = 1;
    };
    hero.addEventListener("touchstart", onTouch, { passive: true });
    hero.addEventListener("touchmove", onTouch, { passive: true });
    hero.addEventListener("touchend", () => {
      pointer.touchActive = false;
    });
  }

  if ("IntersectionObserver" in window) {
    const heroObs = new IntersectionObserver(
      (entries) => {
        isHeroVisible = entries[0]?.isIntersecting ?? true;
        if (isHeroVisible) startLoop();
      },
      { threshold: 0.02 }
    );
    heroObs.observe(hero);
  }

  document.addEventListener("visibilitychange", () => {
    isTabVisible = !document.hidden;
    if (isTabVisible) startLoop();
  });

  window.addEventListener("resize", () => {
    fitCameraToStage();
    resizeBg();
  });
  window.addEventListener("pagehide", () => {
    cancelAnimationFrame(rafId);
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    shadowGeo.dispose();
    shadowMat.dispose();
    shadowTex.dispose();
    renderer.dispose();
  });

  fitCameraToStage();
  resizeBg();
  if (!reducedMotion) startLoop();
})();
