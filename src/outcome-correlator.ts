/**
 * 患者预后关联分析模块
 *
 * 将危急值沉默时间记录与患者预后数据关联，分析沉默时间与不良预后的相关性，
 * 识别高风险沉默特征。
 */

import type { CriticalValueRecord, PatientOutcomeRecord } from './data-loader.js';
import type { SegmentedRecord } from './silence-analyzer.js';

// ============= 接口定义 =============

/**
 * 不良预后类型
 */
export type AdverseOutcome =
  | '住院天数超均值'
  | '死亡'
  | '再入院'
  | '未愈';

/**
 * 关联后的完整记录
 */
export interface LinkedRecord {
  record: CriticalValueRecord;
  segmentedRecord: SegmentedRecord;
  outcome: {
    patientId: string;
    admissionDays: number;
    admissionDiagnosis: string;
    dischargeOutcome: '治愈' | '好转' | '未愈' | '死亡' | '其他';
  };
  // 计算字段
  totalSilenceMinutes: number;
  t1Minutes: number;
  t2Minutes: number;
  t3Minutes: number;
  admissionDays: number;
  hasAdverseOutcome: boolean;
  adverseOutcomes: AdverseOutcome[];
}

/**
 * 风险等级
 */
export type RiskLevel = 'high' | 'medium' | 'low';

/**
 * 风险模式（高风险特征组合）
 */
export interface RiskPattern {
  deptCode: string;
  testItem: string;
  riskLevel: RiskLevel;
  recordCount: number;
  adverseOutcomeRatio: number;
  avgSilenceMinutes: number;
  description: string;
}

/**
 * 相关性分析结果
 */
export interface CorrelationResult {
  // 沉默时间与不良预后的点二列相关系数
  correlationCoefficient: number;
  // p值（简化版本不计算精确p值）
  pValueApproximate: string;
  // 统计摘要
  summary: {
    totalRecords: number;
    linkedRecords: number;
    highRiskRecords: number;
    mediumRiskRecords: number;
    lowRiskRecords: number;
    adverseOutcomeCount: number;
    adverseOutcomeRatio: number;
  };
  // 按风险等级分组的预后对比
  riskGroupStats: {
    highRisk: {
      count: number;
      adverseRatio: number;
      avgSilenceMinutes: number;
    };
    mediumRisk: {
      count: number;
      adverseRatio: number;
      avgSilenceMinutes: number;
    };
    lowRisk: {
      count: number;
      adverseRatio: number;
      avgSilenceMinutes: number;
    };
  };
}

/**
 * 阈值配置
 */
export interface CorrelationThresholds {
  // 住院天数超均值阈值（倍数）
  admissionDaysThreshold: number;
  // 高风险沉默时间阈值（分钟）
  highRiskSilenceMinutes: number;
  // 中风险沉默时间阈值（分钟）
  mediumRiskSilenceMinutes: number;
}

/**
 * 关联分析结果
 */
export interface CorrelationAnalysis {
  linkedRecords: LinkedRecord[];
  correlationResult: CorrelationResult;
  riskPatterns: RiskPattern[];
  // 平均住院天数（用于判断是否超均值）
  avgAdmissionDays: number;
}

// ============= 默认阈值 =============

export const DEFAULT_CORRELATION_THRESHOLDS: CorrelationThresholds = {
  admissionDaysThreshold: 1.2,  // 住院天数超过均值20%视为异常
  highRiskSilenceMinutes: 120, // 总沉默时间超过120分钟为高风险
  mediumRiskSilenceMinutes: 60, // 总沉默时间超过60分钟为中风险
};

// ============= 核心函数 =============

/**
 * 将危急值记录与预后记录按 patientId 关联
 */
