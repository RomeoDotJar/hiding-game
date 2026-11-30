import { Entity } from "@esengine/ecs-framework";
import { DEFAULT_MONSTER_COLLISIONS } from "../../../collisionLayers.js";
import { ChargeDashComponent, TickMovementComponent } from "./components.js";
import {
  TransformComponent,
  VelocityComponent,
  ColliderComponent,
  MonsterComponent,
  PathfindingComponent,
  SightComponent,
} from "../../../components.js";
import { SimulationEngine } from "../../../SimulationEngine.js";

export function createChomperMonster(
  simEngine: SimulationEngine,
  worldId: string,
  x: number,
  y: number,
): Entity | undefined {
  const e = simEngine.createEntity(worldId, "ChomperMonster");
  if (!e) return;

  e.addComponent(new TransformComponent(x, y, true));
  e.addComponent(new VelocityComponent(0, 0));
  e.addComponent(
    new ColliderComponent(12, DEFAULT_MONSTER_COLLISIONS, true, true),
  ); // 3x3 size
  e.addComponent(new MonsterComponent());
  e.addComponent(new PathfindingComponent());
  e.addComponent(new SightComponent(40, 180, 0)); // 180 deg FOV

  e.addComponent(new TickMovementComponent());
  e.addComponent(new ChargeDashComponent());

  return e;
}
