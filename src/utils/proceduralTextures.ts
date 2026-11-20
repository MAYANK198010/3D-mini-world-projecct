/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';

// Procedural high-resolution satellite imagery generator for the Indian Subcontinent
export function createIndianSatelliteTexture(size = 2048): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // 1. Base oceanic gradient (shelf to deep ocean)
  const oceanGrad = ctx.createRadialGradient(size * 0.48, size * 0.55, size * 0.1, size * 0.5, size * 0.5, size * 0.7);
  oceanGrad.addColorStop(0, '#103d58');
  oceanGrad.addColorStop(0.4, '#09253d');
  oceanGrad.addColorStop(1, '#041322');
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, 0, size, size);

  // 2. Continental Shelf / Shallow Bathymetry around the coastline
  ctx.fillStyle = '#1b6478';
  // Western shelf (Gulf of Kutch, Gulf of Khambhat, Konkan)
  ctx.beginPath();
  ctx.ellipse(size * 0.32, size * 0.48, size * 0.14, size * 0.28, -0.15, 0, Math.PI * 2);
  ctx.fill();
  // Eastern shelf (Coromandel, Northern Circars, Bengal Delta)
  ctx.beginPath();
  ctx.ellipse(size * 0.62, size * 0.52, size * 0.13, size * 0.26, 0.2, 0, Math.PI * 2);
  ctx.fill();
  // Sundarbans shallow plume
  ctx.beginPath();
  ctx.ellipse(size * 0.70, size * 0.42, size * 0.10, size * 0.08, 0.3, 0, Math.PI * 2);
  ctx.fill();

  // 3. Indian Subcontinent Land Biome Painting
  // Deccan Plateau base (volcanic basalt & dry deciduous tones)
  const deccanGrad = ctx.createRadialGradient(size * 0.48, size * 0.62, 20, size * 0.48, size * 0.62, size * 0.25);
  deccanGrad.addColorStop(0, '#756345');
  deccanGrad.addColorStop(0.6, '#5e683b');
  deccanGrad.addColorStop(1, '#3f562b');
  ctx.fillStyle = deccanGrad;
  ctx.beginPath();
  ctx.moveTo(size * 0.36, size * 0.48); // Gujarat / Maharashtra
  ctx.lineTo(size * 0.64, size * 0.46); // Odisha
  ctx.lineTo(size * 0.52, size * 0.86); // Kanyakumari
  ctx.closePath();
  ctx.fill();

  // Western Ghats (Dense tropical evergreen rainforest along west coast)
  ctx.save();
  ctx.strokeStyle = '#1e481b';
  ctx.lineWidth = size * 0.035;
  ctx.lineCap = 'round';
  ctx.filter = 'blur(10px)';
  ctx.beginPath();
  ctx.moveTo(size * 0.38, size * 0.50);
  ctx.quadraticCurveTo(size * 0.40, size * 0.68, size * 0.49, size * 0.85);
  ctx.stroke();
  ctx.restore();

  // Kerala & Coastal Malabar (Lush vibrant green)
  ctx.save();
  ctx.fillStyle = '#225b20';
  ctx.filter = 'blur(12px)';
  ctx.beginPath();
  ctx.ellipse(size * 0.46, size * 0.78, size * 0.04, size * 0.10, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Indo-Gangetic Plains (Alluvial fertile emerald and sage green)
  ctx.save();
  ctx.fillStyle = '#4c6f37';
  ctx.filter = 'blur(8px)';
  ctx.beginPath();
  ctx.moveTo(size * 0.30, size * 0.35); // Punjab/Haryana
  ctx.lineTo(size * 0.72, size * 0.38); // Bengal / Assam
  ctx.lineTo(size * 0.68, size * 0.46); // Bihar/Odisha
  ctx.lineTo(size * 0.35, size * 0.44); // MP
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Thar Desert (Golden ochre, sandstone, arid terracotta dunes)
  ctx.save();
  const tharGrad = ctx.createRadialGradient(size * 0.31, size * 0.38, 10, size * 0.31, size * 0.38, size * 0.10);
  tharGrad.addColorStop(0, '#d1a457');
  tharGrad.addColorStop(0.7, '#b78742');
  tharGrad.addColorStop(1, '#7a6f43');
  ctx.fillStyle = tharGrad;
  ctx.filter = 'blur(6px)';
  ctx.beginPath();
  ctx.ellipse(size * 0.32, size * 0.39, size * 0.09, size * 0.08, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Rann of Kutch (White salt crusts)
  ctx.save();
  ctx.fillStyle = '#eae5d8';
  ctx.filter = 'blur(3px)';
  ctx.beginPath();
  ctx.ellipse(size * 0.28, size * 0.46, size * 0.04, size * 0.02, 0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Himalayas & Karakoram (Glacial snow caps, alpine moraine, icy peaks)
  ctx.save();
  const himalayaGrad = ctx.createLinearGradient(size * 0.32, size * 0.18, size * 0.68, size * 0.30);
  himalayaGrad.addColorStop(0, '#f2f6fa'); // Glaciers of Ladakh / Karakoram
  himalayaGrad.addColorStop(0.3, '#d8e5f0'); // Himachal / Uttarakhand
  himalayaGrad.addColorStop(0.6, '#ffffff'); // Nepal border / Kanchenjunga
  himalayaGrad.addColorStop(1, '#c5d8ea'); // Arunachal snowline
  ctx.fillStyle = himalayaGrad;
  ctx.filter = 'blur(4px)';
  ctx.beginPath();
  ctx.moveTo(size * 0.32, size * 0.24); // Ladakh
  ctx.quadraticCurveTo(size * 0.52, size * 0.27, size * 0.78, size * 0.30); // Arunachal
  ctx.lineTo(size * 0.75, size * 0.34);
  ctx.quadraticCurveTo(size * 0.52, size * 0.32, size * 0.33, size * 0.28);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Sacred River Veins (Ganges, Brahmaputra, Indus, Narmada, Godavari, Krishna)
  ctx.save();
  ctx.strokeStyle = '#2b738e';
  ctx.lineWidth = size * 0.0035;
  ctx.lineCap = 'round';
  ctx.beginPath();
  // Ganges
  ctx.moveTo(size * 0.40, size * 0.29);
  ctx.bezierCurveTo(size * 0.46, size * 0.36, size * 0.58, size * 0.38, size * 0.69, size * 0.43);
  // Brahmaputra
  ctx.moveTo(size * 0.78, size * 0.28);
  ctx.bezierCurveTo(size * 0.76, size * 0.33, size * 0.72, size * 0.36, size * 0.69, size * 0.43);
  // Narmada
  ctx.moveTo(size * 0.50, size * 0.48);
  ctx.lineTo(size * 0.35, size * 0.48);
  // Godavari & Krishna
  ctx.moveTo(size * 0.40, size * 0.54);
  ctx.bezierCurveTo(size * 0.48, size * 0.56, size * 0.56, size * 0.58, size * 0.61, size * 0.60);
  ctx.stroke();
  ctx.restore();

  // Procedural Noise and Micro-vegetation Specks
  const imgData = ctx.getImageData(0, 0, size, size);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3];
    if (alpha > 0) {
      const noise = (Math.random() - 0.5) * 14;
      data[i] = Math.max(0, Math.min(255, data[i] + noise));
      data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + noise));
      data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + noise));
    }
  }
  ctx.putImageData(imgData, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

// Procedural Night Lights Mask for Indian Major Metropolitan Centers
export function createIndianNightLightsTexture(size = 1024): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);

  // Indian Megacities & High Density Corridors
  const cityClusters = [
    { x: size * 0.39, y: size * 0.33, r: 18, intensity: 1.0, name: 'Delhi NCR' },
    { x: size * 0.36, y: size * 0.58, r: 16, intensity: 1.0, name: 'Mumbai MMR' },
    { x: size * 0.48, y: size * 0.72, r: 15, intensity: 0.95, name: 'Bengaluru' },
    { x: size * 0.68, y: size * 0.44, r: 14, intensity: 0.9, name: 'Kolkata' },
    { x: size * 0.54, y: size * 0.70, r: 14, intensity: 0.9, name: 'Chennai' },
    { x: size * 0.47, y: size * 0.60, r: 13, intensity: 0.85, name: 'Hyderabad' },
    { x: size * 0.33, y: size * 0.47, r: 12, intensity: 0.85, name: 'Ahmedabad' },
    { x: size * 0.38, y: size * 0.60, r: 11, intensity: 0.8, name: 'Pune' },
    { x: size * 0.46, y: size * 0.37, r: 10, intensity: 0.75, name: 'Lucknow/Kanpur' },
    { x: size * 0.35, y: size * 0.36, r: 10, intensity: 0.75, name: 'Jaipur' },
    { x: size * 0.56, y: size * 0.40, r: 9, intensity: 0.7, name: 'Varanasi/Patna' },
    { x: size * 0.46, y: size * 0.78, r: 9, intensity: 0.8, name: 'Cochin/Kerala Belt' },
    { x: size * 0.40, y: size * 0.66, r: 8, intensity: 0.7, name: 'Goa' },
    { x: size * 0.58, y: size * 0.54, r: 8, intensity: 0.7, name: 'Visakhapatnam' },
  ];

  cityClusters.forEach((city) => {
    const rad = ctx.createRadialGradient(city.x, city.y, 1, city.x, city.y, city.r);
    rad.addColorStop(0, `rgba(255, 235, 170, ${city.intensity})`);
    rad.addColorStop(0.3, `rgba(240, 180, 80, ${city.intensity * 0.7})`);
    rad.addColorStop(0.7, `rgba(200, 120, 40, ${city.intensity * 0.3})`);
    rad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = rad;
    ctx.beginPath();
    ctx.arc(city.x, city.y, city.r, 0, Math.PI * 2);
    ctx.fill();
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// 2D Flat Satellite Backdrop for Surrounding Countries
// (Tibet, China, Myanmar, Pakistan, Afghanistan, Persian Gulf, Sri Lanka)
export function createSurrounding2DTexture(size = 1024): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // 1. Deep ocean base
  ctx.fillStyle = '#0a1d30';
  ctx.fillRect(0, 0, size, size);

  // 2. Surrounding landmasses (flat satellite tint with borders)
  // Tibetan Plateau to the North
  ctx.fillStyle = '#5c5443';
  ctx.fillRect(size * 0.28, 0, size * 0.65, size * 0.25);

  // Pakistan / Afghanistan / Iran to the West
  ctx.fillStyle = '#877b63';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(size * 0.28, 0);
  ctx.lineTo(size * 0.28, size * 0.44);
  ctx.lineTo(size * 0.15, size * 0.55);
  ctx.lineTo(0, size * 0.55);
  ctx.closePath();
  ctx.fill();

  // Myanmar / Southeast Asia to the East
  ctx.fillStyle = '#2f492b';
  ctx.beginPath();
  ctx.moveTo(size * 0.78, size * 0.25);
  ctx.lineTo(size, size * 0.25);
  ctx.lineTo(size, size * 0.75);
  ctx.lineTo(size * 0.82, size * 0.75);
  ctx.lineTo(size * 0.78, size * 0.45);
  ctx.closePath();
  ctx.fill();

  // Sri Lanka to the South
  ctx.fillStyle = '#275225';
  ctx.beginPath();
  ctx.ellipse(size * 0.54, size * 0.89, size * 0.026, size * 0.042, 0.1, 0, Math.PI * 2);
  ctx.fill();

  // Subtle geopolitical boundary lines demarcating 2D flat regions
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 6]);
  // Perimeter border
  ctx.beginPath();
  ctx.moveTo(size * 0.28, size * 0.45);
  ctx.lineTo(size * 0.32, size * 0.24);
  ctx.lineTo(size * 0.78, size * 0.30);
  ctx.lineTo(size * 0.74, size * 0.44);
  ctx.stroke();

  // 2D label watermark in surrounding area
  ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('2D SATELLITE BASE (NEIGHBORING REGIONS)', size * 0.04, size * 0.10);
  ctx.fillText('TIBETAN PLATEAU (2D)', size * 0.40, size * 0.12);
  ctx.fillText('BAY OF BENGAL', size * 0.65, size * 0.65);
  ctx.fillText('ARABIAN SEA', size * 0.18, size * 0.65);
  ctx.fillText('INDIAN OCEAN', size * 0.40, size * 0.96);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Procedural Tactile Paving Texture (ADA/Universal Accessibility Guidelines)
