// client/src/ui/Joystick.ts
import { isMobile } from "pixi.js";

export class Joystick {
  public x: number = 0;
  public y: number = 0;

  private base: HTMLDivElement;
  private thumb: HTMLDivElement;
  private baseRect: DOMRect | null = null;
  private activeTouchId: number | null = null;

  private readonly maxDistance = 40; // Max distance the thumb can move from center

  constructor() {
    // Hide on desktop

    this.base = document.createElement("div");
    this.thumb = document.createElement("div");

    if (!isMobile.any) return;

    Object.assign(this.base.style, {
      position: "fixed",
      bottom: "40px",
      left: "40px",
      width: "120px",
      height: "120px",
      borderRadius: "50%",
      backgroundColor: "rgba(255, 255, 255, 0.1)",
      border: "2px solid rgba(255, 255, 255, 0.3)",
      touchAction: "none", // Prevent scrolling/zooming while using joystick
      zIndex: "900",
    });

    Object.assign(this.thumb.style, {
      position: "absolute",
      top: "50%",
      left: "50%",
      width: "50px",
      height: "50px",
      borderRadius: "50%",
      backgroundColor: "rgba(255, 255, 255, 0.5)",
      transform: "translate(-50%, -50%)",
      pointerEvents: "none",
    });

    this.base.appendChild(this.thumb);
    document.body.appendChild(this.base);

    this.setupEvents();
  }

  private setupEvents() {
    this.base.addEventListener("pointerdown", (e) => {
      this.baseRect = this.base.getBoundingClientRect();
      this.activeTouchId = e.pointerId;
      this.base.setPointerCapture(e.pointerId);
      this.updatePosition(e);
    });

    this.base.addEventListener("pointermove", (e) => {
      if (this.activeTouchId !== e.pointerId) return;
      this.updatePosition(e);
    });

    const release = (e: PointerEvent) => {
      if (this.activeTouchId !== e.pointerId) return;
      this.activeTouchId = null;
      this.x = 0;
      this.y = 0;
      this.thumb.style.transform = `translate(-50%, -50%)`;
    };

    this.base.addEventListener("pointerup", release);
    this.base.addEventListener("pointercancel", release);
  }

  private updatePosition(e: PointerEvent) {
    if (!this.baseRect) return;

    // Calculate distance from center of the joystick base
    const centerX = this.baseRect.left + this.baseRect.width / 2;
    const centerY = this.baseRect.top + this.baseRect.height / 2;

    let dx = e.clientX - centerX;
    let dy = e.clientY - centerY;

    // Clamp to maxDistance
    const distance = Math.sqrt(dx * dx + dy * dy);
    if (distance > this.maxDistance) {
      dx = (dx / distance) * this.maxDistance;
      dy = (dy / distance) * this.maxDistance;
    }

    // Move the visual thumb
    this.thumb.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;

    // 🚀 Snap to 8 directions (-1, 0, or 1)
    const deadzone = 15; // Prevent accidental movement
    if (distance < deadzone) {
      this.x = 0;
      this.y = 0;
    } else {
      // Convert angle to 8-way directions
      const angle = Math.atan2(dy, dx);
      this.x = Math.round(Math.cos(angle));
      this.y = Math.round(Math.sin(angle));
    }
  }
}
