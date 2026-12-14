import Phaser from "phaser";
import { BaseScene } from "../BaseScene";
import { Button } from "../../ui/Button";
import { ScoreBadge } from "../../ui/ScoreBadge";
import { ModalDialog } from "../../ui/ModalDialog";
import { FONT_BODY, FONT_DISPLAY, PALETTE, PALETTE_CSS } from "../../config/theme";
import {
  drawCarnivalAwning,
  drawMidwaySky,
  spawnConfettiBurst,
  spawnScorePopup,
} from "../../ui/CarnivalVisuals";

const SYMBOLS = ["🍒", "🍋", "🍊", "🍉", "⭐", "🎈"];
const REEL_DURATIONS = [620, 920, 1220];

/**
 * Symbol-matching spinner styled like a carnival prize booth — explicitly
 * not a gambling mechanic: no currency, no bets, no "credits run out".
 * Every outcome is framed positively; matching 2 awards +1 ⭐ and 3 awards +3 ⭐.
 */
export class SlotsScene extends BaseScene {
  private scoreValue = 0;
  private lastSymbols: string[] = [SYMBOLS[0], SYMBOLS[4], SYMBOLS[5]];
  private layoutObjects: Phaser.GameObjects.GameObject[] = [];
  private timers: Phaser.Time.TimerEvent[] = [];
  private reelTexts: Phaser.GameObjects.Text[] = [];
  private reelBaseY = 0;
  private reelCenters: { x: number; y: number; size: number }[] = [];
  private leverArm?: Phaser.GameObjects.Container;
  private spinButton?: Button;
  private statusText?: Phaser.GameObjects.Text;
  private scoreBadge?: ScoreBadge;
  private spinning = false;

  constructor() {
    super("SlotsScene");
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
    this.reelTexts = [];
    this.reelCenters = [];
    this.leverArm = undefined;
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
        .text(width / 2, header.titleY, "🎰 Carnival Spin Reels 🎰", {
          fontFamily: FONT_DISPLAY,
          fontSize: `${Phaser.Math.Clamp(width * 0.036, 20, 34)}px`,
          color: "#ffffff",
          fontStyle: "700",
          stroke: "#1a0e2e",
          strokeThickness: 6,
          align: "center",
        })
        .setOrigin(0.5)
        .setPadding(10)
        .setDepth(50),
    );

    this.scoreBadge = this.track(new ScoreBadge(this, header.badgeX, header.badgeY, this.scoreValue));

    const bottomSpace = Math.max(150, height * 0.24);
    const reelAreaTop = header.topAreaHeight + 18;
    const availH = Math.max(160, height - reelAreaTop - bottomSpace);
    const hasLeverRoom = width >= 460;
    const maxCabinetW = hasLeverRoom ? width - 130 : width - 56;
    const reelSize = Math.min(availH * 0.72, maxCabinetW / 3.7, 168);
    const gap = reelSize * 0.2;
    const totalW = reelSize * 3 + gap * 2;
    const frameW = totalW + 52;
    const frameH = reelSize + 52;
    const frameX = (hasLeverRoom ? width / 2 - 14 : width / 2) - frameW / 2;
    const reelY = reelAreaTop + availH / 2;
    const frameY = reelY - frameH / 2;
    const startX = frameX + 26 + reelSize / 2;
    this.reelBaseY = reelY;

    // Machine cabinet with shadow & gold marquee border
    const frame = this.track(this.add.graphics().setDepth(5));
    frame.fillStyle(0x120822, 0.45);
    frame.fillRoundedRect(frameX, frameY + 10, frameW, frameH, 32);
    frame.fillStyle(PALETTE.orangeDark, 1);
    frame.fillRoundedRect(frameX, frameY + 5, frameW, frameH, 32);
    frame.fillStyle(PALETTE.orange, 1);
    frame.fillRoundedRect(frameX, frameY, frameW, frameH, 32);
    frame.lineStyle(5, PALETTE.yellow, 1);
    frame.strokeRoundedRect(frameX + 4, frameY + 4, frameW - 8, frameH - 8, 28);

    // Chasing marquee bulbs along top & bottom of machine frame
    const bulbs: Phaser.GameObjects.Arc[] = [];
    const bulbCount = Math.max(6, Math.round(frameW / 44));
    for (let i = 0; i < bulbCount; i++) {
      const bx = frameX + 24 + (i * (frameW - 48)) / Math.max(1, bulbCount - 1);
      const topBulb = this.track(this.add.circle(bx, frameY + 12, 4, PALETTE.cream, 0.95).setDepth(7));
      const botBulb = this.track(
        this.add.circle(bx, frameY + frameH - 12, 4, PALETTE.cream, 0.95).setDepth(7),
      );
      bulbs.push(topBulb, botBulb);
    }

