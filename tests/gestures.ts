import type { Page } from "@playwright/test";

// CDP dispatches native touch input on Chromium family browsers. Playwright's
// other engines support taps, but have no multitouch/drag protocol. Exercise
// the same DOM handlers and check whether each move allowed native scrolling.
export async function gestures(page: Page) {
  const chromium =
    page.context().browser()?.browserType().name() === "chromium";
  const session = chromium ? await page.context().newCDPSession(page) : null;
  const dispatch = async (
    type: "touchStart" | "touchMove" | "touchEnd",
    x = 0,
    y = 0,
  ) => {
    if (session) {
      await session.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: type === "touchEnd" ? [] : [{ x, y }],
      });
      return true;
    }
    return page.evaluate(
      ({ type, x, y }) => {
        const state = window as Window & {
          gestureTarget?: Element;
          lastPoint?: { clientX: number; clientY: number };
        };
        const first = type === "touchStart",
          last = type === "touchEnd";
        if (first)
          state.gestureTarget = document.elementFromPoint(x, y) ?? undefined;
        const el = state.gestureTarget;
        if (!el) throw Error("Missing touch target");
        const point = last ? state.lastPoint! : { clientX: x, clientY: y };
        state.lastPoint = point;
        const pointer = (name: string) =>
          el.dispatchEvent(
            new PointerEvent(name, {
              ...point,
              bubbles: true,
              cancelable: true,
              isPrimary: true,
              pointerType: "touch",
              pointerId: 14,
              button: 0,
              buttons: last ? 0 : 1,
            }),
          );
        if (first) pointer("pointerdown");
        const event = new Event(type.toLowerCase(), {
          bubbles: true,
          cancelable: true,
        });
        Object.assign(event, {
          touches: last ? [] : [point],
          changedTouches: [point],
        });
        const native = el.dispatchEvent(event);
        if (last) {
          pointer("pointerup");
          delete state.gestureTarget;
        }
        return native;
      },
      { type, x, y },
    );
  };
  return { dispatch, native: !!session };
}
