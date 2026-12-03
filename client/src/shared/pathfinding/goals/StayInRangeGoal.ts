import { Entity } from "@esengine/ecs-framework";
import type { PathGoal } from "../PathGoal.js";
import {
  TransformComponent,
  VelocityComponent,
} from "../../simulation/components.js";
import { WorldMap } from "../../world/WorldMap.js";
import { findClosestWalkableTile } from "./utils.js";
import { TILE_HEIGHT, TILE_WIDTH } from "../../world/MapGeometry.js";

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
    if (!this.target) return true;
    const tTransform = this.target.getComponent(TransformComponent)!;
    if (!tTransform) return true;
    const dist = Math.hypot(
      mTransform.x - tTransform.x,
      mTransform.y - tTransform.y,
    );
    return dist <= this.maxRange; // Satisfied if within range
  }

  public getTargetPosition(monster: Entity, worldMap: WorldMap) {
    const mTransform = monster.getComponent(TransformComponent)!;
    const tTransform = this.target.getComponent(TransformComponent)!;
    const tVelocity = this.target.getComponent(VelocityComponent);

    // If we need to make eye contact, path directly to a spot near the target
    if (this.tryToMakeEyeContact) {
      const endpointX = tTransform.x;
      const endpointY = tTransform.y;
      const targetVelX = (tVelocity?.vx ?? 0) * 1.5;
      const targetVelY = (tVelocity?.vy ?? 0) * 1.5;

      const raycast = worldMap.raycast(
        endpointX,
        endpointY,
        endpointX + targetVelX,
        endpointY + targetVelY,
      );

      return findClosestWalkableTile(
        worldMap,
        (raycast?.x ?? endpointX + targetVelX) / TILE_WIDTH,
        (raycast?.y ?? endpointY + targetVelY) / TILE_HEIGHT,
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
