import Phaser from "phaser";
import { BaseScene } from "../BaseScene";
import { ScoreBadge } from "../../ui/ScoreBadge";
import { SettingsPanel } from "../../ui/SettingsPanel";
import { FONT_BODY, FONT_DISPLAY, PALETTE, PALETTE_CSS } from "../../config/theme";
import {
  drawCarnivalAwning,
  drawMidwaySky,
  spawnConfettiBurst,
  spawnScorePopup,
} from "../../ui/CarnivalVisuals";

interface Hole {
  x: number;
  y: number;
  radius: number;
  up: boolean;
  isBonus: boolean;
  critter?: Phaser.GameObjects.Text;
  halo?: Phaser.GameObjects.Arc;
  timer?: Phaser.Time.TimerEvent;
}

type Difficulty = "easy" | "medium" | "hard";

const CRITTERS = ["🐹", "🐰", "🐸"];
const BASE_SPAWN_INTERVAL = 1200;
const BASE_UP_DURATION = 1550;

/**
 * Friendly Critter Boop meadow:
 * - Rolling grassy meadow hills + 3D-layered burrows with front grass cover.
 * - Occasional Golden Unicorn (🦄 +2 pts) bonus critter!
 * - Responsive hole count (4, 6, 9, 12) & speed settings via shared SettingsPanel.
 */
export class WhackAMoleScene extends BaseScene {
  private layoutObjects: Phaser.GameObjects.GameObject[] = [];
  private timers: Phaser.Time.TimerEvent[] = [];
  private holes: Hole[] = [];
  private scoreBadge?: ScoreBadge;
  private statusText?: Phaser.GameObjects.Text;
  private spawnEvent?: Phaser.Time.TimerEvent;

  private holeCount: 4 | 6 | 9 | 12 = 6;
  private difficulty: Difficulty = "medium";
  private spawnInterval = BASE_SPAWN_INTERVAL;
  private upDuration = BASE_UP_DURATION;
  private scoreValue = 0;
  private settingsOpen = false;
  private streak = 0;
  private lastBoopTime = 0;

  constructor() {
    super("WhackAMoleScene");
  }

  protected onCreate(): void {
    this.settingsOpen = false;
    this.streak = 0;
    this.lastBoopTime = 0;

    this.createSettingsChrome(() => this.openSettings());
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
    this.spawnEvent?.remove(false);
    this.spawnEvent = undefined;
    this.holes.forEach((h) => {
      h.timer?.remove(false);
      h.critter?.destroy();
      h.halo?.destroy();
    });
    this.holes = [];
    this.layoutObjects.forEach((o) => o.destroy());
    this.layoutObjects = [];
  }

