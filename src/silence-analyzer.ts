/**
 * 沉默时间分段计算引擎
 *
 * 危急值流程四段沉默时间分析：
 * - T1: 审核到发出（检验科内）
 * - T2: 发出到接收（通知链路）
 * - T3: 接收到确认（临床响应）
 */

import type { CriticalValueRecord } from './data-loader.js';

// ============= 接口定义 =============

/**
 * 沉默时间段
 */
export interface SilenceSegment {
  name: 'T1' | 'T2' | 'T3';
  label: string;
  startTime: Date;
  endTime: Date;
  durationMinutes: number;
}

/**
 * 单个记录的分段结果
 */
export interface SegmentedRecord {
  record: CriticalValueRecord;
  segments: SilenceSegment[];
  totalMinutes: number;
  hasAnomaly: boolean;
  anomalySegments: ('T1' | 'T2' | 'T3')[];
}

/**
 * 分段统计量
 */
export interface SegmentStats {
  name: 'T1' | 'T2' | 'T3';
  label: string;
  count: number;
  validCount: number;
  mean: number;
  median: number;
  p90: number;
  min: number;
  max: number;
  overtimeCount: number;
  overtimeRatio: number;
}

/**
 * 超时异常记录
 */
export interface AnomalyRecord {
  record: CriticalValueRecord;
  segment: 'T1' | 'T2' | 'T3';
  durationMinutes: number;
  thresholdMinutes: number;
  overtimeMinutes: number;
}

/**
 * 科室沉默时间统计
 */
export interface DeptSilenceStats {
  deptCode: string;
  recordCount: number;
  validRecordCount: number;
  t1Stats: Omit<SegmentStats, 'name' | 'label'>;
  t2Stats: Omit<SegmentStats, 'name' | 'label'>;
  t3Stats: Omit<SegmentStats, 'name' | 'label'>;
  overallStats: {
    mean: number;
    median: number;
    p90: number;
    overtimeCount: number;
    overtimeRatio: number;
  };
}

/**
 * 检验项目沉默时间统计
 */
export interface TestItemStats {
  testItem: string;
  recordCount: number;
  validRecordCount: number;
  t1Stats: Omit<SegmentStats, 'name' | 'label'>;
  t2Stats: Omit<SegmentStats, 'name' | 'label'>;
  t3Stats: Omit<SegmentStats, 'name' | 'label'>;
  overallStats: {
    mean: number;
    median: number;
    p90: number;
    overtimeCount: number;
    overtimeRatio: number;
  };
}

/**
 * 超时阈值配置
 */
export interface ThresholdConfig {
  t1: number; // T1 超时阈值（分钟）
  t2: number; // T2 超时阈值（分钟）
  t3: number; // T3 超时阈值（分钟）
}

/**
 * 科室超时风险排行榜条目
 */
export interface DeptRanking {
  rank: number;
  deptCode: string;
  recordCount: number;
  avgSilenceMinutes: number;
  overtimeRatio: number;
  overtimeCount: number;
  riskLevel: 'high' | 'medium' | 'low';
}

/**
 * 检验项目超时风险排行榜条目
 */
export interface TestItemRanking {
  rank: number;
  testItem: string;
  recordCount: number;
  avgSilenceMinutes: number;
  overtimeRatio: number;
  overtimeCount: number;
  riskLevel: 'high' | 'medium' | 'low';
}

// ============= 默认阈值 =============

export const DEFAULT_THRESHOLDS: ThresholdConfig = {
  t1: 30,  // 审核到发出：30分钟
  t2: 15,  // 发出到接收：15分钟
  t3: 60,  // 接收到确认：60分钟
};

// ============= 核心计算函数 =============

/**
 * 计算单条记录的三段沉默时间
 */
