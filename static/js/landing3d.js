/* Scroll-choreographed Three.js 3D financial sculpture + Landing interactions */
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js";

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

  // Scroll-reveal observer for editorial sections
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

  // Three.js 3D Hero Scene
  const canvas = document.getElementById("landing3dCanvas");
  if (!canvas || typeof THREE === "undefined") return;

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch {
    return;
  }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  camera.position.set(0, 0.2, 5.1);

  // Clean studio lighting matching editorial fintech palette
  const ambient = new THREE.AmbientLight(0xffffff, 0.95);
  scene.add(ambient);

  const keyLight = new THREE.DirectionalLight(0xffffff, 1.15);
  keyLight.position.set(4, 6, 5);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x0d7a5f, 0.45);
  rimLight.position.set(-4, -2, 3);
  scene.add(rimLight);

  const rootGroup = new THREE.Group();
  rootGroup.position.y = 0.22;
  rootGroup.scale.setScalar(1.14);
  scene.add(rootGroup);

  // 1. Segmented 3D Doughnut Ring (sums to exact 2.0 * PI with uniform gaps)
  const segments = [
    { arc: Math.PI * 0.68, color: 0x0d7a5f }, // Emerald
    { arc: Math.PI * 0.48, color: 0x2a6f97 }, // Slate Blue
    { arc: Math.PI * 0.38, color: 0xd97706 }, // Amber
    { arc: Math.PI * 0.26, color: 0xc93b3b }, // Coral
    { arc: Math.PI * 0.20, color: 0x141413 }, // Ink
  ];

  const ringGroup = new THREE.Group();
  let angleOffset = 0;
  const gap = 0.05;
  const materialsToDispose = [];
  const geometriesToDispose = [];

  segments.forEach((seg) => {
    const geom = new THREE.TorusGeometry(1.18, 0.22, 20, 48, seg.arc - gap);
    const mat = new THREE.MeshStandardMaterial({
      color: seg.color,
      roughness: 0.32,
      metalness: 0.08,
    });
    geometriesToDispose.push(geom);
    materialsToDispose.push(mat);

    const mesh = new THREE.Mesh(geom, mat);
    mesh.rotation.z = angleOffset;
    ringGroup.add(mesh);
    angleOffset += seg.arc;
  });

  ringGroup.rotation.x = -0.35;
  ringGroup.rotation.y = 0.25;
  rootGroup.add(ringGroup);

  // 2. Architectural Cashflow Bars
  const barsGroup = new THREE.Group();
  const barHeights = [0.65, 1.05, 0.82, 1.35, 0.95, 1.55, 1.18];
  const barMeshes = [];
  barHeights.forEach((h, idx) => {
    const geom = new THREE.BoxGeometry(0.18, h, 0.18);
    const mat = new THREE.MeshStandardMaterial({
      color: idx % 2 === 0 ? 0x0d7a5f : 0x2a6f97,
      roughness: 0.35,
      metalness: 0.05,
    });
    geometriesToDispose.push(geom);
    materialsToDispose.push(mat);
    const bar = new THREE.Mesh(geom, mat);
    bar.position.set((idx - 3) * 0.32, h / 2 - 0.8, -0.85);
    barsGroup.add(bar);
    barMeshes.push({ mesh: bar, baseH: h, phase: idx * 0.65 });
  });
  rootGroup.add(barsGroup);

  // 3. Subtle Geometric Orbital Ledger Ring
  const orbitGeom = new THREE.TorusGeometry(1.85, 0.012, 8, 96);
  const orbitMat = new THREE.MeshBasicMaterial({
    color: 0xcfcac0,
    transparent: true,
    opacity: 0.75,
  });
  geometriesToDispose.push(orbitGeom);
  materialsToDispose.push(orbitMat);
  const orbitRing = new THREE.Mesh(orbitGeom, orbitMat);
  orbitRing.rotation.x = Math.PI * 0.38;
  rootGroup.add(orbitRing);

  function sync3DTheme() {
    const isDark = document.documentElement.dataset.theme === "dark";
    orbitMat.color.setHex(isDark ? 0x3e4139 : 0xcfcac0);
    // Brighten the dark ink segment in dark mode for crisp contrast
    const inkMat = materialsToDispose[4];
    if (inkMat) inkMat.color.setHex(isDark ? 0xe5e2dc : 0x141413);
    if (reducedMotion) renderer.render(scene, camera);
  }
  sync3DTheme();
  window.addEventListener("paisaLensThemeChange", sync3DTheme);

  function resize() {
    const parent = canvas.parentElement;
    if (!parent) return;
    const width = parent.clientWidth || 400;
    const height = parent.clientHeight || 430;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    rootGroup.scale.setScalar(width < 420 ? 0.88 : 1.14);
  }

  resize();
  window.addEventListener("resize", resize);

  let targetScroll = 0;
  let currentScroll = 0;
  let pointerX = 0;
  let pointerY = 0;

  function onScroll() {
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    targetScroll = Math.min(1, Math.max(0, window.scrollY / maxScroll));
  }

  function onPointerMove(e) {
    pointerX = (e.clientX / window.innerWidth - 0.5) * 0.35;
    pointerY = (e.clientY / window.innerHeight - 0.5) * 0.25;
  }

  if (reducedMotion) {
    renderer.render(scene, camera);
  } else {
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    let rafId = 0;
    const clock = new THREE.Clock();

    function animate() {
      rafId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      currentScroll += (targetScroll - currentScroll) * 0.08;

      // Scroll-driven 3D choreography + subtle pointer parallax
      ringGroup.rotation.z = t * 0.16 + currentScroll * Math.PI * 1.4;
      ringGroup.rotation.y = 0.25 + pointerX + currentScroll * 0.85;
      ringGroup.rotation.x = -0.35 + pointerY * 0.6;

      orbitRing.rotation.z = -t * 0.1 - currentScroll * 1.1;
      rootGroup.position.y = 0.22 + Math.sin(t * 0.9) * 0.04;
      camera.position.z = 5.1 - currentScroll * 0.65;

      barMeshes.forEach((b) => {
        const pulse = 1 + Math.sin(t * 1.4 + b.phase) * 0.06;
        b.mesh.scale.y = pulse;
      });

      renderer.render(scene, camera);
    }

    animate();

    window.addEventListener("pagehide", () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pointermove", onPointerMove);
      geometriesToDispose.forEach((g) => g.dispose());
      materialsToDispose.forEach((m) => m.dispose());
      renderer.dispose();
    });
  }
})();
