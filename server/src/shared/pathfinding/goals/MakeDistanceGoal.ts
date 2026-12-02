import { Entity } from "@esengine/ecs-framework";
import type { PathGoal } from "../PathGoal";
import { TransformComponent } from "../../simulation/components.js";
import { WorldMap } from "../../world/WorldMap.js";
import { findClosestWalkableTile } from "./utils.js";

// ---------------------------------------------------------
// GOAL 2: Make Distance From Entity
// ---------------------------------------------------------
export class MakeDistanceGoal implements PathGoal {
  public repathInterval = 0.5;
  private currentTarget: { x: number; y: number } | null = null;

  constructor(
    public target: Entity,
    public safeDistance: number,
    public tryToBreakEyeContact: boolean = true,
  ) {}

  public isSatisfied(monster: Entity): boolean {
    const mTransform = monster.getComponent(TransformComponent)!;
    const tTransform = this.target.getComponent(TransformComponent)!;
    return (
      Math.hypot(mTransform.x - tTransform.x, mTransform.y - tTransform.y) >=
      this.safeDistance
    );
  }

  public getTargetPosition(monster: Entity, worldMap: WorldMap) {
    const mTransform = monster.getComponent(TransformComponent)!;
    const tTransform = this.target.getComponent(TransformComponent)!;

    // Path directly away from the target
    const angle = Math.atan2(
      mTransform.y - tTransform.y,
      mTransform.x - tTransform.x,
    );
    const targetX = mTransform.x + Math.cos(angle) * (this.safeDistance * 1.5);
    const targetY = mTransform.y + Math.sin(angle) * (this.safeDistance * 1.5);

    this.currentTarget = findClosestWalkableTile(
      worldMap,
      targetX / 8,
      targetY / 8,
    );
    return this.currentTarget;
  }

  public getCurrentTarget(): { x: number; y: number } | null {
    if (!this.currentTarget) return null;
    return { x: this.currentTarget.x, y: this.currentTarget.y };
  }
}