// Used in the accessible house ramp and park paths for visual and tactile cues
export function createTactilePavingTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Bright warning safety yellow base for high-contrast accessibility
  ctx.fillStyle = '#ffcc00';
  ctx.fillRect(0, 0, 256, 256);

  // Truncated tactile hazard/warning blisters (dots in regular grid)
  const step = 32;
  for (let x = 16; x < 256; x += step) {
    for (let y = 16; y < 256; y += step) {
      const grad = ctx.createRadialGradient(x - 2, y - 2, 1, x, y, 10);
      grad.addColorStop(0, '#fff2a8');
      grad.addColorStop(0.5, '#e0b000');
      grad.addColorStop(1, '#9b7a00');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, 9, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(4, 4);
  return texture;
}

// Procedural Water Normal / Ripple Texture for Realistic Ocean Specular Shimmer
export function createOceanNormalTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const imgData = ctx.createImageData(512, 512);
  const data = imgData.data;

  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 512; x++) {
      const idx = (y * 512 + x) * 4;
      // Synthesize multi-frequency wave slopes
      const wave1 = Math.sin(x * 0.08 + y * 0.04);
      const wave2 = Math.cos(x * 0.04 - y * 0.09);
      const wave3 = Math.sin(x * 0.15 + y * 0.12) * 0.5;
      const combined = wave1 + wave2 + wave3;

      const nx = Math.floor(128 + combined * 40);
      const ny = Math.floor(128 - combined * 40);
      const nz = 255;

      data[idx] = Math.max(0, Math.min(255, nx));
      data[idx + 1] = Math.max(0, Math.min(255, ny));
      data[idx + 2] = nz;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(8, 8);
  return texture;
}

