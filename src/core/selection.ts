/**
 * FR-03 (AGU-7): which nodes count as an evaluable "screen".
 * Shared by the screen list and the evaluate guard so the canvas
 * and the plugin UI can never disagree.
 */

const TARGET_TYPES: ReadonlyArray<string> = ['FRAME', 'COMPONENT', 'COMPONENT_SET', 'SECTION'];
const TARGET_PARENTS: ReadonlyArray<string> = ['PAGE', 'SECTION'];

export function isEvaluationTarget(node: { type: string; parentType?: string }): boolean {
  return (
    TARGET_TYPES.includes(node.type) &&
    node.parentType !== undefined &&
    TARGET_PARENTS.includes(node.parentType)
  );
}

export interface ScreenRef {
  id: string;
  name: string;
}

/** List a page's evaluable children (page children have PAGE as parent). */
export function listScreens(
  children: ReadonlyArray<{ id: string; name: string; type: string }>
): ScreenRef[] {
  return children
    .filter((child) => isEvaluationTarget({ type: child.type, parentType: 'PAGE' }))
    .map((child) => ({ id: child.id, name: child.name }));
}