export function joinRecords(
  cvRecords: CriticalValueRecord[],
  outcomeRecords: PatientOutcomeRecord[]
): LinkedRecord[] {
  // 建立预后记录的索引
  const outcomeMap = new Map<string, PatientOutcomeRecord>();
  for (const outcome of outcomeRecords) {
    outcomeMap.set(outcome.patientId, outcome);
  }

  const linkedRecords: LinkedRecord[] = [];
  const unlinkedCount = { cv: 0, outcome: 0 };

  for (const cvRecord of cvRecords) {
    const outcome = outcomeMap.get(cvRecord.patientId);
    if (!outcome) {
      unlinkedCount.cv++;
      continue;
    }

    // 计算沉默时间
    const t1Minutes = Math.round(
      (cvRecord.emitTime.getTime() - cvRecord.auditTime.getTime()) / (1000 * 60)
    );
    const t2Minutes = Math.round(
      (cvRecord.receiveTime.getTime() - cvRecord.emitTime.getTime()) / (1000 * 60)
    );
    const t3Minutes = Math.round(
      (cvRecord.confirmTime.getTime() - cvRecord.receiveTime.getTime()) / (1000 * 60)
    );
    const totalSilenceMinutes = t1Minutes + t2Minutes + t3Minutes;

    // 判断不良预后
    const adverseOutcomes = getAdverseOutcomes(outcome, 0); // 平均值待后续填充

    linkedRecords.push({
      record: cvRecord,
      segmentedRecord: {
        record: cvRecord,
        segments: [
          { name: 'T1' as const, label: '审核→发出（检验科内）', startTime: cvRecord.auditTime, endTime: cvRecord.emitTime, durationMinutes: t1Minutes },
          { name: 'T2' as const, label: '发出→接收（通知链路）', startTime: cvRecord.emitTime, endTime: cvRecord.receiveTime, durationMinutes: t2Minutes },
          { name: 'T3' as const, label: '接收→确认（临床响应）', startTime: cvRecord.receiveTime, endTime: cvRecord.confirmTime, durationMinutes: t3Minutes },
        ],
        totalMinutes: totalSilenceMinutes,
        hasAnomaly: false,
        anomalySegments: [],
      },
      outcome: {
        patientId: outcome.patientId,
        admissionDays: outcome.admissionDays,
        admissionDiagnosis: outcome.admissionDiagnosis,
        dischargeOutcome: outcome.dischargeOutcome,
      },
      totalSilenceMinutes,
      t1Minutes,
      t2Minutes,
      t3Minutes,
      admissionDays: outcome.admissionDays,
      hasAdverseOutcome: adverseOutcomes.length > 0,
      adverseOutcomes,
    });
  }

  if (unlinkedCount.cv > 0) {
    console.warn(`⚠️  有 ${unlinkedCount.cv} 条危急值记录未能关联到预后数据`);
  }

  return linkedRecords;
}

/**
 * 获取患者的不良预后列表
 */
function getAdverseOutcomes(
  outcome: PatientOutcomeRecord,
  avgAdmissionDays: number
): AdverseOutcome[] {
  const adverseOutcomes: AdverseOutcome[] = [];

  // 住院天数超均值
  if (avgAdmissionDays > 0 && outcome.admissionDays > avgAdmissionDays * 1.2) {
    adverseOutcomes.push('住院天数超均值');
  }

  // 死亡
  if (outcome.dischargeOutcome === '死亡') {
    adverseOutcomes.push('死亡');
  }

  // 未愈
  if (outcome.dischargeOutcome === '未愈') {
    adverseOutcomes.push('未愈');
  }

  return adverseOutcomes;
}

/**
 * 风险分类：基于沉默时间和预后综合评级
 */