export function computeSegments(
  record: CriticalValueRecord,
  thresholds: ThresholdConfig = DEFAULT_THRESHOLDS
): SegmentedRecord {
  const segments: SilenceSegment[] = [];

  // T1: 审核到发出（检验科内）
  const t1Duration = Math.round(
    (record.emitTime.getTime() - record.auditTime.getTime()) / (1000 * 60)
  );
  segments.push({
    name: 'T1',
    label: '审核→发出（检验科内）',
    startTime: record.auditTime,
    endTime: record.emitTime,
    durationMinutes: t1Duration,
  });

  // T2: 发出到接收（通知链路）
  const t2Duration = Math.round(
    (record.receiveTime.getTime() - record.emitTime.getTime()) / (1000 * 60)
  );
  segments.push({
    name: 'T2',
    label: '发出→接收（通知链路）',
    startTime: record.emitTime,
    endTime: record.receiveTime,
    durationMinutes: t2Duration,
  });

  // T3: 接收到确认（临床响应）
  const t3Duration = Math.round(
    (record.confirmTime.getTime() - record.receiveTime.getTime()) / (1000 * 60)
  );
  segments.push({
    name: 'T3',
    label: '接收→确认（临床响应）',
    startTime: record.receiveTime,
    endTime: record.confirmTime,
    durationMinutes: t3Duration,
  });

  // 检测异常段
  const anomalySegments: ('T1' | 'T2' | 'T3')[] = [];
  if (t1Duration > thresholds.t1) anomalySegments.push('T1');
  if (t2Duration > thresholds.t2) anomalySegments.push('T2');
  if (t3Duration > thresholds.t3) anomalySegments.push('T3');

  const totalMinutes = t1Duration + t2Duration + t3Duration;

  return {
    record,
    segments,
    totalMinutes,
    hasAnomaly: anomalySegments.length > 0,
    anomalySegments,
  };
}

/**
 * 计算单段的统计量
 */
function computeSingleSegmentStats(
  segments: SilenceSegment[],
  segmentName: 'T1' | 'T2' | 'T3',
  threshold: number
): SegmentStats {
  const labelMap: Record<'T1' | 'T2' | 'T3', string> = {
    T1: '审核→发出（检验科内）',
    T2: '发出→接收（通知链路）',
    T3: '接收→确认（临床响应）',
  };

  const durations = segments
    .filter(s => s.name === segmentName && s.durationMinutes >= 0)
    .map(s => s.durationMinutes);

  if (durations.length === 0) {
    return {
      name: segmentName,
      label: labelMap[segmentName],
      count: 0,
      validCount: 0,
      mean: 0,
      median: 0,
      p90: 0,
      min: 0,
      max: 0,
      overtimeCount: 0,
      overtimeRatio: 0,
    };
  }

  const sorted = [...durations].sort((a, b) => a - b);
  const count = durations.length;
  const sum = durations.reduce((a, b) => a + b, 0);
  const mean = sum / count;
  const median = count % 2 === 0
    ? (sorted[count / 2 - 1] + sorted[count / 2]) / 2
    : sorted[Math.floor(count / 2)];
  const p90Idx = Math.floor(count * 0.9);
  const p90 = sorted[p90Idx] ?? sorted[count - 1];
  const min = sorted[0];
  const max = sorted[count - 1];
  const overtimeCount = durations.filter(d => d > threshold).length;
  const overtimeRatio = overtimeCount / count;

  return {
    name: segmentName,
    label: labelMap[segmentName],
    count,
    validCount: count,
    mean: Math.round(mean * 10) / 10,
    median: Math.round(median * 10) / 10,
    p90: Math.round(p90 * 10) / 10,
    min,
    max,
    overtimeCount,
    overtimeRatio: Math.round(overtimeRatio * 1000) / 10, // 转为百分比
  };
}

/**
 * 计算三段沉默时间的统计量
 */
