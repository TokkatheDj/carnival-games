import Phaser from "phaser";
import { FONT_DISPLAY, PALETTE, PALETTE_CSS } from "../config/theme";
import { addTotalStars } from "../config/progress";

/** Small persistent score readout shown in the corner of every mini-game. */
export class ScoreBadge extends Phaser.GameObjects.Container {
  private bg: Phaser.GameObjects.Graphics;
  private starText: Phaser.GameObjects.Text;
  private scoreText: Phaser.GameObjects.Text;
  private value: number;
  private badgeWidth = 144;

  constructor(scene: Phaser.Scene, x: number, y: number, initial: number = 0) {
    super(scene, x, y);
    this.value = initial;

    this.bg = scene.add.graphics();
    this.add(this.bg);

    this.starText = scene.add
      .text(-44, 0, "⭐", { fontSize: "28px" })
      .setPadding(8)
      .setOrigin(0.5);
    this.add(this.starText);

    this.scoreText = scene.add
      .text(18, 1, String(initial), {
        fontFamily: FONT_DISPLAY,
        fontSize: "26px",
        color: PALETTE_CSS.textDark,
        fontStyle: "700",
      })
      .setOrigin(0.5);
    this.add(this.scoreText);

    this.redraw();
    this.setDepth(900);
    scene.add.existing(this);
  }

  private redraw(): void {
    const digits = String(this.value).length;
    const w = Math.max(144, 108 + digits * 16);
    const h = 62;
    const r = h / 2;
    this.badgeWidth = w;

    this.bg.clear();
    // Drop shadow
    this.bg.fillStyle(PALETTE.goldDark, 0.75);
    this.bg.fillRoundedRect(-w / 2, -h / 2 + 5, w, h, r);
    // Pill body
    this.bg.fillStyle(PALETTE.cream, 1);
    this.bg.fillRoundedRect(-w / 2, -h / 2, w, h, r);
    // Golden border
    this.bg.lineStyle(4, PALETTE.gold, 1);
    this.bg.strokeRoundedRect(-w / 2, -h / 2, w, h, r);
    // Top gloss
    const hw = w * 0.76;
    const hh = h * 0.26;
    this.bg.fillStyle(0xffffff, 0.55);
    this.bg.fillRoundedRect(-hw / 2, -h / 2 + 5, hw, hh, Math.min(r * 0.6, hh / 2, hw / 2));

    this.starText.setX(-w / 2 + 34);
    this.scoreText.setX(16);
  }

  addScore(amount: number = 1): void {
    this.value += amount;
    addTotalStars(amount);
    this.scoreText.setText(String(this.value));
    this.redraw();

    this.scene.tweens.add({
      targets: this,
      scale: 1.16,
      duration: 110,
      yoyo: true,
      ease: "Sine.easeOut",
    });

    this.scene.tweens.add({
      targets: this.starText,
      angle: { from: -18, to: 18 },
      scale: 1.25,
      duration: 140,
      yoyo: true,
      ease: "Back.easeOut",
      onComplete: () => {
        if (this.starText.scene) this.starText.setAngle(0);
      },
    });
  }

  getValue(): number {
    return this.value;
  }

  getWidth(): number {
    return this.badgeWidth;
  }

  reposition(x: number, y: number): void {
    this.setPosition(x, y);
  }
}
