const { APP_STATE } = require('../shared/types');

const TRANSITIONS = {
  [APP_STATE.INIT]: [APP_STATE.PRIVACY_ACK],
  [APP_STATE.PRIVACY_ACK]: [APP_STATE.SCANNING],
  [APP_STATE.SCANNING]: [APP_STATE.COLLECTING],
  [APP_STATE.COLLECTING]: [APP_STATE.REVEALING],
  [APP_STATE.REVEALING]: [APP_STATE.READY],
  [APP_STATE.READY]: [APP_STATE.REPORT_LOCAL, APP_STATE.REPORT_AI_GENERATING],
  [APP_STATE.REPORT_LOCAL]: [APP_STATE.DONE],
  [APP_STATE.REPORT_AI_GENERATING]: [APP_STATE.DONE],
  [APP_STATE.DONE]: [],
};

class StateMachine {
  constructor(initial = APP_STATE.INIT) {
    this.current = initial;
    this.listeners = new Set();
  }

  canTransition(to) {
    const allowed = TRANSITIONS[this.current] || [];
    return allowed.includes(to);
  }

  transition(to) {
    if (!this.canTransition(to)) {
      throw new Error(`不允许的状态迁移：${this.current} → ${to}`);
    }
    const from = this.current;
    this.current = to;
    this.listeners.forEach((fn) => {
      try {
        fn({ from, to });
      } catch (e) {
        console.error('[state-machine] listener error during', from, '->', to + ':', e && e.stack ? e.stack : e);
      }
    });
    return true;
  }

  onEnter(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}

module.exports = { StateMachine, TRANSITIONS };