export function computeStatistics(
  segmentedRecords: SegmentedRecord[],
  thresholds: ThresholdConfig = DEFAULT_THRESHOLDS
): {
  t1: SegmentStats;
  t2: SegmentStats;
  t3: SegmentStats;
  overall: {
    mean: number;
    median: number;
    p90: number;
    overtimeCount: number;
    overtimeRatio: number;
  };
} {
  // 收集所有段的 durations
  const t1Segments = segmentedRecords.flatMap(r => r.segments.filter(s => s.name === 'T1'));
  const t2Segments = segmentedRecords.flatMap(r => r.segments.filter(s => s.name === 'T2'));
  const t3Segments = segmentedRecords.flatMap(r => r.segments.filter(s => s.name === 'T3'));

  const t1Stats = computeSingleSegmentStats(t1Segments, 'T1', thresholds.t1);
  const t2Stats = computeSingleSegmentStats(t2Segments, 'T2', thresholds.t2);
  const t3Stats = computeSingleSegmentStats(t3Segments, 'T3', thresholds.t3);

  // 总体统计
  const allDurations = segmentedRecords.map(r => r.totalMinutes).filter(d => d >= 0);
  if (allDurations.length > 0) {
    const sorted = [...allDurations].sort((a, b) => a - b);
    const count = allDurations.length;
    const sum = allDurations.reduce((a, b) => a + b, 0);
    const mean = sum / count;
    const median = count % 2 === 0
      ? (sorted[count / 2 - 1] + sorted[count / 2]) / 2
      : sorted[Math.floor(count / 2)];
    const p90Idx = Math.floor(count * 0.9);
    const p90 = sorted[p90Idx] ?? sorted[count - 1];
    const overtimeThreshold = thresholds.t1 + thresholds.t2 + thresholds.t3;
    const overtimeCount = allDurations.filter(d => d > overtimeThreshold).length;

    return {
      t1: t1Stats,
      t2: t2Stats,
      t3: t3Stats,
      overall: {
        mean: Math.round(mean * 10) / 10,
        median: Math.round(median * 10) / 10,
        p90: Math.round(p90 * 10) / 10,
        overtimeCount,
        overtimeRatio: Math.round((overtimeCount / count) * 1000) / 10,
      },
    };
  }

  return {
    t1: t1Stats,
    t2: t2Stats,
    t3: t3Stats,
    overall: { mean: 0, median: 0, p90: 0, overtimeCount: 0, overtimeRatio: 0 },
  };
}

/**
 * 检测超时异常记录
 */
export function detectAnomalies(
  segmentedRecords: SegmentedRecord[],
  thresholds: ThresholdConfig = DEFAULT_THRESHOLDS
): AnomalyRecord[] {
  const anomalies: AnomalyRecord[] = [];

  for (const segmented of segmentedRecords) {
    for (const segment of segmented.segments) {
      let threshold: number;
      if (segment.name === 'T1') threshold = thresholds.t1;
      else if (segment.name === 'T2') threshold = thresholds.t2;
      else threshold = thresholds.t3;

      if (segment.durationMinutes > threshold) {
        anomalies.push({
          record: segmented.record,
          segment: segment.name,
          durationMinutes: segment.durationMinutes,
          thresholdMinutes: threshold,
          overtimeMinutes: segment.durationMinutes - threshold,
        });
      }
    }
  }

  // 按超时分钟数降序排列
  return anomalies.sort((a, b) => b.overtimeMinutes - a.overtimeMinutes);
}

/**
 * 按科室聚合沉默时间统计
 */