    let bulbStep = 0;
    const bulbTimer = this.time.addEvent({
      delay: 280,
      loop: true,
      callback: () => {
        bulbStep = (bulbStep + 1) % 2;
        bulbs.forEach((b, idx) => {
          if (!b.scene) return;
          const lit = (Math.floor(idx / 2) % 2) === bulbStep;
          b.setFillStyle(lit ? PALETTE.yellow : PALETTE.white, lit ? 1 : 0.45);
        });
      },
    });
    this.timers.push(bulbTimer);

    // Gold win-line triangle pointers on left & right edges
    const leftMarker = this.track(
      this.add.triangle(frameX + 12, reelY, 0, -10, 14, 0, 0, 10, PALETTE.yellow).setDepth(9),
    );
    leftMarker.setStrokeStyle(2, PALETTE.woodDark);
    const rightMarker = this.track(
      this.add.triangle(frameX + frameW - 12, reelY, 14, -10, 0, 0, 14, 10, PALETTE.yellow).setDepth(9),
    );
    rightMarker.setStrokeStyle(2, PALETTE.woodDark);

    // Interactive pull lever on the side of the cabinet
    if (hasLeverRoom) {
      const leverX = frameX + frameW + 8;
      const pivotY = reelY + 14;
      const baseBox = this.track(this.add.graphics().setDepth(4));
      baseBox.fillStyle(PALETTE.redDark, 1);
      baseBox.fillRoundedRect(leverX - 6, pivotY - 22, 22, 44, 10);

      this.leverArm = this.track(this.add.container(leverX + 12, pivotY).setDepth(6));
      const rod = this.add.graphics();
      rod.fillStyle(PALETTE.cream, 1);
      rod.fillRoundedRect(-5, -reelSize * 0.62, 10, reelSize * 0.62, 5);
      const knob = this.add.circle(0, -reelSize * 0.65, 16, PALETTE.red, 1);
      knob.setStrokeStyle(3, PALETTE.redDark);
      this.leverArm.add([rod, knob]);
      this.leverArm.setSize(48, reelSize * 0.9);
      this.leverArm.setInteractive({ useHandCursor: true });
      this.leverArm.on("pointerdown", () => this.spin());
    }

    // Three recessed reel windows
    this.reelTexts = [];
    this.reelCenters = [];
    for (let i = 0; i < 3; i++) {
      const cx = startX + i * (reelSize + gap);
      const slot = this.track(this.add.graphics().setDepth(6));
      const r = Math.min(20, reelSize / 2);
      slot.fillStyle(PALETTE.woodDark, 0.35);
      slot.fillRoundedRect(cx - reelSize / 2 - 2, reelY - reelSize / 2 - 2, reelSize + 4, reelSize + 4, r);
      slot.fillStyle(PALETTE.cream, 1);
      slot.fillRoundedRect(cx - reelSize / 2, reelY - reelSize / 2, reelSize, reelSize, r);

      // Subtle cylindrical reel shading top & bottom
      const shadeH = reelSize * 0.16;
      slot.fillStyle(0xd8ccb0, 0.55);
      slot.fillRoundedRect(cx - reelSize / 2 + 2, reelY - reelSize / 2 + 2, reelSize - 4, shadeH, Math.min(16, shadeH / 2));
      slot.fillRoundedRect(cx - reelSize / 2 + 2, reelY + reelSize / 2 - shadeH - 2, reelSize - 4, shadeH, Math.min(16, shadeH / 2));

      const symbolText = this.track(
        this.add
          .text(cx, reelY, this.lastSymbols[i], { fontSize: `${reelSize * 0.56}px` })
          .setOrigin(0.5)
          .setPadding(12)
          .setDepth(8),
      );
      this.reelTexts.push(symbolText);
      this.reelCenters.push({ x: cx, y: reelY, size: reelSize });
    }

    this.statusText = this.track(
      this.add
        .text(width / 2, reelY + frameH / 2 + 30, "Tap Spin or pull the lever to play!", {
          fontFamily: FONT_BODY,
          fontSize: `${Phaser.Math.Clamp(width * 0.03, 17, 22)}px`,
          color: "#ffffff",
          stroke: "#1a0e2e",
          strokeThickness: 4,
          align: "center",
          wordWrap: { width: width * 0.88 },
        })
        .setOrigin(0.5)
        .setDepth(10),
    );

