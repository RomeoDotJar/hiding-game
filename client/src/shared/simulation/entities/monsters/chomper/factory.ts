import { Entity } from "@esengine/ecs-framework";
import { DEFAULT_MONSTER_COLLISIONS } from "../../../collisionLayers.js";
import { TickMovementComponent } from "./components.js";
import {
  TransformComponent,
  ColliderComponent,
  MonsterComponent,
  PathfindingComponent,
  SightComponent,
  AttributeComponent,
} from "../../../components.js";
import { SimulationEngine } from "../../../SimulationEngine.js";

export function createChomperMonster(
  simEngine: SimulationEngine,
  worldId: string,
  x: number,
  y: number,
  networkId: string = "",
): Entity | undefined {
  const e = simEngine.createEntity(worldId, "ChomperMonster", networkId);
  if (!e) return;

  e.addComponent(new TransformComponent(x, y, true));
  e.addComponent(
    new ColliderComponent(12, DEFAULT_MONSTER_COLLISIONS, true, true),
  ); // 3x3 size
  e.addComponent(new MonsterComponent());
  e.addComponent(new PathfindingComponent());
  e.addComponent(new SightComponent(40, 180, 0)); // 180 deg FOV
  e.addComponent(
    new AttributeComponent({
      damage: 10,
    }),
  );

  e.addComponent(new TickMovementComponent());

  return e;
}
