import Phaser from "phaser";
import { BaseScene } from "../BaseScene";
import { Button } from "../../ui/Button";
import { ScoreBadge } from "../../ui/ScoreBadge";
import { ModalDialog } from "../../ui/ModalDialog";
import { FONT_BODY, FONT_DISPLAY, GAME_COLORS, PALETTE, PALETTE_CSS } from "../../config/theme";
import {
  drawCarnivalAwning,
  drawMidwaySky,
  spawnConfettiBurst,
  spawnScorePopup,
} from "../../ui/CarnivalVisuals";

interface Prize {
  emoji: string;
  label: string;
  tier: "small" | "big";
}

const PRIZES: Prize[] = [
  { emoji: "🧸", label: "Teddy Bear", tier: "small" },
  { emoji: "🎈", label: "Balloon", tier: "small" },
  { emoji: "⭐", label: "Star", tier: "small" },
  { emoji: "🍭", label: "Lollipop", tier: "small" },
  { emoji: "🎁", label: "Gift", tier: "small" },
  { emoji: "🌟", label: "Super Star", tier: "small" },
  { emoji: "🍬", label: "Candy", tier: "small" },
  { emoji: "🏆", label: "Trophy", tier: "big" },
];

/**
 * Prize wheel — every spin is a win!
 * Features a studded golden marquee rim, brass pegs, animated top flapper
 * pointer that flicks with each peg pass, tap-wheel-or-button support, and
 * glowing wedge celebration.
 */
export class SpinWheelScene extends BaseScene {
  private layoutObjects: Phaser.GameObjects.GameObject[] = [];
  private timers: Phaser.Time.TimerEvent[] = [];
  private wheelContainer?: Phaser.GameObjects.Container;
  private pointerObj?: Phaser.GameObjects.Container;
  private scoreBadge?: ScoreBadge;
  private statusText?: Phaser.GameObjects.Text;
  private spinButton?: Button;
  private wheelRadius = 120;
  private wheelCenter = { x: 0, y: 0 };
  private scoreValue = 0;
  private spinning = false;
  private lastWheelAngle = 0;

  constructor() {
    super("SpinWheelScene");
  }