export function classifyRisk(
  record: LinkedRecord,
  thresholds: CorrelationThresholds = DEFAULT_CORRELATION_THRESHOLDS
): RiskLevel {
  // 高风险条件：
  // 1. 总沉默时间超过高风险阈值
  // 2. 存在死亡或未愈预后
  // 3. 住院天数严重超均值
  if (
    record.totalSilenceMinutes > thresholds.highRiskSilenceMinutes ||
    record.outcome.dischargeOutcome === '死亡' ||
    record.outcome.dischargeOutcome === '未愈' ||
    (record.admissionDays > 0 && record.admissionDays > record.totalSilenceMinutes * 2)
  ) {
    return 'high';
  }

  // 中风险条件：
  // 1. 总沉默时间超过中风险阈值
  // 2. 沉默时间超过任意一段阈值（已在 segmentedRecord 中标记）
  if (
    record.totalSilenceMinutes > thresholds.mediumRiskSilenceMinutes ||
    record.segmentedRecord.hasAnomaly
  ) {
    return 'medium';
  }

  return 'low';
}

/**
 * 计算沉默时间与不良预后的相关性（点二列相关）
 * r = (M1 - M0) / SD * sqrt(p * (1-p))
 * 其中 M1 = 不良预后组的平均沉默时间
 *      M0 = 良好预后组的平均沉默时间
 *      SD = 全体标准差
 *      p = 不良预后比例
 */
export function computeCorrelation(linkedRecords: LinkedRecord[]): CorrelationResult {
  if (linkedRecords.length === 0) {
    return {
      correlationCoefficient: 0,
      pValueApproximate: 'N/A',
      summary: {
        totalRecords: 0,
        linkedRecords: 0,
        highRiskRecords: 0,
        mediumRiskRecords: 0,
        lowRiskRecords: 0,
        adverseOutcomeCount: 0,
        adverseOutcomeRatio: 0,
      },
      riskGroupStats: {
        highRisk: { count: 0, adverseRatio: 0, avgSilenceMinutes: 0 },
        mediumRisk: { count: 0, adverseRatio: 0, avgSilenceMinutes: 0 },
        lowRisk: { count: 0, adverseRatio: 0, avgSilenceMinutes: 0 },
      },
    };
  }

  // 分组统计
  const highRiskRecords: LinkedRecord[] = [];
  const mediumRiskRecords: LinkedRecord[] = [];
  const lowRiskRecords: LinkedRecord[] = [];

  for (const record of linkedRecords) {
    const risk = classifyRisk(record);
    if (risk === 'high') highRiskRecords.push(record);
    else if (risk === 'medium') mediumRiskRecords.push(record);
    else lowRiskRecords.push(record);
  }

  // 计算相关性（点二列相关）
  const allSilenceMinutes = linkedRecords.map(r => r.totalSilenceMinutes);
  const allMean = allSilenceMinutes.reduce((a, b) => a + b, 0) / allSilenceMinutes.length;
  const allVariance = allSilenceMinutes.reduce((sum, val) => sum + Math.pow(val - allMean, 2), 0) / allSilenceMinutes.length;
  const allSD = Math.sqrt(allVariance);

  // 不良预后组 vs 良好预后组
  const adverseRecords = linkedRecords.filter(r => r.hasAdverseOutcome);
  const normalRecords = linkedRecords.filter(r => !r.hasAdverseOutcome);

  const m1 = adverseRecords.length > 0
    ? adverseRecords.reduce((sum, r) => sum + r.totalSilenceMinutes, 0) / adverseRecords.length
    : 0;
  const m0 = normalRecords.length > 0
    ? normalRecords.reduce((sum, r) => sum + r.totalSilenceMinutes, 0) / normalRecords.length
    : 0;

  const p = adverseRecords.length / linkedRecords.length;

  // 点二列相关系数
  let r = 0;
  if (allSD > 0 && p > 0 && p < 1) {
    r = ((m1 - m0) / allSD) * Math.sqrt(p * (1 - p));
  }

  // 风险组统计
  const highRiskAdverse = highRiskRecords.filter(r => r.hasAdverseOutcome).length;
  const mediumRiskAdverse = mediumRiskRecords.filter(r => r.hasAdverseOutcome).length;
  const lowRiskAdverse = lowRiskRecords.filter(r => r.hasAdverseOutcome).length;

  const riskGroupStats = {
    highRisk: {
      count: highRiskRecords.length,
      adverseRatio: highRiskRecords.length > 0 ? highRiskAdverse / highRiskRecords.length : 0,
      avgSilenceMinutes: highRiskRecords.length > 0
        ? highRiskRecords.reduce((sum, r) => sum + r.totalSilenceMinutes, 0) / highRiskRecords.length
        : 0,
    },
    mediumRisk: {
      count: mediumRiskRecords.length,
      adverseRatio: mediumRiskRecords.length > 0 ? mediumRiskAdverse / mediumRiskRecords.length : 0,
      avgSilenceMinutes: mediumRiskRecords.length > 0
        ? mediumRiskRecords.reduce((sum, r) => sum + r.totalSilenceMinutes, 0) / mediumRiskRecords.length
        : 0,
    },
    lowRisk: {
      count: lowRiskRecords.length,
      adverseRatio: lowRiskRecords.length > 0 ? lowRiskAdverse / lowRiskRecords.length : 0,
      avgSilenceMinutes: lowRiskRecords.length > 0
        ? lowRiskRecords.reduce((sum, r) => sum + r.totalSilenceMinutes, 0) / lowRiskRecords.length
        : 0,
    },
  };

  // 简化p值估算（基于相关系数绝对值的粗略估算）
  let pValueApprox = 'N/A';
  const absR = Math.abs(r);
  if (absR > 0.5) pValueApprox = 'p < 0.01';
  else if (absR > 0.3) pValueApprox = 'p < 0.05';
  else if (absR > 0.1) pValueApprox = 'p < 0.10';
  else pValueApprox = 'p >= 0.10';

  return {
    correlationCoefficient: Math.round(r * 1000) / 1000,
    pValueApproximate: pValueApprox,
    summary: {
      totalRecords: linkedRecords.length,
      linkedRecords: linkedRecords.length,
      highRiskRecords: highRiskRecords.length,
      mediumRiskRecords: mediumRiskRecords.length,
      lowRiskRecords: lowRiskRecords.length,
      adverseOutcomeCount: adverseRecords.length,
      adverseOutcomeRatio: Math.round((adverseRecords.length / linkedRecords.length) * 1000) / 10,
    },
    riskGroupStats,
  };
}

