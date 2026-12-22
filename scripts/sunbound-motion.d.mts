export type Pose = { heading?: number; lean?: number; right?: number; up?: number; roll?: number };
export type Angles = { alpha: number; beta: number; gamma: number };
export function about(axis: number[], deg: number): number[];
export function euler(q: number[]): Angles;
export function hold(p?: Pose): Angles;
export function move(from: Pose, to: Pose, ms: number, hz?: number): Generator<Angles>;
export const CUTS: Record<string, [Pose, Pose]>;
