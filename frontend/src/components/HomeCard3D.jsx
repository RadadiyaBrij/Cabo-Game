import React, { useState, useRef } from 'react';
import { sounds } from '../utils/audio';

/**
 * Interactive 3D Playing Card for the Home Page.
 * Supports cursor-reactive 3D tilt, holographic foil glare,
 * click/keyboard 180-degree 3D flip between front SVG and BACK.svg,
 * and click-pop micro-animation without fighting the outer float wrapper.
 */
export default function HomeCard3D({
  frontSrc,
  backSrc,
  label,
  className = '',
  initialFlipped = false,
}) {
  const [flipped, setFlipped] = useState(initialFlipped);
  const [popping, setPopping] = useState(false);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });
  const popTimerRef = useRef(null);

  const handleMouseMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      rx: -py * 24,
      ry: px * 26,
      gx: ((e.clientX - rect.left) / rect.width) * 100,
      gy: ((e.clientY - rect.top) / rect.height) * 100,
      active: true,
    });
  };

  const handleMouseLeave = () => {
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });
  };

  const handleFlip = () => {
    setFlipped((f) => !f);
    setPopping(true);
    sounds.card();
    if (popTimerRef.current) clearTimeout(popTimerRef.current);
    popTimerRef.current = setTimeout(() => setPopping(false), 260);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleFlip();
    }
  };

  return (
    <div className={`home-float-card ${className}`}>
      <div
        className={`home-3d-stage ${popping ? 'is-popping' : ''}`}
        role="button"
        tabIndex={0}
        aria-label={`${label} — click to flip card`}
        aria-pressed={flipped}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        onClick={handleFlip}
        onKeyDown={handleKeyDown}
        style={{
          transform: `rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg) scale(${
            popping ? 0.92 : tilt.active ? 1.07 : 1
          })`,
        }}
      >
        <div className={`home-3d-inner ${flipped ? 'is-flipped' : ''}`}>
          {/* Front Face (Vector SVG Card) */}
          <div className="home-3d-face home-3d-front">
            <img src={frontSrc} alt={label} draggable={false} />
            <div
              className="home-3d-foil"
              style={{
                opacity: tilt.active ? 0.55 : 0,
                background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255, 255, 255, 0.55) 0%, rgba(245, 196, 81, 0.25) 28%, transparent 65%)`,
              }}
            />
          </div>

          {/* Back Face (BACK.svg) */}
          <div className="home-3d-face home-3d-back">
            <img src={backSrc} alt="Card Back" draggable={false} />
            <div
              className="home-3d-foil"
              style={{
                opacity: tilt.active ? 0.45 : 0,
                background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255, 255, 255, 0.45) 0%, rgba(245, 196, 81, 0.2) 30%, transparent 65%)`,
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
