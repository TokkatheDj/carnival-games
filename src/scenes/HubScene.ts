import Phaser from "phaser";
import { AudioManager } from "../audio/AudioManager";
import { Button } from "../ui/Button";
import { FONT_DISPLAY, PALETTE, PALETTE_CSS } from "../config/theme";
import { GAME_REGISTRY, GameDef } from "../config/gameRegistry";
import { getTotalStars } from "../config/progress";
import { drawCarnivalAwning, drawMidwaySky } from "../ui/CarnivalVisuals";

/**
 * The carnival "midway" — rebuilt cleanly on orientation/size change so the
 * grid math stays crisp for both portrait phones and landscape tablets.
 */
export class HubScene extends Phaser.Scene {
  private audio!: AudioManager;
  private layoutObjects: Phaser.GameObjects.GameObject[] = [];
  private timers: Phaser.Time.TimerEvent[] = [];
  private muteButton?: Button;
  /** Menu cards, kept for the keyboard / controller ring (13 Dec 2026 controller sweep). */
  private tiles: { c: Phaser.GameObjects.Container; game: GameDef; size: number }[] = [];
  private pick = -1;
  private ring?: Phaser.GameObjects.Graphics;
  private keyHandler = (e: KeyboardEvent) => this.onMenuKey(e);
  private resizeHandler = (gameSize: Phaser.Structs.Size) =>
    this.buildLayout(gameSize.width, gameSize.height);

  constructor() {
    super("HubScene");
  }

