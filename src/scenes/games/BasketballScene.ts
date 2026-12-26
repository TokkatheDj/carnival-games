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
  spawnTapRipple,
} from "../../ui/CarnivalVisuals";

type Difficulty = "easy" | "medium" | "hard";

/**
 * Reimagined Carnival Hoops.
 * Timing-based tap-to-shoot game with parabolic arc physics:
 * - Tap anywhere to shoot toward that X coordinate.
 * - Ball must be falling (past peakY) to score cleanly through the moving hoop!
 * - Dynamic court shadow, animated net & backboard bounce, streak bonus, and
 *   optional moving defenders on Medium / Hard.
 */
export class BasketballScene extends BaseScene {
  private layoutObjects: Phaser.GameObjects.GameObject[] = [];
  private timers: Phaser.Time.TimerEvent[] = [];
  private scoreBadge?: ScoreBadge;
  private statusText?: Phaser.GameObjects.Text;
  private ball?: Phaser.GameObjects.Text;
  private ballShadow?: Phaser.GameObjects.Ellipse;

  private hoopContainer?: Phaser.GameObjects.Container;
  private netGraphics?: Phaser.GameObjects.Graphics;
  private hoopTween?: Phaser.Tweens.Tween;
  private aimTween?: Phaser.Tweens.Tween;
  private lastFallY?: number;

  private obstacles: Phaser.GameObjects.Container[] = [];
  private obstacleTweens: Phaser.Tweens.Tween[] = [];

  private ballStart = { x: 0, y: 0 };
  private hoopPos = { x: 0, y: 0 };
  private rimRadius = 48;

  private difficulty: Difficulty = "medium";
  private settingsOpen = false;
  private inFlight = false;
  private bouncing = false;
  private isFalling = false;
  private scored = false;
  private streak = 0;
  private scoreValue = 0;

  constructor() {
    super("BasketballScene");
  }

  protected onCreate(): void {
    this.settingsOpen = false;
    this.inFlight = false;
    this.isFalling = false;
    this.scored = false;
    this.streak = 0;

    this.createSettingsChrome(() => this.openSettings());

    this.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => this.shootBall(pointer));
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
    this.hoopTween?.stop();
    this.hoopTween = undefined;
    this.aimTween?.stop();
    this.aimTween = undefined;
    this.obstacleTweens.forEach((t) => t.stop());
    this.obstacleTweens = [];
    this.obstacles.forEach((o) => o.destroy());
    this.obstacles = [];

    this.hoopContainer?.destroy();
    this.hoopContainer = undefined;
    this.netGraphics = undefined;

