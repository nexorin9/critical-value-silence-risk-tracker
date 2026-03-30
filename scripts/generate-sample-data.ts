/**
 * 示例数据生成脚本
 * 生成 200 条模拟 LIS 危急值记录和对应患者预后记录
 * 用于演示和测试
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ============= 可配置参数 =============

const RECORD_COUNT = 200;        // 生成的记录数量
const ANOMALY_RATIO = 0.28;      // 异常记录比例（约28%超时）
const SEVERE_ANOMALY_RATIO = 0.08; // 严重异常比例（约8%严重超时）
const OUTPUT_DIR = path.resolve(__dirname, '../data');

// ============= 基础数据定义 =============

const DEPARTMENTS = [
  'ICU', '心内科', '神经内科', '呼吸内科', '消化内科',
  '肾内科', '急诊科', '血液科', '内分泌科', '感染科'
];

const TEST_ITEMS = [
  '血钾', '血钠', '血糖', '肌钙蛋白', '肌红蛋白',
  '血小板', '血红蛋白', '白细胞', 'D-二聚体', 'C反应蛋白',
  '降钙素原', '乳酸', '胆红素', '尿素氮', '肌酐'
];

const DIAGNOSES = [
  '重症肺炎', '急性心肌梗死', '脑卒中', '消化道出血',
  '肾功能衰竭', '糖尿病酮症酸中毒', '败血症', '肺栓塞',
  '低钾血症', '高钾血症', '低钠血症', '高钠血症',
  '低血糖', '高血糖', '贫血', '血小板减少症'
];

const OUTCOMES = ['治愈', '好转', '未愈', '死亡', '其他'] as const;
const OUTCOME_WEIGHTS = [0.35, 0.40, 0.15, 0.05, 0.05]; // 权重

// 默认阈值
const THRESHOLDS = {
  t1: 30,  // 审核到发出
  t2: 15,  // 发出到接收
  t3: 60,  // 接收到确认
};

// ============= 工具函数 =============

/**
 * 带权重的随机选择
 */
function weightedRandom<T>(items: T[], weights: number[]): T {
  const total = weights.reduce((a, b) => a + b, 0);
  let random = Math.random() * total;
  for (let i = 0; i < items.length; i++) {
    random -= weights[i];
    if (random <= 0) return items[i];
  }
  return items[items.length - 1];
}

/**
 * 生成正态分布随机数（Box-Muller）
 */
function normalRandom(mean: number, stdDev: number): number {
  const u1 = Math.random();
  const u2 = Math.random();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return Math.max(0, mean + z * stdDev);
}

/**
 * 生成指定范围内的随机分钟数
 * 正常情况下生成接近阈值的分布，异常情况下生成超过阈值的分布
 */
function generateSegmentMinutes(
  segment: 'T1' | 'T2' | 'T3',
  isAnomaly: boolean,
  isSevereAnomaly: boolean
): number {
  const threshold = THRESHOLDS[segment === 'T1' ? 't1' : segment === 'T2' ? 't2' : 't3'];

  if (!isAnomaly) {
    // 正常情况：生成符合正态分布的时间，大部分在阈值以内
    const meanMap = { T1: 15, T2: 8, T3: 30 };
    const stdMap = { T1: 8, T2: 5, T3: 15 };
    return Math.round(normalRandom(meanMap[segment], stdMap[segment]));
  }

  if (isSevereAnomaly) {
    // 严重异常：时间远超阈值
    const minMap = { T1: threshold + 20, T2: threshold + 10, T3: threshold + 40 };
    const maxMap = { T1: threshold + 60, T2: threshold + 30, T3: threshold + 120 };
    return Math.round(minMap[segment] + Math.random() * (maxMap[segment] - minMap[segment]));
  }

  // 普通异常：略超阈值
  const extra = Math.random() * threshold * 0.8;
  return Math.round(threshold + extra + 1);
}

