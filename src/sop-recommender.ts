/**
 * SOP 整改建议生成模块
 *
 * 基于危急值沉默时间分析结果，生成针对性的整改建议，
 * 帮助医务科和质控科优化危急值响应流程。
 */

import type { AnalysisData } from './report-generator.js';
import type { SegmentStats, DeptSilenceStats, ThresholdConfig } from './silence-analyzer.js';

// ============= 接口定义 =============

/**
 * 整改建议严重程度
 */
export type RecommendationSeverity = 'critical' | 'high' | 'medium' | 'low';

/**
 * 单个整改建议
 */
export interface Recommendation {
  /** 目标科室（为空表示全院通用） */
  dept: string;
  /** 针对的环节 T1/T2/T3/整体 */
  segment: 'T1' | 'T2' | 'T3' | 'overall';
  /** 环节描述 */
  segmentLabel: string;
  /** 严重程度 */
  severity: RecommendationSeverity;
  /** 问题描述 */
  description: string;
  /** 具体整改措施 */
  actionItems: string[];
  /** 当前指标值 */
  currentValue?: number;
  /** 阈值 */
  threshold?: number;
}

/**
 * 环节分析结果
 */
interface SegmentAnalysis {
  name: 'T1' | 'T2' | 'T3';
  label: string;
  overtimeRatio: number;
  mean: number;
  threshold: number;
  isProblem: boolean;
  problemLevel: 'critical' | 'high' | 'medium' | 'low' | null;
}

// ============= 整改建议生成 =============

/**
 * 生成完整的整改建议列表
 */
export function generateRecommendations(analysisData: AnalysisData): Recommendation[] {
  const { statistics, deptStats, thresholds, deptRanking, testItemRanking } = analysisData;

  const recommendations: Recommendation[] = [];

  // 1. 分析各环节问题
  const segmentAnalysis = analyzeSegments(statistics, thresholds);
  const problemSegments = segmentAnalysis.filter(s => s.isProblem);

  // 2. 生成环节级整改建议
  for (const segment of problemSegments) {
    const segRecommendations = generateSegmentRecommendations(segment, thresholds);
    recommendations.push(...segRecommendations);
  }

  // 3. 生成科室级整改建议
  const problemDepts = deptStats.filter(d => d.overallStats.overtimeRatio > 20);
  for (const dept of problemDepts.slice(0, 5)) {
    const deptRecommendations = generateDeptRecommendations(dept, segmentAnalysis, thresholds);
    recommendations.push(...deptRecommendations);
  }

  // 4. 生成高风险检验项目建议
  const problemTestItems = testItemRanking.filter(t => t.overtimeRatio > 25).slice(0, 3);
  for (const testItem of problemTestItems) {
    const itemRecommendation = generateTestItemRecommendation(testItem, thresholds);
    recommendations.push(itemRecommendation);
  }

  // 5. 生成整体流程优化建议（当有多个环节存在问题时）
  if (problemSegments.length >= 2) {
    recommendations.push(generateOverallProcessRecommendation(segmentAnalysis, deptStats, thresholds));
  }

  // 按严重程度排序
  return sortBySeverity(recommendations);
}

/**
 * 分析各环节问题
 */
