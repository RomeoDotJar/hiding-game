import { Modifier } from "./Modifier";

export class Attribute {
  public base: number;
  public current: number;
  public modifiers: Map<string, Modifier> = new Map();
  private addCounter = 0;

  constructor(base: number) {
    this.base = base;
    this.current = base;
  }

  // Add new modifier with a unique. Bumps the addition counter. Returns the effective source name
  public addModifier(sourceId: string, modifier: Modifier) {
    while (this.modifiers.get(sourceId + this.addCounter)) this.addCounter++;
    this.modifiers.set(sourceId + this.addCounter, modifier);
    this.recalculate();

    return sourceId + this.addCounter;
  }

  // Add or change existing modifier. Requires knowing the effective source name
  public setModifier(sourceId: string, modifier: Modifier) {
    this.modifiers.set(sourceId, modifier);
    this.recalculate();
  }

  public removeModifier(sourceId: string) {
    this.modifiers.delete(sourceId);
    this.recalculate();
  }

  public recalculate() {
    this.current = this.base;

    const sortedModifiers = Array.from(this.modifiers.values()).sort(
      (a, b) => a.applyMethod - b.applyMethod,
    );

    for (const mod of sortedModifiers) {
      this.current = mod.apply(this.current);
    }
  }
}
