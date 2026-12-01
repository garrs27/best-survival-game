// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// view is scaled to fit the window and centred, the margin filled dark. The camera
// follows Ash across the valley, and a threat arrow at the screen edge points at any
// wolf the camera cannot see yet — the danger is shown before it arrives. Night is a
// real darkness overlay with light cut out around Ash, the torch and campfires.
import {
  CRAFT, DAY_LENGTH, FONT, PALETTE, PLAYER, VIEW, WOLF, WORLD,
} from './config.js';
import { KIND_BUSH, KIND_ROCK, KIND_TREE } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const SLOT_NAMES = ['Wood', 'Stone', 'Berries', 'Torch', 'Campfire', 'Wall'];
const SLOT_KEYS = ['1', '2', '3', '4', '5', '6'];

function lerp(a, b, t) {
  return a + (b - a) * t;
}
function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mixColor(hexA, hexB, t) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  return `rgb(${Math.round(lerp(a[0], b[0], t))}, ${Math.round(lerp(a[1], b[1], t))}, ${Math.round(lerp(a[2], b[2], t))})`;
}
/** Deterministic speckle for a ground tile, from its grid coordinates alone. */
function speckle(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >>> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const lightCanvas = document.createElement('canvas');
  lightCanvas.width = VIEW.width;
  lightCanvas.height = VIEW.height;
  const lightCtx = lightCanvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const camera = { x: WORLD.width / 2, y: WORLD.height / 2 };
  const fonts = new Map();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / VIEW.width, height / VIEW.height);
    view.x = (width - VIEW.width * view.scale) / 2;
    view.y = (height - VIEW.height * view.scale) / 2;
  }
  window.addEventListener('resize', resize);
  resize();

  function text(value, x, y, size, color, align, weight) {
    const key = `${size}|${weight || ''}`;
    if (!fonts.has(key)) fonts.set(key, `${weight || ''} ${size}px ${FONT}`);
    ctx.font = fonts.get(key);
    ctx.fillStyle = color;
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(value, x, y);
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function bar(x, y, w, h, fraction, fill, label, icon) {
    ctx.fillStyle = PALETTE.barBack;
    roundRect(x, y, w, h, h / 2);
    ctx.fill();
    const f = Math.max(0, Math.min(1, fraction));
    if (f > 0) {
      ctx.fillStyle = fill;
      roundRect(x + 2, y + 2, (w - 4) * f, h - 4, (h - 4) / 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(244, 234, 210, 0.5)';
    ctx.lineWidth = 1.5;
    roundRect(x, y, w, h, h / 2);
    ctx.stroke();
    if (icon) text(icon, x - 8, y + h - 4, 18, '#fff', 'right');
    if (label) text(label, x + w + 10, y + h - 4, 15, PALETTE.text, 'left', 'bold');
  }

  // ---- terrain -----------------------------------------------------------------
  function drawGround(state, daylight) {
    const grass = mixColor(PALETTE.grassNight, PALETTE.grassDay, daylight);
    ctx.fillStyle = grass;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    // Soft patches of darker and lighter grass, fixed to the world grid.
    const tile = 160;
    const left = Math.floor(camera.x - VIEW.width / 2);
    const top = Math.floor(camera.y - VIEW.height / 2);
    for (let gx = Math.floor(left / tile); gx <= Math.floor((left + VIEW.width) / tile); gx += 1) {
      for (let gy = Math.floor(top / tile); gy <= Math.floor((top + VIEW.height) / tile); gy += 1) {
        const s = speckle(gx, gy);
        if (s < 0.3) continue;
        const px = gx * tile - camera.x + VIEW.width / 2;
        const py = gy * tile - camera.y + VIEW.height / 2;
        ctx.fillStyle = s < 0.62 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,220,0.05)';
        ctx.beginPath();
        ctx.ellipse(px + 40, py + 50, 70, 44, s * 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // The valley's edge: a ring of dark pines hems the world in.
    ctx.strokeStyle = mixColor('#12251a', '#2c5a34', daylight);
    ctx.lineWidth = 46;
    ctx.strokeRect(
      23 - camera.x + VIEW.width / 2, 23 - camera.y + VIEW.height / 2,
      WORLD.width - 46, WORLD.height - 46,
    );
    // A dirt clearing where Ash made camp, at the valley's heart.
    const cx = WORLD.width / 2 - camera.x + VIEW.width / 2;
    const cy = WORLD.height / 2 - camera.y + VIEW.height / 2;
    ctx.fillStyle = mixColor('#3a2c1e', PALETTE.dirt, daylight);
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 120, 84, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  function drawDecor(state, daylight) {
    for (const item of state.decor) {
      const px = item.x - camera.x + VIEW.width / 2;
      const py = item.y - camera.y + VIEW.height / 2;
      if (px < -20 || px > VIEW.width + 20 || py < -20 || py > VIEW.height + 20) continue;
      if (item.kind === 0) {
        ctx.strokeStyle = mixColor('#16281c', '#4d7a3d', daylight);
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let b = -1; b <= 1; b += 1) {
          ctx.moveTo(px + b * 4, py);
          ctx.lineTo(px + b * 6, py - 9 - item.seed * 5);
        }
        ctx.stroke();
      } else {
        ctx.fillStyle = item.seed < 0.5 ? '#e8a2b8' : '#f4d35e';
        ctx.beginPath();
        ctx.arc(px, py, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function toScreen(x, y) {
    return { x: x - camera.x + VIEW.width / 2, y: y - camera.y + VIEW.height / 2 };
  }
  function onScreen(x, y, margin) {
    const p = toScreen(x, y);
    return p.x > -margin && p.x < VIEW.width + margin && p.y > -margin && p.y < VIEW.height + margin;
  }

  function drawTree(node, time) {
    const p = toScreen(node.x, node.y);
    if (!onScreen(node.x, node.y, 90)) return;
    const sway = Math.sin(time * 0.9 + node.sway) * 2.5;
    const worn = node.hits / node.maxHits;
    ctx.fillStyle = PALETTE.trunk;
    ctx.fillRect(p.x - 5, p.y - 6, 10, 26);
    const layers = [
      { y: -58, w: 34 }, { y: -38, w: 48 }, { y: -16, w: 62 },
    ];
    for (let i = 0; i < layers.length; i += 1) {
      const layer = layers[i];
      const shade = i === 0 ? '#4a7a44' : i === 1 ? PALETTE.pine : PALETTE.pineDark;
      ctx.fillStyle = shade;
      ctx.globalAlpha = 1 - worn * 0.25;
      ctx.beginPath();
      ctx.moveTo(p.x + sway - layer.w / 2, p.y + layer.y + 22);
      ctx.lineTo(p.x + sway, p.y + layer.y - 8);
      ctx.lineTo(p.x + sway + layer.w / 2, p.y + layer.y + 22);
      ctx.closePath();
      ctx.fill();
    }
    // A dusting of snow on the very tip.
    ctx.globalAlpha = 1 - worn * 0.25;
    ctx.fillStyle = PALETTE.pineSnow;
    ctx.beginPath();
    ctx.moveTo(p.x + sway - 7, p.y - 52);
    ctx.lineTo(p.x + sway, p.y - 66);
    ctx.lineTo(p.x + sway + 7, p.y - 52);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    if (node.hits > 0) {
      ctx.fillStyle = '#fff';
      text('✕'.repeat(node.hits), p.x, p.y - 66, 13, '#ffe9a8', 'center', 'bold');
    }
  }

  function drawRock(node) {
    const p = toScreen(node.x, node.y);
    if (!onScreen(node.x, node.y, 60)) return;
    const worn = node.hits / node.maxHits;
    ctx.fillStyle = PALETTE.rockDark;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 8, 30, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.rock;
    ctx.beginPath();
    ctx.moveTo(p.x - 26, p.y + 8);
    ctx.lineTo(p.x - 14, p.y - 20 + worn * 8);
    ctx.lineTo(p.x + 8, p.y - 26 + worn * 8);
    ctx.lineTo(p.x + 26, p.y + 8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.beginPath();
    ctx.moveTo(p.x - 14, p.y - 20 + worn * 8);
    ctx.lineTo(p.x + 8, p.y - 26 + worn * 8);
    ctx.lineTo(p.x + 2, p.y - 6);
    ctx.closePath();
    ctx.fill();
  }

  function drawBush(node) {
    const p = toScreen(node.x, node.y);
    if (!onScreen(node.x, node.y, 60)) return;
    ctx.fillStyle = PALETTE.berryLeaf;
    ctx.beginPath();
    ctx.arc(p.x - 12, p.y - 4, 14, 0, Math.PI * 2);
    ctx.arc(p.x + 10, p.y - 8, 16, 0, Math.PI * 2);
    ctx.arc(p.x + 2, p.y + 4, 15, 0, Math.PI * 2);
    ctx.fill();
    if (node.hits === 0) {
      ctx.fillStyle = PALETTE.berry;
      for (const [bx, by] of [[-14, -10], [8, -14], [14, 0], [-2, 4], [2, -8]]) {
        ctx.beginPath();
        ctx.arc(p.x + bx, p.y + by, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawWall(wall, time) {
    const p = toScreen(wall.x, wall.y);
    if (!onScreen(wall.x, wall.y, 60)) return;
    ctx.fillStyle = '#6b4423';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 16, 34, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    for (let i = -2; i <= 2; i += 1) {
      const lx = p.x + i * 13;
      const top = p.y - 26 - Math.abs(i) * 2;
      ctx.fillStyle = i % 2 === 0 ? '#8a5a30' : '#7a4e28';
      ctx.beginPath();
      ctx.moveTo(lx - 6, p.y + 16);
      ctx.lineTo(lx - 6, top + 6);
      ctx.lineTo(lx, top);
      ctx.lineTo(lx + 6, top + 6);
      ctx.lineTo(lx + 6, p.y + 16);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = '#5a3d26';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(p.x - 32, p.y - 2);
    ctx.lineTo(p.x + 32, p.y - 2);
    ctx.stroke();
    void time;
  }

  function drawFire(fire, time) {
    const p = toScreen(fire.x, fire.y);
    if (!onScreen(fire.x, fire.y, 320)) return;
    const flicker = Math.sin(fire.flicker) * 0.5 + Math.sin(fire.flicker * 2.7) * 0.5;
    ctx.fillStyle = '#4a4a4a';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 10, 34, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#6b4423';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(p.x - 22, p.y + 8);
    ctx.lineTo(p.x + 22, p.y - 2);
    ctx.moveTo(p.x + 22, p.y + 8);
    ctx.lineTo(p.x - 22, p.y - 2);
    ctx.stroke();
    const flameH = 34 + flicker * 7;
    const grad = ctx.createRadialGradient(p.x, p.y - 12, 2, p.x, p.y - 12, 30);
    grad.addColorStop(0, '#fff3b0');
    grad.addColorStop(0.45, PALETTE.flame);
    grad.addColorStop(1, 'rgba(255, 90, 20, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(p.x - 14, p.y + 6);
    ctx.quadraticCurveTo(p.x - 16, p.y - flameH, p.x, p.y - flameH - 8);
    ctx.quadraticCurveTo(p.x + 16, p.y - flameH, p.x + 14, p.y + 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ff5a14';
    ctx.beginPath();
    ctx.arc(p.x - 8, p.y - 4, 3, 0, Math.PI * 2);
    ctx.arc(p.x + 9, p.y - 8, 2.5, 0, Math.PI * 2);
    ctx.fill();
    void time;
  }

  function drawWolf(wolf, time) {
    const p = toScreen(wolf.x, wolf.y);
    if (!onScreen(wolf.x, wolf.y, 80)) return;
    const run = Math.sin(wolf.phase * 2) * 3;
    ctx.fillStyle = WOLF_BODY;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, 24, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    // Head, toward the player.
    const hx = p.x + 22;
    const hy = p.y - 6 + run * 0.4;
    ctx.fillStyle = WOLF_BODY;
    ctx.beginPath();
    ctx.arc(hx, hy, 11, 0, Math.PI * 2);
    ctx.fill();
    // Ears.
    ctx.beginPath();
    ctx.moveTo(hx - 8, hy - 8);
    ctx.lineTo(hx - 5, hy - 18);
    ctx.lineTo(hx - 1, hy - 9);
    ctx.moveTo(hx + 2, hy - 9);
    ctx.lineTo(hx + 6, hy - 18);
    ctx.lineTo(hx + 9, hy - 8);
    ctx.fill();
    // Tail.
    ctx.strokeStyle = WOLF_BODY;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(p.x - 22, p.y - 2);
    ctx.quadraticCurveTo(p.x - 34, p.y - 10 + run, p.x - 30, p.y - 18 + run);
    ctx.stroke();
    // Glowing ember eyes — the thing you see first in the dark.
    ctx.fillStyle = PALETTE.wolfEye;
    ctx.beginPath();
    ctx.arc(hx + 3, hy - 3, 2.6, 0, Math.PI * 2);
    ctx.arc(hx + 8, hy - 3, 2.6, 0, Math.PI * 2);
    ctx.fill();
    // Legs, mid-stride.
    ctx.strokeStyle = '#2c3038';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(p.x - 12, p.y + 8);
    ctx.lineTo(p.x - 12 + run, p.y + 16);
    ctx.moveTo(p.x + 12, p.y + 8);
    ctx.lineTo(p.x + 12 - run, p.y + 16);
    ctx.stroke();
    if (wolf.hp < WOLF.health) {
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(p.x - 16, p.y - 30, 32, 5);
      ctx.fillStyle = '#ff5d5d';
      ctx.fillRect(p.x - 15, p.y - 29, 30 * (wolf.hp / WOLF.health), 3);
    }
    void time;
  }
  const WOLF_BODY = PALETTE.wolf;

  function drawPlayer(player, time) {
    const p = toScreen(player.x, player.y);
    const bob = player.moving ? Math.sin(time * 11) * 2 : 0;
    const blink = player.hurtTimer > 0 && Math.floor(time * 14) % 2 === 0;
    ctx.globalAlpha = blink ? 0.45 : 1;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 16, 16, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    // Axe, raised while swinging.
    const swing = player.swingTimer > 0 ? 1 - player.swingTimer / PLAYER.swingTime : 0;
    const axeAngle = player.swingTimer > 0 ? lerp(-2.2, 0.9, swing) : -0.5;
    const handX = p.x + player.face * 12;
    const handY = p.y - 2 + bob;
    ctx.save();
    ctx.translate(handX, handY);
    ctx.rotate(axeAngle * player.face);
    ctx.strokeStyle = '#7a4e28';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(player.face * 4, -22);
    ctx.stroke();
    ctx.fillStyle = '#c9ced6';
    ctx.beginPath();
    ctx.moveTo(player.face * 4, -26);
    ctx.lineTo(player.face * 14, -20);
    ctx.lineTo(player.face * 12, -12);
    ctx.lineTo(player.face * 4, -16);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    // Body: a rust-red coat.
    ctx.fillStyle = PALETTE.playerCoat;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 2 + bob * 0.4, 13, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#8a3d20';
    ctx.fillRect(p.x - 13, p.y + 4 + bob * 0.4, 26, 4);
    // Head + wide-brim hat.
    ctx.fillStyle = PALETTE.playerSkin;
    ctx.beginPath();
    ctx.arc(p.x, p.y - 16 + bob, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.playerHat;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y - 20 + bob, 15, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(p.x, p.y - 21 + bob, 7, Math.PI, 0);
    ctx.fill();
    // Eyes look where Ash faces.
    ctx.fillStyle = '#222';
    ctx.beginPath();
    ctx.arc(p.x + player.face * 4, p.y - 17 + bob, 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    // Torch glow in hand when lit.
    if (player.torchLit) {
      const grad = ctx.createRadialGradient(p.x - player.face * 8, p.y - 26, 2, p.x - player.face * 8, p.y - 26, 26);
      grad.addColorStop(0, 'rgba(255, 210, 90, 0.9)');
      grad.addColorStop(1, 'rgba(255, 140, 40, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x - player.face * 8, p.y - 26, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffb02e';
      ctx.beginPath();
      ctx.arc(p.x - player.face * 8, p.y - 26, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawFloaters(state) {
    ctx.textAlign = 'center';
    for (const item of state.floaters) {
      if (!item.active) continue;
      const p = toScreen(item.x, item.y);
      const fade = 1 - item.life / item.maxLife;
      ctx.globalAlpha = fade;
      text(item.text, p.x, p.y, 16, item.color, 'center', 'bold');
    }
    ctx.globalAlpha = 1;
  }

  // ---- night lighting ----------------------------------------------------------
  function drawDarkness(state, daylight) {
    const darkness = 1 - daylight;
    if (darkness <= 0.02) return;
    lightCtx.clearRect(0, 0, VIEW.width, VIEW.height);
    lightCtx.fillStyle = `rgba(8, 12, 26, ${0.88 * darkness})`;
    lightCtx.fillRect(0, 0, VIEW.width, VIEW.height);
    lightCtx.globalCompositeOperation = 'destination-out';
    function hole(x, y, radius, strength) {
      const grad = lightCtx.createRadialGradient(x, y, radius * 0.15, x, y, radius);
      grad.addColorStop(0, `rgba(0,0,0,${strength})`);
      grad.addColorStop(0.7, `rgba(0,0,0,${strength * 0.55})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      lightCtx.fillStyle = grad;
      lightCtx.beginPath();
      lightCtx.arc(x, y, radius, 0, Math.PI * 2);
      lightCtx.fill();
    }
    const pp = toScreen(state.player.x, state.player.y);
    hole(pp.x, pp.y, state.player.torchLit ? CRAFT.torch.lightRadius : 130, 0.95);
    for (const fire of state.fires) {
      if (!fire.active) continue;
      const fp = toScreen(fire.x, fire.y);
      hole(fp.x, fp.y, CRAFT.campfire.lightRadius + Math.sin(fire.flicker) * 10, 0.97);
    }
    lightCtx.globalCompositeOperation = 'source-over';
    ctx.drawImage(lightCanvas, 0, 0);
    // Ember glow around wolves' eyes stays visible in the dark.
    for (const wolf of state.wolves) {
      if (!wolf.active) continue;
      const wp = toScreen(wolf.x, wolf.y);
      if (wp.x < -40 || wp.x > VIEW.width + 40 || wp.y < -40 || wp.y > VIEW.height + 40) continue;
      const grad = ctx.createRadialGradient(wp.x + 22, wp.y - 9, 1, wp.x + 22, wp.y - 9, 26);
      grad.addColorStop(0, 'rgba(255, 176, 46, 0.5)');
      grad.addColorStop(1, 'rgba(255, 176, 46, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(wp.x + 22, wp.y - 9, 26, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawThreatArrows(state) {
    const margin = 34;
    for (const wolf of state.wolves) {
      if (!wolf.active) continue;
      const p = toScreen(wolf.x, wolf.y);
      if (p.x > -10 && p.x < VIEW.width + 10 && p.y > -10 && p.y < VIEW.height + 10) continue;
      // Keep the arrow clear of the HUD panels: below the top bar, above the hotbar.
      const cx = Math.max(margin, Math.min(VIEW.width - margin, p.x));
      const cy = Math.max(116, Math.min(VIEW.height - 110, p.y));
      const angle = Math.atan2(p.y - cy, p.x - cx);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.fillStyle = '#ff5d5d';
      ctx.beginPath();
      ctx.moveTo(16, 0);
      ctx.lineTo(-8, -10);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-8, 10);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#ff8a8a';
      text('WOLF', cx, cy + 26, 11, '#ff8a8a', 'center', 'bold');
    }
  }

  // ---- HUD ---------------------------------------------------------------------
  function drawHud(state, screen, daylight, phase) {
    // Top-left: health and hunger.
    ctx.fillStyle = PALETTE.panel;
    roundRect(14, 12, 300, 74, 10);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1.5;
    roundRect(14, 12, 300, 74, 10);
    ctx.stroke();
    bar(48, 24, 220, 18, state.player.health / PLAYER.maxHealth, PALETTE.heart, `${Math.ceil(state.player.health)}`, '♥');
    bar(48, 52, 220, 18, state.player.hunger / PLAYER.maxHunger, PALETTE.hunger, `${Math.ceil(state.player.hunger)}`, '◐');
    if (state.player.hunger <= 0) {
      text('STARVING!', 282, 66, 14, '#ff6b6b', 'left', 'bold');
    }

    // Top-centre: the day dial — sun and moon travel an arc under the day and phase.
    const dialX = VIEW.width / 2;
    ctx.fillStyle = PALETTE.panel;
    roundRect(dialX - 150, 12, 300, 100, 10);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1.5;
    roundRect(dialX - 150, 12, 300, 100, 10);
    ctx.stroke();
    const frac = state.clock / DAY_LENGTH;
    const angle = Math.PI * (1 - frac);
    const arcY = 102;
    const arcR = 28;
    const orbX = dialX + Math.cos(angle) * arcR;
    const orbY = arcY - Math.sin(angle) * arcR;
    ctx.strokeStyle = 'rgba(244, 234, 210, 0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(dialX, arcY, arcR, Math.PI, 0);
    ctx.stroke();
    if (phase === 'night' || phase === 'dusk') {
      ctx.fillStyle = '#e8e4d2';
      ctx.beginPath();
      ctx.arc(orbX, orbY, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#c9c4ae';
      ctx.beginPath();
      ctx.arc(orbX - 4, orbY - 3, 3, 0, Math.PI * 2);
      ctx.arc(orbX + 3, orbY + 4, 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#ffd23c';
      ctx.beginPath();
      ctx.arc(orbX, orbY, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffd23c';
      ctx.lineWidth = 2;
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(orbX + Math.cos(a) * 14, orbY + Math.sin(a) * 14);
        ctx.lineTo(orbX + Math.cos(a) * 17, orbY + Math.sin(a) * 17);
        ctx.stroke();
      }
    }
    const phaseLabel = phase === 'dawn' ? 'Dawn' : phase === 'day' ? 'Daytime' : phase === 'dusk' ? 'Dusk' : 'Night';
    text(`Day ${state.day} — ${phaseLabel}`, dialX, 34, 18, PALETTE.text, 'center', 'bold');
    const clockText = `${String(Math.floor(frac * 24)).padStart(2, '0')}:${String(Math.floor((frac * 24 % 1) * 60)).padStart(2, '0')}`;
    text(clockText, dialX, 58, 14, PALETTE.muted, 'center');

    // Top-right: score and the night's tally.
    ctx.fillStyle = PALETTE.panel;
    roundRect(VIEW.width - 314, 12, 300, 74, 10);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1.5;
    roundRect(VIEW.width - 314, 12, 300, 74, 10);
    ctx.stroke();
    text(`Score ${state.score}`, VIEW.width - 30, 40, 20, PALETTE.text, 'right', 'bold');
    text(`Wolves driven off ${state.wolvesDrivenOff + state.wolvesSlain}  •  Gathered ${state.gathered}`, VIEW.width - 30, 68, 14, PALETTE.muted, 'right');

    // Bottom: the six-slot hotbar.
    const slotSize = 62;
    const gap = 8;
    const total = 6 * slotSize + 5 * gap;
    const startX = (VIEW.width - total) / 2;
    const barY = VIEW.height - slotSize - 14;
    for (let i = 0; i < 6; i += 1) {
      const x = startX + i * (slotSize + gap);
      const selected = state.selectedSlot === i;
      ctx.fillStyle = selected ? 'rgba(216, 192, 138, 0.35)' : PALETTE.panel;
      roundRect(x, barY, slotSize, slotSize, 8);
      ctx.fill();
      ctx.strokeStyle = selected ? '#ffd23c' : PALETTE.panelEdge;
      ctx.lineWidth = selected ? 3 : 1.5;
      roundRect(x, barY, slotSize, slotSize, 8);
      ctx.stroke();
      const count = [state.inventory.wood, state.inventory.stone, state.inventory.berries, state.inventory.torch, state.inventory.campfire, state.inventory.wall][i];
      drawSlotIcon(i, x + slotSize / 2, barY + 26, daylight);
      text(SLOT_NAMES[i], x + slotSize / 2, barY + slotSize - 8, 11, selected ? '#ffe9a8' : PALETTE.muted, 'center');
      text(SLOT_KEYS[i], x + 8, barY + 14, 12, PALETTE.muted, 'left', 'bold');
      if (count > 0) text(`×${count}`, x + slotSize - 8, barY + 14, 13, PALETTE.text, 'right', 'bold');
    }

    // The hint line under the hotbar's left: what the selected slot does.
    const hints = [
      'Wood — chop pines to gather it',
      'Stone — mine rocks to gather it',
      'Berries — press E or B to eat one (+30 food)',
      'Torch — press B to light it (2 wood + 1 berry)',
      'Campfire — press B to build it (5 wood + 3 stone)',
      'Wall — press B to raise it (4 wood)',
    ];
    text(hints[state.selectedSlot], 16, VIEW.height - 4, 13, PALETTE.muted, 'left');

    // A message from the world, centre screen, fading.
    if (state.messageTimer > 0 && state.message) {
      ctx.globalAlpha = Math.min(1, state.messageTimer);
      const mw = ctx.measureText(state.message).width + 36;
      ctx.fillStyle = PALETTE.panel;
      roundRect((VIEW.width - mw) / 2, 128, mw, 34, 8);
      ctx.fill();
      text(state.message, VIEW.width / 2, 151, 15, PALETTE.text, 'center');
      ctx.globalAlpha = 1;
    }
    void screen;
  }

  function drawSlotIcon(slot, x, y, daylight) {
    void daylight;
    if (slot === 0) {
      ctx.fillStyle = '#8a5a30';
      ctx.fillRect(x - 3, y - 14, 6, 22);
      ctx.fillStyle = '#a06a38';
      ctx.beginPath();
      ctx.arc(x, y - 14, 7, 0, Math.PI * 2);
      ctx.fill();
    } else if (slot === 1) {
      ctx.fillStyle = PALETTE.rock;
      ctx.beginPath();
      ctx.moveTo(x - 12, y + 8);
      ctx.lineTo(x - 5, y - 10);
      ctx.lineTo(x + 10, y - 6);
      ctx.lineTo(x + 12, y + 8);
      ctx.closePath();
      ctx.fill();
    } else if (slot === 2) {
      ctx.fillStyle = PALETTE.berry;
      for (const [bx, by] of [[-8, 2], [6, -4], [0, 6]]) {
        ctx.beginPath();
        ctx.arc(x + bx, y + by, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (slot === 3) {
      ctx.strokeStyle = '#7a4e28';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x, y + 10);
      ctx.lineTo(x, y - 8);
      ctx.stroke();
      ctx.fillStyle = '#ffb02e';
      ctx.beginPath();
      ctx.arc(x, y - 12, 6, 0, Math.PI * 2);
      ctx.fill();
    } else if (slot === 4) {
      ctx.fillStyle = '#ff9a3c';
      ctx.beginPath();
      ctx.moveTo(x - 8, y + 8);
      ctx.quadraticCurveTo(x - 9, y - 12, x, y - 16);
      ctx.quadraticCurveTo(x + 9, y - 12, x + 8, y + 8);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillStyle = '#8a5a30';
      for (let i = -1; i <= 1; i += 1) {
        ctx.beginPath();
        ctx.moveTo(x + i * 9 - 4, y + 10);
        ctx.lineTo(x + i * 9 - 4, y - 8);
        ctx.lineTo(x + i * 9, y - 14);
        ctx.lineTo(x + i * 9 + 4, y - 8);
        ctx.lineTo(x + i * 9 + 4, y + 10);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  // ---- screens -----------------------------------------------------------------
  function drawPanel(title, lines, prompt, accent) {
    ctx.fillStyle = 'rgba(8, 12, 10, 0.55)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const width = 640;
    const height = 150 + lines.length * 30;
    const x = (VIEW.width - width) / 2;
    const y = (VIEW.height - height) / 2;
    ctx.fillStyle = PALETTE.panel;
    roundRect(x, y, width, height, 14);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 2;
    roundRect(x, y, width, height, 14);
    ctx.stroke();
    text(title, VIEW.width / 2, y + 62, 44, accent || '#ffc23c', 'center', 'bold');
    lines.forEach((line, i) => {
      text(line.text, VIEW.width / 2, y + 108 + i * 30, line.size || 17, line.color || PALETTE.text, 'center', line.bold ? 'bold' : '');
    });
    text(prompt, VIEW.width / 2, y + height - 26, 16, PALETTE.muted, 'center');
  }

  function drawTitle(state, best) {
    drawPanel('EMBERFALL', [
      { text: 'Survive the Long Night', size: 20, color: '#ffd23c', bold: true },
      { text: 'You are Ash, a forager in a pine valley. Gather by day,', size: 17 },
      { text: 'build a fire before dusk — the ember-wolves hunt at night.', size: 17 },
      { text: 'WASD move  •  Click / Space chop & fight  •  1–6 hotbar  •  B build  •  E eat  •  P pause  •  M mute', size: 14, color: PALETTE.muted },
      { text: best > 0 ? `Best score ${best}` : 'Your first night awaits.', size: 16, color: '#ffd23c' },
    ], 'Press Space or click to begin');
    void state;
  }

  function drawPaused(state) {
    drawPanel('PAUSED', [
      { text: `Day ${state.day} — score ${state.score}`, size: 18 },
      { text: 'The valley waits. The wolves do not.', size: 16, color: PALETTE.muted },
    ], 'Press P or Space to keep going');
  }

  function drawOver(state, best) {
    const title = state.player.health <= 0 && state.player.hunger <= 0 ? 'STARVED IN THE DARK' : 'THE NIGHT TOOK ASH';
    drawPanel(title, [
      { text: `You survived ${state.day - 1} night${state.day - 1 === 1 ? '' : 's'} — score ${state.score}`, size: 19, bold: true },
      { text: `Wolves driven off ${state.wolvesDrivenOff + state.wolvesSlain}  •  Gathered ${state.gathered} times`, size: 16 },
      { text: `Best score ${Math.max(best, state.score)}`, size: 16, color: '#ffd23c' },
    ], 'Press Space or click to try again', '#ff6b6b');
  }

  // ---- the frame -----------------------------------------------------------------
  function draw(state, screen, best, daylightValue, phaseValue) {
    const time = state.elapsed;
    const daylight = daylightValue;
    const phase = phaseValue;
    // Ease the camera toward Ash — but snap when it is far away (a staged scene, or
    // a return from another tab), so the player is never off-screen.
    const targetX = Math.max(VIEW.width / 2, Math.min(WORLD.width - VIEW.width / 2, state.player.x));
    const targetY = Math.max(VIEW.height / 2, Math.min(WORLD.height - VIEW.height / 2, state.player.y));
    if (Math.hypot(targetX - camera.x, targetY - camera.y) > 500) {
      camera.x = targetX;
      camera.y = targetY;
    } else {
      camera.x += (targetX - camera.x) * 0.12;
      camera.y += (targetY - camera.y) * 0.12;
    }

    ctx.save();
    ctx.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    ctx.fillStyle = '#0b0e14';
    ctx.fillRect(-view.x / view.scale, -view.y / view.scale, VIEW.width + (view.x * 2) / view.scale, VIEW.height + (view.y * 2) / view.scale);
    drawGround(state, daylight);
    drawDecor(state, daylight);
    // Draw in depth order: fires and walls first, then nodes sorted by y, then creatures.
    for (const fire of state.fires) if (fire.active) drawFire(fire, time);
    for (const wall of state.walls) if (wall.active) drawWall(wall, time);
    const drawables = [];
    for (const node of state.nodes) if (node.active) drawables.push({ y: node.y, draw: () => {
      if (node.kind === KIND_TREE) drawTree(node, time);
      else if (node.kind === KIND_ROCK) drawRock(node);
      else drawBush(node);
    } });
    for (const wolf of state.wolves) if (wolf.active) drawables.push({ y: wolf.y, draw: () => drawWolf(wolf, time) });
    drawables.push({ y: state.player.y, draw: () => drawPlayer(state.player, time) });
    drawables.sort((a, b) => a.y - b.y);
    for (const item of drawables) item.draw();
    drawFloaters(state);
    drawDarkness(state, daylight);
    if (screen === SCREEN_PLAY) drawThreatArrows(state);
    if (screen !== SCREEN_TITLE) drawHud(state, screen, daylight, phase);
    if (screen === SCREEN_TITLE) drawTitle(state, best);
    else if (screen === SCREEN_PAUSED) drawPaused(state);
    else if (screen === SCREEN_OVER) drawOver(state, best);
    ctx.restore();
  }

  /** Put the camera exactly on Ash (clamped to the valley): for staged scenes. */
  function snapCamera(state) {
    camera.x = Math.max(VIEW.width / 2, Math.min(WORLD.width - VIEW.width / 2, state.player.x));
    camera.y = Math.max(VIEW.height / 2, Math.min(WORLD.height - VIEW.height / 2, state.player.y));
  }

  return { draw, resize, camera, snapCamera };
}