/**
 * 格式化日期时间为 YYYY-MM-DD HH:mm:ss
 */
function formatDateTime(date: Date): string {
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
         `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/**
 * 生成随机日期（在过去90天内）
 */
function randomPastDate(): Date {
  const now = new Date();
  const daysAgo = Math.floor(Math.random() * 90);
  const date = new Date(now.getTime() - daysAgo * 24 * 60 * 60 * 1000);
  date.setHours(Math.floor(Math.random() * 24));
  date.setMinutes(Math.floor(Math.random() * 60));
  date.setSeconds(Math.floor(Math.random() * 60));
  return date;
}

/**
 * 计算结局权重（沉默时间越长，不良预后概率越高）
 */
function computeOutcomeWeights(totalSilenceMinutes: number): number[] {
  const weights = [...OUTCOME_WEIGHTS];

  if (totalSilenceMinutes > 180) {
    // 严重超时：增加死亡和未愈概率
    weights[2] += 0.15; // 未愈
    weights[3] += 0.20; // 死亡
    weights[0] -= 0.20;
    weights[1] -= 0.15;
  } else if (totalSilenceMinutes > 105) {
    // 中度超时
    weights[2] += 0.08;
    weights[3] += 0.10;
    weights[0] -= 0.10;
    weights[1] -= 0.08;
  }

  // 确保权重非负
  return weights.map(w => Math.max(0, w));
}

// ============= 主生成函数 =============

interface GeneratedRecord {
  patientId: string;
  deptCode: string;
  testItem: string;
  auditTime: Date;
  emitTime: Date;
  receiveTime: Date;
  confirmTime: Date;
  isAnomaly: boolean;
  isSevereAnomaly: boolean;
}

interface GeneratedOutcome {
  patientId: string;
  admissionDays: number;
  admissionDiagnosis: string;
  dischargeOutcome: typeof OUTCOMES[number];
}

function generateRecords(): { records: GeneratedRecord[]; outcomes: GeneratedOutcome[] } {
  const records: GeneratedRecord[] = [];
  const outcomes: GeneratedOutcome[] = [];

  for (let i = 1; i <= RECORD_COUNT; i++) {
    const patientId = `P${i.toString().padStart(3, '0')}`;
    const deptCode = DEPARTMENTS[Math.floor(Math.random() * DEPARTMENTS.length)];
    const testItem = TEST_ITEMS[Math.floor(Math.random() * TEST_ITEMS.length)];

    // 决定是否异常
    const rand = Math.random();
    const isAnomaly = rand < ANOMALY_RATIO;
    const isSevereAnomaly = isAnomaly && rand < SEVERE_ANOMALY_RATIO;

    // 生成基准时间
    const baseTime = randomPastDate();

    // 生成各段时间
    const t1Minutes = generateSegmentMinutes('T1', isAnomaly, isSevereAnomaly);
    const t2Minutes = generateSegmentMinutes('T2', isAnomaly, isSevereAnomaly);
    const t3Minutes = generateSegmentMinutes('T3', isAnomaly, isSevereAnomaly);

    // 计算各时间点
    const auditTime = new Date(baseTime);
    const emitTime = new Date(auditTime.getTime() + t1Minutes * 60 * 1000);
    const receiveTime = new Date(emitTime.getTime() + t2Minutes * 60 * 1000);
    const confirmTime = new Date(receiveTime.getTime() + t3Minutes * 60 * 1000);

    records.push({
      patientId,
      deptCode,
      testItem,
      auditTime,
      emitTime,
      receiveTime,
      confirmTime,
      isAnomaly,
      isSevereAnomaly,
    });

    // 生成预后数据
    const totalSilence = t1Minutes + t2Minutes + t3Minutes;
    const outcomeWeights = computeOutcomeWeights(totalSilence);
    const dischargeOutcome = weightedRandom(OUTCOMES, outcomeWeights);

    // 住院天数与结局相关
    let admissionDays: number;
    if (dischargeOutcome === '死亡') {
      admissionDays = Math.floor(1 + Math.random() * 5);
    } else if (dischargeOutcome === '未愈') {
      admissionDays = Math.floor(10 + Math.random() * 20);
    } else if (dischargeOutcome === '治愈') {
      admissionDays = Math.floor(3 + Math.random() * 10);
    } else {
      admissionDays = Math.floor(5 + Math.random() * 15);
    }

    // 诊断与科室相关
    let admissionDiagnosis = DIAGNOSES[Math.floor(Math.random() * DIAGNOSES.length)];
    if (testItem === '血钾' || testItem === '血钠') {
      admissionDiagnosis = testItem === '血钾'
        ? (Math.random() > 0.5 ? '低钾血症' : '高钾血症')
        : (Math.random() > 0.5 ? '低钠血症' : '高钠血症');
    } else if (testItem === '血糖') {
      admissionDiagnosis = Math.random() > 0.5 ? '低血糖' : '高血糖';
    } else if (testItem === '肌钙蛋白' || testItem === '肌红蛋白') {
      admissionDiagnosis = '急性心肌梗死';
    } else if (testItem === '血小板' || testItem === '血红蛋白') {
      admissionDiagnosis = Math.random() > 0.5 ? '贫血' : '血小板减少症';
    }

    outcomes.push({
      patientId,
      admissionDays,
      admissionDiagnosis,
      dischargeOutcome,
    });
  }

  return { records, outcomes };
}

function saveToCSV(records: GeneratedRecord[], outcomes: GeneratedOutcome[]): void {
  // 确保输出目录存在
  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  // 保存危急值数据
  const cvHeader = 'patientId,deptCode,testItem,auditTime,emitTime,receiveTime,confirmTime';
  const cvRows = records.map(r =>
    `${r.patientId},${r.deptCode},${r.testItem},${formatDateTime(r.auditTime)},${formatDateTime(r.emitTime)},${formatDateTime(r.receiveTime)},${formatDateTime(r.confirmTime)}`
  );
  fs.writeFileSync(
    path.join(OUTPUT_DIR, 'sample-critical-values.csv'),
    [cvHeader, ...cvRows].join('\n'),
    'utf-8'
  );

  // 保存预后数据
  const outHeader = 'patientId,admissionDays,admissionDiagnosis,dischargeOutcome';
  const outRows = outcomes.map(o =>
    `${o.patientId},${o.admissionDays},${o.admissionDiagnosis},${o.dischargeOutcome}`
  );
  fs.writeFileSync(
    path.join(OUTPUT_DIR, 'sample-outcomes.csv'),
    [outHeader, ...outRows].join('\n'),
    'utf-8'
  );

  console.log(`✅ 已生成 ${RECORD_COUNT} 条模拟记录`);
  console.log(`📁 文件保存至: ${OUTPUT_DIR}`);
  console.log(`   - sample-critical-values.csv`);
  console.log(`   - sample-outcomes.csv`);

  // 打印统计信息
  const anomalyCount = records.filter(r => r.isAnomaly).length;
  const severeCount = records.filter(r => r.isSevereAnomaly).length;
  console.log(`\n📊 数据统计:`);
  console.log(`   - 正常记录: ${RECORD_COUNT - anomalyCount} 条`);
  console.log(`   - 异常记录（含超时）: ${anomalyCount} 条`);
  console.log(`   - 严重异常记录: ${severeCount} 条`);
}

// ============= 入口 =============

function main(): void {
  console.log('🔧 危急值沉默时间追踪器 - 示例数据生成器');
  console.log('=' .repeat(50));

  const { records, outcomes } = generateRecords();
  saveToCSV(records, outcomes);

  console.log('\n✨ 生成完成！可使用以下命令运行分析：');
  console.log(`   npm start -- --critical-value data/sample-critical-values.csv --outcome data/sample-outcomes.csv --output data/report.html`);
}

main();
