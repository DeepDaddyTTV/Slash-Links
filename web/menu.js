// A menu lines up with the right edge of its button, unless that would push it past the left edge of the window.
const MARGIN = 16;
export const opensToTheRight = (buttonRight, menuWidth) => buttonRight - menuWidth < MARGIN;
