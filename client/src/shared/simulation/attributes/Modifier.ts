export enum ApplyMethod {
  ADDITION = 0,
  MULTIPLICATION = 1,
}

export class Modifier {
  constructor(
    public value: number = 1,
    public applyMethod: ApplyMethod = ApplyMethod.ADDITION,
    public label: string = "",
  ) {}

  public apply(initial: number) {
    switch (this.applyMethod) {
      case ApplyMethod.ADDITION:
        return initial + this.value;
      case ApplyMethod.MULTIPLICATION:
        return initial * this.value;
      default:
        return initial;
    }
  }
}
