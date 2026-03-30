/**
 * 趋势分析模块 - 支持多月份数据对比和趋势分析
 *
 * 功能：
 * - 加载多个月份的危急值数据
 * - 计算月度沉默时间趋势
 * - 识别改善和恶化的科室
 */

import type { CriticalValueRecord } from './data-loader.js';
import type {
  SegmentedRecord,
  SegmentStats,
  DeptSilenceStats,
  ThresholdConfig,
} from './silence-analyzer.js';
import { analyzeSilenceTime, computeSegments } from './silence-analyzer.js';

// ============= 接口定义 =============

/**
 * 月度数据
 */
export interface MonthlyData {
  month: string;  // 格式: YYYY-MM
  label: string;  // 显示标签: 2024年1月
  cvRecords: CriticalValueRecord[];
  segmentedRecords: SegmentedRecord[];
  statistics: {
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
  };
  deptStats: DeptSilenceStats[];
}

/**
 * 趋势数据
 */
export interface TrendData {
  monthlyData: MonthlyData[];
  // 月度均值趋势（用于折线图）
  t1MeanTrend: { month: string; label: string; value: number }[];
  t2MeanTrend: { month: string; label: string; value: number }[];
  t3MeanTrend: { month: string; label: string; value: number }[];
  overallMeanTrend: { month: string; label: string; value: number }[];
  // 月度超时率趋势
  t1OvertimeTrend: { month: string; label: string; value: number }[];
  t2OvertimeTrend: { month: string; label: string; value: number }[];
  t3OvertimeTrend: { month: string; label: string; value: number }[];
  overallOvertimeTrend: { month: string; label: string; value: number }[];
}

/**
 * 科室趋势变化
 */
export interface DeptTrendChange {
  deptCode: string;
  firstMonth: string;
  lastMonth: string;
  firstMonthMean: number;
  lastMonthMean: number;
  changeAmount: number;  // 变化量（分钟）
  changeRatio: number;  // 变化率（百分比）
  trend: 'improving' | 'worsening' | 'stable';
}

/**
 * 改善/恶化排行榜
 */
export interface DeptTrendRanking {
  mostImproved: DeptTrendChange[];  // 改善最多
  mostWorsened: DeptTrendChange[]; // 恶化最多
}

// ============= 核心函数 =============

/**
 * 从文件路径提取月份标识
 */
function extractMonthFromPath(filePath: string): string {
  // 尝试从文件名提取月份，如 data/cv-2024-01.csv -> 2024-01
  const patterns = [
    /(\d{4}-\d{2})/,
    /(\d{4})\D(\d{2})/,
  ];

  for (const pattern of patterns) {
    const match = filePath.match(pattern);
    if (match) {
      return match[1];
    }
  }

  // 无法提取时使用文件修改时间或其他方式
  return new Date().toISOString().slice(0, 7);
}

/**
 * 格式化月份标签
 */
function formatMonthLabel(month: string): string {
  const [year, monthNum] = month.split('-');
  return `${year}年${parseInt(monthNum)}月`;
}

/**
 * 将月份字符串数组排序（chronological order）
 */
function sortMonths(months: string[]): string[] {
  return [...months].sort((a, b) => a.localeCompare(b));
}

/**
 * 加载并分析单月数据
 */
export function loadMonthlyData(
  cvRecords: CriticalValueRecord[],
  month: string,
  thresholds: ThresholdConfig
): MonthlyData {
  const label = formatMonthLabel(month);

  // 分析沉默时间
  const analysis = analyzeSilenceTime(cvRecords, thresholds);

  return {
    month,
    label,
    cvRecords,
    segmentedRecords: analysis.segmentedRecords,
    statistics: analysis.statistics,
    deptStats: analysis.deptStats,
  };
}

/**
 * 从多个月份的危急值数据加载月度数据
 */
export function loadMonthlyDataFromRecords(
  monthlyRecords: { month: string; records: CriticalValueRecord[] }[],
  thresholds: ThresholdConfig
): MonthlyData[] {
  return monthlyRecords.map(({ month, records }) =>
    loadMonthlyData(records, month, thresholds)
  );
}

/**
 * 计算趋势数据
 */