/**
 * 发现高风险沉默特征模式
 */
export function findHighRiskPatterns(linkedRecords: LinkedRecord[]): RiskPattern[] {
  // 按科室+检验项目分组
  const deptTestMap = new Map<string, LinkedRecord[]>();

  for (const record of linkedRecords) {
    const key = `${record.record.deptCode}||${record.record.testItem}`;
    if (!deptTestMap.has(key)) {
      deptTestMap.set(key, []);
    }
    deptTestMap.get(key)!.push(record);
  }

  const patterns: RiskPattern[] = [];

  for (const [key, records] of deptTestMap) {
    const [deptCode, testItem] = key.split('||');

    // 计算该组合的风险统计
    const adverseCount = records.filter(r => r.hasAdverseOutcome).length;
    const adverseRatio = adverseCount / records.length;
    const avgSilence = records.reduce((sum, r) => sum + r.totalSilenceMinutes, 0) / records.length;

    // 风险等级
    let riskLevel: RiskLevel;
    if (adverseRatio > 0.3 || avgSilence > 120) {
      riskLevel = 'high';
    } else if (adverseRatio > 0.15 || avgSilence > 60) {
      riskLevel = 'medium';
    } else {
      riskLevel = 'low';
    }

    // 只报告中风险及以上的模式
    if (riskLevel !== 'low') {
      let description = '';
      if (riskLevel === 'high') {
        description = `高风险科室-项目组合：${deptCode} + ${testItem}，不良预后率${(adverseRatio * 100).toFixed(1)}%，平均沉默时间${avgSilence.toFixed(0)}分钟`;
      } else {
        description = `中风险科室-项目组合：${deptCode} + ${testItem}，不良预后率${(adverseRatio * 100).toFixed(1)}%，平均沉默时间${avgSilence.toFixed(0)}分钟`;
      }

      patterns.push({
        deptCode,
        testItem,
        riskLevel,
        recordCount: records.length,
        adverseOutcomeRatio: Math.round(adverseRatio * 1000) / 10,
        avgSilenceMinutes: Math.round(avgSilence * 10) / 10,
        description,
      });
    }
  }

  // 按风险等级和不良预后率降序排列
  return patterns.sort((a, b) => {
    if (a.riskLevel !== b.riskLevel) {
      const order = { high: 0, medium: 1, low: 2 };
      return order[a.riskLevel] - order[b.riskLevel];
    }
    return b.adverseOutcomeRatio - a.adverseOutcomeRatio;
  });
}

