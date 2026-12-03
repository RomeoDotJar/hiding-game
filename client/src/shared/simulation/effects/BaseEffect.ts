import { AttributeComponent } from "../components.js";
import type { IStatusEffect } from "./IStatusEffect.js";

export abstract class BaseEffect implements IStatusEffect {
  constructor(
    public potency: number,
    public duration: number,
    public label: string = "",
  ) {}
  public abstract name: string;

  abstract inflict(attrs: AttributeComponent, potency: number): void;

  abstract tick(attrs: AttributeComponent, dt: number): void;

  abstract expire(attrs: AttributeComponent): void;
}
