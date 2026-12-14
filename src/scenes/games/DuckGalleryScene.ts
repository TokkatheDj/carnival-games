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

type TargetKind = "star" | "crown" | "duck" | "balloon";
type Difficulty = "easy" | "medium" | "hard";

interface TargetItem {
  container: Phaser.GameObjects.Container;
  visual: Phaser.GameObjects.Container;
  kind: TargetKind;
  row: number;
  baseSpeed: number;
  direction: number;
  points: number;
  active: boolean;
  baseY: number;
  phase: number;
}

const SPEED_MULTIPLIER: Record<Difficulty, number> = {
  easy: 0.72,
  medium: 1.0,
  hard: 1.42,
};

const ROW_CONFIG = [
  { row: 0, baseSpeed: 165, direction: 1 },
  { row: 1, baseSpeed: 112, direction: -1 },
  { row: 2, baseSpeed: 82, direction: 1 },
];

/**
 * Classic Carnival Duck Gallery booth:
 * - Top rail: fast starlight targets (⭐ +2, occasional 👑 +3)
 * - Middle rail: animated parallax water waves with bobbing Rubber Ducks (🦆 +1)
 * - Bottom rail: wooden track with swaying Balloons on strings (🎈 +1)
 * Misses are never penalized; consecutive hits build a cheerful streak!
 */
export class DuckGalleryScene extends BaseScene {
  private layoutObjects: Phaser.GameObjects.GameObject[] = [];
  private timers: Phaser.Time.TimerEvent[] = [];
  private targets: TargetItem[] = [];
  private waveBack?: Phaser.GameObjects.Graphics;
  private waveFront?: Phaser.GameObjects.Graphics;
  private wavePeriod = 120;
  private scoreBadge?: ScoreBadge;
  private statusText?: Phaser.GameObjects.Text;

  private scoreValue = 0;
  private difficulty: Difficulty = "medium";
  private settingsOpen = false;
  private streak = 0;
  private lastHitTime = 0;

  constructor() {
    super("DuckGalleryScene");
  }

