import { EntitySystem, Matcher, Entity } from "@esengine/ecs-framework";
import {
  ColliderComponent,
  MonsterComponent,
  PathfindingComponent,
  SightComponent,
  TransformComponent,
  VelocityComponent,
} from "../../../components.js";
import {
  TickMovementComponent,
  ChargeDashComponent,
} from "../../../entities/monsters/chomper/components.js";
import { WorldMap } from "../../../../world/WorldMap.js";
import { Pathfinder } from "../../../../pathfinding/Pathfinder.js";
import { IEntitySystem } from "../../IEntitySystem.js";
import { TILE_HEIGHT, TILE_WIDTH } from "../../../../world/MapGeometry.js";

export class TickMovementSystem extends EntitySystem implements IEntitySystem {
  public dt: number = 0;
  constructor(private worldMap: WorldMap) {
    super(
      Matcher.all(
        TickMovementComponent,
        TransformComponent,
        PathfindingComponent,
        SightComponent,
      ),
    );
  }

  public setDeltaTime(newDt: number) {
    this.dt = newDt;
  }

  protected process(entities: readonly Entity[]): void {
    for (const monster of entities) {
      const tick = monster.getComponent(TickMovementComponent)!;
      const transform = monster.getComponent(TransformComponent)!;
      const path = monster.getComponent(PathfindingComponent)!;
      const sight = monster.getComponent(SightComponent)!;

      const dash = monster.getComponent(ChargeDashComponent);
      if (dash && dash.state !== "READY") continue; // Don't tick while dashing

      tick.timer -= this.dt;

      const vel = monster.getComponent(VelocityComponent);
      if (vel) {
        if (vel.vx > 0) {
          vel.vx = Math.max(0, vel.vx-this.dt*100);
        }
        else if (vel.vx < 0) {
          vel.vx = Math.min(0, vel.vx+this.dt*100);
        }
        
        if (vel.vy > 0) {
          vel.vy = Math.max(0, vel.vy-this.dt*100);
        }
        else if (vel.vx < 0) {
          vel.vy = Math.min(0, vel.vy+this.dt*100);
        }
      }

      if (tick.timer <= 0) {
        tick.timer = 1 / tick.tickRate; // Reset timer

        const collider = monster.getComponent(ColliderComponent);
        const radius = collider ? collider.radius : 12; // Chomper's radius is 12

        const ai = monster.getComponent(MonsterComponent); // We need the AI to get the goal
        if (ai && ai.currentGoal) {
          path.repathTimer -= 1 / tick.tickRate; // Subtract one tick
          if (
            path.repathTimer <= 0 ||
            path.stuck ||
            !ai.currentGoal.getCurrentTarget()
          ) {
            path.stuck = false;
            path.repathTimer = ai.currentGoal.repathInterval;

            const targetTile = ai.currentGoal.getTargetPosition(
              monster,
              this.worldMap,
              this.scene,
            );
            if (targetTile) {
              path.path = Pathfinder.findPath(
                transform.x,
                transform.y,
                targetTile.x * 8 + 4,
                targetTile.y * 8 + 4,
                this.worldMap,
                radius,
              );
              path.pathIndex = 0;
            }
            if (path.path.length === 0) {
              path.stuck = true;
            }
          }
        }

        let coveredDistance = 0;

        while (path.path.length > 0 && path.pathIndex < path.path.length) {
          const targetNode = path.path[path.pathIndex];
          const targetX = targetNode.x * TILE_WIDTH + TILE_WIDTH / 2;
          const targetY = targetNode.y * TILE_HEIGHT + TILE_HEIGHT / 2;

          const dx = targetX - transform.x;
          const dy = targetY - transform.y;
          const dist = Math.max(Math.abs(dx), Math.abs(dy)); // NOT Math.hypot - diagonals don't change the cost

          if (dist < tick.tickDistance - coveredDistance) {
            transform.x = targetX;
            transform.y = targetY;
            coveredDistance += dist;
            path.pathIndex++;
          } else {
            const moveX = (dx / dist) * (tick.tickDistance - coveredDistance);
            const moveY = (dy / dist) * (tick.tickDistance - coveredDistance);

            const collider = monster.getComponent(ColliderComponent);
            const radius = collider ? collider.radius : 12;

            if (
              !this.worldMap.checkCircleCollision(
                transform.x + moveX,
                transform.y,
                radius,
              )
            ) {
              transform.x += moveX;
            } else {
              // yeah, no // path.path = [];
            }

            if (
              !this.worldMap.checkCircleCollision(
                transform.x,
                transform.y + moveY,
                radius,
              )
            ) {
              transform.y += moveY;
            } else {
              // yeah, no // path.path = [];
            }

            sight.direction = Math.atan2(dy, dx);
            break;
          }
          sight.direction = Math.atan2(dy, dx);
        }
      }
    }
  }
}
