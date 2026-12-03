import { EntitySystem, Matcher, Entity } from "@esengine/ecs-framework";
import { PatrolNearGoal } from "../../pathfinding/goals/PatrolNearGoal.js";
import { StayInRangeGoal } from "../../pathfinding/goals/StayInRangeGoal.js";
import {
  MonsterComponent,
  TransformComponent,
  SightComponent,
  PathfindingComponent,
  VelocityComponent,
  PlayerComponent,
  RandomComponent,
} from "../components.js";
import { IEntitySystem } from "./IEntitySystem.js";
import { PRNG } from "../../PRNG.js";
import { IS_CLIENT } from "../../../constants.js";

export class MonsterAISystem extends EntitySystem implements IEntitySystem {
  public dt: number = 0;

  constructor(private networkEntities: Map<string, Entity>) {
    super(
      Matcher.all(
        MonsterComponent,
        TransformComponent,
        SightComponent,
        PathfindingComponent,
      ),
    );
  }

  public setDeltaTime(newDt: number) {
    this.dt = newDt;
  }

  protected process(entities: readonly Entity[]): void {
    for (const monster of entities) {
      const ai = monster.getComponent(MonsterComponent)!;
      const transform = monster.getComponent(TransformComponent)!;
      const vel = monster.getComponent(VelocityComponent);
      const sight = monster.getComponent(SightComponent)!;
      const path = monster.getComponent(PathfindingComponent);

      if (vel && vel.lengthSqr() > 0)
        sight.direction = Math.atan2(vel.vy, vel.vx);

      const seenEntityId: string | undefined =
        sight.seenEntityIds.length > 0
          ? sight.seenEntityIds.values().next().value
          : undefined;

      if (seenEntityId !== undefined) {
        ai.targetEntityId = seenEntityId;
        ai.awareness = Math.min(1.0, ai.awareness + this.dt * 0.5);
      } else {
        ai.awareness = Math.max(0.0, ai.awareness - this.dt * 0.02);
      }

      if (ai.state === "PATROL" && ai.awareness > 0.2) ai.state = "CAUTIOUS";
      if (ai.state === "CAUTIOUS" && ai.awareness >= 1.0) ai.state = "CHASE";
      if (ai.state === "CHASE" && ai.awareness <= 0.0) ai.state = "PATROL";

      const isClient = IS_CLIENT;
      if (isClient) {
        continue;
      }

      if (
        !ai.currentGoal ||
        ai.currentGoal.isSatisfied(monster, this.scene) ||
        (path && path.stuck)
      ) {
        if (path) path.stuck = false;

        if (ai.state === "PATROL") {
          let t = transform;
          let minDist = Infinity;
          for (const player of monster.scene?.queryAll(PlayerComponent)
            .entities ?? []) {
            const other_t = player.getComponent(TransformComponent);
            if (!other_t) continue;
            const dist = other_t.distanceToTransform(transform);

            if (dist < minDist) {
              minDist = dist;
              t = other_t;
            }
          }
          const random = monster.getComponent(RandomComponent);
          ai.currentGoal = new PatrolNearGoal(
            random?.rng ?? new PRNG(0),
            { x: t.x, y: t.y },
            32,
            160,
          );
        } else if (
          (ai.state === "CAUTIOUS" || ai.state === "CHASE") &&
          ai.targetEntityId !== null &&
          this.scene
        ) {
          const targetEntity = this.networkEntities.get(ai.targetEntityId);
          if (targetEntity) {
            const range = ai.state === "CHASE" ? 16 : 120;
            ai.currentGoal = new StayInRangeGoal(
              targetEntity,
              range,
              [],
              0,
              true,
            );
          }
        }
      }
    }
  }
}