function analyzeSegments(
  statistics: AnalysisData['statistics'],
  thresholds: ThresholdConfig
): SegmentAnalysis[] {
  const segments: SegmentAnalysis[] = [
    {
      name: 'T1',
      label: '审核→发出（检验科内）',
      overtimeRatio: statistics.t1.overtimeRatio,
      mean: statistics.t1.mean,
      threshold: thresholds.t1,
      isProblem: false,
      problemLevel: null,
    },
    {
      name: 'T2',
      label: '发出→接收（通知链路）',
      overtimeRatio: statistics.t2.overtimeRatio,
      mean: statistics.t2.mean,
      threshold: thresholds.t2,
      isProblem: false,
      problemLevel: null,
    },
    {
      name: 'T3',
      label: '接收到确认（临床响应）',
      overtimeRatio: statistics.t3.overtimeRatio,
      mean: statistics.t3.mean,
      threshold: thresholds.t3,
      isProblem: false,
      problemLevel: null,
    },
  ];

  for (const segment of segments) {
    // 判断是否超时率过高
    const isOvertimeProblem = segment.overtimeRatio > 20;
    // 判断是否均值接近阈值（超过阈值的80%）
    const isMeanProblem = segment.mean > segment.threshold * 0.8;
    // 判断问题严重程度
    if (isOvertimeProblem || isMeanProblem) {
      segment.isProblem = true;
      if (segment.overtimeRatio > 40 || segment.mean > segment.threshold) {
        segment.problemLevel = 'critical';
      } else if (segment.overtimeRatio > 30 || segment.mean > segment.threshold * 0.9) {
        segment.problemLevel = 'high';
      } else if (segment.overtimeRatio > 20 || segment.mean > segment.threshold * 0.8) {
        segment.problemLevel = 'medium';
      } else {
        segment.problemLevel = 'low';
      }
    }
  }

  return segments;
}

/**
 * 生成环节级整改建议
 */
function generateSegmentRecommendations(
  segment: SegmentAnalysis,
  thresholds: ThresholdConfig
): Recommendation[] {
  const recommendations: Recommendation[] = [];

  if (segment.name === 'T1') {
    // T1: 审核到发出（检验科内）
    if (segment.problemLevel === 'critical' || segment.problemLevel === 'high') {
      recommendations.push({
        dept: '',
        segment: 'T1',
        segmentLabel: segment.label,
        severity: segment.problemLevel === 'critical' ? 'critical' : 'high',
        description: `T1环节（审核→发出）超时问题严重：超时率${segment.overtimeRatio}%，均值${segment.mean}min，超过阈值${segment.threshold}min`,
        actionItems: [
          '建议启用 LIS 系统自动审核功能，减少人工审核等待时间',
          '对危急值项目设置优先审核通道，确保异常结果第一时间处理',
          '建立检验科内部危急值复核机制，疑难结果当日完成复核',
          '增设夜间/节假日值班审核岗位，保证 24 小时响应',
        ],
        currentValue: segment.overtimeRatio,
        threshold: 20,
      });
    } else if (segment.problemLevel === 'medium' || segment.problemLevel === 'low') {
      recommendations.push({
        dept: '',
        segment: 'T1',
        segmentLabel: segment.label,
        severity: 'medium',
        description: `T1环节（审核→发出）存在优化空间：超时率${segment.overtimeRatio}%，建议持续监控`,
        actionItems: [
          '定期抽查 T1 环节处理时效，分析超时原因',
          '优化 LIS 系统审核界面，将危急值项目置顶显示',
          '建立超时提醒机制，超时自动推送至审核人员',
        ],
        currentValue: segment.overtimeRatio,
        threshold: 20,
      });
    }
  }

  if (segment.name === 'T2') {
    // T2: 发出到接收（通知链路）
    if (segment.problemLevel === 'critical' || segment.problemLevel === 'high') {
      recommendations.push({
        dept: '',
        segment: 'T2',
        segmentLabel: segment.label,
        severity: segment.problemLevel === 'critical' ? 'critical' : 'high',
        description: `T2环节（发出→接收）通知链路超时严重：超时率${segment.overtimeRatio}%，均值${segment.mean}min，超过阈值${segment.threshold}min`,
        actionItems: [
          '引入短信+电话双通道通知机制，确保临床第一时间接收',
          '部署危急值自动电话呼叫系统，未确认自动升级拨打科室值班电话',
          '在护士站增设危急值语音播报提醒装置',
          '建立临床科室危急值接收确认制度，要求接报后 5 分钟内确认',
        ],
        currentValue: segment.overtimeRatio,
        threshold: 15,
      });
    } else if (segment.problemLevel === 'medium' || segment.problemLevel === 'low') {
      recommendations.push({
        dept: '',
        segment: 'T2',
        segmentLabel: segment.label,
        severity: 'medium',
        description: `T2环节（发出→接收）通知链路存在改进空间：超时率${segment.overtimeRatio}%，建议优化通知流程`,
        actionItems: [
          '评估当前通知渠道的可靠性，考虑增设短信通知',
          '建立通知失败自动重试机制',
          '在护士站系统集成危急值弹窗提醒',
        ],
        currentValue: segment.overtimeRatio,
        threshold: 15,
      });
    }
  }

  if (segment.name === 'T3') {
    // T3: 接收到确认（临床响应）
    if (segment.problemLevel === 'critical' || segment.problemLevel === 'high') {
      recommendations.push({
        dept: '',
        segment: 'T3',
        segmentLabel: segment.label,
        severity: segment.problemLevel === 'critical' ? 'critical' : 'high',
        description: `T3环节（接收→确认）临床响应超时问题突出：超时率${segment.overtimeRatio}%，均值${segment.mean}min，超过阈值${segment.threshold}min`,
        actionItems: [
          '要求主治医师接报后 30 分钟内完成危急值确认和处理',
          '建立危急值处理绿色通道，简化审批流程',
          '将危急值处理纳入科室绩效考核指标',
          '对超时未确认情况自动提醒科室主任和医务科',
          '建议医务科组织临床科室学习危急值处理规范',
        ],
        currentValue: segment.overtimeRatio,
        threshold: 30,
      });
    } else if (segment.problemLevel === 'medium' || segment.problemLevel === 'low') {
      recommendations.push({
        dept: '',
        segment: 'T3',
        segmentLabel: segment.label,
        severity: 'medium',
        description: `T3环节（接收→确认）临床响应有待改进：超时率${segment.overtimeRatio}%，建议加强临床响应意识`,
        actionItems: [
          '通过院内培训强化临床对危急值重要性的认识',
          '将危急值处理时效纳入科室质量考核',
          '定期分析 T3 超时原因，针对性改进',
        ],
        currentValue: segment.overtimeRatio,
        threshold: 30,
      });
    }
  }

  return recommendations;
}