    this.spinButton = this.track(
      new Button(this, width / 2, height - Math.max(66, height * 0.11), {
        label: "🎰 Spin!",
        width: Math.min(260, width * 0.66),
        height: 84,
        fontSize: 30,
        color: PALETTE.orange,
        shadowColor: PALETTE.orangeDark,
        onClick: () => this.spin(),
      }),
    );
    this.spinButton.setDepth(20);
  }

  private spinReel(
    text: Phaser.GameObjects.Text,
    totalDuration: number,
    onDone: (symbol: string) => void,
  ): void {
    const interval = 65;
    let elapsed = 0;
    const ev = this.time.addEvent({
      delay: interval,
      loop: true,
      callback: () => {
        if (!text.scene) {
          ev.remove(false);
          return;
        }
        elapsed += interval;
        text.setText(Phaser.Utils.Array.GetRandom(SYMBOLS));
        text.setY(this.reelBaseY + Phaser.Math.Between(-5, 5));
        if (elapsed % 130 === 0) {
          this.audio.playSfx("reel-tick", 0.35);
        }
        if (elapsed >= totalDuration) {
          ev.remove(false);
          const finalSymbol = Phaser.Utils.Array.GetRandom(SYMBOLS);
          text.setText(finalSymbol);
          text.setY(this.reelBaseY);
          this.audio.playSfx("tap-soft");
          this.tweens.add({
            targets: text,
            scale: 1.24,
            duration: 140,
            yoyo: true,
            ease: "Back.easeOut",
          });
          onDone(finalSymbol);
        }
      },
    });
    this.timers.push(ev);
  }

  private spin(): void {
    if (this.spinning || !this.statusText || this.reelTexts.length === 0) return;
    this.spinning = true;
    this.spinButton?.setEnabled(false);
    this.statusText.setText("Spinning...");

    if (this.leverArm?.scene) {
      this.tweens.add({
        targets: this.leverArm,
        scaleY: -0.65,
        duration: 190,
        yoyo: true,
        ease: "Cubic.easeOut",
      });
    }

    const results: string[] = [];
    let doneCount = 0;
    this.reelTexts.forEach((text, i) => {
      this.spinReel(text, REEL_DURATIONS[i], (sym) => {
        results[i] = sym;
        doneCount++;
        if (doneCount === this.reelTexts.length) this.evaluateSpin(results);
      });
    });
  }

  private highlightMatchingReels(results: string[]): void {
    const counts = new Map<string, number>();
    results.forEach((s) => counts.set(s, (counts.get(s) ?? 0) + 1));

    this.reelCenters.forEach((c, idx) => {
      if ((counts.get(results[idx]) ?? 0) < 2) return;
      const glow = this.add
        .rectangle(c.x, c.y, c.size, c.size)
        .setStrokeStyle(6, PALETTE.yellow, 1)
        .setFillStyle(PALETTE.yellow, 0.14)
        .setDepth(9);
      this.tweens.add({
        targets: glow,
        alpha: 0,
        scale: 1.08,
        duration: 900,
        ease: "Sine.easeOut",
        onComplete: () => glow.destroy(),
      });
    });
  }

  private evaluateSpin(results: string[]): void {
    this.lastSymbols = results;
    this.spinning = false;
    this.spinButton?.setEnabled(true);

    const uniqueCount = new Set(results).size;

    if (uniqueCount === 1) {
      this.audio.playSfx("jackpot-jingle");
      this.scoreValue += 3;
      this.scoreBadge?.addScore(3);
      this.statusText?.setText("🎉 JACKPOT! +3 Stars!");
      this.highlightMatchingReels(results);

      if (this.reelCenters[1]) {
        spawnConfettiBurst(this, this.reelCenters[1].x, this.reelCenters[1].y, 22, 130, 60);
        spawnScorePopup(this, this.reelCenters[1].x, this.reelCenters[1].y - 36, "JACKPOT! +3 ⭐", PALETTE_CSS.yellow, 32, 65);
      }

      this.reelTexts.forEach((t) =>
        this.tweens.add({ targets: t, angle: { from: -10, to: 10 }, duration: 90, yoyo: true, repeat: 3 }),
      );

      new ModalDialog(this, {
        emoji: "🎉",
        title: "JACKPOT!",
        message: "All three matched — +3 stars for an amazing spin!",
        buttons: [
          { label: "Spin Again", color: PALETTE.green, shadowColor: PALETTE.greenDark, onClick: () => this.spin() },
          { label: "Home", color: PALETTE.blue, shadowColor: PALETTE.blueDark, onClick: () => this.goHome() },
        ],
      });
    } else if (uniqueCount === 2) {
      this.audio.playSfx("almost-chime");
      this.scoreValue += 1;
      this.scoreBadge?.addScore(1);
      this.statusText?.setText("Two matched! +1 ⭐ — spin again!");
      this.highlightMatchingReels(results);
      if (this.reelCenters[1]) {
        spawnConfettiBurst(this, this.reelCenters[1].x, this.reelCenters[1].y, 10, 80, 60);
        spawnScorePopup(this, this.reelCenters[1].x, this.reelCenters[1].y - 26, "Match! +1 ⭐", "#ffffff", 26, 65);
      }
    } else {
      this.audio.playSfx("tap-soft");
      this.statusText?.setText("Spin again for a match!");
    }
  }
}
