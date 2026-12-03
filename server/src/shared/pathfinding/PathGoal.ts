import { Entity, Scene } from "@esengine/ecs-framework";
import { WorldMap } from "../world/WorldMap";

export interface PathGoal {
  // Evaluates if the goal has been reached or is no longer valid.
  isSatisfied(goer: Entity, scene?: Scene | null): boolean;

  // Returns the exact {x, y} tile coordinate the monster should try to reach right now.
  // If it returns null, the monster should stop moving (e.g., waiting).
  getTargetPosition(
    goer: Entity,
    worldMap: WorldMap,
    scene?: Scene | null,
  ): { x: number; y: number } | null;

  getCurrentTarget(): { x: number; y: number } | null;

  // The time (in seconds) before the goal recalculates its target (to prevent A* spam)
  repathInterval: number;
}

export interface SettablePathGoal extends PathGoal {
  setTargetPosition(x: number, y: number): void;
}