// Procedural Realistic Asphalt Road Texture (Micro-gravel aggregate & tar grain)
export function createRealisticAsphaltTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1c2128';
  ctx.fillRect(0, 0, 512, 512);

  const imgData = ctx.getImageData(0, 0, 512, 512);
  const data = imgData.data;

  for (let i = 0; i < data.length; i += 4) {
    const noise = (Math.random() - 0.5) * 28;
    const speckle = Math.random() > 0.88 ? 35 : 0;
    const val = Math.max(18, Math.min(65, 32 + noise + speckle));
    data[i] = val;
    data[i + 1] = val + 2;
    data[i + 2] = val + 4;
  }
  ctx.putImageData(imgData, 0, 0);

  // Faint worn tire rubber streaks along lanes
  ctx.fillStyle = 'rgba(10, 12, 16, 0.25)';
  ctx.fillRect(90, 0, 80, 512);
  ctx.fillRect(340, 0, 80, 512);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 16);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Procedural Realistic Sidewalk Concrete Texture (Scored pavement slabs & curb lines)
export function createSidewalkConcreteTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#a3aebb';
  ctx.fillRect(0, 0, 256, 256);

  // Grain
  const imgData = ctx.getImageData(0, 0, 256, 256);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    const n = (Math.random() - 0.5) * 16;
    data[i] = Math.max(120, Math.min(200, 163 + n));
    data[i + 1] = Math.max(130, Math.min(210, 174 + n));
    data[i + 2] = Math.max(140, Math.min(220, 187 + n));
  }
  ctx.putImageData(imgData, 0, 0);

  // Expansion joint grid lines
  ctx.strokeStyle = 'rgba(70, 80, 95, 0.4)';
  ctx.lineWidth = 3;
  ctx.strokeRect(0, 0, 256, 256);
  ctx.strokeRect(0, 0, 128, 128);
  ctx.strokeRect(128, 0, 128, 128);
  ctx.strokeRect(0, 128, 128, 128);
  ctx.strokeRect(128, 128, 128, 128);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(4, 30);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Procedural Lush Grass & Turf Texture (Multi-tonal emerald with soil and leaf blades)