  protected onCreate(): void {
    this.spinning = false;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.clearLayout();
    });
    this.layoutAll(this.scale.width, this.scale.height);
  }

  protected onResize(width: number, height: number): void {
    if (this.spinning) return;
    this.layoutAll(width, height);
  }

  private track<T extends Phaser.GameObjects.GameObject>(obj: T): T {
    this.layoutObjects.push(obj);
    return obj;
  }

  private clearLayout(): void {
    this.timers.forEach((t) => t.remove(false));
    this.timers = [];
    this.layoutObjects.forEach((o) => o.destroy());
    this.layoutObjects = [];
    this.wheelContainer = undefined;
    this.pointerObj = undefined;
  }

  private layoutAll(width: number, height: number): void {
    const previousScore = this.scoreBadge?.getValue() ?? this.scoreValue;
    this.scoreValue = previousScore;

    this.clearLayout();
    this.cameras.main.setBackgroundColor(PALETTE_CSS.skyDeep);

    const header = this.getHeaderMetrics(width, height);
    drawMidwaySky(this, width, height, height, (o) => this.track(o), this.timers);
    drawCarnivalAwning(this, width, header.isNarrow ? 48 : 56, (o) => this.track(o), this.timers, 35);

    this.track(
      this.add
        .text(width / 2, header.titleY, "🎡 Prize Wheel 🎡", {
          fontFamily: FONT_DISPLAY,
          fontSize: `${Phaser.Math.Clamp(width * 0.038, 20, 34)}px`,
          color: "#ffffff",
          fontStyle: "700",
          stroke: "#1a0e2e",
          strokeThickness: 6,
        })
        .setOrigin(0.5)
        .setPadding(10)
        .setDepth(50),
    );
    this.scoreBadge = this.track(new ScoreBadge(this, header.badgeX, header.badgeY, this.scoreValue));

    const bottomReserved = Math.max(150, height * 0.22);
    const wheelAreaTop = header.topAreaHeight + 16;
    const wheelAreaHeight = Math.max(180, height - wheelAreaTop - bottomReserved);
    const radius = Math.min(wheelAreaHeight, width * 0.78) / 2 - 14;
    const cx = width / 2;
    const cy = wheelAreaTop + wheelAreaHeight / 2;
    this.wheelRadius = radius;
    this.wheelCenter = { x: cx, y: cy };

    // Carnival wooden pedestal stand behind the wheel
    const stand = this.track(this.add.graphics().setDepth(3));
    stand.fillStyle(PALETTE.woodDark, 1);
    stand.fillTriangle(cx - radius * 0.52, cy + radius + 24, cx + radius * 0.52, cy + radius + 24, cx, cy);
    stand.fillStyle(PALETTE.wood, 1);
    stand.fillRoundedRect(cx - radius * 0.64, cy + radius + 14, radius * 1.28, 22, 10);

    this.wheelContainer = this.track(this.add.container(cx, cy).setDepth(6));
    this.drawWheel(this.wheelContainer, radius);

    // Allow tapping the wheel itself to spin
    this.wheelContainer.setSize(radius * 2, radius * 2);
    this.wheelContainer.setInteractive({
      hitArea: new Phaser.Geom.Circle(0, 0, radius),
      hitAreaCallback: Phaser.Geom.Circle.Contains,
      useHandCursor: true,
    });
    this.wheelContainer.on("pointerdown", () => this.spin());

    // Animated flapper pointer at top
    this.pointerObj = this.track(this.add.container(cx, cy - radius - 14).setDepth(12));
    const pin = this.add.circle(0, 0, 10, PALETTE.gold, 1).setStrokeStyle(3, PALETTE.woodDark);
    const flapper = this.add.triangle(0, 14, -12, -10, 12, -10, 0, 22, PALETTE.yellow);
    flapper.setStrokeStyle(3, PALETTE.redDark);
    this.pointerObj.add([flapper, pin]);

    this.statusText = this.track(
      this.add
        .text(width / 2, height - bottomReserved + 30, "Tap Spin or tap the wheel to win a prize!", {
          fontFamily: FONT_BODY,
          fontSize: `${Phaser.Math.Clamp(width * 0.03, 17, 22)}px`,
          color: "#ffffff",
          stroke: "#1a0e2e",
          strokeThickness: 4,
          align: "center",
          wordWrap: { width: width * 0.85 },
        })
        .setOrigin(0.5)
        .setDepth(10),
    );

    this.spinButton = this.track(
      new Button(this, width / 2, height - Math.max(58, height * 0.09), {
        label: "🎡 Spin!",
        width: Math.min(230, width * 0.62),
        height: 82,
        fontSize: 30,
        color: PALETTE.yellow,
        shadowColor: PALETTE.yellowDark,
        textColor: PALETTE_CSS.textDark,
        onClick: () => this.spin(),
      }),
    );
    this.spinButton.setDepth(20);
  }

  private drawWheel(container: Phaser.GameObjects.Container, radius: number): void {
    const wedgeAngle = 360 / PRIZES.length;
    const g = this.add.graphics();

    // Outer drop shadow & golden marquee rim
    g.fillStyle(0x120822, 0.4);
    g.fillCircle(0, 8, radius + 10);
    g.fillStyle(PALETTE.goldDark, 1);
    g.fillCircle(0, 0, radius + 10);
    g.fillStyle(PALETTE.gold, 1);
    g.fillCircle(0, 0, radius + 6);

    PRIZES.forEach((_prize, i) => {
      const startDeg = -90 + i * wedgeAngle;
      const endDeg = startDeg + wedgeAngle;
      g.fillStyle(GAME_COLORS[i % GAME_COLORS.length], 1);
      g.beginPath();
      g.moveTo(0, 0);
      g.arc(0, 0, radius - 2, Phaser.Math.DegToRad(startDeg), Phaser.Math.DegToRad(endDeg), false);
      g.closePath();
      g.fillPath();
    });

    g.lineStyle(3, 0xffffff, 0.6);
    for (let i = 0; i < PRIZES.length; i++) {
      const deg = -90 + i * wedgeAngle;
      const rad = Phaser.Math.DegToRad(deg);
      g.lineBetween(0, 0, (radius - 2) * Math.cos(rad), (radius - 2) * Math.sin(rad));
    }

    // Brass rim pegs at each wedge divider
    for (let i = 0; i < PRIZES.length; i++) {
      const deg = -90 + i * wedgeAngle;
      const rad = Phaser.Math.DegToRad(deg);
      const px = (radius + 1) * Math.cos(rad);
      const py = (radius + 1) * Math.sin(rad);
      g.fillStyle(PALETTE.cream, 1);
      g.fillCircle(px, py, 5);
      g.lineStyle(2, PALETTE.woodDark, 0.7);
      g.strokeCircle(px, py, 5);
    }

    // Glossy center hub medallion
    g.fillStyle(PALETTE.goldDark, 1);
    g.fillCircle(0, 2, radius * 0.17);
    g.fillStyle(PALETTE.cream, 1);
    g.fillCircle(0, 0, radius * 0.16);
    g.lineStyle(3, PALETTE.gold, 1);
    g.strokeCircle(0, 0, radius * 0.16);
    container.add(g);

    // Chasing bulbs around outer rim
    const rimBulbs: Phaser.GameObjects.Arc[] = [];
    const bulbCount = 16;
    for (let i = 0; i < bulbCount; i++) {
      const a = (Math.PI * 2 * i) / bulbCount;
      const b = this.add.circle(
        Math.cos(a) * (radius + 4),
        Math.sin(a) * (radius + 4),
        3.5,
        i % 2 === 0 ? PALETTE.yellow : PALETTE.white,
        0.95,
      );
      container.add(b);
      rimBulbs.push(b);
    }

    let step = 0;
    const bulbTimer = this.time.addEvent({
      delay: 320,
      loop: true,
      callback: () => {
        step = (step + 1) % 2;
        rimBulbs.forEach((b, idx) => {
          if (!b.scene) return;
          b.setAlpha(idx % 2 === step ? 1 : 0.45);
        });
      },
    });
    this.timers.push(bulbTimer);

    PRIZES.forEach((prize, i) => {
      const midDeg = -90 + i * wedgeAngle + wedgeAngle / 2;
      const midRad = Phaser.Math.DegToRad(midDeg);
      const ex = radius * 0.64 * Math.cos(midRad);
      const ey = radius * 0.64 * Math.sin(midRad);
      const emojiText = this.add
        .text(ex, ey, prize.emoji, { fontSize: `${Math.max(20, radius * 0.23)}px` })
        .setOrigin(0.5)
        .setPadding(12);
      container.add(emojiText);
    });

    const hubStar = this.add
      .text(0, 0, "⭐", { fontSize: `${Math.max(16, radius * 0.16)}px` })
      .setOrigin(0.5)
      .setPadding(6);
    container.add(hubStar);
  }

  private spin(): void {
    if (this.spinning || !this.wheelContainer) return;
    this.spinning = true;
    this.spinButton?.setEnabled(false);
    this.statusText?.setText("Spinning...");
    this.lastWheelAngle = this.wheelContainer.angle;

    this.audio.playSfx("whoosh");

    const targetIndex = Phaser.Math.Between(0, PRIZES.length - 1);
    const wedgeAngle = 360 / PRIZES.length;
    const targetAngle = Phaser.Math.Wrap(-wedgeAngle / 2 - targetIndex * wedgeAngle, 0, 360);
    const currentMod = Phaser.Math.Wrap(this.wheelContainer.angle, 0, 360);
    let delta = targetAngle - currentMod;
    if (delta <= 0) delta += 360;

    const extraSpins = 5;
    const finalAngle = this.wheelContainer.angle + extraSpins * 360 + delta;

    this.tweens.add({
      targets: this.wheelContainer,
      angle: finalAngle,
      duration: 2700,
      ease: "Cubic.easeOut",
      onComplete: () => this.onSpinComplete(targetIndex),
    });
  }

  private onSpinComplete(index: number): void {
    const prize = PRIZES[index];
    this.spinning = false;
    this.spinButton?.setEnabled(true);

    const points = prize.tier === "big" ? 3 : 1;
    this.scoreValue += points;
    this.scoreBadge?.addScore(points);

    const burstY = this.wheelCenter.y - this.wheelRadius * 0.55;
    spawnConfettiBurst(
      this,
      this.wheelCenter.x,
      burstY,
      prize.tier === "big" ? 24 : 12,
      prize.tier === "big" ? 130 : 85,
      45,
    );
    spawnScorePopup(
      this,
      this.wheelCenter.x,
      burstY - 12,
      `${prize.emoji} +${points} ⭐`,
      PALETTE_CSS.yellow,
      prize.tier === "big" ? 32 : 26,
      50,
    );

    if (prize.tier === "big") {
      this.audio.playSfx("big-win-fanfare");
      this.statusText?.setText(`AMAZING! You won the ${prize.label}! +3 ⭐`);
      new ModalDialog(this, {
        emoji: prize.emoji,
        title: "Big Prize!",
        message: `You won the ${prize.label} (+3 stars)! Incredible spin!`,
        buttons: [
          { label: "Spin Again", color: PALETTE.green, shadowColor: PALETTE.greenDark, onClick: () => this.spin() },
          { label: "Home", color: PALETTE.blue, shadowColor: PALETTE.blueDark, onClick: () => this.goHome() },
        ],
      });
    } else {
      this.audio.playSfx("prize-chime");
      this.statusText?.setText(`You won a ${prize.label}! ${prize.emoji} (+1 ⭐)`);
    }
  }

  update(): void {
    if (this.spinning && this.wheelContainer) {
      const currentAngle = this.wheelContainer.angle;
      const wedgeAngle = 360 / PRIZES.length;

      const relativeAngle = -90 - currentAngle;
      const lastRelativeAngle = -90 - this.lastWheelAngle;

      const currentWedge = Math.floor(Phaser.Math.Wrap(relativeAngle, 0, 360) / wedgeAngle);
      const lastWedge = Math.floor(Phaser.Math.Wrap(lastRelativeAngle, 0, 360) / wedgeAngle);

      if (currentWedge !== lastWedge) {
        this.audio.playSfx("wheel-tick", 0.45);
        if (this.pointerObj?.scene) {
          this.tweens.killTweensOf(this.pointerObj);
          this.pointerObj.setAngle(-26);
          this.tweens.add({
            targets: this.pointerObj,
            angle: 0,
            duration: 110,
            ease: "Back.easeOut",
          });
        }
      }
      this.lastWheelAngle = currentAngle;
    }
  }
}
