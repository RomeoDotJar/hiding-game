import { Entity } from "@esengine/ecs-framework";
import type { SettablePathGoal } from "../PathGoal.js";
import { TransformComponent } from "../../simulation/components.js";
import { TILE_HEIGHT, TILE_WIDTH } from "../../world/MapGeometry.js";

// ---------------------------------------------------------
// GOAL 0: Client-side Goto
// ---------------------------------------------------------
export class GotoGoal implements SettablePathGoal {
  public repathInterval = 1.0; // Recalculate every second
  private currentTarget: { x: number; y: number } | null = null;

  constructor(
    public x: number = 0,
    public y: number = 0,
  ) {}

  public isSatisfied(monster: Entity): boolean {
    if (!this.currentTarget) return false;
    const mTransform = monster.getComponent(TransformComponent)!;
    const dist = Math.hypot(
      mTransform.x / TILE_WIDTH - this.currentTarget.x,
      mTransform.y / TILE_HEIGHT - this.currentTarget.y,
    );
    return dist < 2; // Satisfied when we reach the patrol point
  }

  public getTargetPosition(monster: Entity) {
    if (!monster) return null;
    if (!this.currentTarget) {
      this.currentTarget = {
        x: this.x,
        y: this.y,
      };
    }
    return this.currentTarget;
  }

  public getCurrentTarget(): { x: number; y: number } | null {
    if (!this.currentTarget) return null;
    return { x: this.currentTarget.x, y: this.currentTarget.y };
  }

  public setTargetPosition(x: number, y: number) {
    this.x = x;
    this.y = y;
  }
}
