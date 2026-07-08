/**
 * Exposed 接口契约 —— 主进程与渲染进程共用。
 * 纯 JS 项目，通过 JSDoc 提供类型安全，不引入 TypeScript 编译步骤。
 */

const SENSITIVITY = {
  LOW: 'low',
  MEDIUM: 'medium',
  HIGH: 'high',
};

const CATEGORY = {
  HARDWARE: 'hardware',
  OS: 'os',
  NETWORK: 'network',
  SOFTWARE: 'software',
  FILESYSTEM: 'filesystem',
  PROCESSES: 'processes',
  ENV: 'env',
  DEVTOOLS: 'devtools',
  BEHAVIOR: 'behavior',
  ADVANCED: 'advanced',
};

const REPORT_MODE = {
  LOCAL: 'local',
  AI: 'ai',
};

const APP_STATE = {
  INIT: 'init',
  PRIVACY_ACK: 'privacy_ack',
  SCANNING: 'scanning',
  COLLECTING: 'collecting',
  REVEALING: 'revealing',
  READY: 'ready',
  REPORT_LOCAL: 'report_local',
  REPORT_AI_GENERATING: 'report_ai_generating',
  DONE: 'done',
};

/**
 * 单个数据点的统一结构
 * @typedef {Object} DataPoint
 * @property {string} id              - 如 'sys.cpu.model'
 * @property {string} category        - 如 'hardware' / 'network'
 * @property {string} label           - 展示名，如 'CPU 型号'
 * @property {string|number|boolean} value
 * @property {string} displayValue    - 格式化后的展示字符串
 * @property {'low'|'medium'|'high'} sensitivity
 * @property {string} sourceApi       - 采集来源，如 'os.cpus()[0].model'
 * @property {string} explanation     - 该数据意味着什么（UI 第三行文案）
 * @property {string} [riskNote]      - 可选风险说明
 */

/**
 * 采集模块接口
 * @typedef {Object} CollectorModule
 * @property {string} id
 * @property {string} category
 * @property {NodeJS.Platform[]} platforms
 * @property {() => Promise<DataPoint[]>} collect
 */

/**
 * 采集结果汇总
 * @typedef {Object} CollectResult
 * @property {1} schemaVersion
 * @property {number} collectedAt
 * @property {NodeJS.Platform} platform
 * @property {Object<string, DataPoint[]>} modules
 */

/**
 * 构造数据点并填充默认值，便于采集模块使用。
 * @param {Partial<DataPoint>} partial
 * @returns {DataPoint}
 */
function createDataPoint(partial) {
  return {
    id: partial.id,
    category: partial.category,
    label: partial.label,
    value: partial.value,
    displayValue: partial.displayValue ?? String(partial.value ?? ''),
    sensitivity: partial.sensitivity ?? SENSITIVITY.LOW,
    sourceApi: partial.sourceApi ?? '',
    explanation: partial.explanation ?? '',
    riskNote: partial.riskNote,
  };
}

const IPC_CHANNELS = {
  STATE_CHANGE: 'state:change',
  MODULE_COLLECTED: 'collect:module',
  COLLECT_START: 'collect:start',
  COLLECT_DONE: 'collect:done',
  GENERATE_LOCAL_REPORT: 'report:local',
  GENERATE_AI_REPORT: 'report:ai',
  AI_TOKEN: 'report:ai:token',
  AI_DONE: 'report:ai:done',
  AI_ERROR: 'report:ai:error',
  USER_ACTION: 'user:action',
};

module.exports = {
  SENSITIVITY,
  CATEGORY,
  REPORT_MODE,
  APP_STATE,
  IPC_CHANNELS,
  createDataPoint,
};