export function aggregateByDept(
  segmentedRecords: SegmentedRecord[],
  thresholds: ThresholdConfig = DEFAULT_THRESHOLDS
): DeptSilenceStats[] {
  const deptMap = new Map<string, SegmentedRecord[]>();

  for (const segmented of segmentedRecords) {
    const dept = segmented.record.deptCode;
    if (!deptMap.has(dept)) {
      deptMap.set(dept, []);
    }
    deptMap.get(dept)!.push(segmented);
  }

  const results: DeptSilenceStats[] = [];

  for (const [deptCode, records] of deptMap) {
    const t1Stats = computeSingleSegmentStats(
      records.flatMap(r => r.segments.filter(s => s.name === 'T1')),
      'T1',
      thresholds.t1
    );
    const t2Stats = computeSingleSegmentStats(
      records.flatMap(r => r.segments.filter(s => s.name === 'T2')),
      'T2',
      thresholds.t2
    );
    const t3Stats = computeSingleSegmentStats(
      records.flatMap(r => r.segments.filter(s => s.name === 'T3')),
      'T3',
      thresholds.t3
    );

    const durations = records.map(r => r.totalMinutes).filter(d => d >= 0);
    const overallThreshold = thresholds.t1 + thresholds.t2 + thresholds.t3;
    const overtimeCount = durations.filter(d => d > overallThreshold).length;

    let overallMean = 0, overallMedian = 0, overallP90 = 0;
    if (durations.length > 0) {
      const sorted = [...durations].sort((a, b) => a - b);
      const count = durations.length;
      const sum = durations.reduce((a, b) => a + b, 0);
      overallMean = Math.round((sum / count) * 10) / 10;
      overallMedian = Math.round(
        (count % 2 === 0
          ? (sorted[count / 2 - 1] + sorted[count / 2]) / 2
          : sorted[Math.floor(count / 2)]) * 10
      ) / 10;
      const p90Idx = Math.floor(count * 0.9);
      overallP90 = Math.round((sorted[p90Idx] ?? sorted[count - 1]) * 10) / 10;
    }

    results.push({
      deptCode,
      recordCount: records.length,
      validRecordCount: durations.length,
      t1Stats: {
        count: t1Stats.count,
        validCount: t1Stats.validCount,
        mean: t1Stats.mean,
        median: t1Stats.median,
        p90: t1Stats.p90,
        min: t1Stats.min,
        max: t1Stats.max,
        overtimeCount: t1Stats.overtimeCount,
        overtimeRatio: t1Stats.overtimeRatio,
      },
      t2Stats: {
        count: t2Stats.count,
        validCount: t2Stats.validCount,
        mean: t2Stats.mean,
        median: t2Stats.median,
        p90: t2Stats.p90,
        min: t2Stats.min,
        max: t2Stats.max,
        overtimeCount: t2Stats.overtimeCount,
        overtimeRatio: t2Stats.overtimeRatio,
      },
      t3Stats: {
        count: t3Stats.count,
        validCount: t3Stats.validCount,
        mean: t3Stats.mean,
        median: t3Stats.median,
        p90: t3Stats.p90,
        min: t3Stats.min,
        max: t3Stats.max,
        overtimeCount: t3Stats.overtimeCount,
        overtimeRatio: t3Stats.overtimeRatio,
      },
      overallStats: {
        mean: overallMean,
        median: overallMedian,
        p90: overallP90,
        overtimeCount,
        overtimeRatio: Math.round((overtimeCount / durations.length) * 1000) / 10,
      },
    });
  }

  // 按总超时率降序排列
  return results.sort((a, b) => b.overallStats.overtimeRatio - a.overallStats.overtimeRatio);
}

/**
 * 按检验项目聚合沉默时间统计
 */
export function aggregateByTestItem(
  segmentedRecords: SegmentedRecord[],
  thresholds: ThresholdConfig = DEFAULT_THRESHOLDS
): TestItemStats[] {
  const testItemMap = new Map<string, SegmentedRecord[]>();

  for (const segmented of segmentedRecords) {
    const item = segmented.record.testItem;
    if (!testItemMap.has(item)) {
      testItemMap.set(item, []);
    }
    testItemMap.get(item)!.push(segmented);
  }

  const results: TestItemStats[] = [];

  for (const [testItem, records] of testItemMap) {
    const t1Stats = computeSingleSegmentStats(
      records.flatMap(r => r.segments.filter(s => s.name === 'T1')),
      'T1',
      thresholds.t1
    );
    const t2Stats = computeSingleSegmentStats(
      records.flatMap(r => r.segments.filter(s => s.name === 'T2')),
      'T2',
      thresholds.t2
    );
    const t3Stats = computeSingleSegmentStats(
      records.flatMap(r => r.segments.filter(s => s.name === 'T3')),
      'T3',
      thresholds.t3
    );

    const durations = records.map(r => r.totalMinutes).filter(d => d >= 0);
    const overallThreshold = thresholds.t1 + thresholds.t2 + thresholds.t3;
    const overtimeCount = durations.filter(d => d > overallThreshold).length;

    let overallMean = 0, overallMedian = 0, overallP90 = 0;
    if (durations.length > 0) {
      const sorted = [...durations].sort((a, b) => a - b);
      const count = durations.length;
      const sum = durations.reduce((a, b) => a + b, 0);
      overallMean = Math.round((sum / count) * 10) / 10;
      overallMedian = Math.round(
        (count % 2 === 0
          ? (sorted[count / 2 - 1] + sorted[count / 2]) / 2
          : sorted[Math.floor(count / 2)]) * 10
      ) / 10;
      const p90Idx = Math.floor(count * 0.9);
      overallP90 = Math.round((sorted[p90Idx] ?? sorted[count - 1]) * 10) / 10;
    }

    results.push({
      testItem,
      recordCount: records.length,
      validRecordCount: durations.length,
      t1Stats: {
        count: t1Stats.count,
        validCount: t1Stats.validCount,
        mean: t1Stats.mean,
        median: t1Stats.median,
        p90: t1Stats.p90,
        min: t1Stats.min,
        max: t1Stats.max,
        overtimeCount: t1Stats.overtimeCount,
        overtimeRatio: t1Stats.overtimeRatio,
      },
      t2Stats: {
        count: t2Stats.count,
        validCount: t2Stats.validCount,
        mean: t2Stats.mean,
        median: t2Stats.median,
        p90: t2Stats.p90,
        min: t2Stats.min,
        max: t2Stats.max,
        overtimeCount: t2Stats.overtimeCount,
        overtimeRatio: t2Stats.overtimeRatio,
      },
      t3Stats: {
        count: t3Stats.count,
        validCount: t3Stats.validCount,
        mean: t3Stats.mean,
        median: t3Stats.median,
        p90: t3Stats.p90,
        min: t3Stats.min,
        max: t3Stats.max,
        overtimeCount: t3Stats.overtimeCount,
        overtimeRatio: t3Stats.overtimeRatio,
      },
      overallStats: {
        mean: overallMean,
        median: overallMedian,
        p90: overallP90,
        overtimeCount,
        overtimeRatio: Math.round((overtimeCount / durations.length) * 1000) / 10,
      },
    });
  }

  // 按总超时率降序排列
  return results.sort((a, b) => b.overallStats.overtimeRatio - a.overallStats.overtimeRatio);
}