export function createRealisticGrassTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Deep rich earth-green gradient base
  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, '#2d5a27');
  grad.addColorStop(0.5, '#3b6e32');
  grad.addColorStop(1, '#254b20');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Fine blade noise
  const imgData = ctx.getImageData(0, 0, 512, 512);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    const n = (Math.random() - 0.5) * 32;
    data[i] = Math.max(30, Math.min(80, 48 + n * 0.6));     // Red (soil undertone)
    data[i + 1] = Math.max(70, Math.min(145, 102 + n));    // Green (lush chlorophyll)
    data[i + 2] = Math.max(20, Math.min(60, 38 + n * 0.4)); // Blue
  }
  ctx.putImageData(imgData, 0, 0);

  // Organic clovers & bright blades
  ctx.fillStyle = 'rgba(92, 175, 75, 0.35)';
  for (let i = 0; i < 300; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    ctx.beginPath();
    ctx.ellipse(x, y, 2 + Math.random() * 2, 4 + Math.random() * 5, Math.random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(18, 18);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Procedural Architectural Skyscraper Glass & Window Facade Texture
export function createBuildingFacadeTexture(style: 'modern' | 'commercial' | 'hotel' = 'modern'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Dark tinted architectural glass / concrete mullion structure
  ctx.fillStyle = style === 'hotel' ? '#1e293b' : '#0f172a';
  ctx.fillRect(0, 0, 512, 512);

  const cols = 8;
  const rows = 12;
  const cellW = 512 / cols;
  const cellH = 512 / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * cellW + 3;
      const y = r * cellH + 3;
      const w = cellW - 6;
      const h = cellH - 6;

      // Realistic illuminated windows vs dark reflective glass
      const isLit = Math.random() > 0.45;
      if (isLit) {
        // Warm interior glow
        const glow = ctx.createLinearGradient(x, y, x, y + h);
        glow.addColorStop(0, '#fef08a');
        glow.addColorStop(0.7, '#fde047');
        glow.addColorStop(1, '#eab308');
        ctx.fillStyle = glow;
      } else {
        // Deep sky reflective blue
        const refl = ctx.createLinearGradient(x, y, x + w, y + h);
        refl.addColorStop(0, '#1e3a5f');
        refl.addColorStop(1, '#0a1626');
        ctx.fillStyle = refl;
      }
      ctx.fillRect(x, y, w, h);

      // Window frame divider
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, y, w, h);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 6);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

