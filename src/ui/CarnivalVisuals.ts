import Phaser from "phaser";
import { FONT_DISPLAY, GAME_COLORS, PALETTE } from "../config/theme";

export type TrackFn = <T extends Phaser.GameObjects.GameObject>(obj: T) => T;

/**
 * Draws a rich carnival twilight sky with vertical gradient, soft warm booth
 * glow, and gently twinkling stars. Returns the star twinkle timer if created
 * so callers can cancel it on layout rebuild or shutdown.
 */
export function drawMidwaySky(
  scene: Phaser.Scene,
  width: number,
  height: number,
  horizonY: number,
  track: TrackFn,
  timers?: Phaser.Time.TimerEvent[],
): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics();
  g.fillGradientStyle(PALETTE.skyDeepAlt, PALETTE.skyDeepAlt, PALETTE.skyMid, PALETTE.skyMid, 1);
  g.fillRect(0, 0, width, horizonY);

  // Subtle warm radial spotlight glow behind the booth center
  g.fillStyle(PALETTE.purple, 0.14);
  g.fillEllipse(width / 2, horizonY * 0.55, width * 0.72, horizonY * 0.78);
  g.fillStyle(PALETTE.yellow, 0.05);
  g.fillEllipse(width / 2, horizonY * 0.58, width * 0.45, horizonY * 0.5);

  track(g);

  // Twinkling starfield
  const starCount = Phaser.Math.Clamp(Math.round((width * horizonY) / 28000), 10, 26);
  const stars: Phaser.GameObjects.Arc[] = [];
  for (let i = 0; i < starCount; i++) {
    const sx = ((i * 197 + 43) % 997) / 997 * width;
    const sy = ((i * 313 + 71) % 991) / 991 * Math.max(40, horizonY - 24);
    const radius = i % 4 === 0 ? 2.6 : 1.7;
    const color = i % 5 === 0 ? PALETTE.yellow : PALETTE.white;
    const star = scene.add.circle(sx, sy, radius, color, 0.55);
    star.setDepth(0);
    track(star);
    stars.push(star);
  }

  const twinkleTimer = scene.time.addEvent({
    delay: 650,
    loop: true,
    callback: () => {
      if (stars.length === 0) return;
      const pick = Phaser.Utils.Array.GetRandom(stars);
      if (!pick || !pick.scene) return;
      scene.tweens.add({
        targets: pick,
        alpha: { from: 0.25, to: 0.95 },
        scale: { from: 0.85, to: 1.35 },
        duration: 500,
        yoyo: true,
        ease: "Sine.easeInOut",
      });
    },
  });
  timers?.push(twinkleTimer);

  return g;
}

/**
 * Draws a classic scalloped red-and-cream carnival tent awning across the top
 * of the viewport with chasing marquee bulbs along the valance.
 */
export function drawCarnivalAwning(
  scene: Phaser.Scene,
  width: number,
  awningHeight: number,
  track: TrackFn,
  timers?: Phaser.Time.TimerEvent[],
  depth: number = 40,
): Phaser.GameObjects.Container {
  const container = scene.add.container(0, 0).setDepth(depth);
  track(container);

  const g = scene.add.graphics();
  const stripeW = Phaser.Math.Clamp(width / 12, 48, 86);
  const stripeCount = Math.ceil(width / stripeW) + 1;
  const scallopR = stripeW / 2;
  const bodyH = Math.max(12, awningHeight - scallopR * 0.45);

  // Soft drop shadow underneath awning
  g.fillStyle(0x000000, 0.24);
  for (let i = 0; i < stripeCount; i++) {
    const x = i * stripeW;
    g.fillRect(x, 0, stripeW + 1, bodyH + 6);
    g.fillCircle(x + scallopR, bodyH + 6, scallopR);
  }

  // Alternating red & cream fabric stripes and scallops
  for (let i = 0; i < stripeCount; i++) {
    const x = i * stripeW;
    const isRed = i % 2 === 0;
    const fill = isRed ? PALETTE.red : PALETTE.cream;
    const shade = isRed ? PALETTE.redDark : 0xe9dec2;

    g.fillStyle(fill, 1);
    g.fillRect(x, 0, stripeW + 1, bodyH);
    g.fillStyle(shade, 1);
    g.fillRect(x, Math.max(0, bodyH - 8), stripeW + 1, 8);
    g.fillStyle(fill, 1);
    g.fillCircle(x + scallopR, bodyH, scallopR);
    g.lineStyle(2, shade, 0.55);
    g.strokeCircle(x + scallopR, bodyH, scallopR);
  }

  // Golden trim band
  g.fillStyle(PALETTE.goldDark, 1);
  g.fillRect(0, bodyH - 4, width, 5);
  container.add(g);

  // Chasing warm marquee bulbs along the trim
  const bulbCount = Math.max(8, Math.round(width / 54));
  const bulbs: Phaser.GameObjects.Arc[] = [];
  const bulbColors = [PALETTE.yellow, PALETTE.white, PALETTE.pink, PALETTE.blue];
  for (let i = 0; i < bulbCount; i++) {
    const bx = (i + 0.5) * (width / bulbCount);
    const by = bodyH - 2;
    const bulb = scene.add.circle(bx, by, 4.5, bulbColors[i % bulbColors.length], 0.95);
    container.add(bulb);
    bulbs.push(bulb);
  }

  let tick = 0;
  const bulbTimer = scene.time.addEvent({
    delay: 360,
    loop: true,
    callback: () => {
      tick = (tick + 1) % 2;
      bulbs.forEach((b, idx) => {
        if (!b.scene) return;
        const lit = idx % 2 === tick;
        b.setAlpha(lit ? 1 : 0.4);
        b.setScale(lit ? 1.18 : 0.88);
      });
    },
  });
  timers?.push(bulbTimer);

  return container;
}

