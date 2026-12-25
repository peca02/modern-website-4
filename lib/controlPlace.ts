import { at, heldUntil, type ChapterId } from "@/lib/beats";
import { comeTo } from "@/lib/jump";
import { store } from "@/lib/store";

/** The keys by which a slider or a radio group changes, and which scroll the page when neither has the focus. */
const valueKeys = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageUp", "PageDown", "Home", "End", " "]);

export type ControlPlace = {
  /** Whether the control answers now. */
  readonly open: boolean;
  /**
   * Called every frame. `open`: whether it answers now, and is not aria-disabled. `held`: whether it may keep the focus
   * (as long as it is open, unless told otherwise); when that ends the focus is let go, so the arrow keys scroll again.
   */
  update(open: boolean, held?: boolean): void;
  release(): void;
};

/**
 * A control that answers only in its part of the story (docs/ART_DIRECTION.md, Site-wide elements): outside it the
 * control is aria-disabled instead of disabled, so Tab still reaches it, and the page then goes to `from`, the story
 * position where it answers (lib/jump.ts comeTo). A pointer moves nothing: it meets the control only where it shows.
 * While closed it ignores its keys. Client only.
 */
export function controlPlace(fields: readonly HTMLInputElement[], chapter: ChapterId, from: number): ControlPlace {
  let open = false;
  let held = false;
  /** The page is on its way to where the control answers. */
  let coming = false;

  /** Where it answers and its chapter's text is held, so it stands on screen. */
  const inPlace = () => {
    const { position } = store.story;
    return position >= from && position < (store.motion === "still" ? at(chapter, 1) : heldUntil(chapter));
  };

  const onFocus = (event: FocusEvent) => {
    if (!(event.target instanceof HTMLElement) || !event.target.matches(":focus-visible") || inPlace()) return;
    coming = true;
    comeTo(chapter, from);
  };
  const onBlur = () => {
    coming = false;
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (open || !valueKeys.has(event.key)) return;
    event.preventDefault();
    if (!coming && event.target instanceof HTMLElement) event.target.blur();
  };
  // A pointer on a closed option's text would still choose it.
  const onClick = (event: MouseEvent) => {
    if (!open) event.preventDefault();
  };

  for (const field of fields) {
    field.addEventListener("focus", onFocus);
    field.addEventListener("blur", onBlur);
    field.addEventListener("keydown", onKeyDown);
    field.addEventListener("click", onClick);
  }

  return {
    get open() {
      return open;
    },
    update(nowOpen, nowHeld = nowOpen) {
      if (nowOpen !== open) {
        open = nowOpen;
        for (const field of fields) field.setAttribute("aria-disabled", String(!open));
      }
      if (nowHeld) coming = false;
      if (held && !nowHeld) fields.find((field) => field === document.activeElement)?.blur();
      held = nowHeld;
    },
    release() {
      for (const field of fields) {
        field.removeEventListener("focus", onFocus);
        field.removeEventListener("blur", onBlur);
        field.removeEventListener("keydown", onKeyDown);
        field.removeEventListener("click", onClick);
      }
    },
  };
}
