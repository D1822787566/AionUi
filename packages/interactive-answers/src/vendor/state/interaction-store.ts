/** Adapted from dsh-genui: persistence belongs to AionUi, never opaque-frame localStorage. */
export type BlockInteractionState = {
  answers?: Record<string, string>;
  multiAnswers?: Record<string, string[]>;
  fields?: Record<string, string>;
  locked?: boolean;
};
export const loadBlockState = (_key: string): null => null;
export const saveBlockState = (_key: string, _state: BlockInteractionState): void => {};
