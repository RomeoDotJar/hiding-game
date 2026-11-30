import { Entity, Scene } from "@esengine/ecs-framework";
import { PRNG } from "../../../PRNG";

export interface IBulletBehavior {
  init(entity: Entity, rng: PRNG): void;

  tick(entity: Entity, scene: Scene, dt: number): void;
}
