import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { Volume2, VolumeX, BookOpen, ChevronDown } from 'lucide-react';
import caboLogoImg from '../assets/cabo-logo.svg';
import {
  clamp01,
  smoothstep,
  createNormalizedFaceGeometry,
  createCardEdgeGeometry,
  rasterizeSvgToTexture,
  createTouchSpringState,
  stepTouchSpring,
} from '../utils/threeCardHelpers';

gsap.registerPlugin(ScrollTrigger);

// Load all vector SVG card faces + BACK.svg from src/Cards
const cardSvgModules = import.meta.glob('../Cards/*.svg', {
  eager: true,
  import: 'default',
});

const BACK_SVG_URL = cardSvgModules['../Cards/BACK.svg'] || '';
const FACE_SVG_URLS = Object.keys(cardSvgModules)
  .filter((k) => !k.endsWith('/BACK.svg'))
  .sort((a, b) => {
    const order = [
      'SPADE-1.svg',
      'HEART-13-KING.svg',
      'DIAMOND-12-QUEEN.svg',
      'CLUB-11-JACK.svg',
      'HEART-1.svg',
      'SPADE-13-KING.svg',
      'DIAMOND-10.svg',
      'CLUB-9.svg',
      'HEART-8.svg',
      'SPADE-7.svg',
    ];
    const ia = order.findIndex((p) => a.endsWith('/' + p));
    const ib = order.findIndex((p) => b.endsWith('/' + p));
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b);
  })
  .map((k) => cardSvgModules[k]);

// Exact poker card ratio (63mm x 88mm), scaled down cleanly for generous negative space
const CARD_W = 0.96;
const CARD_H = 1.34;
const CARD_THICK = 0.011;
const CARD_RADIUS = 0.06;

// Base bundle sits horizontally flat on the emerald ground; top 10 peel out to sides
const BASE_STACK_COUNT = 34;
const HERO_FLOAT_COUNT = 10;

// 10 spacious, non-overlapping 3D arch slots with varied organic tilts & balanced lighting
const FLOAT_SLOTS = [
  { x: -1.95, y: 1.25, z: 0.90,  rx: -0.22, ry: 0.44,  rz: 0.24  }, // 0: A♠ (Lower-left mid)
  { x: 2.05,  y: 1.25, z: 0.85,  rx: -0.20, ry: -0.46, rz: -0.24 }, // 1: K♥ (Lower-right mid)
  { x: -4.10, y: 1.05, z: 0.20,  rx: 0.24,  ry: 0.42,  rz: -0.20 }, // 2: Q♦ (Far-left lower)
  { x: 4.10,  y: 1.02, z: 0.16,  rx: -0.28, ry: -0.48, rz: 0.34  }, // 3: J♣ (Far-right lower)
  { x: -3.20, y: 2.55, z: -0.45, rx: 0.36,  ry: 0.45,  rz: -0.28 }, // 4: A♥ (Left mid-high)
  { x: 3.15,  y: 2.52, z: -0.42, rx: 0.22,  ry: -0.42, rz: 0.22  }, // 5: K♠ (Right mid-high)
  { x: -1.42, y: 2.75, z: -1.05, rx: 0.34,  ry: 0.26,  rz: 0.32  }, // 6: 10♦ (Upper-left arch)
  { x: 1.45,  y: 2.75, z: -1.05, rx: 0.36,  ry: 2.78,  rz: -0.30 }, // 7: 9♣ (Upper-right arch, pink back)
  { x: -4.65, y: 2.78, z: -1.35, rx: -0.16, ry: 0.38,  rz: 0.26  }, // 8: 8♥ (Far upper-left)
  { x: 4.65,  y: 2.76, z: -1.32, rx: 0.28,  ry: -0.44, rz: -0.32 }, // 9: 7♠ (Far upper-right)
];

function easeOutCubic(t) {
  return 1 - Math.pow(1 - clamp01(t), 3);
}