export function computeTrend(monthlyData: MonthlyData[]): TrendData {
  // 按月份排序
  const sortedData = [...monthlyData].sort((a, b) => a.month.localeCompare(b.month));

  // 月度均值趋势
  const t1MeanTrend = sortedData.map(d => ({
    month: d.month,
    label: d.label,
    value: d.statistics.t1.mean,
  }));

  const t2MeanTrend = sortedData.map(d => ({
    month: d.month,
    label: d.label,
    value: d.statistics.t2.mean,
  }));

  const t3MeanTrend = sortedData.map(d => ({
    month: d.month,
    label: d.label,
    value: d.statistics.t3.mean,
  }));

  const overallMeanTrend = sortedData.map(d => ({
    month: d.month,
    label: d.label,
    value: d.statistics.overall.mean,
  }));

  // 月度超时率趋势
  const t1OvertimeTrend = sortedData.map(d => ({
    month: d.month,
    label: d.label,
    value: d.statistics.t1.overtimeRatio,
  }));

  const t2OvertimeTrend = sortedData.map(d => ({
    month: d.month,
    label: d.label,
    value: d.statistics.t2.overtimeRatio,
  }));

  const t3OvertimeTrend = sortedData.map(d => ({
    month: d.month,
    label: d.label,
    value: d.statistics.t3.overtimeRatio,
  }));

  const overallOvertimeTrend = sortedData.map(d => ({
    month: d.month,
    label: d.label,
    value: d.statistics.overall.overtimeRatio,
  }));

  return {
    monthlyData: sortedData,
    t1MeanTrend,
    t2MeanTrend,
    t3MeanTrend,
    overallMeanTrend,
    t1OvertimeTrend,
    t2OvertimeTrend,
    t3OvertimeTrend,
    overallOvertimeTrend,
  };
}

/**
 * 计算科室趋势变化
 */
export function computeDeptTrendChange(
  monthlyData: MonthlyData[],
  limit: number = 5
): DeptTrendRanking {
  if (monthlyData.length < 2) {
    return { mostImproved: [], mostWorsened: [] };
  }

  // 按月份排序
  const sortedData = [...monthlyData].sort((a, b) => a.month.localeCompare(b.month));
  const firstMonthData = sortedData[0];
  const lastMonthData = sortedData[sortedData.length - 1];

  // 收集所有科室
  const allDepts = new Set<string>();
  for (const data of sortedData) {
    for (const dept of data.deptStats) {
      allDepts.add(dept.deptCode);
    }
  }

  // 计算每个科室的趋势变化
  const deptChanges: DeptTrendChange[] = [];

  for (const deptCode of allDepts) {
    const firstMonthDept = firstMonthData.deptStats.find(d => d.deptCode === deptCode);
    const lastMonthDept = lastMonthData.deptStats.find(d => d.deptCode === deptCode);

    if (!firstMonthDept || !lastMonthDept) continue;

    const firstMonthMean = firstMonthDept.overallStats.mean;
    const lastMonthMean = lastMonthDept.overallStats.mean;
    const changeAmount = lastMonthMean - firstMonthMean;
    const changeRatio = firstMonthMean > 0 ? (changeAmount / firstMonthMean) * 100 : 0;

    // 判断趋势：沉默时间减少 = 改善，增加 = 恶化
    let trend: 'improving' | 'worsening' | 'stable';
    if (changeAmount < -5) {
      trend = 'improving';  // 减少超过5分钟
    } else if (changeAmount > 5) {
      trend = 'worsening';  // 增加超过5分钟
    } else {
      trend = 'stable';
    }

    deptChanges.push({
      deptCode,
      firstMonth: firstMonthData.label,
      lastMonth: lastMonthData.label,
      firstMonthMean,
      lastMonthMean,
      changeAmount,
      changeRatio,
      trend,
    });
  }

  // 排序：改善最多的（负变化最多）在前，恶化的（正变化最多）在前
  const sortedByChange = [...deptChanges].sort((a, b) => a.changeAmount - b.changeAmount);

  const mostImproved = sortedByChange
    .filter(d => d.trend === 'improving')
    .slice(0, limit);

  const mostWorsened = sortedByChange
    .filter(d => d.trend === 'worsening')
    .sort((a, b) => b.changeAmount - a.changeAmount)
    .slice(0, limit);

  return { mostImproved, mostWorsened };
}

/**
 * 完整趋势分析入口函数
 */
export function analyzeTrend(
  monthlyRecords: { month: string; records: CriticalValueRecord[] }[],
  thresholds: ThresholdConfig
): {
  trendData: TrendData;
  deptTrendRanking: DeptTrendRanking;
} {
  // 加载月度数据
  const monthlyData = loadMonthlyDataFromRecords(monthlyRecords, thresholds);

  // 计算趋势
  const trendData = computeTrend(monthlyData);

  // 计算科室趋势变化
  const deptTrendRanking = computeDeptTrendChange(monthlyData);

  return { trendData, deptTrendRanking };
}
