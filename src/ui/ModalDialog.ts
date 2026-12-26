import Phaser from "phaser";
import { FONT_BODY, FONT_DISPLAY, PALETTE, PALETTE_CSS } from "../config/theme";
import { Button } from "./Button";
import { spawnConfettiBurst } from "./CarnivalVisuals";

export interface ModalButtonConfig {
  label: string;
  color?: number;
  shadowColor?: number;
  onClick: () => void;
}

export interface ModalDialogOptions {
  title: string;
  message?: string;
  emoji?: string;
  buttons: ModalButtonConfig[];
}

/**
 * The ONE place every game reports an outcome through. Always framed
 * positively — there is no "fail" variant of this dialog, only different
 * titles/emoji/messages — so "never punishing" is enforced by having a
 * single shared component rather than relying on each game to remember.
 */
export class ModalDialog extends Phaser.GameObjects.Container {
  private closed = false;
  private openedAt = performance.now();
  private actionButtons: Button[] = [];

  constructor(scene: Phaser.Scene, opts: ModalDialogOptions) {
    super(scene, 0, 0);
    this.setDepth(3000);

    const { width, height } = scene.scale;
    const cx = width / 2;
    const cy = height / 2;

    const overlay = scene.add
      .rectangle(0, 0, width, height, 0x000000, 0.6)
      .setOrigin(0, 0)
      .setInteractive();
    this.add(overlay);

    const panelW = Math.min(540, width * 0.88);
    const panelH = Math.min(440, height * 0.78);
    const left = cx - panelW / 2;
    const top = cy - panelH / 2;

    const panel = scene.add.graphics();
    // Soft outer drop shadow
    panel.fillStyle(0x120822, 0.45);
    panel.fillRoundedRect(left, top + 10, panelW, panelH, 32);
    // Main cream card
    panel.fillStyle(PALETTE.cream, 1);
    panel.fillRoundedRect(left, top, panelW, panelH, 32);
    // Top decorative gold ribbon band
    const bandH = 26;
    panel.fillStyle(PALETTE.gold, 0.28);
    panel.fillRoundedRect(left + 12, top + 10, panelW - 24, bandH, Math.min(18, bandH / 2));
    // Golden border
    panel.lineStyle(8, PALETTE.yellow, 1);
    panel.strokeRoundedRect(left, top, panelW, panelH, 32);
    this.add(panel);

    let cursorY = top + 58;

    if (opts.emoji) {
      const emojiText = scene.add
        .text(cx, cursorY, opts.emoji, { fontSize: "64px" })
        .setOrigin(0.5)
        .setPadding(16);
      this.add(emojiText);
      scene.tweens.add({
        targets: emojiText,
        scale: { from: 0.7, to: 1.08 },
        duration: 420,
        yoyo: true,
        ease: "Back.easeOut",
      });
      cursorY += 82;
    } else {
      cursorY += 20;
    }

    const titleText = scene.add
      .text(cx, cursorY, opts.title, {
        fontFamily: FONT_DISPLAY,
        fontSize: `${Phaser.Math.Clamp(width * 0.055, 26, 36)}px`,
        color: PALETTE_CSS.textDark,
        fontStyle: "700",
        align: "center",
        wordWrap: { width: panelW - 60 },
      })
      .setOrigin(0.5);
    this.add(titleText);
    cursorY += titleText.height + 20;

    if (opts.message) {
      const msgText = scene.add
        .text(cx, cursorY, opts.message, {
          fontFamily: FONT_BODY,
          fontSize: `${Phaser.Math.Clamp(width * 0.036, 18, 23)}px`,
          color: PALETTE_CSS.textDark,
          align: "center",
          wordWrap: { width: panelW - 56 },
        })
        .setOrigin(0.5);
      this.add(msgText);
    }

    const btnY = top + panelH - 68;
    const n = opts.buttons.length;
    const spacing = Math.min(230, (panelW - 36) / n);
    opts.buttons.forEach((b, i) => {
      const bx = cx + (i - (n - 1) / 2) * spacing;
      const btnW = Math.min(200, spacing - 14);
      const btn = new Button(scene, bx, btnY, {
        label: b.label,
        color: b.color ?? PALETTE.green,
        shadowColor: b.shadowColor ?? PALETTE.greenDark,
        width: btnW,
        height: 72,
        minSize: 64,
        fontSize: Math.min(24, Math.max(18, btnW * 0.14)),
        onClick: () => {
          // 25 Dec 2026: the last tap of the round must not press a button on the box that just opened
          if (this.closed || performance.now() - this.openedAt < 500) return;
          this.close();
          b.onClick();
        },
      });
      this.actionButtons.push(btn);
      this.add(btn);
    });

    scene.add.existing(this);
    spawnConfettiBurst(scene, cx, top + 64, 16, Math.min(180, panelW * 0.42), 3001);

    this.setScale(0.65);
    this.setAlpha(0);
    scene.tweens.add({
      targets: this,
      scale: 1,
      alpha: 1,
      duration: 320,
      ease: "Back.easeOut",
    });
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    // ...and a double-tap on Play Again must not count as a move in the new round
    const scene = this.scene;
    scene.input.enabled = false;
    scene.time.delayedCall(400, () => {
      scene.input.enabled = true;
    });
    this.actionButtons.forEach((b) => b.setEnabled(false));
    this.scene.tweens.add({
      targets: this,
      scale: 0.72,
      alpha: 0,
      duration: 180,
      ease: "Sine.easeIn",
      onComplete: () => this.destroy(),
    });
  }
}