  private layoutAll(width: number, height: number): void {
    const previousScore = this.scoreBadge?.getValue() ?? this.scoreValue;
    this.scoreValue = previousScore;

    this.clearLayout();
    this.cameras.main.setBackgroundColor(PALETTE_CSS.skyDeep);

    const header = this.getHeaderMetrics(width, height);
    const meadowY = header.topAreaHeight + 10;

    drawMidwaySky(this, width, height, meadowY + 40, (o) => this.track(o), this.timers);
    this.drawMeadow(width, height, meadowY);
    drawCarnivalAwning(this, width, header.isNarrow ? 48 : 56, (o) => this.track(o), this.timers, 35);

    this.track(
      this.add
        .text(width / 2, header.titleY, "🐹 Critter Boop 🐰", {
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

    this.statusText = this.track(
      this.add
        .text(width / 2, header.subtitleY, "Tap the friendly critters when they pop up!", {
          fontFamily: FONT_BODY,
          fontSize: `${Phaser.Math.Clamp(width * 0.028, 15, 20)}px`,
          color: "#fff8e7",
          stroke: "#1a0e2e",
          strokeThickness: 4,
          align: "center",
        })
        .setOrigin(0.5)
        .setDepth(50),
    );

    this.scoreBadge = this.track(new ScoreBadge(this, header.badgeX, header.badgeY, previousScore));

    // Setup hole density grid
    const isPortrait = height >= width;
    let cols = 3;
    let rows = 2;
    if (this.holeCount === 4) {
      cols = 2;
      rows = 2;
    } else if (this.holeCount === 6) {
      cols = isPortrait ? 2 : 3;
      rows = isPortrait ? 3 : 2;
    } else if (this.holeCount === 9) {
      cols = 3;
      rows = 3;
    } else {
      cols = isPortrait ? 3 : 4;
      rows = isPortrait ? 4 : 3;
    }

    const gridTop = meadowY + 26;
    const gridHeight = height - gridTop - 26;
    const gridWidth = width - 48;
    const cellW = gridWidth / cols;
    const cellH = gridHeight / rows;
    const holeRadius = Math.min(cellW, cellH) * 0.31;

    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const cx = 24 + cellW * col + cellW / 2;
        const cy = gridTop + cellH * row + cellH / 2 + holeRadius * 0.18;
        this.drawBurrow(cx, cy, holeRadius);
        this.holes.push({ x: cx, y: cy, radius: holeRadius, up: false, isBonus: false });
      }
    }

    if (this.difficulty === "easy") {
      this.spawnInterval = 1800;
      this.upDuration = 2200;
    } else if (this.difficulty === "hard") {
      this.spawnInterval = 780;
      this.upDuration = 940;
    } else {
      this.spawnInterval = BASE_SPAWN_INTERVAL;
      this.upDuration = BASE_UP_DURATION;
    }

    this.spawnEvent = this.time.addEvent({
      delay: this.spawnInterval,
      loop: true,
      callback: () => this.trySpawn(),
    });
    this.timers.push(this.spawnEvent);

    const firstTimer = this.time.delayedCall(280, () => this.trySpawn());
    this.timers.push(firstTimer);
  }

  private drawMeadow(width: number, height: number, meadowY: number): void {
    const g = this.track(this.add.graphics().setDepth(2));

    // Rolling back hill
    g.fillStyle(PALETTE.greenDark, 1);
    g.fillEllipse(width * 0.25, meadowY + 34, width * 0.72, 92);
    g.fillEllipse(width * 0.78, meadowY + 38, width * 0.68, 86);

    // Main sunlit meadow grass
    g.fillGradientStyle(PALETTE.green, PALETTE.green, 0x3db582, 0x3db582, 1);
    g.fillRect(0, meadowY + 16, width, height - meadowY);

    // Subtle daisies scattered in meadow
    const flowerCount = Math.min(18, Math.max(8, Math.round(width / 80)));
    for (let i = 0; i < flowerCount; i++) {
      const fx = ((i * 223 + 37) % 991) / 991 * width;
      const fy = meadowY + 34 + (((i * 157 + 19) % 97) / 97) * Math.max(40, height - meadowY - 60);
      g.fillStyle(PALETTE.cream, 0.45);
      g.fillCircle(fx, fy, 4.5);
      g.fillStyle(PALETTE.yellow, 0.7);
      g.fillCircle(fx, fy, 2);
    }
  }

  private drawBurrow(cx: number, cy: number, r: number): void {
    // Back rim + dark burrow hole (below critter depth)
    const back = this.track(this.add.graphics().setDepth(8));
    back.fillStyle(0x2d8a60, 0.85);
    back.fillEllipse(cx, cy + r * 0.22, r * 2.15, r * 1.18);
    back.fillStyle(PALETTE.woodDark, 1);
    back.fillEllipse(cx, cy + r * 0.18, r * 1.92, r * 0.98);
    back.fillStyle(0x28160b, 1);
    back.fillEllipse(cx, cy + r * 0.16, r * 1.66, r * 0.76);

    // Front dirt & grass-tuft lip (covers critter base when emerging)
    const front = this.track(this.add.graphics().setDepth(18));
    front.fillStyle(PALETTE.wood, 1);
    front.fillEllipse(cx, cy + r * 0.56, r * 1.9, r * 0.42);
    front.fillStyle(PALETTE.greenDark, 1);
    front.fillCircle(cx - r * 0.65, cy + r * 0.52, r * 0.18);
    front.fillCircle(cx + r * 0.65, cy + r * 0.52, r * 0.18);
  }

  private trySpawn(): void {
    if (this.settingsOpen) return;
    const available = this.holes.filter((h) => !h.up);
    if (available.length === 0) return;
    const hole = Phaser.Utils.Array.GetRandom(available);
    this.popUp(hole);
  }

  private popUp(hole: Hole): void {
    hole.up = true;
    const isBonus = Phaser.Math.Between(1, 7) === 1;
    hole.isBonus = isBonus;
    const emoji = isBonus ? "🦄" : Phaser.Utils.Array.GetRandom(CRITTERS);

    const count = this.holes.length;
    let sizeFactor = 0.062;
    if (count <= 4) sizeFactor = 0.082;
    else if (count >= 12) sizeFactor = 0.05;

    const fontSize = Phaser.Math.Clamp(Math.min(this.scale.width * sizeFactor, hole.radius * 1.35), 40, 68);

    if (isBonus) {
      hole.halo = this.add
        .circle(hole.x, hole.y - fontSize * 0.44, fontSize * 0.64, PALETTE.yellow, 0.24)
        .setStrokeStyle(4, PALETTE.gold, 0.9)
        .setDepth(12);
    }

    const critter = this.add
      .text(hole.x, hole.y + hole.radius * 0.1, emoji, { fontSize: `${fontSize}px` })
      .setOrigin(0.5)
      .setPadding(18)
      .setInteractive({ useHandCursor: true })
      .setScale(0.2)
      .setDepth(14);
    hole.critter = critter;

    this.tweens.add({
      targets: critter,
      scale: 1,
      y: hole.y - fontSize * 0.44,
      duration: 210,
      ease: "Back.easeOut",
    });

    critter.on("pointerdown", () => this.boop(hole));

    hole.timer = this.time.delayedCall(isBonus ? this.upDuration * 0.85 : this.upDuration, () => {
      if (hole.up) this.duck(hole, false);
    });
    this.timers.push(hole.timer);
  }

  private boop(hole: Hole): void {
    if (!hole.up || !hole.critter || this.settingsOpen) return;
    hole.timer?.remove(false);

    const now = this.time.now;
    if (now - this.lastBoopTime <= 2000) this.streak += 1;
    else this.streak = 1;
    this.lastBoopTime = now;

    const pitch = 1 + Math.min(0.35, (this.streak - 1) * 0.05);
    this.audio.playSfx(hole.isBonus ? "star-pop" : "giggle-boop", undefined, pitch);

    const points = hole.isBonus ? 2 : 1;
    this.scoreValue += points;
    this.scoreBadge?.addScore(points);

    const critter = hole.critter;
    critter.disableInteractive();
    hole.halo?.destroy();
    hole.halo = undefined;

    spawnConfettiBurst(this, critter.x, critter.y, hole.isBonus ? 14 : 8, 65, 25);
    spawnScorePopup(
      this,
      critter.x,
      critter.y - 20,
      hole.isBonus ? "UNICORN +2! ✨" : "Boop! +1",
      hole.isBonus ? PALETTE_CSS.yellow : "#ffffff",
      hole.isBonus ? 28 : 24,
      30,
    );

    if (this.streak >= 3) {
      this.statusText?.setText(`🔥 ${this.streak} Boop Combo!`);
    } else {
      this.statusText?.setText(hole.isBonus ? "✨ Bonus Unicorn Boop! +2!" : "Cute boop! Keep going!");
    }

    this.tweens.add({
      targets: critter,
      scaleX: 1.32,
      scaleY: 0.52,
      duration: 90,
      yoyo: true,
      onComplete: () => this.duck(hole, true),
    });
  }

  private duck(hole: Hole, wasBooped: boolean): void {
    const critter = hole.critter;
    hole.up = false;
    hole.critter = undefined;
    hole.halo?.destroy();
    hole.halo = undefined;
    if (!critter || !critter.scene) return;
    this.tweens.add({
      targets: critter,
      y: critter.y + 38,
      alpha: 0,
      duration: wasBooped ? 140 : 200,
      onComplete: () => critter.destroy(),
    });
  }

  private openSettings(): void {
    if (this.settingsOpen) return;
    this.settingsOpen = true;
    let tempHoles = this.holeCount;
    let tempDiff = this.difficulty;

    new SettingsPanel(this, {
      title: "🐹 Boop Settings 🐰",
      audio: this.audio,
      rows: [
        {
          label: "Number of Critter Burrows",
          value: tempHoles,
          options: [
            { label: "4 Holes", value: 4 },
            { label: "6 Holes", value: 6 },
            { label: "9 Holes", value: 9 },
            { label: "12 Holes", value: 12 },
          ],
          onChange: (val: 4 | 6 | 9 | 12) => {
            tempHoles = val;
          },
        },
        {
          label: "Pop-Up Speed",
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
      saveLabel: "Save & Restart",
      onSave: () => {
        this.holeCount = tempHoles;
        this.difficulty = tempDiff;
        this.settingsOpen = false;
        this.layoutAll(this.scale.width, this.scale.height);
      },
      onClose: () => {
        this.settingsOpen = false;
      },
    });
  }
}