/**
 * 更新记录的不良预后判断（基于实际计算的平均住院天数）
 */
function updateAdverseOutcomes(records: LinkedRecord[], avgAdmissionDays: number): LinkedRecord[] {
  for (const record of records) {
    const adverseOutcomes: AdverseOutcome[] = [];

    if (avgAdmissionDays > 0 && record.admissionDays > avgAdmissionDays * 1.2) {
      adverseOutcomes.push('住院天数超均值');
    }
    if (record.outcome.dischargeOutcome === '死亡') {
      adverseOutcomes.push('死亡');
    }
    if (record.outcome.dischargeOutcome === '未愈') {
      adverseOutcomes.push('未愈');
    }

    // 注意：这里直接修改了已有对象
    record.adverseOutcomes = adverseOutcomes;
    record.hasAdverseOutcome = adverseOutcomes.length > 0;
  }

  return records;
}

/**
 * 高风险患者筛选条件
 */
export interface HighRiskPatientFilters {
  /** 按科室筛选 */
  deptCode?: string;
  /** 最小沉默时间（分钟） */
  minSilenceMinutes?: number;
  /** 最大沉默时间（分钟） */
  maxSilenceMinutes?: number;
  /** 风险等级筛选 */
  riskLevel?: RiskLevel;
  /** 不良预后类型筛选 */
  adverseOutcomeType?: AdverseOutcome;
  /** 开始时间 */
  startTime?: Date;
  /** 结束时间 */
  endTime?: Date;
}

/**
 * 高风险患者详情
 */
export interface HighRiskPatient {
  patientId: string;
  deptCode: string;
  testItem: string;
  auditTime: Date;
  totalSilenceMinutes: number;
  t1Minutes: number;
  t2Minutes: number;
  t3Minutes: number;
  riskLevel: RiskLevel;
  adverseOutcomes: AdverseOutcome[];
  admissionDays: number;
  dischargeOutcome: string;
  admissionDiagnosis: string;
}

/**
 * 筛选高风险患者
 */
