export class PRNG {
  private seed: number;
  private a: number;

  constructor(seed: number) {
    // Ensure the seed is an integer
    this.a = seed | 0;
    this.seed = seed | 0;
  }

  public static hashString(s: string): number {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h;
  }

  public getSeed(): number {
    return this.seed;
  }

  public setSeed(seed: number) {
    this.a = seed;
    this.seed = seed;
  }

  /**
   * Returns a deterministic float between 0 (inclusive) and 1 (exclusive).
   */
  public next(): number {
    let t = (this.a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /**
   * Helper: Returns a deterministic integer between min (inclusive) and max (exclusive).
   */
  public nextInt(min: number, max: number): number {
    return Math.floor(this.next() * (max - min)) + min;
  }
}