/**
 * 生成科室级整改建议
 */
function generateDeptRecommendations(
  dept: DeptSilenceStats,
  segmentAnalysis: SegmentAnalysis[],
  thresholds: ThresholdConfig
): Recommendation[] {
  const recommendations: Recommendation[] = [];

  // 找出该科室最突出的问题环节
  const t1Ratio = dept.t1Stats.overtimeRatio;
  const t2Ratio = dept.t2Stats.overtimeRatio;
  const t3Ratio = dept.t3Stats.overtimeRatio;
  const maxRatio = Math.max(t1Ratio, t2Ratio, t3Ratio);

  let focusSegment: SegmentAnalysis | undefined;
  if (maxRatio === t1Ratio) {
    focusSegment = segmentAnalysis.find(s => s.name === 'T1');
  } else if (maxRatio === t2Ratio) {
    focusSegment = segmentAnalysis.find(s => s.name === 'T2');
  } else {
    focusSegment = segmentAnalysis.find(s => s.name === 'T3');
  }

  const segmentLabel = focusSegment?.label || '未知环节';
  const severity: RecommendationSeverity = dept.overallStats.overtimeRatio > 40 ? 'critical' :
                                             dept.overallStats.overtimeRatio > 30 ? 'high' : 'medium';

  recommendations.push({
    dept: dept.deptCode,
    segment: focusSegment?.name || 'overall',
    segmentLabel: `${dept.deptCode} - ${segmentLabel}`,
    severity,
    description: `${dept.deptCode} 沉默时间超时率 ${dept.overallStats.overtimeRatio}%，均值 ${dept.overallStats.mean}min，其中 ${segmentLabel} 问题最突出`,
    actionItems: [
      `建议科室主任组织专题会议，分析 ${segmentLabel} 超时原因`,
      `制定科室危急值响应时效改进计划，明确责任人和改进时限`,
      `要求科室每月上报危急值处理情况，医务科跟踪督办`,
      `如持续无改善，建议纳入科室绩效考核扣分项`,
    ],
    currentValue: dept.overallStats.overtimeRatio,
    threshold: 20,
  });

  return recommendations;
}