export function filterHighRiskPatients(
  linkedRecords: LinkedRecord[],
  filters?: HighRiskPatientFilters
): HighRiskPatient[] {
  let results = [...linkedRecords];

  // 按风险等级筛选（只保留高风险和中风险）
  if (filters?.riskLevel) {
    results = results.filter(r => classifyRisk(r) === filters.riskLevel);
  } else {
    // 默认只显示高风险和中风险患者
    results = results.filter(r => classifyRisk(r) !== 'low');
  }

  // 按科室筛选
  if (filters?.deptCode) {
    results = results.filter(r => r.record.deptCode === filters.deptCode);
  }

  // 按沉默时间范围筛选
  if (filters?.minSilenceMinutes !== undefined) {
    results = results.filter(r => r.totalSilenceMinutes >= filters.minSilenceMinutes!);
  }
  if (filters?.maxSilenceMinutes !== undefined) {
    results = results.filter(r => r.totalSilenceMinutes <= filters.maxSilenceMinutes!);
  }

  // 按不良预后类型筛选
  if (filters?.adverseOutcomeType) {
    results = results.filter(r => r.adverseOutcomes.includes(filters.adverseOutcomeType!));
  }

  // 按时间范围筛选（基于审核时间）
  if (filters?.startTime) {
    results = results.filter(r => r.record.auditTime >= filters.startTime!);
  }
  if (filters?.endTime) {
    results = results.filter(r => r.record.auditTime <= filters.endTime!);
  }

  // 转换为 HighRiskPatient 格式
  return results.map(r => ({
    patientId: r.record.patientId,
    deptCode: r.record.deptCode,
    testItem: r.record.testItem,
    auditTime: r.record.auditTime,
    totalSilenceMinutes: r.totalSilenceMinutes,
    t1Minutes: r.t1Minutes,
    t2Minutes: r.t2Minutes,
    t3Minutes: r.t3Minutes,
    riskLevel: classifyRisk(r),
    adverseOutcomes: r.adverseOutcomes,
    admissionDays: r.admissionDays,
    dischargeOutcome: r.outcome.dischargeOutcome,
    admissionDiagnosis: r.outcome.admissionDiagnosis,
  }));
}

/**
 * 将高风险患者列表导出为 CSV 格式
 */
export function exportHighRiskPatientsToCSV(patients: HighRiskPatient[]): string {
  const headers = [
    '患者ID',
    '科室',
    '检验项目',
    '审核时间',
    '总沉默时间(分钟)',
    'T1(审核→发出)',
    'T2(发出→接收)',
    'T3(接收到确认)',
    '风险等级',
    '不良预后',
    '住院天数',
    '出院转归',
    '入院诊断',
  ];

  const rows = patients.map(p => [
    p.patientId,
    p.deptCode,
    p.testItem,
    formatDate(p.auditTime),
    p.totalSilenceMinutes.toString(),
    p.t1Minutes.toString(),
    p.t2Minutes.toString(),
    p.t3Minutes.toString(),
    p.riskLevel === 'high' ? '高风险' : '中风险',
    p.adverseOutcomes.join(';'),
    p.admissionDays.toString(),
    p.dischargeOutcome,
    p.admissionDiagnosis,
  ]);

  // CSV 转义
  const escapeCell = (cell: string) => {
    if (cell.includes(',') || cell.includes('"') || cell.includes('\n')) {
      return `"${cell.replace(/"/g, '""')}"`;
    }
    return cell;
  };

  return [
    headers.map(escapeCell).join(','),
    ...rows.map(row => row.map(escapeCell).join(',')),
  ].join('\n');
}

function formatDate(date: Date): string {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

/**
 * 执行完整的关联分析
 */
export function correlateOutcomes(
  cvRecords: CriticalValueRecord[],
  outcomeRecords: PatientOutcomeRecord[]
): CorrelationAnalysis {
  // 1. 关联记录
  let linkedRecords = joinRecords(cvRecords, outcomeRecords);

  if (linkedRecords.length === 0) {
    return {
      linkedRecords: [],
      correlationResult: computeCorrelation([]),
      riskPatterns: [],
      avgAdmissionDays: 0,
    };
  }

  // 2. 计算平均住院天数
  const totalDays = linkedRecords.reduce((sum, r) => sum + r.admissionDays, 0);
  const avgAdmissionDays = totalDays / linkedRecords.length;

  // 3. 更新不良预后判断
  linkedRecords = updateAdverseOutcomes(linkedRecords, avgAdmissionDays);

  // 4. 计算相关性
  const correlationResult = computeCorrelation(linkedRecords);

  // 5. 发现高风险模式
  const riskPatterns = findHighRiskPatterns(linkedRecords);

  return {
    linkedRecords,
    correlationResult,
    riskPatterns,
    avgAdmissionDays: Math.round(avgAdmissionDays * 10) / 10,
  };
}
