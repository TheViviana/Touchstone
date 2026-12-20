export type WindowDrag = () => Promise<void>;

export interface WindowService {
  startDragging: WindowDrag;
}

export function createWindowService(deps: { startDragging: WindowDrag }): WindowService {
  return { startDragging: deps.startDragging };
}
