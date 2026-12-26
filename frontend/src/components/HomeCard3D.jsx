import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { sounds } from '../utils/audio';
import { getCardSvg, getCardBackSvg } from '../utils/cardAssets';
import {
  CARD_RATIO,
  createNormalizedFaceGeometry,
  createCardEdgeGeometry,
  rasterizeSvgToTexture,
  createTouchSpringState,
  stepTouchSpring,
} from '../utils/threeCardHelpers';

const CARD_W = 1.24;
const CARD_H = CARD_W / CARD_RATIO;
const CARD_THICK = 0.015;
const CARD_RADIUS = 0.075;

const STAGE_CARDS = [
  {
    key: 'back',
    frontUrl: getCardSvg('J', 'C'),
    x: -2.02,
    y: 0.22,
    z: -0.62,
    rx: 0.08,
    ry: Math.PI + 0.16, // Starts showing pink BACK.svg
    rz: 0.28,
    phase: 0.0,
  },
  {
    key: 'king',
    frontUrl: getCardSvg('K', 'H'),
    x: -0.74,
    y: -0.22,
    z: 0.08,
    rx: -0.06,
    ry: 0.16,
    rz: 0.14,
    phase: 1.55,
  },
  {
    key: 'ace',
    frontUrl: getCardSvg('A', 'S'),
    x: 0.62,
    y: 0.22,
    z: 0.56,
    rx: -0.05,
    ry: -0.10,
    rz: -0.09,
    phase: 3.1,
  },
  {
    key: 'queen',
    frontUrl: getCardSvg('Q', 'D'),
    x: 1.98,
    y: -0.14,
    z: -0.14,
    rx: 0.06,
    ry: -0.22,
    rz: -0.22,
    phase: 4.65,
  },
];

/**
 * Three.js 4-card floating showcase for the Home Page Create/Join section.
 * Renders the 4 iconic cards with real-time floating bob, cursor-touch 3D rotation
 * from any direction/corner, and click-to-flip.
 */
