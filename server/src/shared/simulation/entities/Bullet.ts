import { Entity, Scene } from "@esengine/ecs-framework";
import { TransformComponent } from "../components.js";

export class Bullet extends Entity {
  public static spawn(
    scene: Scene,
    x: number,
    y: number,
  ): Entity {
    const entity = scene.createEntity("Bullet");
    entity.addComponent(new TransformComponent(x, y));

    return entity;
  }
}