  create(): void {
    this.audio = new AudioManager(this);
    this.pick = -1;
    // 25 Dec 2026: same 0.4 s pause as the games, so a double-tap on Home does not open another game
    this.input.enabled = false;
    this.time.delayedCall(400, () => {
      this.input.enabled = true;
    });
    this.buildLayout(this.scale.width, this.scale.height);
    this.scale.on("resize", this.resizeHandler);
    // Arrow keys (the D-pad) move a yellow ring between the cards; Enter or Space (A / Start)
    // opens the ringed card. Same keys the Games Arcade controller layer sends.
    window.addEventListener("keydown", this.keyHandler);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener("keydown", this.keyHandler);
      this.scale.off("resize", this.resizeHandler);
      this.clearLayout();
    });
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
    this.muteButton = undefined;
    this.tiles = [];
    this.ring = undefined;
  }

  /** The first press only shows the ring on the first card, so a child sees where they are. */
  private onMenuKey(e: KeyboardEvent): void {
    if (!this.sys.isActive() || !this.tiles.length) return;
    if (!/^(Arrow(Left|Right|Up|Down)| |Enter)$/.test(e.key)) return;
    e.preventDefault();
    if (!this.ring || this.pick < 0 || this.pick >= this.tiles.length) {
      this.pick = 0;
      this.drawRing();
      return;
    }
    if (e.key === " " || e.key === "Enter") {
      if (e.repeat) return;
      this.audio.playSfx("button-click");
      this.scene.start(this.tiles[this.pick].game.sceneKey);
      return;
    }
    const a = this.tiles[this.pick].c;
    let best = -1;
    let bestD = Infinity;
    this.tiles.forEach((t, i) => {
      const dx = t.c.x - a.x;
      const dy = t.c.y - a.y;
      const along = ({ ArrowRight: dx, ArrowLeft: -dx, ArrowDown: dy, ArrowUp: -dy } as Record<string, number>)[e.key];
      const across = e.key === "ArrowLeft" || e.key === "ArrowRight" ? Math.abs(dy) : Math.abs(dx);
      if (i === this.pick || along <= 2) return;
      if (along + across * 2 < bestD) {
        bestD = along + across * 2;
        best = i;
      }
    });
    if (best >= 0) this.pick = best;
    this.drawRing();
  }

  private drawRing(): void {
    const t = this.tiles[this.pick];
    if (!t) return;
    if (!this.ring || !this.ring.scene) this.ring = this.track(this.add.graphics().setDepth(20));
    const n = t.size;
    const pad = 10;
    this.ring
      .clear()
      .lineStyle(8, 0xffe14d, 1)
      .strokeRoundedRect(t.c.x - n / 2 - pad, t.c.y - n / 2 - pad, n + pad * 2, n + pad * 2 + 8, 34);
  }

  private buildLayout(width: number, height: number): void {
    this.clearLayout();
    this.cameras.main.setBackgroundColor(PALETTE_CSS.skyDeep);

    const isNarrow = width < 620;
    const horizonY = height * 0.74;

    drawMidwaySky(this, width, height, horizonY, (o) => this.track(o), this.timers);
    this.drawMidwaySilhouettes(width, height, horizonY);

    const awningH = isNarrow ? 54 : 62;
    drawCarnivalAwning(this, width, awningH, (o) => this.track(o), this.timers, 3);

    // Total Stars ticket pill (top-left)
    this.createStarCounter(isNarrow ? 84 : 102, isNarrow ? 46 : 54);

    // Mute button (top-right)
    const muteSize = isNarrow ? 66 : 76;
    this.muteButton = this.track(
      new Button(this, width - (isNarrow ? 46 : 56), isNarrow ? 46 : 54, {
        label: this.audio.isMuted() ? "🔇" : "🔊",
        width: muteSize,
        height: muteSize,
        minSize: 64,
        fontSize: isNarrow ? 26 : 30,
        color: PALETTE.pink,
        shadowColor: PALETTE.pinkDark,
        onClick: () => {
          const muted = this.audio.toggleMute();
          this.muteButton?.setLabel(muted ? "🔇" : "🔊");
          if (!muted) this.audio.playSfx("button-click");
        },
      }),
    );
    this.muteButton.setDepth(20);

    // Title
    const topBar = isNarrow ? 148 : Math.max(114, height * 0.16);
    const titleY = isNarrow ? 110 : topBar * 0.56;
    const titleFontSize = Phaser.Math.Clamp(width * 0.044, 24, 42);

    this.track(
      this.add
        .text(width / 2, titleY, "🎪 Carnival Games 🎪", {
          fontFamily: FONT_DISPLAY,
          fontSize: `${titleFontSize}px`,
          color: "#ffffff",
          fontStyle: "700",
          stroke: "#1a0e2e",
          strokeThickness: 7,
          align: "center",
        })
        .setOrigin(0.5)
        .setPadding(12)
        .setDepth(10),
    );

    const gridTop = topBar + 12;
    const gridHeight = height - gridTop - 22;
    const gridWidth = width - 32;

    // Pick the column count that gives the biggest tiles for this screen
    const count = GAME_REGISTRY.length;
    let cols = 2;
    let best = 0;
    for (let c = 2; c <= Math.min(5, count); c++) {
      const size = Math.min(gridWidth / c, gridHeight / Math.ceil(count / c));
      if (size > best + 1) {
        best = size;
        cols = c;
      }
    }
    const rows = Math.ceil(count / cols);
    const cellW = gridWidth / cols;
    const cellH = gridHeight / rows;
    const tileSize = Math.min(cellW, cellH) * 0.8;

    GAME_REGISTRY.forEach((game, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const inRow = row === rows - 1 ? count - row * cols : cols;
      const rowOffset = ((cols - inRow) * cellW) / 2;
      const cx = 16 + rowOffset + cellW * col + cellW / 2;
      const cy = gridTop + cellH * row + cellH / 2;
      const tile = this.track(this.createTile(cx, cy, tileSize, game, i));
      this.tiles.push({ c: tile, game, size: tileSize });
    });
    if (this.pick >= 0) this.drawRing(); // keep the ring after a resize
  }

  private drawMidwaySilhouettes(width: number, height: number, horizonY: number): void {
    const g = this.track(this.add.graphics().setDepth(1));

    // Ground strip
    g.fillStyle(PALETTE.skyDeepAlt, 1);
    g.fillRect(0, horizonY, width, height - horizonY);

    // Subtle glowing ground horizon line
    g.fillStyle(PALETTE.purple, 0.25);
    g.fillRect(0, horizonY - 3, width, 6);

    // Distant Ferris wheel silhouette on right side
    const wheelX = width * 0.84;
    const wheelY = horizonY - Math.min(115, height * 0.14);
    const wheelR = Math.min(92, height * 0.12);
    g.lineStyle(4, 0x160b29, 0.7);
    g.strokeCircle(wheelX, wheelY, wheelR);
    g.strokeCircle(wheelX, wheelY, wheelR * 0.52);
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI * 2 * i) / 8;
      g.lineBetween(wheelX, wheelY, wheelX + Math.cos(a) * wheelR, wheelY + Math.sin(a) * wheelR);
      g.fillStyle(PALETTE.yellow, 0.25);
      g.fillCircle(wheelX + Math.cos(a) * wheelR, wheelY + Math.sin(a) * wheelR, 4);
    }
    g.lineBetween(wheelX, wheelY, wheelX - wheelR * 0.45, horizonY);
    g.lineBetween(wheelX, wheelY, wheelX + wheelR * 0.45, horizonY);

    // Distant carnival tent silhouette on left side
    const tentX = width * 0.14;
    const tentW = Math.min(150, width * 0.22);
    const tentH = Math.min(72, height * 0.09);
    g.fillStyle(0x160b29, 0.72);
    g.fillTriangle(tentX - tentW / 2, horizonY, tentX + tentW / 2, horizonY, tentX, horizonY - tentH);
    g.fillStyle(PALETTE.yellow, 0.35);
    g.fillCircle(tentX, horizonY - tentH, 4);
  }

  private createStarCounter(x: number, y: number): void {
    const total = getTotalStars();
    const digits = String(total).length;
    const w = Math.max(132, 98 + digits * 14);
    const h = 54;
    const r = h / 2;

    const pill = this.track(this.add.container(x, y).setDepth(20));
    const bg = this.add.graphics();
    bg.fillStyle(PALETTE.goldDark, 0.85);
    bg.fillRoundedRect(-w / 2, -h / 2 + 5, w, h, r);
    bg.fillStyle(PALETTE.cream, 1);
    bg.fillRoundedRect(-w / 2, -h / 2, w, h, r);
    bg.lineStyle(3.5, PALETTE.gold, 1);
    bg.strokeRoundedRect(-w / 2, -h / 2, w, h, r);
    pill.add(bg);

    const star = this.add
      .text(-w / 2 + 30, 0, "⭐", { fontSize: "24px" })
      .setPadding(6)
      .setOrigin(0.5);
    pill.add(star);

    const count = this.add
      .text(14, 1, String(total), {
        fontFamily: FONT_DISPLAY,
        fontSize: "22px",
        color: PALETTE_CSS.textDark,
        fontStyle: "700",
      })
      .setOrigin(0.5);
    pill.add(count);
  }

  private createTile(
    x: number,
    y: number,
    size: number,
    game: GameDef,
    index: number,
  ): Phaser.GameObjects.Container {
    const container = this.add.container(x, y);
    container.setDepth(8);

    const radius = Math.min(28, size / 2);
    const g = this.add.graphics();
    // Soft ambient shadow
    g.fillStyle(0x120822, 0.35);
    g.fillRoundedRect(-size / 2, -size / 2 + 12, size, size, radius);
    // 3D base shadow
    g.fillStyle(game.shadowColor, 1);
    g.fillRoundedRect(-size / 2, -size / 2 + 8, size, size, radius);
    // Main card face
    g.fillStyle(game.color, 1);
    g.fillRoundedRect(-size / 2, -size / 2, size, size, radius);
    // Crisp white inner border rim
    g.lineStyle(3, 0xffffff, 0.35);
    g.strokeRoundedRect(-size / 2 + 2, -size / 2 + 2, size - 4, size - 4, Math.max(2, radius - 2));
    // Clamped top gloss highlight
    const hw = size * 0.82;
    const hh = size * 0.28;
    g.fillStyle(0xffffff, 0.2);
    g.fillRoundedRect(
      -hw / 2,
      -size / 2 + size * 0.08,
      hw,
      hh,
      Math.min(20, hh / 2, hw / 2),
    );
    container.add(g);

    const emoji = this.add
      .text(0, -size * 0.16, game.emoji, { fontSize: `${size * 0.34}px` })
      .setPadding(12)
      .setOrigin(0.5);
    container.add(emoji);

    const label = this.add
      .text(0, size * 0.28, game.title, {
        fontFamily: FONT_DISPLAY,
        fontSize: `${Math.max(14, size * 0.105)}px`,
        color: "#ffffff",
        fontStyle: "700",
        stroke: "#2b1b4a",
        strokeThickness: 4,
        align: "center",
      })
      .setOrigin(0.5);
    container.add(label);

    container.setSize(size, size);
    container.setInteractive({ useHandCursor: true });

    let isDown = false;
    container.on("pointerover", () => {
      if (isDown) return;
      this.tweens.add({ targets: container, scale: 1.05, duration: 130, ease: "Sine.easeOut" });
    });
    container.on("pointerdown", () => {
      isDown = true;
      this.tweens.add({ targets: container, scale: 0.92, duration: 75 });
    });
    const release = () => {
      isDown = false;
      this.tweens.add({ targets: container, scale: 1, duration: 160, ease: "Back.easeOut" });
    };
    container.on("pointerup", () => {
      const wasDown = isDown;
      release();
      if (wasDown) {
        this.audio.playSfx("button-click");
        this.scene.start(game.sceneKey);
      }
    });
    container.on("pointerout", release);

    container.setScale(0.7);
    container.setAlpha(0);
    this.tweens.add({
      targets: container,
      scale: 1,
      alpha: 1,
      duration: 380,
      delay: 55 * index,
      ease: "Back.easeOut",
      onComplete: () => {
        if (!container.scene) return;
        this.tweens.add({
          targets: emoji,
          y: emoji.y - 4,
          duration: 1400,
          delay: 120 * index,
          yoyo: true,
          repeat: -1,
          ease: "Sine.easeInOut",
        });
      },
    });

    return container;
  }
}
