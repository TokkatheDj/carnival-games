import Phaser from "phaser";
import { BaseScene } from "../BaseScene";
import { ScoreBadge } from "../../ui/ScoreBadge";
import { SettingsPanel } from "../../ui/SettingsPanel";
import { FONT_BODY, FONT_DISPLAY, PALETTE, PALETTE_CSS } from "../../config/theme";
import {
  drawCarnivalAwning,
  drawMidwaySky,
  drawWoodCounter,
  spawnConfettiBurst,
  spawnScorePopup,
  spawnTapRipple,
} from "../../ui/CarnivalVisuals";

const PEG_PALETTE = [
  { color: PALETTE.red, shadow: PALETTE.redDark, rim: 0xff8fa3 },
  { color: PALETTE.blue, shadow: PALETTE.blueDark, rim: 0x72efdd },
  { color: PALETTE.green, shadow: PALETTE.greenDark, rim: 0x9ef0c8 },
  { color: PALETTE.purple, shadow: PALETTE.purpleDark, rim: 0xc8a2ff },
  { color: PALETTE.orange, shadow: PALETTE.orangeDark, rim: 0xffca7a },
];

type LuckyMode = "classic" | "moving";

/**
 * Reimagined Ring Toss booth:
 * - Stylized Carnival Bottles on a wooden booth counter.
 * - One Lucky Bottle glows with a golden halo + bouncing star for +2 bonus points!
 * - Smooth 3D-arc tossing animation with ring shadow, spin, and snug settle bounce.
 */
export class RingTossScene extends BaseScene {
  private layoutObjects: Phaser.GameObjects.GameObject[] = [];
  private timers: Phaser.Time.TimerEvent[] = [];
  private scoreBadge?: ScoreBadge;
  private statusText?: Phaser.GameObjects.Text;
  private ring?: Phaser.GameObjects.Text;
  private ringShadow?: Phaser.GameObjects.Ellipse;

  private pegPositions: { x: number; y: number }[] = [];
  private activePegHalo?: Phaser.GameObjects.Arc;
  private activePegIndicator?: Phaser.GameObjects.Text;

  private ringStart = { x: 0, y: 0 };
  private pegRowY = 0;
  private pegRadius = 30;
  private activePegIndex = 0;

  private pegCount: 3 | 5 = 3;
  private luckyMode: LuckyMode = "classic";
  private settingsOpen = false;
  private inFlight = false;
  private scoreValue = 0;

  constructor() {
    super("RingTossScene");
  }

