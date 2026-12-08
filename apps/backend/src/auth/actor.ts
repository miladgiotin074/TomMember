import type { Actor } from "./auth.types.js";

const actors = new WeakMap<object, Actor>();

export function rememberActor(request: object, actor: Actor): void {
  actors.set(request, actor);
}

export function actorFor(request: object): Actor | undefined {
  return actors.get(request);
}
