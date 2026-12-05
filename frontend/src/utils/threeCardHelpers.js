import * as THREE from 'three';

export const CARD_RATIO = 63 / 88;

export function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function createRoundedCardShape(w, h, r) {
  const shape = new THREE.Shape();
  const hw = w * 0.5;
  const hh = h * 0.5;
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return shape;
}

export function createNormalizedFaceGeometry(w, h, r) {
  const shape = createRoundedCardShape(w, h, r);
  const geo = new THREE.ShapeGeometry(shape, 10);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) + w * 0.5) / w, (pos.getY(i) + h * 0.5) / h);
  }
  uv.needsUpdate = true;
  return geo;
}

export function createCardEdgeGeometry(w, h, r, depth) {
  const shape = createRoundedCardShape(w, h, r);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 10,
  });
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

export function rasterizeSvgToTexture(url, width, height, maxAniso) {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = maxAniso;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.needsUpdate = true;
      resolve(tex);
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export function createTouchSpringState() {
  return {
    rx: 0,
    ry: 0,
    rz: 0,
    px: 0,
    py: 0,
    pz: 0,
    vrx: 0,
    vry: 0,
    vrz: 0,
    vpx: 0,
    vpy: 0,
    vpz: 0,
    goalRx: 0,
    goalRy: 0,
    goalRz: 0,
    goalPx: 0,
    goalPy: 0,
    goalPz: 0,
    hovered: false,
  };
}

/**
 * Updates spring-damper physics for cursor-touch 3D card reaction from any edge/corner.
 */
export function stepTouchSpring(th, isHit, hitNx, hitNy, hitFacingSign, dNdcX, dNdcY) {
  const stiffness = 0.14;
  const damping = 0.78;

  if (isHit) {
    if (!th.hovered) {
      th.vry += hitFacingSign * (hitNx * 0.05 + dNdcX * 0.7);
      th.vrx += hitFacingSign * (-hitNy * 0.05 - dNdcY * 0.7);
      th.vrz += -hitNx * hitNy * 0.03 + (dNdcX * -hitNy + dNdcY * hitNx) * 0.2;
      th.vpx += dNdcX * 0.16;
      th.vpy += dNdcY * 0.16;
      th.vpz -= 0.03;
    }
    th.goalRx = hitFacingSign * (-hitNy * 0.52);
    th.goalRy = hitFacingSign * (hitNx * 0.58);
    th.goalRz = hitFacingSign * (-hitNx * hitNy * 0.16);
    th.goalPx = hitFacingSign * (hitNx * -0.05);
    th.goalPy = -hitNy * 0.05;
    th.goalPz = -0.14;
  } else {
    th.goalRx = 0;
    th.goalRy = 0;
    th.goalRz = 0;
    th.goalPx = 0;
    th.goalPy = 0;
    th.goalPz = 0;
  }
  th.hovered = isHit;

  th.vrx = (th.vrx + (th.goalRx - th.rx) * stiffness) * damping;
  th.vry = (th.vry + (th.goalRy - th.ry) * stiffness) * damping;
  th.vrz = (th.vrz + (th.goalRz - th.rz) * stiffness) * damping;
  th.vpx = (th.vpx + (th.goalPx - th.px) * stiffness) * damping;
  th.vpy = (th.vpy + (th.goalPy - th.py) * stiffness) * damping;
  th.vpz = (th.vpz + (th.goalPz - th.pz) * stiffness) * damping;

  th.rx += th.vrx;
  th.ry += th.vry;
  th.rz += th.vrz;
  th.px += th.vpx;
  th.py += th.vpy;
  th.pz += th.vpz;
}