  protected onCreate(): void {
    this.settingsOpen = false;
    this.inFlight = false;

    this.createSettingsChrome(() => this.openSettings());
    this.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => this.tossRing(pointer));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.clearLayout();
    });

    this.layoutAll(this.scale.width, this.scale.height);
  }

  protected onResize(width: number, height: number): void {
    this.layoutAll(width, height);
  }

  private track<T extends Phaser.GameObjects.GameObject>(obj: T): T {
    this.layoutObjects.push(obj);
    return obj;
  }

  private clearLayout(): void {
    this.timers.forEach((t) => t.remove(false));
    this.timers = [];
    this.activePegHalo?.destroy();
    this.activePegHalo = undefined;
    this.activePegIndicator?.destroy();
    this.activePegIndicator = undefined;
    // Turning the screen cancels a toss in the air: it must not score or reset the next one
    this.tweens.killTweensOf([this.ring, this.ringShadow].filter(Boolean));
    this.layoutObjects.forEach((o) => o.destroy());
    this.layoutObjects = [];
    this.ring = undefined;
    this.ringShadow = undefined;
  }

  private layoutAll(width: number, height: number): void {
    const previousScore = this.scoreBadge?.getValue() ?? this.scoreValue;
    this.scoreValue = previousScore;

    this.clearLayout();
    this.inFlight = false;
    this.cameras.main.setBackgroundColor(PALETTE_CSS.skyDeep);

    const header = this.getHeaderMetrics(width, height);
    const tableTopY = Math.max(header.topAreaHeight + 130, height * 0.48);

    drawMidwaySky(this, width, height, tableTopY, (o) => this.track(o), this.timers);
    drawWoodCounter(this, width, tableTopY, height - tableTopY, (o) => this.track(o), 3);
    drawCarnivalAwning(this, width, header.isNarrow ? 48 : 56, (o) => this.track(o), this.timers, 35);

    this.track(
      this.add
        .text(width / 2, header.titleY, "🎯 Ring Toss 🎯", {
          fontFamily: FONT_DISPLAY,
          fontSize: `${Phaser.Math.Clamp(width * 0.036, 20, 32)}px`,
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

    // Peg positions perched on the counter shelf
    this.pegRowY = tableTopY - 4;
    this.pegRadius = Phaser.Math.Clamp(width * (this.pegCount === 5 ? 0.036 : 0.044), 22, 38);
    const margin = Math.max(70, width * (this.pegCount === 5 ? 0.14 : 0.2));
    const span = width - margin * 2;
    this.pegPositions = [];
    for (let i = 0; i < this.pegCount; i++) {
      const px = margin + (span * i) / (this.pegCount - 1);
      this.pegPositions.push({ x: px, y: this.pegRowY });
      this.drawBottlePeg(px, this.pegRowY, this.pegRadius, PEG_PALETTE[i % PEG_PALETTE.length]);
    }

    this.ringStart = { x: width / 2, y: height - Math.max(115, height * 0.16) };

    this.statusText = this.track(
      this.add
        .text(width / 2, Math.min(height - 24, this.ringStart.y + 66), "Tap a bottle to toss your ring!", {
          fontFamily: FONT_BODY,
          fontSize: `${Phaser.Math.Clamp(width * 0.028, 15, 20)}px`,
          color: "#ffffff",
          stroke: "#1a0e2e",
          strokeThickness: 4,
          align: "center",
          wordWrap: { width: width * 0.85 },
        })
        .setOrigin(0.5)
        .setDepth(50),
    );

    this.selectNewTarget();
    this.spawnRing();

    if (this.luckyMode === "moving") {
      const hopTimer = this.time.addEvent({
        delay: 2600,
        loop: true,
        callback: () => {
          if (!this.inFlight && !this.settingsOpen) {
            this.selectNewTarget();
          }
        },
      });
      this.timers.push(hopTimer);
    }
  }

  private drawBottlePeg(
    x: number,
    y: number,
    r: number,
    colors: { color: number; shadow: number; rim: number },
  ): void {
    const g = this.track(this.add.graphics().setDepth(8));

    // Table shadow under bottle
    g.fillStyle(0x2a1407, 0.45);
    g.fillEllipse(x, y + 4, r * 1.6, r * 0.48);

    // Bottle body (rounded base + tapered neck)
    const bodyW = r * 1.05;
    const bodyH = r * 1.45;
    const neckW = r * 0.46;
    const neckH = r * 1.25;

    // Shadow layer
    g.fillStyle(colors.shadow, 1);
    g.fillRoundedRect(x - bodyW / 2, y - bodyH + 4, bodyW, bodyH, Math.min(12, bodyW / 2));
    g.fillRoundedRect(x - neckW / 2, y - bodyH - neckH + 8, neckW, neckH, Math.min(8, neckW / 2));

    // Main vibrant bottle color
    g.fillStyle(colors.color, 1);
    g.fillRoundedRect(x - bodyW / 2 + 2, y - bodyH + 4, bodyW - 6, bodyH - 2, Math.min(10, bodyW / 2));
    g.fillRoundedRect(x - neckW / 2 + 1, y - bodyH - neckH + 8, neckW - 3, neckH, Math.min(8, neckW / 2));

    // Glossy specular streak
    g.fillStyle(0xffffff, 0.35);
    g.fillRoundedRect(x - bodyW * 0.28, y - bodyH + 14, bodyW * 0.16, bodyH * 0.6, 4);

    // Bottle cap lip
    g.fillStyle(colors.rim, 1);
    g.fillRoundedRect(x - neckW * 0.65, y - bodyH - neckH + 4, neckW * 1.3, 10, 5);
  }

  private selectNewTarget(): void {
    if (this.pegPositions.length === 0) return;
    let next = Phaser.Math.Between(0, this.pegPositions.length - 1);
    if (this.pegPositions.length > 1 && next === this.activePegIndex) {
      next = (next + 1) % this.pegPositions.length;
    }
    this.activePegIndex = next;
    const targetPeg = this.pegPositions[this.activePegIndex];

    this.activePegHalo?.destroy();
    this.activePegIndicator?.destroy();

    this.activePegHalo = this.add
      .circle(targetPeg.x, targetPeg.y - this.pegRadius * 1.5, this.pegRadius * 1.15, PALETTE.yellow, 0.18)
      .setStrokeStyle(4, PALETTE.yellow, 0.85)
      .setDepth(6);
    this.tweens.add({
      targets: this.activePegHalo,
      scale: { from: 0.92, to: 1.16 },
      alpha: { from: 0.85, to: 0.35 },
      duration: 620,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });

    this.activePegIndicator = this.add
      .text(targetPeg.x, targetPeg.y - this.pegRadius * 3.2, "⭐", { fontSize: "34px" })
      .setPadding(10)
      .setOrigin(0.5)
      .setDepth(15);

    this.tweens.add({
      targets: this.activePegIndicator,
      y: targetPeg.y - this.pegRadius * 3.55,
      duration: 480,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
  }

  private spawnRing(): void {
    const fontSize = Phaser.Math.Clamp(this.scale.width * 0.065, 44, 62);
    this.ringShadow = this.track(
      this.add.ellipse(this.ringStart.x, this.ringStart.y + fontSize * 0.42, fontSize * 0.85, 16, 0x000000, 0.28).setDepth(18),
    );
    this.ring = this.track(
      this.add
        .text(this.ringStart.x, this.ringStart.y, "🛟", { fontSize: `${fontSize}px` })
        .setPadding(16)
        .setOrigin(0.5)
        .setDepth(20),
    );
  }

  private tossRing(pointer: Phaser.Input.Pointer): void {
    if (this.settingsOpen || this.isChromeTap(pointer)) return;
    if (this.inFlight || !this.ring) return;

    this.inFlight = true;
    this.statusText?.setText("");
    spawnTapRipple(this, pointer.x, pointer.y, PALETTE.yellow, 38, 15);

    let closestIndex = 0;
    let minDist = Infinity;
    this.pegPositions.forEach((pos, idx) => {
      const dist = Math.abs(pointer.x - pos.x);
      if (dist < minDist) {
        minDist = dist;
        closestIndex = idx;
      }
    });

    const targetPeg = this.pegPositions[closestIndex];
    const landY = targetPeg.y - this.pegRadius * 1.45;
    this.audio.playSfx("whoosh");

    if (this.ringShadow) {
      this.tweens.add({
        targets: this.ringShadow,
        x: targetPeg.x,
        y: targetPeg.y + 8,
        scale: 0.55,
        alpha: 0.16,
        duration: 640,
        ease: "Quad.easeOut",
      });
    }

    // Ring travels over the bottle neck with 3D scale arc and spin
    this.tweens.add({
      targets: this.ring,
      x: targetPeg.x,
      y: landY,
      angle: 360,
      duration: 640,
      ease: "Quad.easeOut",
      onComplete: () => this.checkLanding(closestIndex),
    });

    this.tweens.add({
      targets: this.ring,
      scaleX: { from: 1, to: 1.42 },
      scaleY: { from: 1, to: 1.42 },
      duration: 320,
      yoyo: true,
      ease: "Sine.easeOut",
      onComplete: () => {
        if (!this.ring?.scene) return;
        this.tweens.add({
          targets: this.ring,
          scale: 0.82,
          y: landY + 14,
          duration: 150,
          ease: "Bounce.easeOut",
        });
      },
    });
  }

  private checkLanding(pegIndex: number): void {
    const isLuckyHit = pegIndex === this.activePegIndex;
    const points = isLuckyHit ? 2 : 1;

    this.audio.playSfx(isLuckyHit ? "win-chime" : "clink");
    this.scoreValue += points;
    this.scoreBadge?.addScore(points);

    const targetPeg = this.pegPositions[pegIndex];
    const burstY = targetPeg.y - this.pegRadius * 1.6;
    spawnConfettiBurst(this, targetPeg.x, burstY, isLuckyHit ? 16 : 9, 70, 30);
    spawnScorePopup(
      this,
      targetPeg.x,
      burstY - 22,
      isLuckyHit ? "LUCKY +2! ⭐" : "Ringer! +1",
      isLuckyHit ? PALETTE_CSS.yellow : "#ffffff",
      isLuckyHit ? 28 : 24,
      40,
    );

    if (isLuckyHit) {
      this.statusText?.setText("Bullseye! Lucky Star Bottle +2!");
      this.selectNewTarget();
    } else {
      this.statusText?.setText("Ringer! Nice toss!");
    }

    const resetTimer = this.time.delayedCall(950, () => this.resetRing());
    this.timers.push(resetTimer);
  }

  private resetRing(): void {
    if (!this.ring || !this.ring.scene) return;
    this.ring.setPosition(this.ringStart.x, this.ringStart.y);
    this.ring.setScale(1);
    this.ring.setAngle(0);
    if (this.ringShadow?.scene) {
      const fontSize = Phaser.Math.Clamp(this.scale.width * 0.065, 44, 62);
      this.ringShadow.setPosition(this.ringStart.x, this.ringStart.y + fontSize * 0.42);
      this.ringShadow.setScale(1);
      this.ringShadow.setAlpha(0.28);
    }
    this.inFlight = false;
    this.statusText?.setText("Tap a bottle to toss your ring!");
  }

  private openSettings(): void {
    if (this.settingsOpen) return;
    this.settingsOpen = true;
    let tempPegs: 3 | 5 = this.pegCount;
    let tempMode: LuckyMode = this.luckyMode;

    new SettingsPanel(this, {
      title: "🎯 Ring Toss Settings 🎯",
      audio: this.audio,
      rows: [
        {
          label: "Number of Bottles",
          value: tempPegs,
          options: [
            { label: "3 Bottles", value: 3 },
            { label: "5 Bottles", value: 5 },
          ],
          onChange: (v: 3 | 5) => {
            tempPegs = v;
          },
        },
        {
          label: "Lucky Star Mode",
          value: tempMode,
          options: [
            { label: "Classic", value: "classic" },
            { label: "Moving Star", value: "moving" },
          ],
          onChange: (v: LuckyMode) => {
            tempMode = v;
          },
        },
      ],
      onSave: () => {
        this.pegCount = tempPegs;
        this.luckyMode = tempMode;
        this.settingsOpen = false;
        this.layoutAll(this.scale.width, this.scale.height);
      },
      onClose: () => {
        this.settingsOpen = false;
      },
    });
  }
}
