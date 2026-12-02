import { EntitySystem, Matcher, Entity } from "@esengine/ecs-framework";
import {
  AttributeComponent,
  PathfindingComponent,
  TransformComponent,
  VelocityComponent,
} from "../components.js";

export class PathfindingSystem extends EntitySystem {
  public dt: number = 0;
  constructor() {
    super(
      Matcher.all(TransformComponent, VelocityComponent, PathfindingComponent),
    );
  }

  protected process(entities: readonly Entity[]): void {
    for (const entity of entities) {
      const path = entity.getComponent(PathfindingComponent)!;
      const transform = entity.getComponent(TransformComponent)!;
      const vel = entity.getComponent(VelocityComponent)!;
      const attrs = entity.getComponent(AttributeComponent)!.attributes;

      if (path.path.length === 0 || path.pathIndex >= path.path.length) {
        vel.vx = 0;
        vel.vy = 0;
        continue;
      }

      const targetNode = path.path[path.pathIndex];
      const targetX = targetNode.x * 8 + 4; // Center of tile
      const targetY = targetNode.y * 8 + 4;

      const dx = targetX - transform.x;
      const dy = targetY - transform.y;
      const dist = Math.hypot(dx, dy);

      if (dist < 4) {
        // Reached waypoint
        path.pathIndex++;
      } else {
        const speed: number = attrs.get("speed")!.current;
        // Move towards waypoint
        vel.vx = (dx / dist) * speed;
        vel.vy = (dy / dist) * speed;
      }
    }
  }
}
