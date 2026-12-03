import { Modifier } from "../attributes/Modifier.js";
import { AttributeComponent } from "../components.js";
import { BaseEffect } from "./BaseEffect.js";
import type { IStatusEffect } from "./IStatusEffect.js";

export class SlownessEffect extends BaseEffect implements IStatusEffect {
  public override name: string = "Slowness";
  private effectiveName: string = "";

  override inflict(
    attrs: AttributeComponent,
    potency: number,
    label: string = "",
  ) {
    const speed = attrs.attributes.get("speed");
    if (speed) {
      // Negative potency slows down
      this.effectiveName = speed.addModifier(
        this.name + this.label + label,
        new Modifier(-potency),
      );
      speed.recalculate();
    }
  }

  override tick(attrs: AttributeComponent, dt: number) {
    if (!attrs) return;
    this.duration -= dt;
  }

  override expire(attrs: AttributeComponent) {
    const speed = attrs.attributes.get("speed");
    if (speed) {
      speed.modifiers.delete(this.effectiveName ?? this.name + this.label);
      speed.recalculate();
    }
  }
}
