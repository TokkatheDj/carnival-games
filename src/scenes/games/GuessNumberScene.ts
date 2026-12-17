import Phaser from "phaser";
import { BaseScene } from "../BaseScene";
import { ScoreBadge } from "../../ui/ScoreBadge";
import { ModalDialog } from "../../ui/ModalDialog";
import { SettingsPanel } from "../../ui/SettingsPanel";
import { FONT_BODY, FONT_DISPLAY, PALETTE, PALETTE_CSS } from "../../config/theme";
import {
  drawCarnivalAwning,
  drawMidwaySky,
  spawnConfettiBurst,
  spawnScorePopup,
} from "../../ui/CarnivalVisuals";

const MIN_NUMBER = 1;
const MAX_NUMBER = 20;
const MAX_ATTEMPTS = 7;

interface TileRef {
  container: Phaser.GameObjects.Container;
  bg: Phaser.GameObjects.Graphics;
  label: Phaser.GameObjects.Text;
  arrow?: Phaser.GameObjects.Text;
  size: number;
}

/**
 * Fortune-teller guessing booth:
 * - Mystical tent with velvet side curtains and a levitating glowing crystal ball.
 * - Live narrowed-range hint banner & visual attempt gems.
 * - Smooth in-place card updates (no full-screen flash when guessing!).
 * - Never harsh: running out of guesses gently reveals the number for another round.
 */
export class GuessNumberScene extends BaseScene {
  private secret = 0;
  private minNumber = MIN_NUMBER;
  private maxNumber: 10 | 20 | 50 | 100 = MAX_NUMBER;
  private maxAttempts: 3 | 5 | 7 | 10 = MAX_ATTEMPTS;
  private attemptsLeft = MAX_ATTEMPTS;
  private lowBound = MIN_NUMBER;
  private highBound = MAX_NUMBER;
  private guessed: Map<number, "low" | "high"> = new Map();
  private eliminated: Set<number> = new Set();
  private eliminateMode = false;
  /** Big kids challenge (17 Dec 2026): 1-100 in 7 guesses, no helper, no range shown - halving always wins */
  private bigKids = false;
  private scoreValue = 0;
  private settingsOpen = false;
  private roundDone = false;

  private layoutObjects: Phaser.GameObjects.GameObject[] = [];
  private timers: Phaser.Time.TimerEvent[] = [];
  private tileMap: Map<number, TileRef> = new Map();
  private attemptGems: Phaser.GameObjects.Text[] = [];
  private hintText?: Phaser.GameObjects.Text;
  private crystalAura?: Phaser.GameObjects.Arc;
  private crystalBall?: Phaser.GameObjects.Text;
  private scoreBadge?: ScoreBadge;

  constructor() {
    super("GuessNumberScene");
  }

