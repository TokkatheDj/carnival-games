import Phaser from "phaser";
import { AudioManager } from "../audio/AudioManager";
import { Button } from "../ui/Button";
import { PALETTE } from "../config/theme";

export interface HeaderMetrics {
  topAreaHeight: number;
  titleY: number;
  subtitleY: number;
  badgeX: number;
  badgeY: number;
  chromeBottom: number;
  isNarrow: boolean;
}

/**
 * Shared base for every mini-game scene. Guarantees consistent home/mute/settings
 * chrome positioning, responsive header metrics, and audio manager wiring so
 * children never have to hunt for a way out or tap chrome accidentally.
 */
export abstract class BaseScene extends Phaser.Scene {
  protected audio!: AudioManager;
  private homeButton!: Button;
  private muteButton!: Button;
  private settingsButton?: Button;

  create(): void {
    this.settingsButton = undefined;
    this.audio = new AudioManager(this);
    this.createChrome();
    this.onCreate();
    // 25 Dec 2026: the second tap of a double-tap on a menu card landed in the game (it made a guess in
    // Guess the Number), so taps start counting a moment after the scene opens.
    this.input.enabled = false;
    this.time.delayedCall(400, () => {
      this.input.enabled = true;
    });
    this.layoutChrome(this.scale.width, this.scale.height);

    const resizeHandler = (gameSize: Phaser.Structs.Size) => {
      this.layoutChrome(gameSize.width, gameSize.height);
      this.onResize(gameSize.width, gameSize.height);
    };
    this.scale.on("resize", resizeHandler);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off("resize", resizeHandler);
    });
  }

  protected abstract onCreate(): void;

  protected onResize(_width: number, _height: number): void {
    // subclasses override to reposition game-specific elements
  }

  private createChrome(): void {
    const isNarrow = this.scale.width < 540;
    const size = isNarrow ? 60 : 78;
    const fontSize = isNarrow ? 24 : 30;

    this.homeButton = new Button(this, 0, 0, {
      label: "🏠",
      width: size,
      height: size,
      minSize: 58,
      fontSize,
      color: PALETTE.blue,
      shadowColor: PALETTE.blueDark,
      onClick: () => {
        this.audio.playSfx("button-click");
        this.goHome();
      },
    });
    this.homeButton.setDepth(1000);

    this.muteButton = new Button(this, 0, 0, {
      label: this.audio.isMuted() ? "🔇" : "🔊",
      width: size,
      height: size,
      minSize: 58,
      fontSize,
      color: PALETTE.pink,
      shadowColor: PALETTE.pinkDark,
      onClick: () => {
        const muted = this.audio.toggleMute();
        this.muteButton.setLabel(muted ? "🔇" : "🔊");
        if (!muted) this.audio.playSfx("button-click");
      },
    });
    this.muteButton.setDepth(1000);
  }

  /**
   * Registers a responsive settings gear button next to the Home button.
   * Call inside `onCreate()` (or once per scene setup; re-calls reuse safely).
   */
  protected createSettingsChrome(onClick: () => void): Button {
    this.settingsButton?.destroy();
    const isNarrow = this.scale.width < 540;
    const size = isNarrow ? 60 : 78;
    const fontSize = isNarrow ? 24 : 30;

    this.settingsButton = new Button(this, 0, 0, {
      label: "⚙️",
      width: size,
      height: size,
      minSize: 58,
      fontSize,
      color: PALETTE.purple,
      shadowColor: PALETTE.purpleDark,
      onClick: () => {
        this.audio.playSfx("button-click");
        onClick();
      },
    });
    this.settingsButton.setDepth(1000);
    this.layoutChrome(this.scale.width, this.scale.height);
    return this.settingsButton;
  }

  private layoutChrome(width: number, _height: number): void {
    const isNarrow = width < 540;
    const margin = isNarrow ? 38 : 56;
    const y = isNarrow ? 42 : 52;
    const gap = isNarrow ? 66 : 92;

    this.homeButton.setPosition(margin, y);
    this.muteButton.setPosition(width - margin, y);
    if (this.settingsButton) {
      this.settingsButton.setPosition(margin + gap, y);
    }
  }

  /**
   * Computes non-overlapping header positions for Title, Subtitle, and ScoreBadge
   * across narrow portrait phones and wide desktop/tablet screens.
   */
  protected getHeaderMetrics(width: number, height: number): HeaderMetrics {
    const isNarrow = width < 600;
    const chromeBottom = width < 540 ? 84 : 100;

    if (isNarrow) {
      const topAreaHeight = Math.max(150, height * 0.2);
      const leftEdge = this.settingsButton ? 136 : 72;
      const rightEdge = width - 72;
      return {
        topAreaHeight,
        titleY: 108,
        subtitleY: 142,
        badgeX: Math.round((leftEdge + rightEdge) / 2),
        badgeY: 42,
        chromeBottom,
        isNarrow: true,
      };
    }

    const topAreaHeight = Math.max(118, height * 0.17);
    return {
      topAreaHeight,
      titleY: 48,
      subtitleY: 88,
      badgeX: width - 196,
      badgeY: 52,
      chromeBottom,
      isNarrow: false,
    };
  }

  /**
   * Returns true if a pointer tap is inside the top chrome bar (Home, Settings,
   * Mute, or ScoreBadge) so tap-to-shoot games ignore chrome interactions.
   */
  protected isChromeTap(pointer: Phaser.Input.Pointer): boolean {
    const { width } = this.scale;
    const isNarrow = width < 540;
    const chromeY = isNarrow ? 84 : 102;
    if (pointer.y > chromeY) return false;
    const leftEdge = this.settingsButton ? (isNarrow ? 142 : 210) : (isNarrow ? 76 : 112);
    const rightEdge = width - (isNarrow ? 76 : 280);
    return pointer.x <= leftEdge || pointer.x >= rightEdge;
  }

  protected goHome(): void {
    this.audio.stopMusic();
    this.scene.start("HubScene");
  }
}
