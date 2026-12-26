import Phaser from "phaser";
import { AudioManager } from "../audio/AudioManager";
import { FONT_BODY, FONT_DISPLAY, PALETTE, PALETTE_CSS } from "../config/theme";
import { Button } from "./Button";

export interface SettingsOption<T> {
  label: string;
  value: T;
}

export interface SettingsRow<T> {
  label: string;
  options: SettingsOption<T>[];
  value: T;
  onChange: (value: T) => void;
}

export interface SettingsPanelOptions {
  title: string;
  audio: AudioManager;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rows: SettingsRow<any>[];
  saveLabel?: string;
  onSave: () => void;
  onClose?: () => void;
}

/**
 * Shared responsive settings modal used across mini-games. Dynamically sizes
 * option buttons inside the panel width so narrow mobile screens never clip
 * or overflow.
 */
export class SettingsPanel extends Phaser.GameObjects.Container {
  private opts: SettingsPanelOptions;
  private contentLayer: Phaser.GameObjects.Container;
  private closed = false;

  constructor(scene: Phaser.Scene, opts: SettingsPanelOptions) {
    super(scene, 0, 0);
    this.opts = opts;
    this.setDepth(2500);

    this.contentLayer = scene.add.container(0, 0);
    this.add(this.contentLayer);

    this.render();
    scene.add.existing(this);

    this.setScale(0.86);
    this.setAlpha(0);
    scene.tweens.add({
      targets: this,
      scale: 1,
      alpha: 1,
      duration: 240,
      ease: "Back.easeOut",
    });
  }

  private render(): void {
    this.contentLayer.removeAll(true);

    const { width, height } = this.scene.scale;
    const cx = width / 2;
    const cy = height / 2;

    const overlay = this.scene.add
      .rectangle(0, 0, width, height, 0x000000, 0.65)
      .setOrigin(0, 0)
      .setInteractive();
    this.contentLayer.add(overlay);

    const rowCount = this.opts.rows.length;
    const panelW = Math.min(560, width * 0.92);
    const idealH = 175 + rowCount * 98;
    const panelH = Math.min(idealH, height * 0.88);
    const left = cx - panelW / 2;
    const top = cy - panelH / 2;

    const panel = this.scene.add.graphics();
    panel.fillStyle(0x120822, 0.45);
    panel.fillRoundedRect(left, top + 8, panelW, panelH, 28);
    panel.fillStyle(PALETTE.cream, 1);
    panel.fillRoundedRect(left, top, panelW, panelH, 28);
    panel.lineStyle(6, PALETTE.yellow, 1);
    panel.strokeRoundedRect(left, top, panelW, panelH, 28);
    this.contentLayer.add(panel);

    const titleFont = Phaser.Math.Clamp(panelW * 0.056, 22, 30);
    const title = this.scene.add
      .text(cx, top + 38, this.opts.title, {
        fontFamily: FONT_DISPLAY,
        fontSize: `${titleFont}px`,
        color: PALETTE_CSS.textDark,
        fontStyle: "700",
        align: "center",
      })
      .setPadding(8)
      .setOrigin(0.5);
    this.contentLayer.add(title);

    const closeBtn = new Button(this.scene, left + panelW - 34, top + 34, {
      label: "✕",
      width: 50,
      height: 50,
      minSize: 48,
      fontSize: 22,
      color: PALETTE.red,
      shadowColor: PALETTE.redDark,
      onClick: () => {
        if (this.closed) return;
        this.opts.audio.playSfx("button-click");
        this.close(false);
      },
    });
    this.contentLayer.add(closeBtn);

    // Rows distributed cleanly between header and save button
    const rowsTop = top + 84;
    const rowsBottom = top + panelH - 96;
    const rowSpan = Math.max(76, (rowsBottom - rowsTop) / Math.max(1, rowCount));
    const innerW = panelW - 36;

    this.opts.rows.forEach((row, rIdx) => {
      const rowCenterY = rowsTop + rowSpan * (rIdx + 0.52);
      const labelY = rowCenterY - 26;
      const btnY = rowCenterY + 12;

      const rowLabel = this.scene.add
        .text(cx, labelY, row.label, {
          fontFamily: FONT_BODY,
          fontSize: `${Phaser.Math.Clamp(panelW * 0.036, 15, 19)}px`,
          color: PALETTE_CSS.textDark,
          fontStyle: "700",
        })
        .setOrigin(0.5);
      this.contentLayer.add(rowLabel);

      const n = row.options.length;
      const gap = Math.min(12, innerW * 0.025);
      const btnW = Math.min(160, (innerW - gap * (n - 1)) / n);
      const totalW = btnW * n + gap * (n - 1);
      const startX = cx - totalW / 2 + btnW / 2;
      const fontSize = Phaser.Math.Clamp(btnW * 0.16, 13, 18);

      row.options.forEach((opt, oIdx) => {
        const bx = startX + oIdx * (btnW + gap);
        const active = row.value === opt.value;
        const optBtn = new Button(this.scene, bx, btnY, {
          label: opt.label,
          width: btnW,
          height: 46,
          minSize: 44,
          fontSize,
          color: active ? PALETTE.green : PALETTE.blue,
          shadowColor: active ? PALETTE.greenDark : PALETTE.blueDark,
          onClick: () => {
            this.opts.audio.playSfx("button-click");
            row.value = opt.value;
            row.onChange(opt.value);
            this.render();
          },
        });
        this.contentLayer.add(optBtn);
      });
    });

    const saveBtn = new Button(this.scene, cx, top + panelH - 46, {
      label: this.opts.saveLabel ?? "Save & Play",
      width: Math.min(250, panelW - 48),
      height: 62,
      minSize: 56,
      fontSize: 22,
      color: PALETTE.green,
      shadowColor: PALETTE.greenDark,
      onClick: () => {
        if (this.closed) return;
        this.opts.audio.playSfx("win-chime");
        this.close(true);
      },
    });
    this.contentLayer.add(saveBtn);
  }

  private close(saved: boolean): void {
    if (this.closed) return;
    this.closed = true;
    // 25 Dec 2026: a double-tap on Save or X must not play a move in the game behind the panel
    const scene = this.scene;
    scene.input.enabled = false;
    scene.time.delayedCall(450, () => {
      scene.input.enabled = true;
    });
    this.scene.tweens.add({
      targets: this,
      scale: 0.85,
      alpha: 0,
      duration: 160,
      ease: "Sine.easeIn",
      onComplete: () => {
        this.destroy();
        if (saved) this.opts.onSave();
        else this.opts.onClose?.();
      },
    });
  }
}