  protected onCreate(): void {
    this.settingsOpen = false;
    this.roundDone = false;
    this.createSettingsChrome(() => this.openSettings());
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.clearLayout();
    });
    this.startRound();
  }

  protected onResize(width: number, height: number): void {
    this.layoutAll(width, height);
  }

  private startRound(): void {
    this.roundDone = false;
    if (this.bigKids) {
      this.maxNumber = 100;
      this.maxAttempts = 7;
      this.eliminateMode = false;
    }
    this.secret = Phaser.Math.Between(this.minNumber, this.maxNumber);
    this.attemptsLeft = this.maxAttempts;
    this.lowBound = this.minNumber;
    this.highBound = this.maxNumber;
    this.guessed.clear();
    this.eliminated.clear();
    this.layoutAll(this.scale.width, this.scale.height);
  }

  private clearLayout(): void {
    this.timers.forEach((t) => t.remove(false));
    this.timers = [];
    this.tileMap.clear();
    this.attemptGems = [];
    this.hintText = undefined;
    this.crystalAura = undefined;
    this.crystalBall = undefined;
    this.layoutObjects.forEach((o) => o.destroy());
    this.layoutObjects = [];
  }

  private track<T extends Phaser.GameObjects.GameObject>(obj: T): T {
    this.layoutObjects.push(obj);
    return obj;
  }

  private layoutAll(width: number, height: number): void {
    const previousScore = this.scoreBadge?.getValue() ?? this.scoreValue;
    this.scoreValue = previousScore;

    this.clearLayout();
    this.cameras.main.setBackgroundColor(PALETTE_CSS.skyDeepAlt);

    const header = this.getHeaderMetrics(width, height);
    drawMidwaySky(this, width, height, height, (o) => this.track(o), this.timers);
    this.drawFortuneTentCurtains(width, height);
    drawCarnivalAwning(this, width, header.isNarrow ? 48 : 56, (o) => this.track(o), this.timers, 35);

    this.scoreBadge = this.track(new ScoreBadge(this, header.badgeX, header.badgeY, this.scoreValue));

    if (!header.isNarrow) {
      this.track(
        this.add
          .text(width / 2, header.titleY, "🔮 Guess the Number 🔮", {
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
    }

    const crystalY = header.isNarrow ? 124 : 116;
    this.crystalAura = this.track(
      this.add
        .circle(width / 2, crystalY, 34, PALETTE.purple, 0.28)
        .setStrokeStyle(3, PALETTE.pink, 0.7)
        .setDepth(12),
    );
    this.tweens.add({
      targets: this.crystalAura,
      scale: { from: 0.92, to: 1.15 },
      alpha: { from: 0.55, to: 0.22 },
      duration: 1200,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });

    this.crystalBall = this.track(
      this.add
        .text(width / 2, crystalY, "🔮", { fontSize: `${header.isNarrow ? 48 : 52}px` })
        .setPadding(12)
        .setOrigin(0.5)
        .setDepth(14),
    );
    this.tweens.add({
      targets: this.crystalBall,
      y: crystalY - 5,
      duration: 1400,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });

    const hintY = crystalY + (header.isNarrow ? 46 : 48);
    this.hintText = this.track(
      this.add
        .text(width / 2, hintY, this.currentHintMessage(), {
          fontFamily: FONT_BODY,
          fontSize: `${Phaser.Math.Clamp(width * 0.03, 16, 22)}px`,
          color: "#ffffff",
          stroke: "#1a0e2e",
          strokeThickness: 4,
          align: "center",
          wordWrap: { width: width * 0.88 },
        })
        .setOrigin(0.5)
        .setDepth(15),
    );

    // Visual attempt gems row
    const gemsY = hintY + 30;
    const gemSpacing = Math.min(28, (width * 0.7) / Math.max(1, this.maxAttempts));
    for (let i = 0; i < this.maxAttempts; i++) {
      const gx = width / 2 + (i - (this.maxAttempts - 1) / 2) * gemSpacing;
      const gem = this.track(
        this.add
          .text(gx, gemsY, "💎", { fontSize: "18px" })
          .setPadding(4)
          .setOrigin(0.5)
          .setAlpha(i < this.attemptsLeft ? 1 : 0.2)
          .setDepth(15),
      );
      this.attemptGems.push(gem);
    }

    const isPortrait = height >= width;
    const count = this.maxNumber - this.minNumber + 1;
    let cols = 5;
    if (count <= 10) {
      cols = isPortrait ? 2 : 5;
    } else if (count <= 20) {
      cols = isPortrait ? 4 : 5;
    } else if (count <= 50) {
      cols = isPortrait ? 5 : 10;
    } else {
      cols = isPortrait ? 8 : 10;
    }
    const rows = Math.ceil(count / cols);

    const gridTop = gemsY + 24;
    const gridHeight = Math.max(180, height - gridTop - 20);
    const gridWidth = width - (header.isNarrow ? 36 : 64);
    const cellW = gridWidth / cols;
    const cellH = gridHeight / rows;
    const tileSize = Math.min(cellW, cellH) * 0.84;
    const leftPad = (width - gridWidth) / 2;

    for (let n = this.minNumber; n <= this.maxNumber; n++) {
      const idx = n - this.minNumber;
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cx = leftPad + cellW * col + cellW / 2;
      const cy = gridTop + cellH * row + cellH / 2;
      this.track(this.createNumberTile(cx, cy, tileSize, n));
    }
  }

  private drawFortuneTentCurtains(width: number, height: number): void {
    const g = this.track(this.add.graphics().setDepth(2));
    const curtainW = Math.min(90, width * 0.12);
    g.fillStyle(0x361452, 0.72);
    g.fillTriangle(0, 0, curtainW * 1.4, 0, 0, height * 0.75);
    g.fillTriangle(width, 0, width - curtainW * 1.4, 0, width, height * 0.75);
    g.fillStyle(PALETTE.purpleDark, 0.35);
    g.fillTriangle(0, 0, curtainW * 0.85, 0, 0, height * 0.6);
    g.fillTriangle(width, 0, width - curtainW * 0.85, 0, width, height * 0.6);
  }

  private currentHintMessage(lastGuess?: number): string {
    if (this.bigKids) {
      // Big kids keep track of the range themselves; the nudge is about how to choose, never what to choose
      if (lastGuess === undefined) return "🧠 Big kids: a number from 1 to 100, only 7 guesses. Keep track in your head!";
      return `${lastGuess < this.secret ? "Go Higher! ⬆️" : "Go Lower! ⬇️"}  Which guess cuts what's left in half?`;
    }
    if (lastGuess === undefined) {
      return `Pick a secret number (${this.lowBound} – ${this.highBound})!`;
    }
    if (lastGuess < this.secret) {
      return `Go Higher! ⬆️  (Try ${this.lowBound} – ${this.highBound})`;
    }
    return `Go Lower! ⬇️  (Try ${this.lowBound} – ${this.highBound})`;
  }

  private createNumberTile(x: number, y: number, size: number, n: number): Phaser.GameObjects.Container {
    const container = this.add.container(x, y).setDepth(10);
    const bg = this.add.graphics();
    container.add(bg);

    const label = this.add
      .text(0, 0, String(n), {
        fontFamily: FONT_DISPLAY,
        fontSize: `${Math.max(14, size * 0.42)}px`,
        color: PALETTE_CSS.textDark,
        fontStyle: "700",
      })
      .setOrigin(0.5);
    container.add(label);

    const ref: TileRef = { container, bg, label, size };
    this.tileMap.set(n, ref);
    this.paintTile(n, ref);

    if (!this.guessed.has(n) && !this.eliminated.has(n)) {
      container.setSize(size, size);
      container.setInteractive({ useHandCursor: true });
      let isDown = false;
      container.on("pointerdown", () => {
        if (this.settingsOpen || this.roundDone) return;
        isDown = true;
        this.tweens.add({ targets: container, scale: 0.9, duration: 70 });
      });
      container.on("pointerout", () => {
        isDown = false;
        this.tweens.add({ targets: container, scale: 1, duration: 140 });
      });
      container.on("pointerup", () => {
        const wasDown = isDown;
        isDown = false;
        this.tweens.add({ targets: container, scale: 1, duration: 140, ease: "Back.easeOut" });
        if (wasDown && !this.settingsOpen && !this.roundDone) {
          this.handleGuess(n);
        }
      });
    }

    return container;
  }

  private paintTile(n: number, ref: TileRef): void {
    const { container, bg, label, size } = ref;
    const state = this.guessed.get(n);
    const isGuessed = state !== undefined;
    const isEliminated = this.eliminated.has(n);
    const r = Math.min(18, size / 2);

    bg.clear();

    if (isEliminated && !isGuessed) {
      bg.fillStyle(0x382c54, 0.45);
      bg.fillRoundedRect(-size / 2, -size / 2 + 4, size, size, r);
      bg.fillStyle(0x281c44, 0.35);
      bg.fillRoundedRect(-size / 2, -size / 2, size, size, r);
      label.setY(0);
      label.setColor("rgba(255,255,255,0.16)");
      container.setAlpha(0.38);
      container.disableInteractive();
      return;
    }

    if (isGuessed) {
      const tint = state === "low" ? 0x26466d : 0x62315c;
      const shade = state === "low" ? 0x1b324e : 0x452041;
      bg.fillStyle(shade, 0.85);
      bg.fillRoundedRect(-size / 2, -size / 2 + 5, size, size, r);
      bg.fillStyle(tint, 0.85);
      bg.fillRoundedRect(-size / 2, -size / 2, size, size, r);

      label.setY(-size * 0.14);
      label.setColor("rgba(255,255,255,0.65)");

      if (!ref.arrow) {
        ref.arrow = this.add
          .text(0, size * 0.24, state === "low" ? "⬆️" : "⬇️", { fontSize: `${Math.max(12, size * 0.28)}px` })
          .setPadding(6)
          .setOrigin(0.5);
        container.add(ref.arrow);
      }
      container.disableInteractive();
      return;
    }

    // Active crisp card
    bg.fillStyle(0xdcd0b0, 1);
    bg.fillRoundedRect(-size / 2, -size / 2 + 5, size, size, r);
    bg.fillStyle(PALETTE.cream, 1);
    bg.fillRoundedRect(-size / 2, -size / 2, size, size, r);
    bg.lineStyle(2.5, PALETTE.gold, 0.75);
    bg.strokeRoundedRect(-size / 2 + 1, -size / 2 + 1, size - 2, size - 2, Math.max(2, r - 1));
    label.setY(0);
    label.setColor(PALETTE_CSS.textDark);
  }

  private pulseCrystal(color: number): void {
    if (!this.crystalAura?.scene || !this.crystalBall?.scene) return;
    this.crystalAura.setFillStyle(color, 0.35);
    this.crystalAura.setStrokeStyle(4, color, 0.9);
    this.tweens.add({
      targets: this.crystalBall,
      scale: 1.2,
      duration: 140,
      yoyo: true,
      ease: "Back.easeOut",
    });
  }

  private handleGuess(n: number): void {
    if (this.roundDone || this.guessed.has(n)) return;

    const ref = this.tileMap.get(n);

    if (n === this.secret) {
      this.roundDone = true;
      const prize = this.bigKids ? 5 : 2;
      this.scoreValue += prize;
      this.scoreBadge?.addScore(prize);
      this.audio.playSfx("win-chime");
      this.pulseCrystal(PALETTE.yellow);

      if (ref) {
        const { bg, label, size } = ref;
        const r = Math.min(18, size / 2);
        bg.clear();
        bg.fillStyle(PALETTE.greenDark, 1);
        bg.fillRoundedRect(-size / 2, -size / 2 + 5, size, size, r);
        bg.fillStyle(PALETTE.green, 1);
        bg.fillRoundedRect(-size / 2, -size / 2, size, size, r);
        label.setColor("#ffffff");
        spawnConfettiBurst(this, ref.container.x, ref.container.y, 18, 95, 50);
        spawnScorePopup(this, ref.container.x, ref.container.y - 20, `FOUND! +${prize} ⭐`, PALETTE_CSS.yellow, 28, 55);
      }

      new ModalDialog(this, {
        emoji: "🎉",
        title: "You found it!",
        message: this.bigKids
          ? `The secret number was ${n}! You found it in ${this.maxAttempts - this.attemptsLeft + 1} of 7 guesses. +5 stars, Big Kid Oracle!`
          : `The secret number was ${n}! +2 stars for great guessing!`,
        buttons: [
          { label: "Play Again", color: PALETTE.green, shadowColor: PALETTE.greenDark, onClick: () => this.startRound() },
          { label: "Home", color: PALETTE.blue, shadowColor: PALETTE.blueDark, onClick: () => this.goHome() },
        ],
      });
      return;
    }

    const dir = n < this.secret ? "low" : "high";
    this.guessed.set(n, dir);
    if (dir === "low") {
      this.lowBound = Math.max(this.lowBound, n + 1);
      this.pulseCrystal(PALETTE.blue);
    } else {
      this.highBound = Math.min(this.highBound, n - 1);
      this.pulseCrystal(PALETTE.red);
    }

    if (ref) {
      this.paintTile(n, ref);
      this.tweens.add({
        targets: ref.container,
        scaleX: 1.12,
        scaleY: 0.9,
        duration: 120,
        yoyo: true,
        ease: "Sine.easeOut",
      });
    }

    // Deductive card elimination in Assistant Mode
    if (this.eliminateMode) {
      const start = dir === "low" ? this.minNumber : n + 1;
      const end = dir === "low" ? n - 1 : this.maxNumber;
      for (let x = start; x <= end; x++) {
        if (!this.eliminated.has(x) && !this.guessed.has(x)) {
          this.eliminated.add(x);
          const eRef = this.tileMap.get(x);
          if (eRef) this.paintTile(x, eRef);
        }
      }
    }

    this.attemptsLeft -= 1;
    this.attemptGems.forEach((gem, idx) => {
      if (gem.scene) gem.setAlpha(idx < this.attemptsLeft ? 1 : 0.2);
    });

    if (this.attemptsLeft <= 0) {
      this.roundDone = true;
      this.audio.playSfx("soft-reveal");
      new ModalDialog(this, {
        emoji: "🌟",
        title: "So close!",
        message: `It was ${this.secret}! Want to try another round?`,
        buttons: [
          { label: "Try Again", color: PALETTE.green, shadowColor: PALETTE.greenDark, onClick: () => this.startRound() },
          { label: "Home", color: PALETTE.blue, shadowColor: PALETTE.blueDark, onClick: () => this.goHome() },
        ],
      });
      return;
    }

    this.audio.playSfx("tap-soft");
    this.hintText?.setText(this.currentHintMessage(n));
  }

  private openSettings(): void {
    if (this.settingsOpen) return;
    this.settingsOpen = true;
    let tempMax = this.maxNumber;
    let tempAttempts = this.maxAttempts;
    let tempEliminate = this.eliminateMode;
    let tempBig = this.bigKids;

    new SettingsPanel(this, {
      title: "🔮 Oracle Settings 🔮",
      audio: this.audio,
      rows: [
        {
          label: "Challenge",
          value: tempBig,
          options: [
            { label: "Classic", value: false },
            { label: "🧠 Big kids", value: true },
          ],
          onChange: (v: boolean) => {
            tempBig = v;
          },
        },
        {
          label: "Number Range",
          value: tempMax,
          options: [
            { label: "1-10", value: 10 },
            { label: "1-20", value: 20 },
            { label: "1-50", value: 50 },
            { label: "1-100", value: 100 },
          ],
          onChange: (v: 10 | 20 | 50 | 100) => {
            tempMax = v;
          },
        },
        {
          label: "Max Attempts",
          value: tempAttempts,
          options: [
            { label: "3", value: 3 },
            { label: "5", value: 5 },
            { label: "7", value: 7 },
            { label: "10", value: 10 },
          ],
          onChange: (v: 3 | 5 | 7 | 10) => {
            tempAttempts = v;
          },
        },
        {
          label: "Assistant Mode (Cross Out Numbers)",
          value: tempEliminate,
          options: [
            { label: "ON (Helpful)", value: true },
            { label: "OFF (Classic)", value: false },
          ],
          onChange: (v: boolean) => {
            tempEliminate = v;
          },
        },
      ],
      saveLabel: "Save & Restart",
      onSave: () => {
        this.maxNumber = tempMax;
        this.maxAttempts = tempAttempts;
        this.eliminateMode = tempEliminate;
        this.bigKids = tempBig;
        this.settingsOpen = false;
        this.startRound();
      },
      onClose: () => {
        this.settingsOpen = false;
      },
    });
  }
}
