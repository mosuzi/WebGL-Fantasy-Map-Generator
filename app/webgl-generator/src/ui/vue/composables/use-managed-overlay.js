import {nextTick, onBeforeUnmount, watch} from "vue";
import {getOverlayRegistry} from "../../overlay-registry.js";

export function useManagedOverlay(elementRef, openSource, {id, onClose, focus = true, collapsed} = {}) {
  let handle = null;
  const readOpen = typeof openSource === "function" ? openSource : () => Boolean(openSource?.value);

  watch(readOpen, async open => {
    if (!open) {
      releaseHandle({restoreFocus: true});
      return;
    }
    const returnFocus = elementRef.value?.ownerDocument.activeElement || globalThis.document?.activeElement;
    await nextTick();
    const element = elementRef.value;
    if (!element) return;
    await waitForLayoutFrame(element.ownerDocument?.defaultView);
    if (readOpen() !== open || elementRef.value !== element) return;
    releaseHandle({restoreFocus: false});
    handle = getOverlayRegistry(element.ownerDocument)?.register(id, element, {
      kind: "fixed",
      role: "advanced",
      onRequestClose: () => onClose?.()
    }) || null;
    handle?.show({focus, returnFocus});
  }, {flush: "post"});

  if (collapsed) watch(collapsed, () => handle?.reflow(), {flush: "post"});

  onBeforeUnmount(() => releaseHandle({restoreFocus: false}));

  function releaseHandle({restoreFocus}) {
    if (!handle) return;
    handle.hide({restoreFocus});
    handle.unregister({restoreFocus: false});
    handle = null;
  }

  return {
    activate: () => handle?.activate(),
    reflow: () => handle?.reflow()
  };
}

function waitForLayoutFrame(view) {
  if (typeof view?.requestAnimationFrame !== "function") return Promise.resolve();
  return new Promise(resolve => view.requestAnimationFrame(() => resolve()));
}