  protected onCreate(): void {
    this.settingsOpen = false;
    this.streak = 0;
    this.lastHitTime = 0;

    this.createSettingsChrome(() => this.openSettings());

    this.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      if (this.settingsOpen || this.isChromeTap(pointer)) return;
      spawnTapRipple(this, pointer.x, pointer.y, PALETTE.yellow, 36, 30);
    });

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
    this.targets.forEach((t) => t.container.destroy());
    this.targets = [];
    this.waveBack = undefined;
    this.waveFront = undefined;
    this.layoutObjects.forEach((o) => o.destroy());
    this.layoutObjects = [];
  }

  private layoutAll(width: number, height: number): void {
    const previousScore = this.scoreBadge?.getValue() ?? this.scoreValue;
    this.scoreValue = previousScore;

    this.clearLayout();
    this.cameras.main.setBackgroundColor(PALETTE_CSS.skyDeep);

    const header = this.getHeaderMetrics(width, height);
    const counterY = height * 0.82;

    drawMidwaySky(this, width, height, counterY, (o) => this.track(o), this.timers);
    drawCarnivalAwning(this, width, header.isNarrow ? 48 : 56, (o) => this.track(o), this.timers, 35);
    drawWoodCounter(this, width, counterY, height - counterY, (o) => this.track(o), 20);

    // Title & instructions
    this.track(
      this.add
        .text(width / 2, header.titleY, "🦆 Duck Gallery 🎯", {
          fontFamily: FONT_DISPLAY,
          fontSize: `${Phaser.Math.Clamp(width * 0.038, 20, 32)}px`,
          color: "#ffffff",
          fontStyle: "700",
          stroke: "#1a0e2e",
          strokeThickness: 6,
        })
        .setPadding(10)
        .setOrigin(0.5)
        .setDepth(50),
    );

    this.statusText = this.track(
      this.add
        .text(width / 2, header.subtitleY, "Tap the moving targets to knock them down!", {
          fontFamily: FONT_BODY,
          fontSize: `${Phaser.Math.Clamp(width * 0.028, 15, 20)}px`,
          color: "#fff8e7",
          align: "center",
          stroke: "#1a0e2e",
          strokeThickness: 4,
        })
        .setOrigin(0.5)
        .setDepth(50),
    );

    this.scoreBadge = this.track(new ScoreBadge(this, header.badgeX, header.badgeY, this.scoreValue));

    // Three themed gallery rows between header and counter
    const galleryTop = header.topAreaHeight + 12;
    const galleryHeight = Math.max(220, counterY - galleryTop - 16);
    const rowSpacing = galleryHeight / 3;
    const rowYPositions = [
      galleryTop + rowSpacing * 0.44,
      galleryTop + rowSpacing * 1.44,
      galleryTop + rowSpacing * 2.42,
    ];

    // Row 0: Starlight rail
    const topRail = this.track(this.add.graphics().setDepth(4));
    topRail.fillStyle(PALETTE.purpleDark, 0.9);
    topRail.fillRect(0, rowYPositions[0] + 24, width, 12);
    topRail.fillStyle(PALETTE.gold, 0.7);
    topRail.fillRect(0, rowYPositions[0] + 24, width, 3);

    // Row 2: Wooden lower track
    const bottomRail = this.track(this.add.graphics().setDepth(4));
    bottomRail.fillStyle(PALETTE.woodDark, 1);
    bottomRail.fillRect(0, rowYPositions[2] + 34, width, 8);
    bottomRail.fillStyle(PALETTE.wood, 1);
    bottomRail.fillRect(0, rowYPositions[2] + 24, width, 12);
    bottomRail.fillStyle(PALETTE.woodLight, 0.65);
    bottomRail.fillRect(0, rowYPositions[2] + 24, width, 3);

    // Row 1: Two animated scalloped water wave layers
    this.wavePeriod = 96;
    this.waveBack = this.track(this.drawWaveStrip(width, rowYPositions[1] + 18, 0x0087a8, 0.85, 8));
    this.waveFront = this.track(this.drawWaveStrip(width, rowYPositions[1] + 28, PALETTE.blue, 0.95, 16));

    // Targets per row
    const targetSize = Phaser.Math.Clamp(Math.min(width * 0.085, rowSpacing * 0.64), 48, 76);
    const targetsPerRow = Math.max(3, Math.floor(width / 230));

    ROW_CONFIG.forEach((cfg) => {
      const baseY = rowYPositions[cfg.row];
      for (let i = 0; i < targetsPerRow; i++) {
        const startX = (width / targetsPerRow) * (i + 0.5) + Phaser.Math.Between(-24, 24);
        const kind = this.pickTargetKind(cfg.row, i);
        const { container, visual } = this.createTarget(startX, baseY, targetSize, kind);

        const target: TargetItem = {
          container,
          visual,
          kind,
          row: cfg.row,
          baseSpeed: cfg.baseSpeed + Phaser.Math.Between(-10, 10),
          direction: cfg.direction,
          points: this.pointsForKind(kind),
          active: true,
          baseY,
          phase: i * 1.4,
        };

        container.on("pointerdown", () => this.popTarget(target));
        this.targets.push(target);
      }
    });
  }

  private drawWaveStrip(
    width: number,
    y: number,
    color: number,
    alpha: number,
    depth: number,
  ): Phaser.GameObjects.Graphics {
    const g = this.add.graphics().setDepth(depth);
    const period = this.wavePeriod;
    const radius = period / 2;
    const count = Math.ceil((width + period * 2) / period) + 1;

    g.fillStyle(color, alpha);
    g.fillRect(-period, y + radius * 0.3, (count + 1) * period, 34);
    for (let i = -1; i < count; i++) {
      g.fillCircle(i * period + radius, y + radius * 0.35, radius * 0.62);
    }
    g.lineStyle(3, 0xa8ecff, 0.45);
    for (let i = -1; i < count; i++) {
      g.strokeCircle(i * period + radius, y + radius * 0.35, radius * 0.62);
    }
    return g;
  }

  private pickTargetKind(row: number, idx: number): TargetKind {
    if (row === 0) return idx === 0 ? "crown" : "star";
    if (row === 1) return "duck";
    return "balloon";
  }

  private pointsForKind(kind: TargetKind): number {
    if (kind === "crown") return 3;
    if (kind === "star") return 2;
    return 1;
  }

  private emojiForKind(kind: TargetKind): string {
    switch (kind) {
      case "crown":
        return "👑";
      case "star":
        return "⭐";
      case "duck":
        return "🦆";
      case "balloon":
        return "🎈";
    }
  }

  private createTarget(
    x: number,
    y: number,
    size: number,
    kind: TargetKind,
  ): { container: Phaser.GameObjects.Container; visual: Phaser.GameObjects.Container } {
    const container = this.add.container(x, y);
    container.setDepth(kind === "duck" ? 12 : 10);

    const visual = this.add.container(0, 0);
    container.add(visual);

    const plate = this.add.graphics();
    if (kind === "balloon") {
      // Balloon string down to lower rail
      plate.lineStyle(3, PALETTE.cream, 0.85);
      plate.lineBetween(0, size * 0.25, 0, size * 0.56);
    } else if (kind === "crown" || kind === "star") {
      // Starlight target disc
      plate.fillStyle(0x000000, 0.22);
      plate.fillCircle(0, 4, size * 0.48);
      plate.fillStyle(kind === "crown" ? PALETTE.gold : PALETTE.cream, 1);
      plate.fillCircle(0, 0, size * 0.48);
      plate.lineStyle(4, kind === "crown" ? PALETTE.orange : PALETTE.yellow, 1);
      plate.strokeCircle(0, 0, size * 0.48);
      plate.lineStyle(2.5, PALETTE.red, 0.45);
      plate.strokeCircle(0, 0, size * 0.31);
    } else {
      // Soft wooden target stand behind rubber duck
      plate.fillStyle(PALETTE.cream, 0.92);
      plate.fillCircle(0, 2, size * 0.42);
      plate.lineStyle(3, PALETTE.yellow, 0.95);
      plate.strokeCircle(0, 2, size * 0.42);
    }
    visual.add(plate);

    const emojiSize = kind === "balloon" ? size * 0.72 : size * 0.56;
    const textLabel = this.add
      .text(0, kind === "balloon" ? -4 : 0, this.emojiForKind(kind), {
        fontSize: `${emojiSize}px`,
      })
      .setOrigin(0.5)
      .setPadding(12);
    visual.add(textLabel);

    const hitSize = Math.max(size * 1.15, 64);
    container.setSize(hitSize, hitSize);
    container.setInteractive({ useHandCursor: true });

    return { container, visual };
  }

  private popTarget(target: TargetItem): void {
    if (!target.active || this.settingsOpen) return;
    target.active = false;
    if (target.container.input) target.container.input.enabled = false;

    const now = this.time.now;
    if (now - this.lastHitTime <= 2400) {
      this.streak += 1;
    } else {
      this.streak = 1;
    }
    this.lastHitTime = now;

    const pitch = 1 + Math.min(0.35, (this.streak - 1) * 0.05);
    if (target.kind === "crown" || target.kind === "star") {
      this.audio.playSfx("star-pop", undefined, pitch);
    } else if (target.kind === "balloon") {
      this.audio.playSfx("balloon-pop", undefined, pitch);
    } else {
      this.audio.playSfx("duck-pop", undefined, pitch);
    }

    const bonus = this.streak >= 3 && this.streak % 3 === 0 ? 1 : 0;
    const earned = target.points + bonus;
    this.scoreValue += earned;
    this.scoreBadge?.addScore(earned);

    const popColor = target.kind === "crown" || target.kind === "star" ? "#ffd60a" : "#ffffff";
    spawnConfettiBurst(this, target.container.x, target.container.y, earned >= 2 ? 14 : 9, 75, 45);
    spawnScorePopup(
      this,
      target.container.x,
      target.container.y - 16,
      bonus > 0 ? `+${earned} STREAK!` : `+${earned}`,
      popColor,
      earned >= 2 ? 30 : 25,
      55,
    );

    if (this.streak >= 3) {
      this.statusText?.setText(`🔥 ${this.streak} in a row! Great aim!`);
      if (bonus > 0) this.audio.playSfx("streak-chime");
    } else {
      this.statusText?.setText("Nice shot! Keep tapping!");
    }

    // Knock-down flip & fall animation
    this.tweens.add({
      targets: target.container,
      y: target.container.y + 90,
      angle: target.direction * 320,
      alpha: 0,
      scale: 0.25,
      duration: 420,
      ease: "Cubic.easeIn",
      onComplete: () => {
        const respawnTimer = this.time.delayedCall(1200, () => {
          this.resetTarget(target);
        });
        this.timers.push(respawnTimer);
      },
    });
  }

  private resetTarget(target: TargetItem): void {
    if (!target.container.scene) return;
    const width = this.scale.width;
    const padding = 76;

    // Refresh top-row targets occasionally to rotate crowns
    if (target.row === 0) {
      const isCrown = Phaser.Math.Between(1, 4) === 1;
      const nextKind: TargetKind = isCrown ? "crown" : "star";
      target.kind = nextKind;
      target.points = this.pointsForKind(nextKind);
      const label = target.visual.list[1] as Phaser.GameObjects.Text | undefined;
      label?.setText(this.emojiForKind(nextKind));
    }

    target.container.setAlpha(1);
    target.container.setScale(1);
    target.container.setAngle(0);

    const spawnX = target.direction === 1 ? -padding : width + padding;
    target.container.setPosition(spawnX, target.baseY);

    target.active = true;
    if (target.container.input) target.container.input.enabled = true;
  }

  private openSettings(): void {
    if (this.settingsOpen) return;
    this.settingsOpen = true;
    let tempDiff: Difficulty = this.difficulty;

    new SettingsPanel(this, {
      title: "🦆 Gallery Settings 🎯",
      audio: this.audio,
      rows: [
        {
          label: "Target Speed",
          value: tempDiff,
          options: [
            { label: "Easy (Slow)", value: "easy" },
            { label: "Medium", value: "medium" },
            { label: "Hard (Fast!)", value: "hard" },
          ],
          onChange: (val: Difficulty) => {
            tempDiff = val;
          },
        },
      ],
      onSave: () => {
        this.difficulty = tempDiff;
        this.settingsOpen = false;
        this.layoutAll(this.scale.width, this.scale.height);
      },
      onClose: () => {
        this.settingsOpen = false;
      },
    });
  }

  update(time: number, delta: number): void {
    const dt = delta / 1000;
    const width = this.scale.width;
    const padding = 84;
    const mult = SPEED_MULTIPLIER[this.difficulty];

    // Parallax water wave drift
    if (this.waveBack) {
      this.waveBack.x = -((time * 0.025) % this.wavePeriod);
    }
    if (this.waveFront) {
      this.waveFront.x = ((time * 0.04) % this.wavePeriod) - this.wavePeriod;
    }

    const tSec = time / 1000;
    this.targets.forEach((target) => {
      if (!target.active) return;

      target.container.x += target.baseSpeed * mult * target.direction * dt;

      // Gentle bobbing & swaying per target type
      if (target.kind === "duck") {
        target.visual.y = Math.sin(tSec * 4 + target.phase) * 5;
        target.visual.angle = Math.sin(tSec * 2.8 + target.phase) * 5;
      } else if (target.kind === "balloon") {
        target.visual.y = Math.sin(tSec * 2.5 + target.phase) * 6;
        target.visual.angle = Math.sin(tSec * 2.1 + target.phase) * 7;
      } else {
        target.visual.y = Math.sin(tSec * 3.5 + target.phase) * 3;
      }

      if (target.direction === 1 && target.container.x > width + padding) {
        target.container.x = -padding;
      } else if (target.direction === -1 && target.container.x < -padding) {
        target.container.x = width + padding;
      }
    });
  }
}
