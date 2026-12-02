import { Entity } from "@esengine/ecs-framework";
import type { PathGoal } from "../PathGoal.js";
import { TransformComponent } from "../../simulation/components.js";
import { WorldMap } from "../../world/WorldMap.js";
import { findClosestWalkableTile } from "./utils.js";

// ---------------------------------------------------------
// GOAL 1: Stay in Entity Range
// ---------------------------------------------------------
export class StayInRangeGoal implements PathGoal {
  public repathInterval = 0.5; // Recalculate twice a second
  private currentTarget: { x: number; y: number } | null = null;

  constructor(
    public target: Entity,
    public maxRange: number,
    public avoidEntities: Entity[] = [],
    public avoidAngle: number = 0,
    public tryToMakeEyeContact: boolean = false,
  ) {}

  public isSatisfied(monster: Entity): boolean {
    const mTransform = monster.getComponent(TransformComponent)!;
    const tTransform = this.target.getComponent(TransformComponent)!;
    const dist = Math.hypot(
      mTransform.x - tTransform.x,
      mTransform.y - tTransform.y,
    );
    return dist <= this.maxRange; // Satisfied if within range
  }

  public getTargetPosition(monster: Entity, worldMap: WorldMap) {
    const mTransform = monster.getComponent(TransformComponent)!;
    const tTransform = this.target.getComponent(TransformComponent)!;

    // If we need to make eye contact, path directly to a spot near the target
    if (this.tryToMakeEyeContact) {
      return findClosestWalkableTile(
        worldMap,
        tTransform.x / 8,
        tTransform.y / 8,
      );
    }

    // Otherwise, find a spot that keeps us within maxRange,
    // but avoids the line of sight of the avoidEntities.
    // (Simplified: path to a point halfway between monster and maxRange)
    const angle = Math.atan2(
      mTransform.y - tTransform.y,
      mTransform.x - tTransform.x,
    );
    const targetX = tTransform.x + Math.cos(angle) * (this.maxRange * 0.8);
    const targetY = tTransform.y + Math.sin(angle) * (this.maxRange * 0.8);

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