/**
 * 生成检验项目级整改建议
 */
function generateTestItemRecommendation(
  testItem: { testItem: string; overtimeRatio: number; avgSilenceMinutes: number },
  thresholds: ThresholdConfig
): Recommendation {
  return {
    dept: '',
    segment: 'overall',
    segmentLabel: `检验项目: ${testItem.testItem}`,
    severity: testItem.overtimeRatio > 40 ? 'high' : 'medium',
    description: `${testItem.testItem} 相关危急值超时率 ${testItem.overtimeRatio}%，均值 ${testItem.avgSilenceMinutes}min，需要重点关注`,
    actionItems: [
      `对 ${testItem.testItem} 危急值建立专项处理流程`,
      `协调检验科与对应临床科室，建立该项目危急值处理专项沟通机制`,
      `分析该项目危急值超标原因，是否存在检测结果异常波动`,
    ],
    currentValue: testItem.overtimeRatio,
    threshold: 25,
  };
}

/**
 * 生成整体流程优化建议
 */
function generateOverallProcessRecommendation(
  segmentAnalysis: SegmentAnalysis[],
  deptStats: DeptSilenceStats[],
  thresholds: ThresholdConfig
): Recommendation {
  const problemSegmentLabels = segmentAnalysis
    .filter(s => s.isProblem)
    .map(s => s.label)
    .join('、');

  const avgOvertimeRatio = deptStats.length > 0
    ? deptStats.reduce((sum, d) => sum + d.overallStats.overtimeRatio, 0) / deptStats.length
    : 0;

  return {
    dept: '',
    segment: 'overall',
    segmentLabel: '全院整体流程',
    severity: avgOvertimeRatio > 30 ? 'critical' : avgOvertimeRatio > 20 ? 'high' : 'medium',
    description: `全院多个环节存在问题（${problemSegmentLabels}），整体超时率均值 ${avgOvertimeRatio.toFixed(1)}%，建议系统性改进`,
    actionItems: [
      '建议医务科牵头成立危急值管理专项小组，协调检验科、临床科室、信息科联动改进',
      '完善危急值全流程信息化追溯系统，实现从审核到确认全程监控',
      '每季度召开危急值管理质量分析会，通报典型案例和改进成效',
      '将危急值管理纳入医院等级评审和质量改进项目',
      '建议考察学习其他医院危急值管理先进经验',
    ],
    currentValue: avgOvertimeRatio,
    threshold: 20,
  };
}

/**
 * 按严重程度排序
 */
function sortBySeverity(recommendations: Recommendation[]): Recommendation[] {
  const severityOrder: Record<RecommendationSeverity, number> = {
    critical: 0,
    high: 1,
    medium: 2,
    low: 3,
  };

  return [...recommendations].sort((a, b) => {
    return severityOrder[a.severity] - severityOrder[b.severity];
  });
}

/**
 * 获取 Top N 整改建议
 */
export function getTopRecommendations(recommendations: Recommendation[], n: number = 3): Recommendation[] {
  return recommendations.slice(0, n);
}

/**
 * 格式化建议输出（用于 CLI）
 */
export function formatRecommendationForCLI(rec: Recommendation, index: number): string {
  const severityLabel: Record<RecommendationSeverity, string> = {
    critical: '🔴 严重',
    high: '🟠 高',
    medium: '🟡 中',
    low: '🟢 低',
  };

  const deptPart = rec.dept ? `[${rec.dept}] ` : '[全院] ';
  const lines = [
    `\n${index}. ${severityLabel[rec.severity]} ${deptPart}${rec.segmentLabel}`,
    `   问题: ${rec.description}`,
    `   整改措施:`,
    ...rec.actionItems.map(item => `   - ${item}`),
  ];

  return lines.join('\n');
}
