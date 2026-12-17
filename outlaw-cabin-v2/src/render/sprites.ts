import { TRIBES } from '../data/catalog';
import type { TribeId } from '../engine/types';

/**
 * Procedural Canvas 2D sprite renderer for Outlaw Cabin.
 * Gives every unit and site a distinct, recognizable silhouette matched to its tribe:
 * - Wild: Brown Bear, Giant Boar Bear, Raven Flock, King Salmon
 * - Tourists: Kayaker, Wildlife Photographer, Charter Boat, Armed Guide
 * - Family: Homesteader, Bush Scout, Outlaw Skiff, Rifle Defender
 * - Feds: Local Ranger, Tactical Team, Patrol Cutter, USFS Floatplane
 */

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/** Draw a unit character centered around (0, 0), where y=0 is roughly ground/water contact. */
export function drawUnitSprite(
  ctx: CanvasRenderingContext2D,
  defId: string,
  nowMs: number,
  scale = 1,
): void {
  ctx.save();
  ctx.scale(scale, scale);

  switch (defId) {
    // --- THE WILD ---
    case 'wild_bear':
      drawBear(ctx, nowMs, false);
      break;
    case 'wild_boar':
      drawBear(ctx, nowMs, true);
      break;
    case 'wild_raven':
      drawRavenFlock(ctx, nowMs);
      break;
    case 'wild_salmon':
      drawKingSalmon(ctx, nowMs);
      break;

    // --- THE TOURISTS ---
    case 'tourists_kayaker':
      drawKayaker(ctx, nowMs);
      break;
    case 'tourists_photo':
      drawTouristPhotographer(ctx, nowMs);
      break;
    case 'tourists_tender':
      drawCharterBoat(ctx, nowMs);
      break;
    case 'tourists_guide':
      drawArmedGuide(ctx, nowMs);
      break;

    // --- THE FAMILY ---
    case 'family_homesteader':
      drawHomesteader(ctx, nowMs);
      break;
    case 'family_scout':
      drawBushScout(ctx, nowMs);
      break;
    case 'family_skiff':
      drawOutlawSkiff(ctx, nowMs);
      break;
    case 'family_rifleman':
      drawRifleDefender(ctx, nowMs);
      break;

    // --- THE FEDS ---
    case 'feds_ranger':
      drawLocalRanger(ctx, nowMs);
      break;
    case 'feds_tactical':
      drawTacticalTeam(ctx, nowMs);
      break;
    case 'feds_boat':
      drawPatrolCutter(ctx, nowMs);
      break;
    case 'feds_plane':
      drawFloatplane(ctx, nowMs);
      break;

    default:
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.arc(0, -10, 8, 0, Math.PI * 2);
      ctx.fill();
      break;
  }

  ctx.restore();
}

/* =========================== THE WILD =========================== */

