/* Real Three.js 3D TextGeometry letters ("Paisa Lens") + SVG analytics travelling dots */
import * as THREE from "three";
import { FontLoader } from "three/addons/loaders/FontLoader.js";
import { TextGeometry } from "three/addons/geometries/TextGeometry.js";

(() => {
  // Mobile menu & scroll reveal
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
  const stage = document.getElementById("hero3DStage");
  const canvas = document.getElementById("hero3DCanvas");
  const fallbackEl = document.getElementById("heroTextFallback");
  const pathPrimary = document.getElementById("trendPathPrimary");
  const pathSecondary = document.getElementById("trendPathSecondary");
  const dotPrimary = document.getElementById("travelDotPrimary");
  const dotSecondary = document.getElementById("travelDotSecondary");

  if (!hero || !stage || !canvas) return;

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  function showFallback() {
    canvas.classList.add("is-hidden");
    if (fallbackEl) fallbackEl.classList.remove("is-hidden");
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch {
    showFallback();
    return;
  }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 4, 0.1, 100);
  camera.position.set(0, 0.08, 10);

  // Studio 3-point lighting so beveled 3D edges catch highlights cleanly
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.72);
  scene.add(ambientLight);

  const hemiLight = new THREE.HemisphereLight(0xffffff, 0xd4d0c8, 0.55);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xffffff, 1.45);
  keyLight.position.set(5, 7, 8);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x0d7a5f, 0.85);
  rimLight.position.set(-6, -3, 4);
  scene.add(rimLight);

  const wordGroup = new THREE.Group();
  scene.add(wordGroup);

  // Soft contact shadow plane beneath the 3D letters (visible in light mode)
  const shadowCanvas = document.createElement("canvas");
  shadowCanvas.width = 512;
  shadowCanvas.height = 128;
  const sCtx = shadowCanvas.getContext("2d");
  if (sCtx) {
    const grad = sCtx.createRadialGradient(256, 64, 16, 256, 64, 240);
    grad.addColorStop(0, "rgba(20, 20, 19, 0.22)");
    grad.addColorStop(0.6, "rgba(20, 20, 19, 0.08)");
    grad.addColorStop(1, "rgba(20, 20, 19, 0)");
    sCtx.fillStyle = grad;
    sCtx.fillRect(0, 0, 512, 128);
  }
  const shadowTex = new THREE.CanvasTexture(shadowCanvas);
  const shadowGeo = new THREE.PlaneGeometry(8.5, 1.4);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.9,
  });
  const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
  shadowPlane.rotation.x = -Math.PI * 0.44;
  shadowPlane.position.set(0, -0.78, -0.2);
  scene.add(shadowPlane);

  const letterMeshes = [];
  const geometries = [];
  const materials = [];
  let totalWordWidth = 6.5;

  function getThemeColors() {
    const isDark = document.documentElement.dataset.theme === "dark";
    return isDark
      ? {
          restColor: new THREE.Color(0x60a5fa),
          hoverColor: new THREE.Color(0xf472b6),
          restEmissive: new THREE.Color(0x1e3a8a),
          hoverEmissive: new THREE.Color(0x9d174d),
          rimColor: 0xf472b6,
          shadowOpacity: 0.0,
        }
      : {
          restColor: new THREE.Color(0x18181b),
          hoverColor: new THREE.Color(0x0d7a5f),
          restEmissive: new THREE.Color(0x000000),
          hoverEmissive: new THREE.Color(0x042f24),
          rimColor: 0x0d7a5f,
          shadowOpacity: 0.9,
        };
  }

  function syncTheme() {
    const tc = getThemeColors();
    rimLight.color.setHex(tc.rimColor);
    shadowMat.opacity = tc.shadowOpacity;
    if (reducedMotion) {
      letterMeshes.forEach((item) => {
        item.material.color.copy(tc.restColor);
        item.material.emissive.copy(tc.restEmissive);
      });
      renderer.render(scene, camera);
    }
  }

  function fitCameraToStage() {
    const w = stage.clientWidth || 320;
    const h = stage.clientHeight || 140;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    const aspect = w / Math.max(1, h);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();

    // Ensure "Paisa Lens" fills ~76% of stage width on mobile and fits cleanly on desktop
    const targetFill = w < 640 ? 0.84 : 0.78;
    const fovRad = THREE.MathUtils.degToRad(camera.fov);
    const neededDist =
      totalWordWidth / (2 * targetFill * aspect * Math.tan(fovRad / 2));
    camera.position.z = Math.max(4.4, Math.min(18, neededDist));
  }

  const pointer = {
    inside: false,
    ndcX: 0,
    ndcY: 0,
    touchPulse: 0,
    touchX: 0,
  };

  // Load bold geometric sans typeface JSON and construct individual 3D letter meshes
  const FONT_URL =
    "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/fonts/helvetiker_bold.typeface.json";

  const loader = new FontLoader();
  loader.load(
    FONT_URL,
    (font) => {
      const text = "Paisa Lens";
      const letterSize = 1.0;
      const extrudeDepth = 0.30; // ~30% of letter size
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

        // Center each glyph's local origin around its geometric center for smooth 3D rotation
        geo.translate(-(bb.min.x + w * 0.5), -(bb.min.y + h * 0.5), -extrudeDepth * 0.5);
        geometries.push(geo);

        const tc = getThemeColors();
        const mat = new THREE.MeshPhysicalMaterial({
          color: tc.restColor.clone(),
          emissive: tc.restEmissive.clone(),
          emissiveIntensity: 0.35,
          roughness: 0.28,
          metalness: 0.14,
          clearcoat: 0.45,
          clearcoatRoughness: 0.22,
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
      syncTheme();
      renderer.render(scene, camera);
    },
    undefined,
    () => {
      showFallback();
    }
  );

  // SVG path travelling dots
  const primaryLen = pathPrimary ? pathPrimary.getTotalLength() : 0;
  const secondaryLen = pathSecondary ? pathSecondary.getTotalLength() : 0;

  let isHeroVisible = true;
  let isTabVisible = !document.hidden;
  let rafId = 0;
  let lastTs = 0;
  let time = 0;

  function updateTravellingDots(t) {
    if (reducedMotion) return;
    if (pathPrimary && dotPrimary && primaryLen > 0) {
      const cycle = (t / 8) % 1;
      const drawFrac = cycle < 0.45 ? 1 - Math.pow(1 - cycle / 0.45, 3) : 1;
      const pt = pathPrimary.getPointAtLength(primaryLen * drawFrac);
      dotPrimary.setAttribute("cx", pt.x.toFixed(1));
      dotPrimary.setAttribute("cy", pt.y.toFixed(1));
      dotPrimary.style.opacity = cycle > 0.85 ? String(Math.max(0, 1 - (cycle - 0.85) / 0.15)) : "1";
    }
    if (pathSecondary && dotSecondary && secondaryLen > 0) {
      const cycle = ((t + 1.2) / 10) % 1;
      const drawFrac = cycle < 0.45 ? 1 - Math.pow(1 - cycle / 0.45, 3) : 1;
      const pt = pathSecondary.getPointAtLength(secondaryLen * drawFrac);
      dotSecondary.setAttribute("cx", pt.x.toFixed(1));
      dotSecondary.setAttribute("cy", pt.y.toFixed(1));
      dotSecondary.style.opacity = cycle > 0.85 ? String(Math.max(0, 1 - (cycle - 0.85) / 0.15)) : "1";
    }
  }

  function animate(ts) {
    if (!isHeroVisible || !isTabVisible || reducedMotion) {
      rafId = 0;
      return;
    }
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    time += dt;

    updateTravellingDots(time);

    const tc = getThemeColors();
    const damp = 0.10;

    if (!finePointer) {
      // Touch devices: gentle continuous idle float/tilt + brief touch pulse
      pointer.touchPulse = Math.max(0, pointer.touchPulse - 0.022);
      letterMeshes.forEach((item) => {
        const wave = Math.sin(time * 1.25 + item.idx * 0.55);
        const touchDist = Math.abs(item.baseX - pointer.touchX);
        const touchBoost = pointer.touchPulse * Math.max(0, 1 - touchDist / 1.8);

        const targetRy = wave * 0.16;
        const targetRx = Math.cos(time * 0.95 + item.idx * 0.45) * 0.12 - touchBoost * 0.25;
        const targetPz = touchBoost * 0.45;
        const targetPy = wave * 0.045 + touchBoost * 0.08;
        const targetProx = Math.min(1, touchBoost * 0.9 + Math.max(0, wave) * 0.25);

        item.rx += (targetRx - item.rx) * damp;
        item.ry += (targetRy - item.ry) * damp;
        item.pz += (targetPz - item.pz) * damp;
        item.py += (targetPy - item.py) * damp;
        item.prox += (targetProx - item.prox) * damp;

        item.mesh.rotation.set(item.rx, item.ry, 0);
        item.mesh.position.set(item.baseX, item.py, item.pz);
        item.material.color.copy(tc.restColor).lerp(tc.hoverColor, item.prox);
        item.material.emissive.copy(tc.restEmissive).lerp(tc.hoverEmissive, item.prox);
      });
    } else {
      // Desktop fine pointer: project pointer into word-plane world coordinates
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
          const dy = worldY - 0;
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
        item.material.color.copy(tc.restColor).lerp(tc.hoverColor, item.prox);
        item.material.emissive.copy(tc.restEmissive).lerp(tc.hoverEmissive, item.prox);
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

  if (finePointer && !reducedMotion) {
    hero.addEventListener(
      "pointermove",
      (e) => {
        if (e.pointerType && e.pointerType !== "mouse" && e.pointerType !== "pen") return;
        const rect = stage.getBoundingClientRect();
        pointer.ndcX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
        pointer.ndcY = -(((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1);
        pointer.inside = true;
      },
      { passive: true }
    );
    hero.addEventListener("pointerleave", () => {
      pointer.inside = false;
    });
  } else if (!reducedMotion) {
    hero.addEventListener(
      "touchstart",
      (e) => {
        const touch = e.touches?.[0];
        if (!touch) return;
        const rect = stage.getBoundingClientRect();
        const normX = ((touch.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
        pointer.touchX = normX * (totalWordWidth * 0.55);
        pointer.touchPulse = 1;
      },
      { passive: true }
    );
  }

  if ("IntersectionObserver" in window) {
    const heroObs = new IntersectionObserver(
      (entries) => {
        isHeroVisible = entries[0]?.isIntersecting ?? true;
        hero.classList.toggle("is-paused", !isHeroVisible || !isTabVisible);
        if (isHeroVisible) startLoop();
      },
      { threshold: 0.02 }
    );
    heroObs.observe(hero);
  }

  document.addEventListener("visibilitychange", () => {
    isTabVisible = !document.hidden;
    hero.classList.toggle("is-paused", !isHeroVisible || !isTabVisible);
    if (isTabVisible) startLoop();
  });

  window.addEventListener("paisaLensThemeChange", syncTheme);
  window.addEventListener("resize", fitCameraToStage);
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
  if (!reducedMotion) startLoop();
})();
