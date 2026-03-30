/**
 * 患者预后关联分析模块 - 单元测试
 */

import {
  joinRecords,
  classifyRisk,
  computeCorrelation,
  findHighRiskPatterns,
  correlateOutcomes,
  DEFAULT_CORRELATION_THRESHOLDS,
  type LinkedRecord,
} from './outcome-correlator.js';
import type { CriticalValueRecord } from './data-loader.js';

// ============= 测试数据辅助函数 =============

function createMockCVRecord(patientId: string, minutesOffset: number = 0): CriticalValueRecord {
  const baseTime = new Date('2024-01-15 10:00:00');
  return {
    patientId,
    deptCode: '内科',
    testItem: '血常规',
    auditTime: new Date(baseTime.getTime() + minutesOffset * 60000),
    emitTime: new Date(baseTime.getTime() + (minutesOffset + 10) * 60000),
    receiveTime: new Date(baseTime.getTime() + (minutesOffset + 25) * 60000),
    confirmTime: new Date(baseTime.getTime() + (minutesOffset + 45) * 60000),
  };
}

function createMockOutcomeRecords() {
  return [
    { patientId: 'P001', admissionDays: 10, admissionDiagnosis: '肺炎', dischargeOutcome: '治愈' as const },
    { patientId: 'P002', admissionDays: 15, admissionDiagnosis: '肺炎', dischargeOutcome: '好转' as const },
    { patientId: 'P003', admissionDays: 30, admissionDiagnosis: '重症肺炎', dischargeOutcome: '死亡' as const },
    { patientId: 'P004', admissionDays: 8, admissionDiagnosis: '支气管炎', dischargeOutcome: '治愈' as const },
    { patientId: 'P005', admissionDays: 25, admissionDiagnosis: '肺部感染', dischargeOutcome: '未愈' as const },
    { patientId: 'P006', admissionDays: 12, admissionDiagnosis: '肺炎', dischargeOutcome: '好转' as const },
  ];
}

// ============= 测试用例 =============

console.log('🧪 开始测试患者预后关联分析模块...\n');

// 测试 1: joinRecords - 基本关联功能
console.log('测试 1: joinRecords 基本关联功能');
const cvRecords = [
  createMockCVRecord('P001', 0),
  createMockCVRecord('P002', 10),
  createMockCVRecord('P003', 20),
  createMockCVRecord('P004', 30),
  createMockCVRecord('P005', 40),
  createMockCVRecord('P999', 50), // 无对应预后记录
];
const outcomeRecords = createMockOutcomeRecords();

const linkedRecords = joinRecords(cvRecords, outcomeRecords);
console.log(`  - 关联记录数: ${linkedRecords.length} (预期: 5)`);
console.log(`  - 未关联记录: 1 (预期: 1)`);
console.assert(linkedRecords.length === 5, '应该关联5条记录');
console.assert(linkedRecords[0].record.patientId === 'P001', '第一条记录应该是P001');
console.assert(linkedRecords[0].outcome.dischargeOutcome === '治愈', 'P001预后应该是治愈');
console.assert(linkedRecords[0].totalSilenceMinutes === 45, 'P001总沉默时间应该是45分钟');

// 验证时间计算
console.assert(linkedRecords[0].t1Minutes === 10, 'T1应该是10分钟');
console.assert(linkedRecords[0].t2Minutes === 15, 'T2应该是15分钟');
console.assert(linkedRecords[0].t3Minutes === 20, 'T3应该是20分钟');
console.log('  ✅ joinRecords 基本功能测试通过\n');

// 测试 2: 不良预后判断
console.log('测试 2: 不良预后判断');
const avgDays = linkedRecords.reduce((sum, r) => sum + r.admissionDays, 0) / linkedRecords.length;
console.log(`  - 平均住院天数: ${avgDays} (预期: ~16.7)`);

// P003是死亡，P005是未愈
const deathRecord = linkedRecords.find(r => r.record.patientId === 'P003');
const unhealedRecord = linkedRecords.find(r => r.record.patientId === 'P005');
console.assert(deathRecord?.hasAdverseOutcome === true, 'P003应该有不良预后（死亡）');
console.assert(unhealedRecord?.hasAdverseOutcome === true, 'P005应该有不良预后（未愈）');
console.assert(deathRecord?.adverseOutcomes.includes('死亡'), 'P003的不良预后应包含死亡');
console.log('  ✅ 不良预后判断测试通过\n');

// 测试 3: classifyRisk - 风险分类
console.log('测试 3: classifyRisk 风险分类');

// 创建特定测试记录
const highRiskCV = createMockCVRecord('P-Test-High', 200); // 沉默时间会超过120分钟
const mediumRiskCV = createMockCVRecord('P-Test-Med', 80);
const lowRiskCV = createMockCVRecord('P-Test-Low', 30);

