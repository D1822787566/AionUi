import type { Session, WebContents, WebFrameMain } from 'electron';
const PREFIX = 'aionui-plugin-';
/** Install once per Electron session. Only frames created for optional answer plugins are restricted. */
export function installPluginFramePolicy(
  session: Session,
  onCreated: (listener: (contents: WebContents) => void) => void
): void {
  const isolated = new Set<number>();
  const isPlugin = (frame: WebFrameMain | null | undefined): boolean => {
    try {
      let current = frame;
      while (current) {
        if (isolated.has(current.frameTreeNodeId) || current.name.startsWith(PREFIX)) {
          isolated.add(current.frameTreeNodeId);
          return true;
        }
        current = current.parent;
      }
      return false;
    } catch {
      return true;
    }
  };
  onCreated((contents) => {
    contents.on('frame-created', (_event, { frame }) => {
      isPlugin(frame);
    });
    contents.on('will-frame-navigate', (event) => {
      if (event.url !== 'about:srcdoc' && (isPlugin(event.frame) || isPlugin(event.initiator))) event.preventDefault();
    });
  });
  session.webRequest.onBeforeRequest((details, callback) =>
    callback({ cancel: details.url !== 'about:srcdoc' && isPlugin(details.frame) })
  );
}
