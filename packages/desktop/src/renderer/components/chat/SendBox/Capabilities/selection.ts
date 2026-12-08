/** Shared UTF-16 selection contract for the native input and compact editor. */
export type TextInputHandle = Pick<
  HTMLTextAreaElement,
  | 'value'
  | 'selectionStart'
  | 'selectionEnd'
  | 'focus'
  | 'setSelectionRange'
  | 'ownerDocument'
  | 'isConnected'
  | 'offsetWidth'
  | 'scrollTop'
  | 'scrollLeft'
> & { element?: HTMLElement };

export function inputNode(input: TextInputHandle): HTMLElement {
  return input.element ?? (input as HTMLTextAreaElement);
}