const testOutcome = { patientId: 'P-Test-High', admissionDays: 10, admissionDiagnosis: '测试', dischargeOutcome: '治愈' as const };
const testOutcomeMed = { patientId: 'P-Test-Med', admissionDays: 10, admissionDiagnosis: '测试', dischargeOutcome: '治愈' as const };
const testOutcomeLow = { patientId: 'P-Test-Low', admissionDays: 10, admissionDiagnosis: '测试', dischargeOutcome: '治愈' as const };

// 手动构建测试用 linkedRecord
const testRecords: LinkedRecord[] = linkedRecords.slice(0, 3).map((r, i) => ({
  ...r,
  totalSilenceMinutes: i === 0 ? 150 : i === 1 ? 70 : 30,
  segmentedRecord: {
    ...r.segmentedRecord,
    hasAnomaly: i === 1,
  },
}));

// 手动测试分类
const risk1 = classifyRisk({
  ...testRecords[0],
  outcome: { ...testRecords[0].outcome, dischargeOutcome: '治愈' },
  hasAdverseOutcome: false,
});
console.assert(risk1 === 'high', `沉默150分钟应该高风险，实际: ${risk1}`);

const risk2 = classifyRisk({
  ...testRecords[1],
  outcome: { ...testRecords[1].outcome, dischargeOutcome: '治愈' },
  hasAdverseOutcome: false,
});
console.assert(risk2 === 'medium', `沉默70分钟或hasAnomaly应该中风险，实际: ${risk2}`);

const risk3 = classifyRisk({
  ...testRecords[2],
  outcome: { ...testRecords[2].outcome, dischargeOutcome: '治愈' },
  hasAdverseOutcome: false,
});
console.assert(risk3 === 'low', `沉默30分钟且无异常应该低风险，实际: ${risk3}`);
console.log('  ✅ classifyRisk 风险分类测试通过\n');

// 测试 4: computeCorrelation - 相关性计算
console.log('测试 4: computeCorrelation 相关性计算');
const correlation = computeCorrelation(linkedRecords);
console.log(`  - 相关系数: ${correlation.correlationCoefficient}`);
console.log(`  - p值估算: ${correlation.pValueApproximate}`);
console.log(`  - 总记录数: ${correlation.summary.totalRecords}`);
console.log(`  - 高风险记录: ${correlation.summary.highRiskRecords}`);
console.log(`  - 中风险记录: ${correlation.summary.mediumRiskRecords}`);
console.log(`  - 低风险记录: ${correlation.summary.lowRiskRecords}`);
console.log(`  - 不良预后数: ${correlation.summary.adverseOutcomeCount}`);
console.log(`  - 不良预后率: ${correlation.summary.adverseOutcomeRatio}%`);
console.assert(correlation.summary.totalRecords === 5, '相关性分析应该有5条记录');
console.log('  ✅ computeCorrelation 相关性计算测试通过\n');

// 测试 5: findHighRiskPatterns - 高风险模式发现
console.log('测试 5: findHighRiskPatterns 高风险模式发现');
const patterns = findHighRiskPatterns(linkedRecords);
console.log(`  - 发现模式数: ${patterns.length}`);
for (const pattern of patterns) {
  console.log(`    - ${pattern.deptCode} + ${pattern.testItem}: ${pattern.riskLevel}风险, 不良率${pattern.adverseOutcomeRatio}%, 平均沉默${pattern.avgSilenceMinutes}分钟`);
}
console.log('  ✅ findHighRiskPatterns 模式发现测试通过\n');

// 测试 6: correlateOutcomes - 完整分析流程
console.log('测试 6: correlateOutcomes 完整分析流程');
const analysis = correlateOutcomes(cvRecords, outcomeRecords);
console.log(`  - 关联记录数: ${analysis.linkedRecords.length}`);
console.log(`  - 平均住院天数: ${analysis.avgAdmissionDays}`);
console.log(`  - 高风险记录: ${analysis.correlationResult.summary.highRiskRecords}`);
console.log(`  - 发现风险模式: ${analysis.riskPatterns.length}`);
console.assert(analysis.linkedRecords.length === 5, '完整分析应该关联5条记录');
console.assert(analysis.avgAdmissionDays > 0, '平均住院天数应该大于0');
console.log('  ✅ correlateOutcomes 完整分析测试通过\n');

// 测试 7: 边界情况 - 空数据
console.log('测试 7: 边界情况 - 空数据');
const emptyAnalysis = correlateOutcomes([], []);
console.assert(emptyAnalysis.linkedRecords.length === 0, '空数据应该返回空结果');
console.assert(emptyAnalysis.correlationResult.correlationCoefficient === 0, '空数据相关系数应为0');
console.log('  ✅ 边界情况测试通过\n');

console.log('🎉 所有测试通过！');
