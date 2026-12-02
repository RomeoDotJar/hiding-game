import { Entity } from "@esengine/ecs-framework";
import type { PathGoal } from "../PathGoal";
import {
  ColliderComponent,
  TransformComponent,
} from "../../simulation/components.js";
import { WorldMap } from "../../world/WorldMap.js";
import { PRNG } from "../../PRNG.js";
import { TILE_HEIGHT, TILE_WIDTH } from "../../world/MapGeometry.js";
import { findClosestWalkableTile } from "./utils.js";

// ---------------------------------------------------------
// GOAL 3: Patrol Near
// ---------------------------------------------------------
export class PatrolNearGoal implements PathGoal {
  public repathInterval = 1.0; // Recalculate every second
  private currentTarget: { x: number; y: number } | null = null;

  constructor(
    private rng?: PRNG,
    public center?: Entity | { x: number; y: number },
    public minDistance: number = 40,
    public maxDistance: number = 180,
  ) {}

  public static of(x: number = 0, y: number = 0) {
    const goal = new PatrolNearGoal();
    goal.currentTarget = { x, y };
    return goal;
  }

  public isSatisfied(monster: Entity): boolean {
    if (!this.currentTarget) return false;
    const mTransform = monster.getComponent(TransformComponent)!;
    const dist = Math.hypot(
      mTransform.x / TILE_WIDTH - this.currentTarget.x,
      mTransform.y / TILE_HEIGHT - this.currentTarget.y,
    );
    return dist < 2; // Satisfied when we reach the patrol point
  }

  public getTargetPosition(monster: Entity, worldMap: WorldMap) {
    if (!monster) return null;
    // If we have a target and haven't reached it, keep going
    if (this.currentTarget) return this.currentTarget;
    if (!this.center || !this.rng) return null;

    // Otherwise, pick a new random point within the ring
    let centerX = 0,
      centerY = 0;
    if ("x" in this.center) {
      centerX = this.center.x;
      centerY = this.center.y;
    } else {
      const t = this.center.getComponent(TransformComponent)!;
      centerX = t.x;
      centerY = t.y;
    }

    const angle = this.rng.next() * Math.PI * 2;
    const dist =
      this.minDistance +
      this.rng.next() * (this.maxDistance - this.minDistance);

    const targetX = centerX + Math.cos(angle) * dist;
    const targetY = centerY + Math.sin(angle) * dist;

    const c = monster.getComponent(ColliderComponent);
    const radius = Math.floor((c?.radius ?? 12) / TILE_WIDTH);

    this.currentTarget = findClosestWalkableTile(
      worldMap,
      targetX / TILE_WIDTH,
      targetY / TILE_HEIGHT,
      radius,
    );
    console.log("Set new current target: ", this.currentTarget);
    return this.currentTarget;
  }

  public getCurrentTarget(): { x: number; y: number } | null {
    if (!this.currentTarget) return null;
    return { x: this.currentTarget.x, y: this.currentTarget.y };
  }
}