function drawBear(ctx: CanvasRenderingContext2D, nowMs: number, isBoar: boolean): void {
  const breathe = Math.sin(nowMs / 420) * 0.6;
  const s = isBoar ? 1.18 : 1.0;
  ctx.save();
  ctx.scale(s, s);

  const furDark = isBoar ? '#3b2316' : '#5c341d';
  const furMain = isBoar ? '#52301e' : '#7c4828';
  const furHighlight = isBoar ? '#7d5b44' : '#9c623c';
  const snoutColor = isBoar ? '#b89474' : '#c99b72';

  // Back legs
  ctx.fillStyle = furDark;
  roundRectPath(ctx, -11, -9, 5.5, 9, 2.5);
  ctx.fill();
  roundRectPath(ctx, 2, -8, 5.5, 8.5, 2.5);
  ctx.fill();

  // Chunky bear body + shoulder hump
  ctx.fillStyle = furMain;
  ctx.beginPath();
  ctx.ellipse(-1.5, -11 + breathe * 0.5, 11.5, 7.5, -0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#29150b';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Shoulder hump (signature grizzly/brown bear silhouette)
  ctx.fillStyle = furHighlight;
  ctx.beginPath();
  ctx.ellipse(3.5, -16 + breathe * 0.5, 6.2, 4.5, 0.15, 0, Math.PI * 2);
  ctx.fill();

  // Silver-tipped ridge on Giant Boar Bear
  if (isBoar) {
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(1, -15 + breathe * 0.5, 6.5, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  }

  // Front legs + claws
  ctx.fillStyle = furMain;
  roundRectPath(ctx, -7, -8, 5.5, 9, 2.5);
  ctx.fill();
  ctx.strokeStyle = '#29150b';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  roundRectPath(ctx, 5, -8.5, 5.5, 9.5, 2.5);
  ctx.fill();
  ctx.stroke();

  // Claws
  ctx.fillStyle = '#e5d5c0';
  for (const cx of [6, 8, 10]) {
    ctx.fillRect(cx, 0, 1, 1.8);
  }

  // Little round tail
  ctx.fillStyle = furDark;
  ctx.beginPath();
  ctx.arc(-12.5, -12, 2.2, 0, Math.PI * 2);
  ctx.fill();

  // Head
  const hx = 10;
  const hy = -14.5 + breathe;

  // Round bear ears
  ctx.fillStyle = furDark;
  ctx.beginPath();
  ctx.arc(hx - 2.5, hy - 5, 2.6, 0, Math.PI * 2);
  ctx.arc(hx + 2.2, hy - 5.2, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = snoutColor;
  ctx.beginPath();
  ctx.arc(hx - 2.5, hy - 5, 1.1, 0, Math.PI * 2);
  ctx.arc(hx + 2.2, hy - 5.2, 1.1, 0, Math.PI * 2);
  ctx.fill();

  // Head oval
  ctx.fillStyle = furMain;
  ctx.beginPath();
  ctx.ellipse(hx, hy, 5.8, 5.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#29150b';
  ctx.lineWidth = 0.9;
  ctx.stroke();

  // Snout / muzzle
  ctx.fillStyle = snoutColor;
  ctx.beginPath();
  ctx.ellipse(hx + 4.2, hy + 1.4, 3.6, 2.7, 0.08, 0, Math.PI * 2);
  ctx.fill();

  // Dark nose
  ctx.fillStyle = '#1a0f08';
  ctx.beginPath();
  ctx.ellipse(hx + 6.6, hy + 0.5, 1.6, 1.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Eyes (fierce amber for boar, dark with glint for brown bear)
  ctx.fillStyle = isBoar ? '#fbbf24' : '#111827';
  ctx.beginPath();
  ctx.arc(hx + 1.5, hy - 1.2, 1.15, 0, Math.PI * 2);
  ctx.fill();
  if (!isBoar) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(hx + 1.1, hy - 1.7, 0.7, 0.7);
  } else {
    // Boar scar mark
    ctx.strokeStyle = '#fca5a5';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(hx - 1.5, hy - 2.5);
    ctx.lineTo(hx + 0.5, hy + 0.5);
    ctx.stroke();
  }

  ctx.restore();
}

function drawRavenFlock(ctx: CanvasRenderingContext2D, nowMs: number): void {
  const flap = Math.sin(nowMs / 170) * 5;
  const hover = Math.sin(nowMs / 340) * 2;

  const drawBird = (ox: number, oy: number, s: number, phaseOffset: number) => {
    const f = Math.sin(nowMs / 170 + phaseOffset) * 5;
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(s, s);

    // Far wing
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(-2, -2);
    ctx.quadraticCurveTo(-8, -11 + f, -14, -6 + f);
    ctx.quadraticCurveTo(-8, -2, -2, 0);
    ctx.closePath();
    ctx.fill();

    // Sleek raven body
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.ellipse(0, 0, 7.5, 3.3, -0.15, 0, Math.PI * 2);
    ctx.fill();
    // Iridescent sheen
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.ellipse(1, -1, 4.5, 1.5, -0.15, 0, Math.PI * 2);
    ctx.fill();

    // Wedge tail
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(-6, 0);
    ctx.lineTo(-13, 2.5);
    ctx.lineTo(-12, -1);
    ctx.closePath();
    ctx.fill();

    // Near wing
    ctx.fillStyle = '#0b1120';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(1, -1);
    ctx.quadraticCurveTo(-4, -13 - f, -11, -7 - f);
    ctx.quadraticCurveTo(-3, -3, 2, 1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Head & sharp beak
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(7, -2, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.moveTo(9.5, -3);
    ctx.lineTo(14.5, -1.5);
    ctx.lineTo(9.5, -0.5);
    ctx.closePath();
    ctx.fill();

    // Eye
    ctx.fillStyle = '#86efac';
    ctx.beginPath();
    ctx.arc(8, -2.5, 0.85, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  };

  // Secondary flock bird behind
  drawBird(-8, -24 - hover * 0.6, 0.62, 1.4);
  // Lead raven
  drawBird(2, -16 + hover + flap * 0.08, 1.0, 0);
}

function drawKingSalmon(ctx: CanvasRenderingContext2D, nowMs: number): void {
  const swim = Math.sin(nowMs / 220) * 1.8;

  // Water splash rings
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.75)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.ellipse(0, -1, 13, 4.5, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.save();
  ctx.translate(0, -10 + swim);
  ctx.rotate(-0.18 + Math.sin(nowMs / 220) * 0.08);

  // Forked tail
  ctx.fillStyle = '#0f4c5c';
  ctx.beginPath();
  ctx.moveTo(-9, 0);
  ctx.lineTo(-16, -5);
  ctx.lineTo(-13, 0);
  ctx.lineTo(-16, 5);
  ctx.closePath();
  ctx.fill();

  // Dorsal & pectoral fins
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.moveTo(-2, -4.5);
  ctx.lineTo(2, -9);
  ctx.lineTo(5, -4.5);
  ctx.closePath();
  ctx.fill();

  // Salmon body (silver-blue back, crimson-pink belly)
  const grad = ctx.createLinearGradient(0, -6, 0, 6);
  grad.addColorStop(0, '#0e7490');
  grad.addColorStop(0.45, '#94a3b8');
  grad.addColorStop(0.7, '#f472b6');
  grad.addColorStop(1, '#e2e8f0');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(1, 0, 11.5, 5.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#082f49';
  ctx.lineWidth = 0.9;
  ctx.stroke();

  // Gill curve
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.arc(6.5, 0, 3.2, Math.PI * 0.6, Math.PI * 1.4);
  ctx.stroke();

  // Eye
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(8.5, -1.2, 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(8.8, -1.2, 0.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/* =========================== THE TOURISTS =========================== */

function drawKayaker(ctx: CanvasRenderingContext2D, nowMs: number): void {
  const rock = Math.sin(nowMs / 320) * 1.2;
  const paddleAngle = Math.sin(nowMs / 320) * 0.25;

  // Water ripple
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.65)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.ellipse(0, 0, 15, 4.5, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.save();
  ctx.translate(0, -2 + rock * 0.5);

  // Bright yellow/orange tourist sea kayak hull
  ctx.fillStyle = '#facc15';
  ctx.strokeStyle = '#854d0e';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-16, -2);
  ctx.quadraticCurveTo(0, -6, 16, -2);
  ctx.quadraticCurveTo(10, 4, 0, 4);
  ctx.quadraticCurveTo(-10, 4, -16, -2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Cockpit rim
  ctx.fillStyle = '#0c4a6e';
  ctx.beginPath();
  ctx.ellipse(0, -2.5, 5.5, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Paddler torso in sky-blue life vest (PFD)
  ctx.fillStyle = '#0284c7';
  roundRectPath(ctx, -4.5, -12, 9, 9.5, 3);
  ctx.fill();
  ctx.strokeStyle = '#075985';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  // Orange safety strap
  ctx.fillStyle = '#fb923c';
  ctx.fillRect(-3, -10.5, 6, 2);

  // Head
  ctx.fillStyle = '#fed7aa';
  ctx.beginPath();
  ctx.arc(0, -15.5, 3.6, 0, Math.PI * 2);
  ctx.fill();

  // Tourist sun cap
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.arc(0, -16.5, 3.7, Math.PI, 0);
  ctx.fill();
  ctx.fillRect(-1, -17, 6, 1.5);

  // Double-bladed kayak paddle
  ctx.save();
  ctx.translate(0, -7);
  ctx.rotate(paddleAngle);
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-13, 3);
  ctx.lineTo(13, -4);
  ctx.stroke();
  // Paddle blades
  ctx.fillStyle = '#f97316';
  ctx.beginPath();
  ctx.ellipse(-14, 3.5, 3.2, 1.6, -0.3, 0, Math.PI * 2);
  ctx.ellipse(14, -4.5, 3.2, 1.6, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

function drawTouristPhotographer(ctx: CanvasRenderingContext2D, nowMs: number): void {
  const bob = Math.sin(nowMs / 460) * 0.5;
  const flash = Math.sin(nowMs / 900) > 0.92;

  ctx.save();
  ctx.translate(0, bob);

  // Tourist backpack (behind)
  ctx.fillStyle = '#0369a1';
  roundRectPath(ctx, -8.5, -18, 6, 10, 2);
  ctx.fill();

  // Legs in khaki shorts + white sneakers
  ctx.fillStyle = '#d6c39c'; // khaki shorts
  ctx.fillRect(-4.5, -9, 9, 4.5);
  ctx.fillStyle = '#fed7aa'; // bare calves
  ctx.fillRect(-3.8, -4.5, 2.5, 3.5);
  ctx.fillRect(1.3, -4.5, 2.5, 3.5);
  ctx.fillStyle = '#f8fafc'; // sneakers
  ctx.fillRect(-4.5, -1.5, 3.8, 2);
  ctx.fillRect(1, -1.5, 3.8, 2);

  // Bright coral/tropical tourist shirt
  ctx.fillStyle = '#fb7185';
  roundRectPath(ctx, -5.5, -19, 11, 10.5, 3);
  ctx.fill();
  ctx.strokeStyle = '#9f1239';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  // Little floral/sky pattern dots on shirt
  ctx.fillStyle = '#fde047';
  ctx.fillRect(-3, -16.5, 1.8, 1.8);
  ctx.fillRect(1.5, -13.5, 1.8, 1.8);
  ctx.fillStyle = '#7dd3fc';
  ctx.fillRect(0.5, -17, 1.8, 1.8);
  ctx.fillRect(-3.5, -12.5, 1.8, 1.8);

  // Head
  ctx.fillStyle = '#fed7aa';
  ctx.beginPath();
  ctx.arc(0, -22.5, 4, 0, Math.PI * 2);
  ctx.fill();

  // Wide-brimmed tourist sun hat
  ctx.fillStyle = '#fde68a';
  ctx.strokeStyle = '#b45309';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.ellipse(0, -25, 8, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -25.2, 4.2, Math.PI, 0);
  ctx.fill();
  ctx.stroke();
  // Hat band
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(-4.1, -26, 8.2, 1.4);

  // Big DSLR camera with telephoto lens held up!
  ctx.fillStyle = '#1e293b';
  roundRectPath(ctx, 2, -21, 5.5, 4.5, 1);
  ctx.fill();
  // Telephoto lens sticking out
  ctx.fillStyle = '#334155';
  ctx.fillRect(7, -20.5, 5.5, 3.4);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(11.8, -20.2, 1.3, 2.8);

  // Occasional camera lens glint / flash
  if (flash) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(13, -19, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawCharterBoat(ctx: CanvasRenderingContext2D, nowMs: number): void {
  const bob = Math.sin(nowMs / 360) * 1.1;

  // Wake
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.65)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(0, 0.5, 16, 5, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.save();
  ctx.translate(0, -2 + bob);

  // White sightseeing hull
  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = '#0369a1';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-15, -4);
  ctx.lineTo(15, -4);
  ctx.lineTo(11, 3);
  ctx.lineTo(-12, 3);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Sky-blue waterline stripe
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(-13, -2, 26, 2.5);

  // Cabin with panoramic sightseeing windows
  ctx.fillStyle = '#e0f2fe';
  roundRectPath(ctx, -9, -12, 16, 8, 2);
  ctx.fill();
  ctx.strokeStyle = '#0284c7';
  ctx.lineWidth = 0.9;
  ctx.stroke();

  // Blue panoramic windows
  ctx.fillStyle = '#0369a1';
  ctx.fillRect(-7, -10.5, 4, 4);
  ctx.fillRect(-2, -10.5, 4, 4);
  ctx.fillRect(3, -10.5, 3, 4);

  // Upper sun-deck canopy
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(-10, -13.5, 17, 2);
  // Little tourist flag
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-7, -13.5);
  ctx.lineTo(-7, -19);
  ctx.stroke();
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.moveTo(-7, -19);
  ctx.lineTo(-1, -17.5);
  ctx.lineTo(-7, -16);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawArmedGuide(ctx: CanvasRenderingContext2D, nowMs: number): void {
  const bob = Math.sin(nowMs / 440) * 0.4;
  ctx.save();
  ctx.translate(0, bob);

  // Sturdy boots & pants
  ctx.fillStyle = '#334155';
  ctx.fillRect(-4.2, -9, 3.2, 8);
  ctx.fillRect(1, -9, 3.2, 8);
  ctx.fillStyle = '#451a03';
  ctx.fillRect(-4.6, -2, 4, 2.5);
  ctx.fillRect(0.8, -2, 4, 2.5);

  // Guide vest (sky blue & high-vis trim)
  ctx.fillStyle = '#0284c7';
  roundRectPath(ctx, -5.5, -19.5, 11, 11, 3);
  ctx.fill();
  ctx.strokeStyle = '#0c4a6e';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  // High-vis guide stripes
  ctx.fillStyle = '#fb923c';
  ctx.fillRect(-5, -15, 10, 2);

  // Head
  ctx.fillStyle = '#fed7aa';
  ctx.beginPath();
  ctx.arc(0, -23, 3.8, 0, Math.PI * 2);
  ctx.fill();

  // Guide baseball cap
  ctx.fillStyle = '#0369a1';
  ctx.beginPath();
  ctx.arc(0, -24, 3.9, Math.PI, 0);
  ctx.fill();
  ctx.fillRect(0, -24.5, 6.2, 1.5);

  // Shotgun held across front
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-5, -12);
  ctx.lineTo(12, -16);
  ctx.stroke();
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-6, -11.5);
  ctx.lineTo(0, -13);
  ctx.stroke();

  ctx.restore();
}

/* =========================== THE FAMILY =========================== */

function drawHomesteader(ctx: CanvasRenderingContext2D, nowMs: number): void {
  const bob = Math.sin(nowMs / 480) * 0.4;
  ctx.save();
  ctx.translate(0, bob);

  // Heavy work pants & boots
  ctx.fillStyle = '#3f3f46';
  ctx.fillRect(-4.5, -9, 3.5, 8);
  ctx.fillRect(1, -9, 3.5, 8);
  ctx.fillStyle = '#29150b';
  ctx.fillRect(-5, -2, 4.2, 2.5);
  ctx.fillRect(0.8, -2, 4.2, 2.5);

  // Amber/plaid flannel jacket
  ctx.fillStyle = '#d97706';
  roundRectPath(ctx, -6, -19.5, 12, 11, 3);
  ctx.fill();
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  // Plaid stripes
  ctx.fillStyle = '#92400e';
  ctx.fillRect(-6, -15, 12, 1.6);
  ctx.fillRect(-1, -19.5, 2, 11);

  // Head + rugged beard
  ctx.fillStyle = '#fde68a';
  ctx.beginPath();
  ctx.arc(0, -23, 3.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#78350f';
  ctx.beginPath();
  ctx.arc(0, -21.5, 3.4, 0, Math.PI);
  ctx.fill();

  // Wool beanie hat
  ctx.fillStyle = '#b45309';
  ctx.beginPath();
  ctx.arc(0, -24.2, 4, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = '#fde68a';
  ctx.fillRect(-4.2, -25, 8.4, 1.8);

  // Woodsman axe resting over shoulder
  ctx.strokeStyle = '#a16207';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(4, -10);
  ctx.lineTo(10, -25);
  ctx.stroke();
  // Steel axe head
  ctx.fillStyle = '#cbd5e1';
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(9, -24);
  ctx.lineTo(14.5, -26.5);
  ctx.lineTo(13.5, -21);
  ctx.lineTo(8.5, -22);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

function drawBushScout(ctx: CanvasRenderingContext2D, nowMs: number): void {
  const bob = Math.sin(nowMs / 360) * 0.6;
  ctx.save();
  ctx.translate(0, bob);

  // Striding legs
  ctx.fillStyle = '#365314';
  ctx.beginPath();
  ctx.moveTo(-2, -9);
  ctx.lineTo(-6, -1);
  ctx.lineTo(-3, -1);
  ctx.lineTo(0, -8);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(1, -9);
  ctx.lineTo(5.5, -1);
  ctx.lineTo(2.5, -1);
  ctx.lineTo(-0.5, -8);
  ctx.fill();

  // Pack on back
  ctx.fillStyle = '#78350f';
  roundRectPath(ctx, -8.5, -19, 5.5, 9, 2);
  ctx.fill();

  // Hooded rain anorak (amber/olive)
  ctx.fillStyle = '#ca8a04';
  ctx.beginPath();
  ctx.moveTo(-5, -19);
  ctx.lineTo(5, -19);
  ctx.lineTo(6.5, -8.5);
  ctx.lineTo(-6, -8.5);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#713f12';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // Hooded head
  ctx.fillStyle = '#a16207';
  ctx.beginPath();
  ctx.arc(0.5, -22.5, 4.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fde68a';
  ctx.beginPath();
  ctx.arc(2, -22.3, 2.5, 0, Math.PI * 2);
  ctx.fill();

  // Trekking staff
  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(6.5, -22);
  ctx.lineTo(9.5, 0);
  ctx.stroke();

  ctx.restore();
}

function drawOutlawSkiff(ctx: CanvasRenderingContext2D, nowMs: number): void {
  const bob = Math.sin(nowMs / 300) * 1.1;

  // Wake
  ctx.strokeStyle = 'rgba(253, 230, 138, 0.45)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.ellipse(0, 0.5, 15, 4.2, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.save();
  ctx.translate(0, -2 + bob);

  // Aluminum skiff hull
  ctx.fillStyle = '#94a3b8';
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-14, -5);
  ctx.lineTo(15, -6);
  ctx.lineTo(11, 2.5);
  ctx.lineTo(-13, 2.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Amber outlaw trim stripe
  ctx.fillStyle = '#d97706';
  ctx.fillRect(-13, -3.5, 25, 2);

  // Supply crate in bow
  ctx.fillStyle = '#b45309';
  ctx.fillRect(3, -10, 6.5, 5);
  ctx.strokeStyle = '#fde68a';
  ctx.lineWidth = 0.7;
  ctx.strokeRect(3, -10, 6.5, 5);

  // Outboard motor at stern
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-16, -9, 3.5, 7);

  // Skipper in amber slicker
  ctx.fillStyle = '#d97706';
  roundRectPath(ctx, -9, -14, 6.5, 8.5, 2);
  ctx.fill();
  ctx.fillStyle = '#fde68a';
  ctx.beginPath();
  ctx.arc(-5.8, -16.5, 2.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#78350f';
  ctx.beginPath();
  ctx.arc(-5.8, -17.2, 3, Math.PI, 0);
  ctx.fill();

  ctx.restore();
}

function drawRifleDefender(ctx: CanvasRenderingContext2D, nowMs: number): void {
  const bob = Math.sin(nowMs / 480) * 0.35;
  ctx.save();
  ctx.translate(0, bob);

  // Boots & dark spruce trousers
  ctx.fillStyle = '#1e3a2f';
  ctx.fillRect(-4.5, -9, 3.4, 8);
  ctx.fillRect(1, -9, 3.4, 8);
  ctx.fillStyle = '#29150b';
  ctx.fillRect(-5, -2, 4.2, 2.5);
  ctx.fillRect(0.8, -2, 4.2, 2.5);

  // Spruce cloak / amber-lined hunting coat
  ctx.fillStyle = '#166534';
  roundRectPath(ctx, -6, -19.5, 12, 11, 3);
  ctx.fill();
  ctx.fillStyle = '#d97706';
  ctx.fillRect(-5.5, -19.5, 11, 2.8);

  // Head
  ctx.fillStyle = '#fde68a';
  ctx.beginPath();
  ctx.arc(0, -23, 3.7, 0, Math.PI * 2);
  ctx.fill();

  // Slouch bush hat
  ctx.fillStyle = '#78350f';
  ctx.beginPath();
  ctx.ellipse(0, -25.2, 6.5, 1.8, -0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, -25.5, 3.8, Math.PI, 0);
  ctx.fill();

  // Long scoped hunting rifle aimed right
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-4, -14);
  ctx.lineTo(4, -15.5);
  ctx.stroke();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(2, -15.2);
  ctx.lineTo(15, -17.2);
  ctx.stroke();
  // Scope
  ctx.fillStyle = '#334155';
  ctx.fillRect(3, -18.2, 5.5, 1.8);

  ctx.restore();
}

/* =========================== THE FEDS =========================== */

function drawLocalRanger(ctx: CanvasRenderingContext2D, nowMs: number): void {
  const bob = Math.sin(nowMs / 460) * 0.4;
  ctx.save();
  ctx.translate(0, bob);

  // USFS dark forest trousers & boots
  ctx.fillStyle = '#1f2937';
  ctx.fillRect(-4.2, -9, 3.2, 8);
  ctx.fillRect(1, -9, 3.2, 8);
  ctx.fillStyle = '#111827';
  ctx.fillRect(-4.6, -2, 4, 2.5);
  ctx.fillRect(0.8, -2, 4, 2.5);

  // Crisp tan/olive ranger uniform shirt
  ctx.fillStyle = '#a8a29e';
  roundRectPath(ctx, -5.5, -19.5, 11, 11, 2.5);
  ctx.fill();
  ctx.strokeStyle = '#44403c';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // Red federal sash / collar + gold badge
  ctx.fillStyle = '#b91c1c';
  ctx.fillRect(-5.5, -11, 11, 2.2);
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(2.5, -16, 1.4, 0, Math.PI * 2);
  ctx.fill();

  // Head
  ctx.fillStyle = '#fed7aa';
  ctx.beginPath();
  ctx.arc(0, -22.8, 3.7, 0, Math.PI * 2);
  ctx.fill();

  // Iconic flat-brimmed Smokey/USFS Ranger campaign hat
  ctx.fillStyle = '#78716c';
  ctx.strokeStyle = '#292524';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.ellipse(0, -25.4, 8.2, 2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-4, -25.5);
  ctx.lineTo(-2.5, -29.8);
  ctx.lineTo(2.5, -29.8);
  ctx.lineTo(4, -25.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Red hat band
  ctx.fillStyle = '#b91c1c';
  ctx.fillRect(-3.8, -26.5, 7.6, 1.3);

  ctx.restore();
}

function drawTacticalTeam(ctx: CanvasRenderingContext2D, nowMs: number): void {
  const bob = Math.sin(nowMs / 440) * 0.35;
  ctx.save();
  ctx.translate(0, bob);

  // Heavy tactical boots & pants
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-4.8, -9, 3.8, 8);
  ctx.fillRect(1, -9, 3.8, 8);

  // Armored tactical vest
  ctx.fillStyle = '#0f172a';
  roundRectPath(ctx, -6.5, -20, 13, 11.5, 2.5);
  ctx.fill();
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  // Crimson FED tactical stripe
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(-5.5, -17, 11, 2.5);

  // Ballistic helmet with visor
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(0, -23.5, 4.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  // Tinted tactical visor
  ctx.fillStyle = '#ef4444';
  roundRectPath(ctx, -1, -24.8, 5, 2.6, 1);
  ctx.fill();

  // Tactical carbine
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, -15.5, 13, 2.8);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(4, -13, 2.2, 4); // magazine
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(12.5, -15, 1.5, 1.5); // laser sight dot

  ctx.restore();
}

function drawPatrolCutter(ctx: CanvasRenderingContext2D, nowMs: number): void {
  const bob = Math.sin(nowMs / 320) * 1.0;
  const flashBlue = Math.floor(nowMs / 240) % 2 === 0;

  // Wake
  ctx.strokeStyle = 'rgba(252, 165, 165, 0.5)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.ellipse(0, 0.5, 16.5, 4.8, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.save();
  ctx.translate(0, -2 + bob);

  // Cutter hull
  ctx.fillStyle = '#f1f5f9';
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-16, -5);
  ctx.lineTo(16, -6);
  ctx.lineTo(12, 3);
  ctx.lineTo(-14, 3);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Signature red federal/Coast Guard diagonal racing stripe
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.moveTo(4, -5.5);
  ctx.lineTo(10, -5.8);
  ctx.lineTo(7, 2.8);
  ctx.lineTo(1, 2.8);
  ctx.closePath();
  ctx.fill();

  // Pilothouse
  ctx.fillStyle = '#cbd5e1';
  roundRectPath(ctx, -8, -13, 13, 8, 1.5);
  ctx.fill();
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-5, -11.5, 8, 3.2);

  // Flashing red/blue patrol lightbar
  ctx.fillStyle = flashBlue ? '#38bdf8' : '#ef4444';
  ctx.beginPath();
  ctx.arc(-1.5, -14.8, 2.1, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawFloatplane(ctx: CanvasRenderingContext2D, nowMs: number): void {
  const hover = Math.sin(nowMs / 280) * 1.8;

  ctx.save();
  ctx.translate(0, -18 + hover);

  // Twin pontoons (floats)
  ctx.fillStyle = '#94a3b8';
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 0.8;
  roundRectPath(ctx, -10, 5, 18, 3, 1.5);
  ctx.fill();
  ctx.stroke();
  // Struts
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-5, 0);
  ctx.lineTo(-5, 5);
  ctx.moveTo(4, 0);
  ctx.lineTo(4, 5);
  ctx.stroke();

  // Tail fin
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.moveTo(-12, -2);
  ctx.lineTo(-16, -9);
  ctx.lineTo(-9, -4);
  ctx.closePath();
  ctx.fill();

  // Fuselage (white & federal red)
  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.ellipse(0, -1, 13, 4.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Red federal stripe along fuselage
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(-10, -2, 20, 2);

  // Cockpit glass
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.ellipse(5, -3.2, 3.8, 2, 0.1, 0, Math.PI * 2);
  ctx.fill();

  // High bush-plane wing
  ctx.fillStyle = '#ef4444';
  ctx.strokeStyle = '#7f1d1d';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.ellipse(1, -6.5, 11, 2.6, -0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Spinning propeller blur
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.85)';
  ctx.lineWidth = 1.6;
  const propH = 5 + Math.sin(nowMs / 30) * 1.8;
  ctx.beginPath();
  ctx.moveTo(13.5, -1 - propH);
  ctx.lineTo(13.5, -1 + propH);
  ctx.stroke();

  ctx.restore();
}

/* =========================== STRUCTURES / SITES =========================== */

export function drawSiteStructure(
  ctx: CanvasRenderingContext2D,
  owner: TribeId | null,
  isCapital: boolean,
  nowMs: number,
): void {
  const s = isCapital ? 1.15 : 0.96;
  ctx.save();
  ctx.scale(s, s);

  if (owner === 'family') {
    // Outlaw Log Cabin with warm glowing window & chimney smoke
    // Chimney smoke puff
    const drift = (nowMs / 1200) % 1;
    ctx.fillStyle = `rgba(226, 232, 240, ${0.45 * (1 - drift)})`;
    ctx.beginPath();
    ctx.arc(6 + drift * 3, -18 - drift * 7, 2.2 + drift * 2, 0, Math.PI * 2);
    ctx.fill();

    // Chimney
    ctx.fillStyle = '#64748b';
    ctx.fillRect(4.5, -17, 3, 6);

    // Log walls
    ctx.fillStyle = '#92400e';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 1;
    ctx.fillRect(-10, -10, 20, 10);
    ctx.strokeRect(-10, -10, 20, 10);

    // Warm lit cabin window & door
    ctx.fillStyle = '#fde047';
    ctx.fillRect(-7, -7.5, 4.5, 4);
    ctx.fillStyle = '#451a03';
    ctx.fillRect(1.5, -7, 4.5, 7);

    // Pitched cedar roof
    ctx.fillStyle = '#d97706';
    ctx.beginPath();
    ctx.moveTo(-12.5, -9.5);
    ctx.lineTo(0, -18.5);
    ctx.lineTo(12.5, -9.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (owner === 'wild') {
    // Mossy Bear Den rock arch
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-13, 0);
    ctx.quadraticCurveTo(-11, -16, 0, -16);
    ctx.quadraticCurveTo(11, -16, 13, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Lush moss cap
    ctx.fillStyle = '#15803d';
    ctx.beginPath();
    ctx.ellipse(0, -13.5, 9, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Dark cave opening
    ctx.fillStyle = '#090d12';
    ctx.beginPath();
    ctx.arc(0, 0, 6.2, Math.PI, 0);
    ctx.fill();
  } else if (owner === 'feds') {
    // USFS Ranger Station with red roof & radio mast
    // Radio antenna
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(8, -11);
    ctx.lineTo(8, -21);
    ctx.stroke();
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(8, -21.5, 1.5, 0, Math.PI * 2);
    ctx.fill();

    // Station walls
    ctx.fillStyle = '#d6d3d1';
    ctx.strokeStyle = '#44403c';
    ctx.lineWidth = 1;
    ctx.fillRect(-10.5, -10, 21, 10);
    ctx.strokeRect(-10.5, -10, 21, 10);

    // Windows
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(-8, -7.5, 5, 4);
    ctx.fillRect(3, -7.5, 5, 4);

    // Red federal roof
    ctx.fillStyle = '#b91c1c';
    ctx.beginPath();
    ctx.moveTo(-12.5, -10);
    ctx.lineTo(0, -18);
    ctx.lineTo(12.5, -10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (owner === 'tourists') {
    // Scenic Waterfront Lodge with glass wall & blue roof
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#0369a1';
    ctx.lineWidth = 1;
    ctx.fillRect(-11, -11, 22, 11);
    ctx.strokeRect(-11, -11, 22, 11);

    // Panoramic glass windows
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(-8.5, -8.5, 17, 5);

    // Slanted modern blue lodge roof
    ctx.fillStyle = '#0284c7';
    ctx.beginPath();
    ctx.moveTo(-13, -10.5);
    ctx.lineTo(0, -18.5);
    ctx.lineTo(13, -10.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    // Neutral Cove: canvas camp tent
    ctx.fillStyle = '#cbd5e1';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-10, 0);
    ctx.lineTo(0, -13);
    ctx.lineTo(10, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.moveTo(-3.5, 0);
    ctx.lineTo(0, -7);
    ctx.lineTo(3.5, 0);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

/* =========================== UI AVATAR CACHE =========================== */

const previewCache = new Map<string, string>();

/**
 * Renders a crisp data-URL portrait of any unit sprite for use in UI cards,
 * train buttons, and the selection dock so UI matches the map 1:1.
 */
export function getUnitPortraitUrl(defId: string, tribeId: TribeId): string {
  const key = `${defId}:${tribeId}`;
  const cached = previewCache.get(key);
  if (cached) return cached;

  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const tribe = TRIBES[tribeId];

  // Subtle tribal radial backdrop
  const grad = ctx.createRadialGradient(size / 2, size / 2 + 4, 4, size / 2, size / 2, 28);
  grad.addColorStop(0, `${tribe.color}66`);
  grad.addColorStop(1, `${tribe.color}11`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 28, 0, Math.PI * 2);
  ctx.fill();

  // Subtle base pad
  ctx.fillStyle = `${tribe.color}aa`;
  ctx.beginPath();
  ctx.ellipse(size / 2, size * 0.78, 17, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(size / 2, size * 0.77);
  drawUnitSprite(ctx, defId, 0, 1.42);
  ctx.restore();

  const url = canvas.toDataURL('image/png');
  previewCache.set(key, url);
  return url;
}
