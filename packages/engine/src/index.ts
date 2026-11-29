/** The pure game engine. It depends on nothing; rules arrive module by module. */
export * from "./cards";
export * from "./rng";
export * from "./seats";
export * from "./setup";
export type * from "./state";
export type * from "./events";
export * from "./project";
export type * from "./actions";
export * from "./apply";
export * from "./legal-moves";
export * from "./bot";
export * from "./simulate";
export { card, cards, NO_RANDOMNESS, scenario, type ScenarioSpec } from "./scenario";
export { mustDeclareSuit } from "./rules/r4-valet";
export { mayDeclareSuit } from "./rules/r6-suit-change";
