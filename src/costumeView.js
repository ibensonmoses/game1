// Tracks three quick Q presses to enter the third-person Costume View.
// Pressing Q once while the view is open returns to first person.

export const Q_PRESSES_TO_VIEW = 3;
export const Q_PRESS_WINDOW_MS = 2500;

export class CostumeViewTracker {
  constructor() {
    this.active = false;
    this.count = 0;
    this.lastPress = -Infinity;
    this.windowMs = Q_PRESS_WINDOW_MS;
  }

  press(now = Date.now()) {
    if (this.active) {
      this.active = false;
      this.count = 0;
      this.lastPress = now;
      return { action: 'exit', presses: 0, needed: Q_PRESSES_TO_VIEW };
    }
    if (now - this.lastPress > this.windowMs) this.count = 0;
    this.count += 1;
    this.lastPress = now;
    if (this.count >= Q_PRESSES_TO_VIEW) {
      this.active = true;
      this.count = 0;
      return { action: 'enter', presses: 0, needed: Q_PRESSES_TO_VIEW };
    }
    return {
      action: 'count',
      presses: this.count,
      needed: Q_PRESSES_TO_VIEW,
      remaining: Q_PRESSES_TO_VIEW - this.count,
    };
  }

  cancelPending() {
    this.count = 0;
    this.lastPress = -Infinity;
  }

  close() {
    const was = this.active;
    this.active = false;
    this.count = 0;
    this.lastPress = -Infinity;
    return was;
  }

  expire(now = Date.now()) {
    if (!this.active && this.count > 0 && now - this.lastPress > this.windowMs) {
      this.count = 0;
    }
  }
}