/**
 * Draws a layered wooden carnival booth counter with top ledge, wood plank lines,
 * and striped carnival booth apron below.
 */
export function drawWoodCounter(
  scene: Phaser.Scene,
  width: number,
  y: number,
  height: number,
  track: TrackFn,
  depth: number = 3,
): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics().setDepth(depth);

  // Apron behind counter
  const stripeW = Phaser.Math.Clamp(width / 10, 56, 96);
  const count = Math.ceil(width / stripeW) + 1;
  for (let i = 0; i < count; i++) {
    g.fillStyle(i % 2 === 0 ? PALETTE.red : PALETTE.cream, 1);
    g.fillRect(i * stripeW, y + 22, stripeW + 1, Math.max(0, height - 22));
  }
  // Subtle shade on apron
  g.fillStyle(0x000000, 0.16);
  g.fillRect(0, y + 22, width, 14);

  // Wooden counter ledge
  g.fillStyle(PALETTE.woodDark, 1);
  g.fillRect(0, y + 18, width, 12);
  g.fillStyle(PALETTE.wood, 1);
  g.fillRect(0, y, width, 20);
  g.fillStyle(PALETTE.woodLight, 0.7);
  g.fillRect(0, y, width, 5);

  track(g);
  return g;
}

/**
 * Bursts colorful procedural confetti & sparkle bits from (x, y).
 */
export function spawnConfettiBurst(
  scene: Phaser.Scene,
  x: number,
  y: number,
  count: number = 14,
  spread: number = 95,
  depth: number = 1200,
): void {
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + Phaser.Math.FloatBetween(-0.25, 0.25);
    const dist = Phaser.Math.FloatBetween(spread * 0.45, spread);
    const color = GAME_COLORS[i % GAME_COLORS.length];

    const piece: Phaser.GameObjects.Shape =
      i % 3 === 0
        ? scene.add.circle(x, y, Phaser.Math.Between(4, 6), color, 1)
        : scene.add.rectangle(
            x,
            y,
            Phaser.Math.Between(7, 11),
            Phaser.Math.Between(5, 8),
            color,
            1,
          );
    piece.setDepth(depth);
    piece.setRotation(Phaser.Math.FloatBetween(0, Math.PI));

    scene.tweens.add({
      targets: piece,
      x: x + Math.cos(angle) * dist,
      y: y + Math.sin(angle) * dist + 28,
      angle: Phaser.Math.Between(-240, 240),
      alpha: 0,
      scale: 0.4,
      duration: Phaser.Math.Between(520, 820),
      ease: "Cubic.easeOut",
      onComplete: () => piece.destroy(),
    });
  }
}

/**
 * Bold floating score/reward callout with dark outline and elastic pop.
 */
export function spawnScorePopup(
  scene: Phaser.Scene,
  x: number,
  y: number,
  label: string,
  color: string = "#ffd60a",
  fontSize: number = 28,
  depth: number = 1250,
): void {
  const txt = scene.add
    .text(x, y, label, {
      fontFamily: FONT_DISPLAY,
      fontSize: `${fontSize}px`,
      color,
      fontStyle: "700",
      stroke: "#2b1b4a",
      strokeThickness: 6,
      align: "center",
    })
    .setOrigin(0.5)
    .setPadding(8)
    .setDepth(depth)
    .setScale(0.5);

  scene.tweens.add({
    targets: txt,
    scale: 1.08,
    y: y - 48,
    duration: 280,
    ease: "Back.easeOut",
    onComplete: () => {
      if (!txt.scene) return;
      scene.tweens.add({
        targets: txt,
        y: txt.y - 26,
        alpha: 0,
        duration: 420,
        ease: "Sine.easeIn",
        onComplete: () => txt.destroy(),
      });
    },
  });
}

/**
 * Soft expanding ripple ring for tap feedback.
 */
export function spawnTapRipple(
  scene: Phaser.Scene,
  x: number,
  y: number,
  color: number = PALETTE.yellow,
  maxRadius: number = 42,
  depth: number = 25,
): void {
  const ring = scene.add.circle(x, y, 8).setDepth(depth);
  ring.setStrokeStyle(4, color, 0.85);
  ring.setFillStyle(color, 0.12);

  scene.tweens.add({
    targets: ring,
    scale: maxRadius / 8,
    alpha: 0,
    duration: 340,
    ease: "Cubic.easeOut",
    onComplete: () => ring.destroy(),
  });
}
