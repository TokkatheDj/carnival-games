import Phaser from "phaser";
import { FONT_DISPLAY, PALETTE, TOUCH_TARGET_MIN } from "../config/theme";

export interface ButtonOptions {
  width?: number;
  height?: number;
  minSize?: number;
  label: string;
  color?: number;
  shadowColor?: number;
  textColor?: string;
  fontSize?: number;
  onClick: () => void;
}

/**
 * Shared tappable button: rounded shape, drop-shadow "pop" look, bouncy
 * press animation, and safe pointer state tracking. Every game routes
 * its taps through this so touch targets and feedback feel consistent.
 */
export class Button extends Phaser.GameObjects.Container {
  private bg: Phaser.GameObjects.Graphics;
  private labelText: Phaser.GameObjects.Text;
  private btnWidth: number;
  private btnHeight: number;
  private color: number;
  private shadowColor: number;
  private isDown = false;
  private isEnabled = true;

  constructor(scene: Phaser.Scene, x: number, y: number, opts: ButtonOptions) {
    super(scene, x, y);

    const minSize = opts.minSize ?? TOUCH_TARGET_MIN;
    this.btnWidth = Math.max(opts.width ?? 200, minSize);
    this.btnHeight = Math.max(opts.height ?? 80, minSize);
    this.color = opts.color ?? PALETTE.red;
    this.shadowColor = opts.shadowColor ?? PALETTE.redDark;

    this.bg = scene.add.graphics();
    this.drawBackground(1);
    this.add(this.bg);

    this.labelText = scene.add.text(0, -2, opts.label, {
      fontFamily: FONT_DISPLAY,
      fontSize: `${opts.fontSize ?? 30}px`,
      color: opts.textColor ?? "#ffffff",
      fontStyle: "600",
    });
    this.labelText.setPadding({ top: 8, bottom: 8, left: 10, right: 10 });
    this.labelText.setOrigin(0.5);
    this.add(this.labelText);

    this.setSize(this.btnWidth, this.btnHeight + 8);
    this.setInteractive({ useHandCursor: true });

    this.on("pointerover", () => {
      if (!this.isEnabled || this.isDown) return;
      scene.tweens.add({
        targets: this,
        scale: 1.04,
        duration: 120,
        ease: "Sine.easeOut",
      });
    });

    this.on("pointerdown", () => {
      if (!this.isEnabled) return;
      this.isDown = true;
      this.drawBackground(0.35);
      this.labelText.setY(2);
      scene.tweens.add({
        targets: this,
        scale: 0.94,
        duration: 75,
        ease: "Sine.easeOut",
      });
    });

    const resetVisual = (targetScale: number = 1) => {
      this.drawBackground(1);
      this.labelText.setY(-2);
      scene.tweens.add({
        targets: this,
        scale: targetScale,
        duration: 180,
        ease: "Back.easeOut",
      });
    };

    this.on("pointerup", () => {
      if (!this.isEnabled) return;
      const wasDown = this.isDown;
      this.isDown = false;
      resetVisual(1);
      if (wasDown) {
        opts.onClick();
      }
    });

    this.on("pointerout", () => {
      this.isDown = false;
      resetVisual(1);
    });

    scene.add.existing(this);
  }

  private drawBackground(depth: number): void {
    const w = this.btnWidth;
    const h = this.btnHeight;
    const r = Math.min(h / 2, w / 2);
    this.bg.clear();

    // shadow / depth layer
    this.bg.fillStyle(this.shadowColor, 1);
    this.bg.fillRoundedRect(-w / 2, -h / 2 + 6 * depth, w, h, r);

    // top face
    const faceOffset = 6 * (1 - depth) * 0.5;
    this.bg.fillStyle(this.color, 1);
    this.bg.fillRoundedRect(-w / 2, -h / 2 + faceOffset, w, h, r);

    // subtle white rim
    this.bg.lineStyle(2, 0xffffff, 0.25);
    this.bg.strokeRoundedRect(-w / 2 + 1, -h / 2 + faceOffset + 1, w - 2, h - 2, Math.max(1, r - 1));

    // soft highlight near top (radius clamped so Phaser never draws stray boxes)
    const hw = w * 0.82;
    const hh = h * 0.3;
    this.bg.fillStyle(0xffffff, 0.2);
    this.bg.fillRoundedRect(
      -hw / 2,
      -h / 2 + faceOffset + h * 0.12,
      hw,
      hh,
      Math.min(r * 0.6, hh / 2, hw / 2),
    );
  }

  setLabel(text: string): void {
    this.labelText.setText(text);
  }

  setEnabled(enabled: boolean): void {
    this.isEnabled = enabled;
    this.isDown = false;
    if (this.input) {
      this.input.enabled = enabled;
    }
    this.setAlpha(enabled ? 1 : 0.6);
    if (!enabled) {
      this.drawBackground(1);
      this.labelText.setY(-2);
      this.setScale(1);
    }
  }
}