/**
 * 全量分析：对一批记录进行完整的沉默时间分析
 */
export function analyzeSilenceTime(
  records: CriticalValueRecord[],
  thresholds: ThresholdConfig = DEFAULT_THRESHOLDS
): {
  segmentedRecords: SegmentedRecord[];
  statistics: ReturnType<typeof computeStatistics>;
  anomalies: AnomalyRecord[];
  deptStats: DeptSilenceStats[];
  testItemStats: TestItemStats[];
} {
  // 1. 计算每条记录的分段
  const segmentedRecords = records.map(r => computeSegments(r, thresholds));

  // 2. 计算统计量
  const statistics = computeStatistics(segmentedRecords, thresholds);

  // 3. 检测异常
  const anomalies = detectAnomalies(segmentedRecords, thresholds);

  // 4. 按科室聚合
  const deptStats = aggregateByDept(segmentedRecords, thresholds);

  // 5. 按检验项目聚合
  const testItemStats = aggregateByTestItem(segmentedRecords, thresholds);

  return {
    segmentedRecords,
    statistics,
    anomalies,
    deptStats,
    testItemStats,
  };
}

// ============= 超时风险排行榜 =============

/**
 * 根据超时率判断风险等级
 */
function getRiskLevel(overtimeRatio: number): 'high' | 'medium' | 'low' {
  if (overtimeRatio > 30) return 'high';
  if (overtimeRatio > 15) return 'medium';
  return 'low';
}

/**
 * 计算科室超时风险排行榜
 * @param deptStats 科室统计数据（已按超时率降序排列）
 * @param limit 返回条数上限，默认 10
 */
export function computeDeptRanking(
  deptStats: DeptSilenceStats[],
  limit: number = 10
): DeptRanking[] {
  return deptStats.slice(0, limit).map((dept, index) => ({
    rank: index + 1,
    deptCode: dept.deptCode,
    recordCount: dept.recordCount,
    avgSilenceMinutes: dept.overallStats.mean,
    overtimeRatio: dept.overallStats.overtimeRatio,
    overtimeCount: dept.overallStats.overtimeCount,
    riskLevel: getRiskLevel(dept.overallStats.overtimeRatio),
  }));
}

/**
 * 计算检验项目超时风险排行榜
 * @param testItemStats 检验项目统计数据（已按超时率降序排列）
 * @param limit 返回条数上限，默认 10
 */
export function computeTestItemRanking(
  testItemStats: TestItemStats[],
  limit: number = 10
): TestItemRanking[] {
  return testItemStats.slice(0, limit).map((item, index) => ({
    rank: index + 1,
    testItem: item.testItem,
    recordCount: item.recordCount,
    avgSilenceMinutes: item.overallStats.mean,
    overtimeRatio: item.overallStats.overtimeRatio,
    overtimeCount: item.overallStats.overtimeCount,
    riskLevel: getRiskLevel(item.overallStats.overtimeRatio),
  }));
}
