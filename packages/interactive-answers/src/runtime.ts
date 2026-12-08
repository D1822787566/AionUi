/** Browser layout notifications do not imply that React or package loading failed. */
export function isResizeObserverNotification(message: string): boolean {
  return (
    message === 'ResizeObserver loop completed with undelivered notifications.' ||
    message === 'ResizeObserver loop limit exceeded'
  );
}

/** Report content height after layout, without resizing the host inside an observer delivery. */
export function observeFrameHeight(report: (height: number) => void): () => void {
  let pending = 0;
  let previous = 0;
  const schedule = () => {
    if (pending) return;
    pending = requestAnimationFrame(() => {
      pending = 0;
      const height = Math.ceil(document.body.getBoundingClientRect().height);
      if (height !== previous) {
        previous = height;
        report(height);
      }
    });
  };
  const observer = new ResizeObserver(schedule);
  observer.observe(document.body);
  schedule();
  return () => {
    observer.disconnect();
    cancelAnimationFrame(pending);
  };
}
