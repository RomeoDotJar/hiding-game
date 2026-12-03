import { Entity, EntitySystem, Matcher } from "@esengine/ecs-framework";
import { StatusEffectComponent, AttributeComponent } from "../components.js";
import { IEntitySystem } from "./IEntitySystem.js";

export class StatusEffectSystem extends EntitySystem implements IEntitySystem {
  public dt: number = 0;

  constructor() {
    super(Matcher.all(StatusEffectComponent, AttributeComponent));
  }

  public setDeltaTime(newDt: number) {
    this.dt = newDt;
  }

  protected process(entities: readonly Entity[]): void {
    for (const entity of entities) {
      const statusComp = entity.getComponent(StatusEffectComponent)!;
      const attrComp = entity.getComponent(AttributeComponent)!;
      
      for (const [name, effect] of statusComp.effects) {
        effect.tick(attrComp, this.dt);

        if (effect.duration <= 0) {
          console.log("Removing effect",name);
          statusComp.deleteEffect(attrComp, name);
        }
      }
    }
  }
}