    if (this.ball) this.tweens.killTweensOf(this.ball); // a shot cut off by turning the screen must not end the next one
    this.layoutObjects.forEach((o) => o.destroy());
    this.layoutObjects = [];
    this.ball = undefined;
    this.ballShadow = undefined;
  }

  private layoutAll(width: number, height: number): void {
    const previousScore = this.scoreBadge?.getValue() ?? this.scoreValue;
    this.scoreValue = previousScore;

    this.clearLayout();
    this.inFlight = false;
    this.bouncing = false;
    this.isFalling = false;
    this.scored = false;
    this.cameras.main.setBackgroundColor(PALETTE_CSS.skyDeep);

    const header = this.getHeaderMetrics(width, height);
    const floorY = height * 0.75;

    drawMidwaySky(this, width, height, floorY, (o) => this.track(o), this.timers);
    this.drawCourtFloor(width, height, floorY);
    drawCarnivalAwning(this, width, header.isNarrow ? 48 : 56, (o) => this.track(o), this.timers, 35);

    this.track(
      this.add
        .text(width / 2, header.titleY, "🏀 Basketball Hoops 🏀", {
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

    this.hoopPos = { x: width / 2, y: Math.max(header.topAreaHeight + 65, height * 0.29) };
    this.rimRadius = Phaser.Math.Clamp(width * 0.052, 36, 54);
    this.createMovingHoop(width);

    this.ballStart = { x: width / 2, y: height - Math.max(122, height * 0.17) };
    this.createObstacles(width);

    this.statusText = this.track(
      this.add
        .text(width / 2, Math.min(height - 26, this.ballStart.y + 68), "Tap anywhere to shoot toward that spot!", {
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

    this.spawnBall();
  }

  private drawCourtFloor(width: number, height: number, floorY: number): void {
    const g = this.track(this.add.graphics().setDepth(2));
    const floorH = height - floorY;

    // Warm arcade wood court
    g.fillGradientStyle(0xc87d41, 0xc87d41, 0x8b4f24, 0x8b4f24, 1);
    g.fillRect(0, floorY, width, floorH);

    // Horizon trim rail
    g.fillStyle(PALETTE.woodDark, 1);
    g.fillRect(0, floorY, width, 8);

    // Perspective lane lines
    g.lineStyle(3, 0xfff8e7, 0.25);
    const laneTopHalf = Math.min(110, width * 0.18);
    const laneBotHalf = Math.min(220, width * 0.36);
    g.lineBetween(width / 2 - laneTopHalf, floorY, width / 2 - laneBotHalf, height);
    g.lineBetween(width / 2 + laneTopHalf, floorY, width / 2 + laneBotHalf, height);

    // Free-throw arc on floor
    g.strokeEllipse(width / 2, floorY + floorH * 0.52, laneBotHalf * 1.15, floorH * 0.34);
  }

  private createMovingHoop(width: number): void {
    const { y } = this.hoopPos;
    const r = this.rimRadius;

    this.hoopContainer = this.add.container(width / 2, y);
    this.hoopContainer.setDepth(10);

    // Striped carnival backboard
    const backboard = this.add.graphics();
    backboard.fillStyle(0x160b29, 0.28);
    backboard.fillRoundedRect(-r * 1.65, -r * 1.9 + 6, r * 3.3, r * 1.2, 12);
    backboard.fillStyle(PALETTE.white, 0.98);
    backboard.fillRoundedRect(-r * 1.65, -r * 1.9, r * 3.3, r * 1.2, 12);
    backboard.lineStyle(5, PALETTE.red, 1);
    backboard.strokeRoundedRect(-r * 1.65, -r * 1.9, r * 3.3, r * 1.2, 12);
    backboard.lineStyle(4, PALETTE.blueDark, 1);
    backboard.strokeRoundedRect(-r * 0.9, -r * 1.6, r * 1.8, r * 0.68, 6);
    this.hoopContainer.add(backboard);

    // Net
    this.netGraphics = this.add.graphics();
    this.drawNet(this.netGraphics, r, 1);
    this.hoopContainer.add(this.netGraphics);

    // Rim
    const rim = this.add.graphics();
    rim.lineStyle(8, PALETTE.orange, 1);
    rim.strokeEllipse(0, -r * 0.1, r * 2, r * 0.56);
    rim.lineStyle(3, PALETTE.yellow, 0.75);
    rim.strokeEllipse(0, -r * 0.13, r * 1.96, r * 0.46);
    this.hoopContainer.add(rim);

    let duration = 2500;
    if (this.difficulty === "easy") duration = 3400;
    else if (this.difficulty === "hard") duration = 1750;

    const padding = r * 1.85;
    const minX = padding;
    const maxX = Math.max(minX + 10, width - padding);

    this.hoopContainer.x = Phaser.Math.Between(0, 1) === 0 ? minX : maxX;
    this.hoopTween = this.tweens.add({
      targets: this.hoopContainer,
      x: this.hoopContainer.x === minX ? maxX : minX,
      duration,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
  }

  private drawNet(g: Phaser.GameObjects.Graphics, r: number, sway: number): void {
    g.clear();
    g.lineStyle(3, PALETTE.cream, 0.9);
    const netTop = -r * 0.08;
    const netBottom = r * 0.88;
    for (let i = -3; i <= 3; i++) {
      g.lineBetween(i * (r / 3.8), netTop, i * (r / 5.2) * sway, netBottom);
    }
    g.lineStyle(2, PALETTE.cream, 0.7);
    g.lineBetween(-r * 0.72, netTop + r * 0.35, r * 0.72, netTop + r * 0.35);
    g.lineBetween(-r * 0.52, netTop + r * 0.65, r * 0.52, netTop + r * 0.65);
  }

  private createObstacles(width: number): void {
    if (this.difficulty === "easy") return;

    const obstacleY = (this.hoopPos.y + this.ballStart.y) / 2;
    const r = this.rimRadius;
    const minX = r * 1.5;
    const maxX = Math.max(minX + 10, width - r * 1.5);

    if (this.difficulty === "medium") {
      this.spawnBlocker(obstacleY, 2100, minX, maxX, "🛡️");
    } else {
      this.spawnBlocker(obstacleY + 42, 2200, minX, maxX, "✋");
      this.spawnBlocker(obstacleY - 42, 1600, maxX, minX, "🛡️");
    }
  }

  private spawnBlocker(
    y: number,
    speed: number,
    startX: number,
    targetX: number,
    emoji: string,
  ): void {
    const container = this.add.container(startX, y).setDepth(12);

    const stick = this.add.graphics();
    stick.fillStyle(PALETTE.woodDark, 1);
    stick.fillRect(-4, 0, 8, 56);
    container.add(stick);

    const plate = this.add.graphics();
    plate.fillStyle(PALETTE.pinkDark, 1);
    plate.fillCircle(0, 4, 25);
    plate.fillStyle(PALETTE.pink, 1);
    plate.fillCircle(0, 0, 25);
    plate.lineStyle(3, 0xffffff, 0.6);
    plate.strokeCircle(0, 0, 25);
    container.add(plate);

    const label = this.add.text(0, 0, emoji, { fontSize: "26px" }).setOrigin(0.5).setPadding(10);
    container.add(label);

    this.obstacles.push(container);
    this.obstacleTweens.push(
      this.tweens.add({
        targets: container,
        x: targetX,
        duration: speed,
        yoyo: true,
        repeat: -1,
        ease: "Sine.easeInOut",
      }),
    );
  }

  private spawnBall(): void {
    const fontSize = Phaser.Math.Clamp(this.scale.width * 0.072, 48, 68);
    this.ballShadow = this.track(
      this.add.ellipse(this.ballStart.x, this.ballStart.y + fontSize * 0.45, fontSize * 0.85, 16, 0x000000, 0.3).setDepth(18),
    );
    this.ball = this.track(
      this.add
        .text(this.ballStart.x, this.ballStart.y, "🏀", { fontSize: `${fontSize}px` })
        .setPadding(16)
        .setOrigin(0.5)
        .setDepth(20),
    );
  }

  private shootBall(pointer: Phaser.Input.Pointer): void {
    if (this.settingsOpen || this.isChromeTap(pointer)) return;
    if (this.inFlight || this.bouncing || !this.ball || !this.hoopContainer) return;

    this.inFlight = true;
    this.isFalling = false;
    this.scored = false;
    this.statusText?.setText("");

    spawnTapRipple(this, pointer.x, pointer.y, PALETTE.orange, 44, 15);
    this.audio.playSfx("whoosh");

    const duration = 800;
    const peakY = Math.max(70, this.hoopPos.y - 78);

    // Spin and shrink over the whole flight
    this.tweens.add({
      targets: this.ball,
      angle: pointer.x >= this.ballStart.x ? 300 : -300,
      scale: 0.76,
      duration,
      ease: "Linear",
    });

    // Sideways: the ball reaches the tapped spot by the time it drops to the rim
    // (about 530 ms in). A tap on or near the hoop counts as aiming at it, so the
    // ball follows the moving hoop; how near depends on the difficulty.
    const startX = this.ball.x;
    const assist = this.difficulty === "easy" ? 2.4 : this.difficulty === "hard" ? 1.1 : 1.8;
    const homing = Math.abs(pointer.x - this.hoopContainer.x) <= this.rimRadius * assist;
    this.aimTween?.stop();
    this.aimTween = this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 560,
      ease: "Cubic.easeOut",
      onUpdate: (tween) => {
        if (!this.inFlight || this.scored || !this.ball) return;
        const targetX = homing && this.hoopContainer ? this.hoopContainer.x : pointer.x;
        this.ball.x = startX + (targetX - startX) * tween.getValue()!;
      },
    });

    // Vertical parabolic arc: rise then fall
    this.tweens.add({
      targets: this.ball,
      y: peakY,
      duration: duration / 2,
      ease: "Quad.easeOut",
      onComplete: () => {
        if (!this.inFlight || !this.ball) return;
        this.isFalling = true;
        this.tweens.add({
          targets: this.ball,
          y: this.scale.height + 80,
          duration: duration / 2,
          ease: "Quad.easeIn",
          onComplete: () => {
            if (this.inFlight && !this.scored) {
              this.handleMiss();
            }
          },
        });
      },
    });
  }

  private handleBlock(blocker: Phaser.GameObjects.Container): void {
    if (!this.ball) return;
    this.inFlight = false;
    this.bouncing = true; // no new shot until the blocked ball is back
    this.isFalling = false;
    this.streak = 0;
    this.aimTween?.stop();
    this.tweens.killTweensOf(this.ball);
    this.audio.playSfx("soft-bounce");

    spawnScorePopup(this, this.ball.x, this.ball.y - 20, "Blocked! ✋", PALETTE_CSS.red, 24, 30);
    this.statusText?.setText("Defense blocked the shot!");

    const bounceLeft = this.ball.x < blocker.x;
    this.tweens.add({
      targets: this.ball,
      x: this.ball.x + (bounceLeft ? -68 : 68),
      y: this.ball.y + 80,
      angle: bounceLeft ? -260 : 260,
      duration: 330,
      ease: "Quad.easeOut",
      onComplete: () => {
        if (!this.ball?.scene) return;
        this.tweens.add({
          targets: this.ball,
          y: this.scale.height + 80,
          alpha: 0,
          duration: 330,
          ease: "Quad.easeIn",
          onComplete: () => this.resetBall(),
        });
      },
    });
  }

  private handleScore(): void {
    this.streak += 1;
    const isStreak = this.streak >= 3;
    const points = isStreak ? 2 : 1;

    this.audio.playSfx("swish", undefined, 1 + Math.min(0.25, (this.streak - 1) * 0.05));
    if (isStreak) this.audio.playSfx("streak-chime");

    this.scoreValue += points;
    this.scoreBadge?.addScore(points);

    if (this.hoopContainer) {
      spawnConfettiBurst(this, this.hoopContainer.x, this.hoopPos.y, isStreak ? 18 : 12, 85, 30);
      spawnScorePopup(
        this,
        this.hoopContainer.x,
        this.hoopPos.y - 36,
        isStreak ? `🔥 ON FIRE! +${points}` : "SWISH! +1",
        PALETTE_CSS.yellow,
        isStreak ? 30 : 26,
        35,
      );

      // Animate hoop wobble & net swish
      this.tweens.add({
        targets: this.hoopContainer,
        scaleY: 0.93,
        duration: 120,
        yoyo: true,
        ease: "Sine.easeOut",
      });
      if (this.netGraphics) {
        this.drawNet(this.netGraphics, this.rimRadius, 1.32);
        const netTimer = this.time.delayedCall(260, () => {
          if (this.netGraphics?.scene) this.drawNet(this.netGraphics, this.rimRadius, 1);
        });
        this.timers.push(netTimer);
      }
    }

    this.statusText?.setText(isStreak ? `🔥 ${this.streak} Swishes in a row!` : "Swish! Perfect shot!");

    if (this.ball) {
      this.tweens.add({
        targets: this.ball,
        y: this.hoopPos.y + 96,
        scale: 0.65,
        alpha: 0.35,
        duration: 320,
        ease: "Sine.easeIn",
        onComplete: () => {
          if (!this.ball?.scene) return;
          this.tweens.add({
            targets: this.ball,
            alpha: 0,
            y: this.hoopPos.y + 155,
            duration: 150,
            onComplete: () => this.resetBall(),
          });
        },
      });
    }
  }

  private handleRimBounce(): void {
    this.streak = 0;
    this.audio.playSfx("soft-bounce");
    this.statusText?.setText("Bounced off the rim — so close!");

    if (this.ball && this.hoopContainer) {
      const bounceLeft = this.ball.x < this.hoopContainer.x;
      this.tweens.add({
        targets: this.ball,
        x: this.ball.x + (bounceLeft ? -48 : 48),
        y: this.hoopPos.y - 36,
        angle: bounceLeft ? -180 : 180,
        duration: 240,
        ease: "Quad.easeOut",
        onComplete: () => {
          if (!this.ball?.scene) return;
          this.tweens.add({
            targets: this.ball,
            y: this.scale.height + 80,
            alpha: 0,
            duration: 420,
            ease: "Quad.easeIn",
            onComplete: () => this.resetBall(),
          });
        },
      });
    }
  }

  private handleMiss(): void {
    this.streak = 0;
    this.audio.playSfx("soft-roll");
    this.statusText?.setText("Nice try! Tap to shoot again!");
    this.resetBall();
  }

  private resetBall(): void {
    if (!this.ball || !this.ball.scene) return;
    this.tweens.killTweensOf(this.ball);
    this.ball.setPosition(this.ballStart.x, this.ballStart.y);
    this.ball.setAlpha(1);
    this.ball.setScale(1);
    this.ball.setAngle(0);
    this.inFlight = false;
    this.bouncing = false;
    this.isFalling = false;
    this.scored = false;
    this.statusText?.setText("Tap anywhere to shoot toward that spot!");
  }

  private openSettings(): void {
    if (this.settingsOpen) return;
    this.settingsOpen = true;
    let tempDiff: Difficulty = this.difficulty;

    new SettingsPanel(this, {
      title: "🏀 Hoops Settings 🏀",
      audio: this.audio,
      rows: [
        {
          label: "Difficulty & Moving Blockers",
          value: tempDiff,
          options: [
            { label: "Easy (No Blockers)", value: "easy" },
            { label: "Medium (1 Blocker)", value: "medium" },
            { label: "Hard (2 Blockers!)", value: "hard" },
          ],
          onChange: (val: Difficulty) => {
            tempDiff = val;
          },
        },
      ],
      saveLabel: "Save & Restart",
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

  update(): void {
    if (this.ballShadow && this.ball) {
      const t = Phaser.Math.Clamp((this.ballStart.y - this.ball.y) / Math.max(1, this.ballStart.y - this.hoopPos.y), 0, 1);
      this.ballShadow.x = this.ball.x;
      this.ballShadow.setScale(1 - t * 0.55);
      this.ballShadow.setAlpha(this.ball.alpha * (0.32 - t * 0.2));
    }

    if (!this.inFlight || !this.ball || !this.hoopContainer) return;

    // 1. Check obstacles collision
    if (!this.scored) {
      for (const obstacle of this.obstacles) {
        const dist = Phaser.Math.Distance.Between(this.ball.x, this.ball.y, obstacle.x, obstacle.y);
        if (dist < 42) {
          this.handleBlock(obstacle);
          return;
        }
      }
    }

    // 2. Check score ONLY while ball is falling downward through the rim!
    // The ball can drop 20+ px a frame here, so a slow frame could jump the whole
    // band: also count it when the band lies between last frame's y and this one.
    const prevY = this.isFalling ? (this.lastFallY ?? this.ball.y) : this.ball.y;
    this.lastFallY = this.isFalling ? this.ball.y : undefined;
    const bandTop = this.hoopPos.y - 12;
    const bandBottom = this.hoopPos.y + 22;
    if (
      this.isFalling &&
      !this.scored &&
      this.ball.y >= bandTop &&
      prevY <= bandBottom
    ) {
      const diffX = Math.abs(this.ball.x - this.hoopContainer.x);
      const hitTolerance = this.rimRadius * 0.72;

      if (diffX <= hitTolerance) {
        this.scored = true;
        this.tweens.killTweensOf(this.ball);
        this.handleScore();
      } else if (diffX <= this.rimRadius * 1.3) {
        this.scored = true;
        this.tweens.killTweensOf(this.ball);
        this.handleRimBounce();
      }
    }
  }
}
