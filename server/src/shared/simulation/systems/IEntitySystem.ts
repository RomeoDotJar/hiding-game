export interface IEntitySystem {
    dt: number;

    setDeltaTime(newDt: number): void;
}