function easeInOutCubic(t) {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function createEmeraldFeltTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#0a3326';
  ctx.fillRect(0, 0, size, size);

  const imgData = ctx.getImageData(0, 0, size, size);
  const data = imgData.data;
  let s = 1337;
  for (let i = 0; i < data.length; i += 4) {
    s = (s * 16807) % 2147483647;
    const n = ((s & 255) - 128) * 0.055;
    data[i] = Math.max(0, Math.min(255, 8 + n * 0.6));
    data[i + 1] = Math.max(0, Math.min(255, 52 + n));
    data[i + 2] = Math.max(0, Math.min(255, 39 + n * 0.8));
    data[i + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export default function ScrollHeroSequence({
  soundEnabled,
  onToggleSound,
  onOpenRules,
  onPlayNowClick,
}) {
  const pinRef = useRef(null);
  const canvasRef = useRef(null);
  const cursorRef = useRef(null);
  const progressBarRef = useRef(null);
  const scrollHintRef = useRef(null);
  const centerCopyRef = useRef(null);

  const [sceneReady, setSceneReady] = useState(false);
  const [cursorVisible, setCursorVisible] = useState(false);
  const [cursorOverBtn, setCursorOverBtn] = useState(false);

  const mouseTargetRef = useRef({ x: 0, y: 0 });
  const mouseCurrentRef = useRef({ x: 0, y: 0 });
  const cursorInsideRef = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const pinEl = pinRef.current;
    if (!canvas || !pinEl) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isNarrowMobile =
      typeof window !== 'undefined' && window.innerWidth < 768;

    // 1. Renderer
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.setClearColor(0x072219, 1);

    const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);

    // 2. Scene & Fog matching #072219
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x072219);
    scene.fog = new THREE.FogExp2(0x072219, 0.045);

    // 3. Camera framed for grounded horizontal bundle at start, widening smoothly to arch spread
    const camera = new THREE.PerspectiveCamera(44, 16 / 9, 0.1, 70);
    camera.position.set(0, 2.35, 4.65);
    camera.lookAt(0, 0.28, 0);

    // 4. Studio Lighting (bright balanced key + overhead bounce so upper arch cards stay crisp)
    const hemiLight = new THREE.HemisphereLight(0xc8f7e4, 0x051a12, 0.96);
    scene.add(hemiLight);

    const keyLight = new THREE.SpotLight(0xfff8eb, 42, 30, Math.PI * 0.38, 0.58, 1.15);
    keyLight.position.set(-2.6, 8.4, 5.8);
    keyLight.target.position.set(0, 1.1, 0);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(isNarrowMobile ? 1024 : 2048, isNarrowMobile ? 1024 : 2048);
    keyLight.shadow.camera.near = 2.0;
    keyLight.shadow.camera.far = 22;
    keyLight.shadow.bias = -0.0004;
    scene.add(keyLight);
    scene.add(keyLight.target);

    const rimLight = new THREE.DirectionalLight(0x34d399, 0.95);
    rimLight.position.set(5.0, 4.5, -5.0);
    scene.add(rimLight);

    const frontFill = new THREE.DirectionalLight(0xfff5e4, 0.48);
    frontFill.position.set(0.8, 3.2, 7.0);
    scene.add(frontFill);

    const goldFill = new THREE.PointLight(0xf5c451, 4.5, 16, 1.5);
    goldFill.position.set(3.2, 2.4, 3.8);
    scene.add(goldFill);

    // 5. Emerald Felt Table Plane at y = 0
    const feltTex = createEmeraldFeltTexture();
    const tableGeo = new THREE.PlaneGeometry(52, 52);
    const tableMat = new THREE.MeshStandardMaterial({
      map: feltTex,
      roughness: 0.94,
      metalness: 0.02,
    });
    const tableMesh = new THREE.Mesh(tableGeo, tableMat);
    tableMesh.rotation.x = -Math.PI * 0.5;
    tableMesh.position.y = 0;
    tableMesh.receiveShadow = true;
    scene.add(tableMesh);

    // 6. Shared Card Geometries
    const faceGeo = createNormalizedFaceGeometry(CARD_W, CARD_H, CARD_RADIUS);
    const edgeGeo = createCardEdgeGeometry(CARD_W, CARD_H, CARD_RADIUS, CARD_THICK);
    const edgeMat = new THREE.MeshStandardMaterial({
      color: 0xe9e4d8,
      roughness: 0.62,
      metalness: 0.02,
    });
    const backMat = new THREE.MeshStandardMaterial({
      color: 0xffeef4,
      roughness: 0.44,
      metalness: 0.04,
    });

    const deckGroup = new THREE.Group();
    scene.add(deckGroup);

    // 7. Static Base Deck Bundle resting 100% FLAT & HORIZONTAL on the ground (y = 0)
    // Using Euler order 'YXZ': ry spins flat around world Y first, then rx = +PI/2 lays the card flat!
    const baseDeckYaw = Math.PI * 0.5 - 0.14; // Horizontal/landscape on table with slight organic angle
    const stepY = CARD_THICK + 0.0012;
    const baseDeckTopY = CARD_THICK * 0.5 + BASE_STACK_COUNT * stepY;

    for (let i = 0; i < BASE_STACK_COUNT; i++) {
      const g = new THREE.Group();
      g.rotation.order = 'YXZ';

      const edgeMesh = new THREE.Mesh(edgeGeo, edgeMat);
      edgeMesh.castShadow = true;
      edgeMesh.receiveShadow = true;
      g.add(edgeMesh);

      const topBack = new THREE.Mesh(faceGeo, backMat);
      topBack.rotation.y = Math.PI;
      topBack.position.z = -CARD_THICK * 0.5 - 0.0008;
      g.add(topBack);

      const jitterX = Math.sin(i * 1.9) * 0.008;
      const jitterZ = Math.cos(i * 2.3) * 0.008;
      const jitterRot = Math.sin(i * 3.1) * 0.015;
      g.position.set(jitterX, CARD_THICK * 0.5 + i * stepY, jitterZ);
      g.rotation.set(Math.PI * 0.5, baseDeckYaw + jitterRot, 0);
      deckGroup.add(g);
    }

    // 8. Top 10 Hero Cards (start horizontal on stack, peel sideways into 10 spaced angled 3D slots)
    const heroCards = [];
    const heroRaycastMeshes = [];
    const faceMaterials = [];
    const heroUrls = FACE_SVG_URLS.slice(0, HERO_FLOAT_COUNT);

    for (let k = 0; k < HERO_FLOAT_COUNT; k++) {
      const stackOrderFromBottom = HERO_FLOAT_COUNT - 1 - k;
      const stackY = baseDeckTopY + stackOrderFromBottom * stepY;

      const cardGroup = new THREE.Group();
      cardGroup.rotation.order = 'YXZ';

      const edgeMesh = new THREE.Mesh(edgeGeo, edgeMat);
      edgeMesh.castShadow = true;
      edgeMesh.receiveShadow = true;
      edgeMesh.userData.heroIndex = k;
      cardGroup.add(edgeMesh);

      const frontMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.36,
        metalness: 0.04,
      });
      faceMaterials.push(frontMat);

      const frontMesh = new THREE.Mesh(faceGeo, frontMat);
      frontMesh.position.z = CARD_THICK * 0.5 + 0.0008;
      frontMesh.castShadow = true;
      frontMesh.userData.heroIndex = k;
      cardGroup.add(frontMesh);

      const backMesh = new THREE.Mesh(faceGeo, backMat);
      backMesh.rotation.y = Math.PI;
      backMesh.position.z = -CARD_THICK * 0.5 - 0.0008;
      backMesh.castShadow = true;
      backMesh.userData.heroIndex = k;
      cardGroup.add(backMesh);

      heroRaycastMeshes.push(frontMesh, backMesh, edgeMesh);

      heroCards.push({
        k,
        group: cardGroup,
        stackY,
        jitterX: Math.sin((k + 5) * 2.1) * 0.008,
        jitterZ: Math.cos((k + 5) * 1.7) * 0.008,
        slot: FLOAT_SLOTS[k],
        touch: createTouchSpringState(),
      });

      deckGroup.add(cardGroup);
    }

    // 9. Deterministic Pose Evaluation (0..1)
    let scrollProgress = 0;

    const applyAnimationPose = (p) => {
      const aspectScaleX = Math.min(1, Math.max(0.45, camera.aspect / 1.55));

      const pullT = smoothstep(0.04, 0.9, p);
      const baseCamY = THREE.MathUtils.lerp(2.35, 1.95, pullT);
      const baseCamZ = THREE.MathUtils.lerp(4.65, 7.95, pullT);
      const lookY = THREE.MathUtils.lerp(0.28, 1.62, pullT);

      const mx = mouseCurrentRef.current.x;
      const my = mouseCurrentRef.current.y;

      camera.position.set(mx * 0.28, baseCamY - my * 0.16, baseCamZ);
      camera.lookAt(mx * 0.12, lookY - my * 0.08, 0);

      // Keep the grounded bundle neatly tucked in the lower center as cards spread above & beside it
      deckGroup.position.z = -smoothstep(0.15, 0.95, p) * 0.35;

      for (let k = 0; k < heroCards.length; k++) {
        const c = heroCards[k];
        const slot = c.slot;

        // Top card hovers subtly above the horizontal stack at p=0
        const hoverY = k === 0 ? 0.07 : 0;
        const startX = c.jitterX;
        const startY = c.stackY + hoverY;
        const startZ = c.jitterZ;
        const startRx = Math.PI * 0.5 - (k === 0 ? 0.06 : 0);
        const startRy = baseDeckYaw;
        const startRz = k === 0 ? 0.05 : 0;

        // Staggered peel window per card
        const startP = k * 0.055;
        const endP = startP + 0.38;
        const t = easeInOutCubic(smoothstep(startP, endP, p));

        const sideT = easeOutCubic(smoothstep(0.0, 0.72, t));
        const liftT = easeInOutCubic(smoothstep(0.12, 1.0, t));
        const flipT = smoothstep(0.14, 0.92, t);

        const dir = slot.x >= 0 ? 1 : -1;
        const targetX = slot.x * aspectScaleX;
        const targetY = slot.y;
        const targetZ = slot.z;

        // Slide horizontally out by the side first so cards clear the bundle without touching neighbors
        const sideArcOffset = Math.sin(t * Math.PI) * dir * 0.42 * aspectScaleX;
        const px = THREE.MathUtils.lerp(startX, targetX, sideT) + sideArcOffset;
        const py = THREE.MathUtils.lerp(startY, targetY, liftT);
        const pz = THREE.MathUtils.lerp(startZ, targetZ, sideT);

        // Smooth 3D rotation into each card's organic angled pose
        const rx = THREE.MathUtils.lerp(startRx, slot.rx, flipT);
        const ry = THREE.MathUtils.lerp(startRy, slot.ry, flipT);
        const rz = THREE.MathUtils.lerp(startRz, slot.rz, flipT);

        const settleOffset =
          Math.sin((p - endP) * Math.PI * 2 + k) * 0.035 * smoothstep(endP, 1.0, p);

        // Blend in cursor-touch rotation & spring recoil once cards reach floating arch
        const interactScale = smoothstep(0.65, 0.94, p);
        const th = c.touch;

        c.group.position.set(
          px + th.px * interactScale,
          py + settleOffset + th.py * interactScale,
          pz + th.pz * interactScale
        );
        c.group.rotation.set(
          rx + th.rx * interactScale,
          ry + th.ry * interactScale,
          rz + th.rz * interactScale
        );
      }
    };

    // 10. Resize
    const syncSize = () => {
      const rect = pinEl.getBoundingClientRect();
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };

    syncSize();
    window.addEventListener('resize', syncSize);
    window.addEventListener('orientationchange', syncSize);

    // 11. Rasterize BACK.svg + the 10 hero SVG faces at crisp HD resolution
    let disposed = false;
    const texturesToDispose = [feltTex];
    const texW = isNarrowMobile ? 512 : 768;
    const texH = Math.round((texW * CARD_H) / CARD_W);

    const loadTextures = async () => {
      if (BACK_SVG_URL) {
        const backTex = await rasterizeSvgToTexture(BACK_SVG_URL, texW, texH, maxAniso);
        if (disposed) {
          backTex?.dispose();
          return;
        }
        if (backTex) {
          texturesToDispose.push(backTex);
          backMat.map = backTex;
          backMat.color.setHex(0xffffff);
          backMat.needsUpdate = true;
        }
      }

      const loadedFaces = await Promise.all(
        heroUrls.map((url) => rasterizeSvgToTexture(url, texW, texH, maxAniso))
      );
      if (disposed) {
        loadedFaces.forEach((t) => t?.dispose());
        return;
      }
      loadedFaces.forEach((tex, k) => {
        if (!tex) return;
        texturesToDispose.push(tex);
        if (faceMaterials[k]) {
          faceMaterials[k].map = tex;
          faceMaterials[k].needsUpdate = true;
        }
      });
      setSceneReady(true);
    };

    loadTextures();

    // 12. GSAP ScrollTrigger scrub & pin
    let gsapCtx = null;
    if (!prefersReducedMotion) {
      gsapCtx = gsap.context(() => {
        const state = { progress: 0 };
        gsap.to(state, {
          progress: 1,
          ease: 'none',
          scrollTrigger: {
            trigger: pinEl,
            start: 'top top',
            end: () => (window.innerWidth < 768 ? '+=1800' : '+=2800'),
            pin: true,
            pinSpacing: true,
            scrub: 0.45,
            anticipatePin: 1,
            invalidateOnRefresh: true,
            onLeave: () => {
              if (disposed) return;
              setCursorVisible(false);
              setCursorOverBtn(false);
            },
            onUpdate: (self) => {
              if (disposed) return;
              scrollProgress = state.progress;
              if (progressBarRef.current) {
                progressBarRef.current.style.transform = `scaleX(${self.progress.toFixed(4)})`;
              }
              if (scrollHintRef.current) {
                const fade = Math.max(0, 1 - self.progress * 10);
                scrollHintRef.current.style.opacity = String(fade);
              }
              if (centerCopyRef.current) {
                const textT = smoothstep(0.42, 0.80, state.progress);
                centerCopyRef.current.style.opacity = textT.toFixed(3);
                centerCopyRef.current.style.transform = `translate(-50%, calc(-50% + ${(
                  (1 - textT) * 22
                ).toFixed(1)}px)) scale(${(0.95 + textT * 0.05).toFixed(3)})`;
              }
            },
          },
        });
      }, pinEl);
    }

    // 13. Render loop + Raycaster cursor-touch card physics
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const localHitPt = new THREE.Vector3();
    const localCamPt = new THREE.Vector3();
    let prevNdcX = 0;
    let prevNdcY = 0;
    let rafId = 0;

    const tick = () => {
      if (disposed) return;
      rafId = requestAnimationFrame(tick);

      mouseCurrentRef.current.x +=
        (mouseTargetRef.current.x - mouseCurrentRef.current.x) * 0.08;
      mouseCurrentRef.current.y +=
        (mouseTargetRef.current.y - mouseCurrentRef.current.y) * 0.08;

      const curProgress = prefersReducedMotion ? 0 : scrollProgress;
      // Apply base scroll pose first so raycaster checks exact live card matrices
      applyAnimationPose(curProgress);
      deckGroup.updateMatrixWorld(true);
      camera.updateMatrixWorld(true);

      const ndcX = mouseTargetRef.current.x;
      const ndcY = -mouseTargetRef.current.y;
      const dNdcX = ndcX - prevNdcX;
      const dNdcY = ndcY - prevNdcY;
      prevNdcX = ndcX;
      prevNdcY = ndcY;

      let hoveredIdx = -1;
      let hitNx = 0;
      let hitNy = 0;
      let hitFacingSign = 1;

      if (cursorInsideRef.current && curProgress >= 0.68 && !isNarrowMobile) {
        pointerNdc.set(ndcX, ndcY);
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObjects(heroRaycastMeshes, false);
        if (hits.length > 0) {
          const hit = hits[0];
          const k = hit.object.userData.heroIndex;
          if (typeof k === 'number' && heroCards[k]) {
            hoveredIdx = k;
            const grp = heroCards[k].group;
            grp.worldToLocal(localHitPt.copy(hit.point));
            grp.worldToLocal(localCamPt.copy(camera.position));
            hitNx = THREE.MathUtils.clamp(localHitPt.x / (CARD_W * 0.5), -1, 1);
            hitNy = THREE.MathUtils.clamp(localHitPt.y / (CARD_H * 0.5), -1, 1);
            hitFacingSign = localCamPt.z >= 0 ? 1 : -1;
          }
        }
      }

      // Spring-damper physics on each card: touching from left/right/top/bottom/corner pushes & rotates naturally
      for (let k = 0; k < heroCards.length; k++) {
        stepTouchSpring(
          heroCards[k].touch,
          k === hoveredIdx,
          hitNx,
          hitNy,
          hitFacingSign,
          dNdcX,
          dNdcY
        );
      }

      // Re-apply with updated touch offsets before render
      applyAnimationPose(curProgress);
      renderer.render(scene, camera);
    };
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', syncSize);
      window.removeEventListener('orientationchange', syncSize);
      if (gsapCtx) {
        try {
          gsapCtx.revert();
        } catch {
          // Ignore DOM detach errors if ancestor already unmounted
        }
      }

      faceGeo.dispose();
      edgeGeo.dispose();
      tableGeo.dispose();
      edgeMat.dispose();
      backMat.dispose();
      tableMat.dispose();
      faceMaterials.forEach((m) => m.dispose());
      texturesToDispose.forEach((t) => t.dispose());
      renderer.dispose();
    };
  }, []);

  // Custom cursor + subtle emerald spotlight + 3D parallax input (desktop fine pointer only)
  useEffect(() => {
    const pinEl = pinRef.current;
    const cursorEl = cursorRef.current;
    if (!pinEl) return;

    const canHover =
      typeof window !== 'undefined' &&
      window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (!canHover || reducedMotion || !cursorEl) return;

    const xTo = gsap.quickTo(cursorEl, 'x', { duration: 0.16, ease: 'power3.out' });
    const yTo = gsap.quickTo(cursorEl, 'y', { duration: 0.16, ease: 'power3.out' });
    let bgRafId = 0;
    let latestX = 0;
    let latestY = 0;

    const updateBgLight = () => {
      bgRafId = 0;
      const rect = pinEl.getBoundingClientRect();
      pinEl.style.setProperty('--hero-mx', `${latestX - rect.left}px`);
      pinEl.style.setProperty('--hero-my', `${latestY - rect.top}px`);
    };

    const onEnter = (e) => {
      cursorInsideRef.current = true;
      setCursorVisible(true);
      xTo(e.clientX);
      yTo(e.clientY);
    };

    const onMove = (e) => {
      cursorInsideRef.current = true;
      latestX = e.clientX;
      latestY = e.clientY;
      xTo(e.clientX);
      yTo(e.clientY);

      const rect = pinEl.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        mouseTargetRef.current.x = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
        mouseTargetRef.current.y = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      }

      if (!bgRafId) {
        bgRafId = requestAnimationFrame(updateBgLight);
      }
    };

    const onLeave = () => {
      cursorInsideRef.current = false;
      setCursorVisible(false);
      setCursorOverBtn(false);
      mouseTargetRef.current.x = 0;
      mouseTargetRef.current.y = 0;
    };

    pinEl.addEventListener('mouseenter', onEnter);
    pinEl.addEventListener('mousemove', onMove);
    pinEl.addEventListener('mouseleave', onLeave);

    return () => {
      if (bgRafId) cancelAnimationFrame(bgRafId);
      pinEl.removeEventListener('mouseenter', onEnter);
      pinEl.removeEventListener('mousemove', onMove);
      pinEl.removeEventListener('mouseleave', onLeave);
    };
  }, []);

  return (
    <div className="hero-seq-outer">
      <section
        ref={pinRef}
        className={`hero-seq-section ${cursorVisible ? 'has-custom-cursor' : ''}`}
        aria-label="CABO 3D Card Showcase"
      >
      {/* Full-bleed WebGL Three.js Canvas */}
      <div className="hero-seq-canvas-wrap">
        <canvas ref={canvasRef} className="hero-seq-canvas" />
        {!sceneReady && (
          <div className="hero-seq-loader" role="status" aria-live="polite">
            <span className="hero-loader-dot" />
            <span>Dealing 3D deck...</span>
          </div>
        )}
      </div>

      {/* Subtle radial edge vignette blending outer edges into #072219 */}
      <div className="hero-seq-vignette" aria-hidden="true" />

      {/* Subtle cursor-tracking ambient spotlight over the emerald felt */}
      <div className="hero-seq-bg-glow" aria-hidden="true" />

      {/* Custom ring cursor (desktop fine pointer only, hidden outside hero) */}
      <div
        ref={cursorRef}
        className={`hero-custom-cursor ${cursorVisible ? 'is-visible' : ''} ${
          cursorOverBtn ? 'is-button-hover' : ''
        }`}
        aria-hidden="true"
      />

      {/* Floating Center Typography revealed smoothly in open card arch */}
      <div ref={centerCopyRef} className="hero-center-copy">
        <h2 className="hero-center-title">
          LET THE
          <br />
          GAMES BEGIN.
        </h2>
        <div className="hero-center-rule" aria-hidden="true" />
        <p className="hero-center-sub">
          A little luck. A lot of strategy. Endless fun.
        </p>
      </div>

      {/* Floating Top Navigation Bar with subtle top-down scrim */}
      <div className="hero-seq-top-scrim">
        <header className="hero-seq-topbar">
          <div className="home-brand">
            <div className="home-logo-badge" title="CABO Online">
              <img
                src={caboLogoImg}
                alt="CABO Logo"
                className="home-logo-img"
                draggable={false}
              />
            </div>
            <div className="home-brand-copy">
              <div className="home-brand-kicker">TACTICAL MEMORY CARD GAME</div>
              <div className="home-brand-sub">MULTIPLAYER TABLE</div>
            </div>
          </div>

          <div
            className="home-topbar-actions"
            onMouseEnter={() => setCursorOverBtn(true)}
            onMouseLeave={() => setCursorOverBtn(false)}
          >
            <button
              className="home-icon-btn"
              onClick={onOpenRules}
              title="Game Rules"
            >
              <BookOpen size={17} />
              <span>Rules</span>
            </button>
            <button
              className="home-icon-btn"
              onClick={onToggleSound}
              title="Toggle Sound"
            >
              {soundEnabled ? <Volume2 size={17} /> : <VolumeX size={17} />}
            </button>
            <button className="hero-playnow-btn" onClick={onPlayNowClick}>
              <span>PLAY NOW</span>
              <span className="hero-playnow-arrow">↓</span>
            </button>
          </div>
        </header>
      </div>

      {/* Floating Bottom Scroll Cue + Hairline Progress */}
      <div className="hero-seq-footer">
        <div ref={scrollHintRef} className="hero-scroll-cue">
          <span>SCROLL TO DEAL</span>
          <ChevronDown size={15} className="hero-scroll-chevron" />
        </div>
        <div className="hero-seq-progress-track" aria-hidden="true">
          <div ref={progressBarRef} className="hero-seq-progress-fill" />
        </div>
      </div>
    </section>
    </div>
  );
}