export default function HomeCard3D() {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const canHover =
      typeof window !== 'undefined' &&
      window.matchMedia('(hover: hover) and (pointer: fine)').matches;

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setClearColor(0x000000, 0);

    const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, 1.8, 0.1, 40);
    camera.position.set(0, 0.05, 6.2);
    camera.lookAt(0, 0.02, 0);

    const hemi = new THREE.HemisphereLight(0xfff7e6, 0x300B19, 1.05);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfffaf0, 1.35);
    keyLight.position.set(-2.5, 4.5, 6.0);
    scene.add(keyLight);

    const goldRim = new THREE.DirectionalLight(0xEDC967, 0.65);
    goldRim.position.set(4.0, 2.0, -3.0);
    scene.add(goldRim);

    const burgundyFill = new THREE.DirectionalLight(0xEDC967, 0.42);
    burgundyFill.position.set(-3.5, -2.5, 2.5);
    scene.add(burgundyFill);

    const faceGeo = createNormalizedFaceGeometry(CARD_W, CARD_H, CARD_RADIUS);
    const edgeGeo = createCardEdgeGeometry(CARD_W, CARD_H, CARD_RADIUS, CARD_THICK);
    const edgeMat = new THREE.MeshStandardMaterial({
      color: 0xeae5d9,
      roughness: 0.58,
      metalness: 0.04,
    });
    const backMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.4,
      metalness: 0.04,
    });

    const cards = [];
    const raycastMeshes = [];
    const faceMaterials = [];

    STAGE_CARDS.forEach((cfg, idx) => {
      const group = new THREE.Group();
      group.rotation.order = 'YXZ';

      const edgeMesh = new THREE.Mesh(edgeGeo, edgeMat);
      edgeMesh.userData.cardIndex = idx;
      group.add(edgeMesh);

      const frontMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.34,
        metalness: 0.05,
      });
      faceMaterials.push(frontMat);

      const frontMesh = new THREE.Mesh(faceGeo, frontMat);
      frontMesh.position.z = CARD_THICK * 0.5 + 0.0008;
      frontMesh.userData.cardIndex = idx;
      group.add(frontMesh);

      const backMesh = new THREE.Mesh(faceGeo, backMat);
      backMesh.rotation.y = Math.PI;
      backMesh.position.z = -CARD_THICK * 0.5 - 0.0008;
      backMesh.userData.cardIndex = idx;
      group.add(backMesh);

      raycastMeshes.push(frontMesh, backMesh, edgeMesh);

      cards.push({
        cfg,
        group,
        flipAngle: 0,
        targetFlip: 0,
        touch: createTouchSpringState(),
      });

      scene.add(group);
    });

    const syncSize = () => {
      const rect = wrap.getBoundingClientRect();
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.position.z = w < 440 ? 7.4 : 6.2;
      camera.updateProjectionMatrix();
    };
    syncSize();
    window.addEventListener('resize', syncSize);

    let disposed = false;
    const texturesToDispose = [];
    const texW = 640;
    const texH = Math.round(texW / CARD_RATIO);

    const loadAllTextures = async () => {
      const backUrl = getCardBackSvg();
      const [backTex, ...faceTexList] = await Promise.all([
        backUrl ? rasterizeSvgToTexture(backUrl, texW, texH, maxAniso) : null,
        ...STAGE_CARDS.map((c) => rasterizeSvgToTexture(c.frontUrl, texW, texH, maxAniso)),
      ]);

      if (disposed) {
        backTex?.dispose();
        faceTexList.forEach((t) => t?.dispose());
        return;
      }

      if (backTex) {
        texturesToDispose.push(backTex);
        backMat.map = backTex;
        backMat.needsUpdate = true;
      }
      faceTexList.forEach((tex, i) => {
        if (!tex) return;
        texturesToDispose.push(tex);
        faceMaterials[i].map = tex;
        faceMaterials[i].needsUpdate = true;
      });
    };

    loadAllTextures();

    const pointer = { ndcX: 0, ndcY: 0, inside: false };
    let prevNdcX = 0;
    let prevNdcY = 0;
    const raycaster = new THREE.Raycaster();
    const pointerVec = new THREE.Vector2();
    const localHitPt = new THREE.Vector3();
    const localCamPt = new THREE.Vector3();
    let currentHoveredIdx = -1;

    const updatePointerFromEvent = (e) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointer.ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.ndcY = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    };

    const onPointerEnter = (e) => {
      if (!canHover) return;
      pointer.inside = true;
      updatePointerFromEvent(e);
    };

    const onPointerMove = (e) => {
      if (!canHover) return;
      pointer.inside = true;
      updatePointerFromEvent(e);
    };

    const onPointerLeave = () => {
      pointer.inside = false;
      currentHoveredIdx = -1;
      canvas.style.cursor = 'default';
    };

    const onClick = (e) => {
      updatePointerFromEvent(e);
      pointerVec.set(pointer.ndcX, pointer.ndcY);
      raycaster.setFromCamera(pointerVec, camera);
      const hits = raycaster.intersectObjects(raycastMeshes, false);
      if (hits.length > 0) {
        const idx = hits[0].object.userData.cardIndex;
        if (typeof idx === 'number' && cards[idx]) {
          cards[idx].targetFlip += Math.PI;
          cards[idx].touch.vpz -= 0.04;
          sounds.card();
        }
      }
    };

    canvas.addEventListener('pointerenter', onPointerEnter);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerleave', onPointerLeave);
    canvas.addEventListener('click', onClick);

    let rafId = 0;
    const startTime = performance.now();

    const tick = () => {
      if (disposed) return;
      rafId = requestAnimationFrame(tick);

      const elapsed = prefersReducedMotion ? 0 : (performance.now() - startTime) * 0.001;

      for (let i = 0; i < cards.length; i++) {
        const c = cards[i];
        const cfg = c.cfg;
        c.flipAngle += (c.targetFlip - c.flipAngle) * 0.14;

        const floatY = Math.sin(elapsed * 1.45 + cfg.phase) * 0.085;
        const swayRz = Math.sin(elapsed * 0.95 + cfg.phase) * 0.035;
        const swayRy = Math.cos(elapsed * 0.8 + cfg.phase) * 0.045;

        c.group.position.set(
          cfg.x + c.touch.px,
          cfg.y + floatY + c.touch.py,
          cfg.z + c.touch.pz
        );
        c.group.rotation.set(
          cfg.rx + c.touch.rx,
          cfg.ry + swayRy + c.flipAngle + c.touch.ry,
          cfg.rz + swayRz + c.touch.rz
        );
      }

      scene.updateMatrixWorld(true);
      camera.updateMatrixWorld(true);

      const dNdcX = pointer.ndcX - prevNdcX;
      const dNdcY = pointer.ndcY - prevNdcY;
      prevNdcX = pointer.ndcX;
      prevNdcY = pointer.ndcY;

      let hoveredIdx = -1;
      let hitNx = 0;
      let hitNy = 0;
      let hitFacingSign = 1;

      if (canHover && pointer.inside) {
        pointerVec.set(pointer.ndcX, pointer.ndcY);
        raycaster.setFromCamera(pointerVec, camera);
        const hits = raycaster.intersectObjects(raycastMeshes, false);
        if (hits.length > 0) {
          const hit = hits[0];
          const idx = hit.object.userData.cardIndex;
          if (typeof idx === 'number' && cards[idx]) {
            hoveredIdx = idx;
            const grp = cards[idx].group;
            grp.worldToLocal(localHitPt.copy(hit.point));
            grp.worldToLocal(localCamPt.copy(camera.position));
            hitNx = THREE.MathUtils.clamp(localHitPt.x / (CARD_W * 0.5), -1, 1);
            hitNy = THREE.MathUtils.clamp(localHitPt.y / (CARD_H * 0.5), -1, 1);
            hitFacingSign = localCamPt.z >= 0 ? 1 : -1;
          }
        }
      }

      if (hoveredIdx !== currentHoveredIdx) {
        currentHoveredIdx = hoveredIdx;
        canvas.style.cursor = hoveredIdx !== -1 ? 'pointer' : 'default';
      }

      for (let i = 0; i < cards.length; i++) {
        stepTouchSpring(
          cards[i].touch,
          i === hoveredIdx,
          hitNx,
          hitNy,
          hitFacingSign,
          dNdcX,
          dNdcY
        );
      }

      renderer.render(scene, camera);
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', syncSize);
      canvas.removeEventListener('pointerenter', onPointerEnter);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('click', onClick);

      faceGeo.dispose();
      edgeGeo.dispose();
      edgeMat.dispose();
      backMat.dispose();
      faceMaterials.forEach((m) => m.dispose());
      texturesToDispose.forEach((t) => t.dispose());
      renderer.dispose();
    };
  }, []);

  return (
    <div
      ref={wrapRef}
      className="home-depth-scene"
      aria-label="Interactive 3D CABO cards — hover edges or click to flip"
    >
      <canvas ref={canvasRef} className="home-3d-deck-canvas" />
    </div>
  );
}
