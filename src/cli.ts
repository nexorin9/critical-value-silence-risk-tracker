/**
 * CLI 入口 - 危急值沉默时间患者风险追踪器
 *
 * 使用方法:
 *   npx ts-node src/cli.ts --critical-value <file> --outcome <file> --output <file>
 *   npx ts-node src/cli.ts --critical-value data/sample-critical-values.csv --outcome data/sample-outcomes.csv --output data/report.html
 */

import minimist from 'minimist';
import fs from 'fs';
import path from 'path';
import {
  parseCriticalValueCSV,
  parseOutcomeCSV,
  type CriticalValueRecord,
  type PatientOutcomeRecord,
} from './data-loader.js';
import {
  analyzeSilenceTime,
  DEFAULT_THRESHOLDS,
  type ThresholdConfig,
  computeDeptRanking,
  computeTestItemRanking,
} from './silence-analyzer.js';
import { correlateOutcomes } from './outcome-correlator.js';
import { generateReport, type AnalysisData } from './report-generator.js';
import { generateSummary, isLLMAvailable, type LLMSummaryResult } from './llm-explainer.js';
import {
  analyzeTrend,
  type MonthlyData,
  type TrendData,
  type DeptTrendRanking,
} from './trend-analyzer.js';
import { generateTrendReport } from './report-generator.js';
import {
  generateRecommendations,
  getTopRecommendations,
  formatRecommendationForCLI,
  type Recommendation,
} from './sop-recommender.js';
import { checkDataQuality, formatDataQualityReport } from './data-quality-checker.js';

// ============= CLI 参数接口 =============

interface CLIArgs {
  criticalValue?: string;
  outcome?: string;
  output: string;
  config?: string;
  t1Threshold?: number;
  t2Threshold?: number;
  t3Threshold?: number;
  hospitalName?: string;
  help: boolean;
  // 多文件模式
  multi?: string[];
  // 多文件模式的预后文件（可选，单个预后文件或按月份对应的多个预后文件）
  multiOutcome?: string[];
}

// ============= 帮助文档 =============

const HELP_TEXT = `
危急值沉默时间患者风险追踪器 v1.0.0
================================================================================

【简介】
  危急值沉默时间患者风险追踪器 - 分析从检验审核到临床确认的危急值响应时间，
  关联患者不良预后，生成风险追踪报告，帮助医务科和感控科优化危急值响应流程。

【使用前准备】
  1. 准备危急值 CSV 文件（包含 patientId、科室、检验项目、四段时间戳）
  2. 准备患者预后 CSV 文件（包含 patientId、住院天数、出院转归等）
  3. 确保两个文件的 patientId 字段可以关联

================================================================================
【用法】

  单文件模式（标准分析）:
    npx ts-node src/cli.ts --critical-value <文件> --outcome <文件> --output <文件> [选项]

  多文件模式（趋势分析）:
    npx ts-node src/cli.ts --multi <文件1> [文件2...] --multi-outcome <文件1> [文件2...] --output <文件> [选项]

================================================================================
【必需参数】

  单文件模式:
    --critical-value <文件>    危急值 CSV 文件路径（必填）
    --outcome <文件>           患者预后 CSV 文件路径（必填）
    --output <文件>             输出 HTML 报告路径（必填）

  多文件模式:
    --multi <文件1> [文件2...]   多个月份的危急值 CSV 文件路径（至少2个文件）
    --multi-outcome <文件>       对应的患者预后 CSV 文件（数量需与 --multi 匹配）
    --output <文件>              输出 HTML 报告路径（必填）

================================================================================
【可选参数】

  --config <path>              自定义阈值配置文件路径（JSON格式）
                                示例: --config config/hospital-thresholds.json
                                可用此参数统一管理阈值，避免每次输入多个参数
                                优先级: CLI参数 > 配置文件 > 默认值

  --t1-threshold <分钟>        T1（审核→发出）超时阈值
                                默认: ${DEFAULT_THRESHOLDS.t1} 分钟
                                提示: 超过此值视为 T1 段超时

  --t2-threshold <分钟>        T2（发出→接收）超时阈值
                                默认: ${DEFAULT_THRESHOLDS.t2} 分钟
                                提示: 超过此值视为 T2 段超时

  --t3-threshold <分钟>        T3（接收到确认）超时阈值
                                默认: ${DEFAULT_THRESHOLDS.t3} 分钟
                                提示: 超过此值视为 T3 段超时

  --hospital-name <名称>       医院名称（显示在报告页眉）
                                默认: 某某医院

  --help, -h                   显示本帮助信息

================================================================================
【阈值配置文件格式】

  阈值配置文件为 JSON 格式，示例:

    {
      "t1": 30,
      "t2": 15,
      "t3": 60
    }

  各字段含义:
    t1: T1（审核→发出）超时阈值，单位：分钟
    t2: T2（发出→接收）超时阈值，单位：分钟
    t3: T3（接收到确认）超时阈值，单位：分钟

  提示: 可使用 config/default-thresholds.json 作为基础模板

================================================================================
【CSV 文件格式要求】

  危急值 CSV 必须包含以下列（列名大小写不敏感）:
    ┌────────────────┬────────────────────────────────────────────────────┐
    │ 列名            │ 说明                                                │
    ├────────────────┼────────────────────────────────────────────────────┤
    │ patientId       │ 患者唯一标识（用于与预后数据关联）                   │
    │ deptCode        │ 科室代码                                             │
    │ testItem        │ 检验项目名称                                         │
    │ auditTime       │ 检验审核时间                                         │
    │ emitTime        │ 结果发出时间                                         │
    │ receiveTime     │ 临床接收时间                                         │
    │ confirmTime     │ 临床确认时间                                         │
    └────────────────┴────────────────────────────────────────────────────┘
    时间格式: YYYY-MM-DD HH:mm:ss 或 YYYY-MM-DDTHH:mm:ss

  患者预后 CSV 必须包含以下列:
    ┌────────────────────┬────────────────────────────────────────────────┐
    │ 列名                │ 说明                                            │
    ├────────────────────┼────────────────────────────────────────────────┤
    │ patientId           │ 患者唯一标识（需与危急值 CSV 中的 patientId 对应）│
    │ admissionDays       │ 住院天数（整数）                                 │
    │ admissionDiagnosis  │ 入院诊断                                         │
    │ dischargeOutcome    │ 出院转归（治愈/好转/未愈/死亡/其他）              │
    └────────────────────┴────────────────────────────────────────────────┘

================================================================================
【时间流程说明】

  危急值处理流程分为三段沉默时间:
    T1: 审核→发出（检验科内处理时间）
    T2: 发出→接收（通知链路时间）
    T3: 接收到确认（临床响应时间）

  总沉默时间 = T1 + T2 + T3

================================================================================
【示例命令】

  # 1. 基础分析（使用示例数据）
  npx ts-node src/cli.ts \\
    --critical-value data/sample-critical-values.csv \\
    --outcome data/sample-outcomes.csv \\
    --output data/report.html

  # 2. 自定义超时阈值
  npx ts-node src/cli.ts \\
    --critical-value data/sample-critical-values.csv \\
    --outcome data/sample-outcomes.csv \\
    --output data/report.html \\
    --t1-threshold 20 \\
    --t2-threshold 10 \\
    --t3-threshold 45

  # 3. 指定医院名称
  npx ts-node src/cli.ts \\
    --critical-value data/sample-critical-values.csv \\
    --outcome data/sample-outcomes.csv \\
    --output data/report.html \\
    --hospital-name 北京协和医院

  # 4. 使用配置文件设置阈值
  npx ts-node src/cli.ts \\
    --critical-value data/sample-critical-values.csv \\
    --outcome data/sample-outcomes.csv \\
    --output data/report.html \\
    --config config/default-thresholds.json

  # 5. 配置文件 + CLI 参数混合（CLI 参数优先级更高）
  npx ts-node src/cli.ts \\
    --critical-value data/sample-critical-values.csv \\
    --outcome data/sample-outcomes.csv \\
    --output data/report.html \\
    --config config/default-thresholds.json \\
    --t3-threshold 45

  # 6. 趋势分析（多文件）
  npx ts-node src/cli.ts \\
    --multi data/cv-2024-01.csv data/cv-2024-02.csv data/cv-2024-03.csv \\
    --multi-outcome data/outcome-2024-01.csv data/outcome-2024-02.csv data/outcome-2024-03.csv \\
    --output data/trend-report.html

================================================================================
【常见问题与解决方案】

  Q1: 报错 "危急值文件不存在"
  A:  请检查文件路径是否正确，确认文件存在且路径为绝对路径或相对于当前目录的路径。

  Q2: 报错 "CSV解析错误"
  A:  可能原因:
      - 文件编码问题（请确保为 UTF-8 编码）
      - 列名不匹配（请检查 CSV 表头是否包含所有必需列）
      - 时间格式错误（请使用 YYYY-MM-DD HH:mm:ss 格式）
      - 存在非法字符或空行

  Q3: 报错 "patientId 关联失败"
  A:  危急值 CSV 和预后 CSV 中的 patientId 必须一致。请检查:
      - 两份文件的 patientId 字段名称是否正确
      - patientId 的值是否匹配（注意空格、大小写）
      - 预后数据是否包含所有危急值患者的记录

  Q4: 报告生成为空或数据量很少
  A:  可能原因:
      - 数据质量差，很多记录的时间逻辑错误（确认时间早于发出时间等）
      - patientId 关联率低，建议检查两份数据的 patientId 是否匹配
      - 超时阈值设置不当，尝试调整 --t1/2/3-threshold 参数

  Q5: 如何生成示例数据？
  A:  运行: npx ts-node scripts/generate-sample-data.ts

================================================================================
【输出报告说明】

  生成的 HTML 报告包含以下内容:
    - 沉默时间分布直方图（T1/T2/T3 分段）
    - 科室对比箱线图
    - 患者风险散点图
    - 不良预后率分析
    - 高风险科室/检验项目排行榜
    - 患者级风险清单
    - SOP 整改建议

================================================================================
`;

// ============= 阈值配置加载 =============

interface ThresholdFileConfig {
  t1?: number;
  t2?: number;
  t3?: number;
}

/**
 * 从 JSON 配置文件加载阈值配置
 */
function loadThresholds(configPath: string): ThresholdConfig {
  try {
    const content = fs.readFileSync(configPath, 'utf-8');
    const config: ThresholdFileConfig = JSON.parse(content);

    const thresholds: ThresholdConfig = {
      t1: config.t1 ?? DEFAULT_THRESHOLDS.t1,
      t2: config.t2 ?? DEFAULT_THRESHOLDS.t2,
      t3: config.t3 ?? DEFAULT_THRESHOLDS.t3,
    };

    // 验证阈值合理性
    if (thresholds.t1 <= 0 || thresholds.t2 <= 0 || thresholds.t3 <= 0) {
      throw new Error('阈值必须为正数');
    }

    return thresholds;
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(`配置文件格式错误，不是有效的 JSON: ${error.message}`);
    }
    throw error;
  }
}

// ============= 参数解析 =============

function parseArgs(argv: string[]): CLIArgs {
  const args = minimist(argv, {
    string: [
      'critical-value', 'outcome', 'output', 'config',
      't1-threshold', 't2-threshold', 't3-threshold',
      'hospital-name',
    ],
    boolean: ['help'],
    alias: {
      h: 'help',
    },
    stopEarly: false,
  });

  // 处理 --multi 参数（可以是多个）
  let multi: string[] | undefined;
  if (args.multi) {
    multi = Array.isArray(args.multi) ? args.multi : [args.multi];
  }

  // 处理 --multi-outcome 参数（可以是多个）
  let multiOutcome: string[] | undefined;
  if (args['multi-outcome']) {
    multiOutcome = Array.isArray(args['multi-outcome'])
      ? args['multi-outcome']
      : [args['multi-outcome']];
  }

  return {
    criticalValue: args['critical-value'] as string || undefined,
    outcome: args['outcome'] as string || undefined,
    output: args['output'] as string || '',
    config: args['config'] as string || undefined,
    t1Threshold: args['t1-threshold'] ? parseInt(args['t1-threshold'] as string) : undefined,
    t2Threshold: args['t2-threshold'] ? parseInt(args['t2-threshold'] as string) : undefined,
    t3Threshold: args['t3-threshold'] ? parseInt(args['t3-threshold'] as string) : undefined,
    hospitalName: args['hospital-name'] as string,
    help: args.help as boolean,
    multi,
    multiOutcome,
  };
}

// ============= 参数验证 =============

interface ValidationError {
  message: string;
  hint?: string;
}

function validateArgs(args: CLIArgs): void {
  const errors: ValidationError[] = [];

  // 检查是否使用多文件模式
  const isMultiMode = args.multi && args.multi.length > 0;

  if (isMultiMode) {
    // 多文件模式验证
    if (!args.multi || args.multi.length < 2) {
      errors.push({
        message: '多文件模式需要至少 2 个 --multi 文件',
        hint: '使用 --multi 时，请至少指定 2 个危急值 CSV 文件路径，例如: --multi data/jan.csv data/feb.csv'
      });
    }

    if (!args.multiOutcome) {
      errors.push({
        message: '多文件模式需要 --multi-outcome 参数',
        hint: '多文件模式需要对应的预后文件，格式: --multi-outcome <预后文件1> [--multi-outcome <预后文件2> ...]'
      });
    } else if (args.multi && args.multiOutcome.length !== args.multi.length) {
      errors.push({
        message: `--multi 文件数量(${args.multi.length})与 --multi-outcome 文件数量(${args.multiOutcome.length})不匹配`,
        hint: '多文件模式中，--multi 和 --multi-outcome 的文件数量必须一一对应'
      });
    }

    // 验证文件存在
    if (args.multi) {
      for (const file of args.multi) {
        if (!fs.existsSync(file)) {
          errors.push({
            message: `危急值文件不存在: ${file}`,
            hint: '请检查文件路径是否正确，或使用绝对路径。文件路径相对于当前工作目录。'
          });
        }
      }
    }

    if (args.multiOutcome) {
      for (const file of args.multiOutcome) {
        if (!fs.existsSync(file)) {
          errors.push({
            message: `预后文件不存在: ${file}`,
            hint: '请检查文件路径是否正确，或使用绝对路径。文件路径相对于当前工作目录。'
          });
        }
      }
    }
  } else {
    // 单文件模式验证
    if (!args.criticalValue) {
      errors.push({
        message: '缺少必需参数: --critical-value <文件>',
        hint: '单文件模式必须指定危急值 CSV 文件路径。使用 --multi 进入多文件趋势分析模式。'
      });
    } else if (!fs.existsSync(args.criticalValue)) {
      errors.push({
        message: `危急值文件不存在: ${args.criticalValue}`,
        hint: '请检查文件路径是否正确。确保使用 --critical-value 时指定有效的 CSV 文件路径。'
      });
    }

    if (!args.outcome) {
      errors.push({
        message: '缺少必需参数: --outcome <文件>',
        hint: '单文件模式必须指定预后 CSV 文件路径。使用 --multi 进入多文件趋势分析模式。'
      });
    } else if (!fs.existsSync(args.outcome)) {
      errors.push({
        message: `预后文件不存在: ${args.outcome}`,
        hint: '请检查文件路径是否正确。确保使用 --outcome 时指定有效的 CSV 文件路径。'
      });
    }
  }

  if (!args.output) {
    errors.push({
      message: '缺少必需参数: --output <文件>',
      hint: '请使用 --output 指定输出 HTML 报告的路径，例如: --output data/report.html'
    });
  }

  // 验证阈值参数
  if (args.t1Threshold !== undefined) {
    if (isNaN(args.t1Threshold) || args.t1Threshold <= 0) {
      errors.push({
        message: `--t1-threshold 值无效: ${args.t1Threshold}`,
        hint: '--t1-threshold 必须是正整数（分钟），表示 T1 段（审核→发出）的超时阈值。建议值: 15-60 分钟。'
      });
    } else if (args.t1Threshold > 1440) {
      errors.push({
        message: `--t1-threshold 值过大: ${args.t1Threshold}`,
        hint: '--t1-threshold 不建议超过 1440 分钟（24小时），请确认输入是否正确。'
      });
    }
  }

  if (args.t2Threshold !== undefined) {
    if (isNaN(args.t2Threshold) || args.t2Threshold <= 0) {
      errors.push({
        message: `--t2-threshold 值无效: ${args.t2Threshold}`,
        hint: '--t2-threshold 必须是正整数（分钟），表示 T2 段（发出→接收）的超时阈值。建议值: 5-30 分钟。'
      });
    } else if (args.t2Threshold > 1440) {
      errors.push({
        message: `--t2-threshold 值过大: ${args.t2Threshold}`,
        hint: '--t2-threshold 不建议超过 1440 分钟（24小时），请确认输入是否正确。'
      });
    }
  }

  if (args.t3Threshold !== undefined) {
    if (isNaN(args.t3Threshold) || args.t3Threshold <= 0) {
      errors.push({
        message: `--t3-threshold 值无效: ${args.t3Threshold}`,
        hint: '--t3-threshold 必须是正整数（分钟），表示 T3 段（接收到确认）的超时阈值。建议值: 30-120 分钟。'
      });
    } else if (args.t3Threshold > 1440) {
      errors.push({
        message: `--t3-threshold 值过大: ${args.t3Threshold}`,
        hint: '--t3-threshold 不建议超过 1440 分钟（24小时），请确认输入是否正确。'
      });
    }
  }

  if (errors.length > 0) {
    console.error('\n❌ 参数错误:');
    errors.forEach(e => {
      console.error(`\n  ✗ ${e.message}`);
      if (e.hint) {
        console.error(`    💡 提示: ${e.hint}`);
      }
    });
    console.error('\n─────────────────────────────────────────');
    console.error('使用 --help 查看详细帮助信息');
    process.exit(1);
  }
}

// ============= 终端汇总输出 =============

function printSummary(analysisData: AnalysisData): void {
  const { statistics, correlationAnalysis, thresholds, recommendations } = analysisData;
  const { correlationResult } = correlationAnalysis;

  console.log('\n' + '='.repeat(60));
  console.log('           危急值沉默时间风险追踪报告 - 终端汇总');
  console.log('='.repeat(60));

  console.log('\n【分析参数】');
  console.log(`  阈值配置: T1=${thresholds.t1}min, T2=${thresholds.t2}min, T3=${thresholds.t3}min`);

  console.log('\n【数据统计】');
  console.log(`  关联记录数: ${correlationAnalysis.linkedRecords.length}`);
  console.log(`  危急值记录数: ${analysisData.cvRecords.length}`);

  console.log('\n【沉默时间统计】');
  console.log('              T1(审核→发出)  T2(发出→接收)  T3(接收→确认)  总时间');
  console.log(`  均值(min):    ${statistics.t1.mean.toFixed(1).padStart(10)}  ${statistics.t2.mean.toFixed(1).padStart(10)}  ${statistics.t3.mean.toFixed(1).padStart(10)}  ${statistics.overall.mean.toFixed(1)}`);
  console.log(`  中位数(min):  ${statistics.t1.median.toFixed(1).padStart(10)}  ${statistics.t2.median.toFixed(1).padStart(10)}  ${statistics.t3.median.toFixed(1).padStart(10)}  ${statistics.overall.median.toFixed(1)}`);
  console.log(`  P90(min):     ${statistics.t1.p90.toFixed(1).padStart(10)}  ${statistics.t2.p90.toFixed(1).padStart(10)}  ${statistics.t3.p90.toFixed(1).padStart(10)}  ${statistics.overall.p90.toFixed(1)}`);
  console.log(`  超时率(%):    ${statistics.t1.overtimeRatio.toFixed(1).padStart(10)}  ${statistics.t2.overtimeRatio.toFixed(1).padStart(10)}  ${statistics.t3.overtimeRatio.toFixed(1).padStart(10)}  ${statistics.overall.overtimeRatio.toFixed(1)}`);

  console.log('\n【风险分布】');
  console.log(`  高风险: ${correlationResult.summary.highRiskRecords} (${((correlationResult.summary.highRiskRecords / correlationResult.summary.linkedRecords) * 100).toFixed(1)}%)`);
  console.log(`  中风险: ${correlationResult.summary.mediumRiskRecords} (${((correlationResult.summary.mediumRiskRecords / correlationResult.summary.linkedRecords) * 100).toFixed(1)}%)`);
  console.log(`  低风险: ${correlationResult.summary.lowRiskRecords} (${((correlationResult.summary.lowRiskRecords / correlationResult.summary.linkedRecords) * 100).toFixed(1)}%)`);

  console.log('\n【不良预后分析】');
  console.log(`  不良预后数: ${correlationResult.summary.adverseOutcomeCount}`);
  console.log(`  不良预后率: ${correlationResult.summary.adverseOutcomeRatio}%`);
  console.log(`  相关性系数: ${correlationResult.correlationCoefficient} (${correlationResult.pValueApproximate})`);

  // 高风险科室 Top3
  const topDepts = analysisData.deptStats.slice(0, 3);
  if (topDepts.length > 0) {
    console.log('\n【高风险科室 Top3】');
    topDepts.forEach((dept, i) => {
      console.log(`  ${i + 1}. ${dept.deptCode}: 超时率 ${dept.overallStats.overtimeRatio}%, 平均沉默时间 ${dept.overallStats.mean}min`);
    });
  }

  // 高风险检验项目 Top3
  const topTestItems = analysisData.testItemRanking.slice(0, 3);
  if (topTestItems.length > 0) {
    console.log('\n【高风险检验项目 Top3】');
    topTestItems.forEach((item, i) => {
      console.log(`  ${i + 1}. ${item.testItem}: 超时率 ${item.overtimeRatio}%, 平均沉默时间 ${item.avgSilenceMinutes}min`);
    });
  }

  // 高风险模式
  const topPatterns = correlationAnalysis.riskPatterns.slice(0, 3);
  if (topPatterns.length > 0) {
    console.log('\n【高风险模式】');
    topPatterns.forEach((pattern, i) => {
      console.log(`  ${i + 1}. ${pattern.deptCode} + ${pattern.testItem}: 不良预后率 ${pattern.adverseOutcomeRatio}%, 平均沉默时间 ${pattern.avgSilenceMinutes}min`);
    });
  }

  // Top3 整改建议
  if (recommendations && recommendations.length > 0) {
    const topRecommendations = getTopRecommendations(recommendations, 3);
    console.log('\n【Top3 整改建议】');
    topRecommendations.forEach((rec, i) => {
      console.log(formatRecommendationForCLI(rec, i + 1));
    });
  }

  console.log('\n' + '='.repeat(60));
}

// ============= 构建报告 =============

/**
 * 从文件名提取月份标识
 */
function extractMonthFromPath(filePath: string): string {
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

  return new Date().toISOString().slice(0, 7);
}

/**
 * 排序月份数组
 */
function sortMonths(months: string[]): string[] {
  return [...months].sort((a, b) => a.localeCompare(b));
}

async function buildReport(args: CLIArgs): Promise<void> {
  // 检查是否使用多文件模式
  const isMultiMode = args.multi && args.multi.length > 1;

  // 1. 配置阈值
  let thresholds: ThresholdConfig;

  if (args.config) {
    // 从配置文件加载
    if (!fs.existsSync(args.config)) {
      console.error(`\n❌ 阈值配置文件不存在: ${args.config}`);
      console.error('请检查 --config 参数指定的文件路径是否正确');
      process.exit(1);
    }
    try {
      const loadedThresholds = loadThresholds(args.config);
      thresholds = {
        t1: args.t1Threshold ?? loadedThresholds.t1,
        t2: args.t2Threshold ?? loadedThresholds.t2,
        t3: args.t3Threshold ?? loadedThresholds.t3,
      };
      console.log(`\n已从配置文件加载阈值: ${args.config}`);
    } catch (error) {
      console.error(`\n❌ 阈值配置文件加载失败:`);
      console.error(`   文件: ${args.config}`);
      console.error(`   错误: ${error instanceof Error ? error.message : String(error)}`);
      process.exit(1);
    }
  } else {
    thresholds = {
      t1: args.t1Threshold ?? DEFAULT_THRESHOLDS.t1,
      t2: args.t2Threshold ?? DEFAULT_THRESHOLDS.t2,
      t3: args.t3Threshold ?? DEFAULT_THRESHOLDS.t3,
    };
  }

  console.log(`阈值配置: T1=${thresholds.t1}min, T2=${thresholds.t2}min, T3=${thresholds.t3}min`);

  if (isMultiMode) {
    // ============= 多文件趋势分析模式 =============
    console.log('\n========== 多文件趋势分析模式 ==========\n');

    // 加载多个月份的数据
    const multiFiles = args.multi!;
    const multiOutcomes = args.multiOutcome!;

    console.log(`检测到 ${multiFiles.length} 个月份的数据文件`);

    // 提取并排序月份
    const months = sortMonths(multiFiles.map(f => extractMonthFromPath(f)));
    console.log(`月份序列: ${months.join(' -> ')}`);

    // 加载每月数据
    const monthlyRecords: { month: string; records: CriticalValueRecord[] }[] = [];

    for (let i = 0; i < multiFiles.length; i++) {
      const file = multiFiles[i];
      const month = extractMonthFromPath(file);
      console.log(`\n加载 ${month} 数据: ${file}`);

      try {
        const cvRecords = parseCriticalValueCSV(file);
        console.log(`  已加载 ${cvRecords.length} 条危急值记录`);
        monthlyRecords.push({ month, records: cvRecords });
      } catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        console.error(`\n❌ 危急值 CSV 解析失败 (${month}):`);
        console.error(`   文件: ${file}`);
        console.error(`   错误: ${errMsg}`);
        console.error('\n💡 可能的原因:');
        console.error('   - 文件不存在或路径错误');
        console.error('   - CSV 格式不正确（缺少必需列）');
        console.error('   - 时间格式不符合 YYYY-MM-DD HH:mm:ss');
        console.error('\n使用 --help 查看 CSV 格式要求');
        process.exit(1);
      }
    }

    // 按月份排序
    monthlyRecords.sort((a, b) => a.month.localeCompare(b.month));

    // 预后数据加载
    const outcomeRecords: PatientOutcomeRecord[] = [];
    for (let i = 0; i < multiOutcomes.length; i++) {
      const file = multiOutcomes[i];
      try {
        const records = parseOutcomeCSV(file);
        outcomeRecords.push(...records);
      } catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        console.error(`\n❌ 预后 CSV 解析失败:`);
        console.error(`   文件: ${file}`);
        console.error(`   错误: ${errMsg}`);
        console.error('\n💡 可能的原因:');
        console.error('   - 文件不存在或路径错误');
        console.error('   - CSV 格式不正确（缺少必需列）');
        console.error('   - dischargeOutcome 取值不正确（应为 治愈/好转/未愈/死亡/其他）');
        console.error('\n使用 --help 查看 CSV 格式要求');
        process.exit(1);
      }
    }

    // 进行趋势分析
    console.log('\n正在进行趋势分析...');
    const { trendData, deptTrendRanking } = analyzeTrend(monthlyRecords, thresholds);

    console.log(`  分析完成: ${trendData.monthlyData.length} 个月的数据`);
    console.log(`  检测到 ${deptTrendRanking.mostImproved.length} 个改善科室`);
    console.log(`  检测到 ${deptTrendRanking.mostWorsened.length} 个恶化科室`);

    // 生成趋势报告
    const htmlReport = generateTrendReport({
      trendData,
      deptTrendRanking,
      thresholds,
      generatedAt: new Date(),
      hospitalName: args.hospitalName || '某某医院',
    });

    // 确保输出目录存在
    const outputDir = path.dirname(args.output);
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    // 写入报告
    fs.writeFileSync(args.output, htmlReport, 'utf-8');
    console.log(`\n  报告已生成: ${args.output}`);

    // 打印趋势汇总
    console.log('\n' + '='.repeat(60));
    console.log('           危急值沉默时间趋势分析报告 - 终端汇总');
    console.log('='.repeat(60));

    console.log('\n【月度沉默时间均值趋势】');
    console.log('月份           T1均值  T2均值  T3均值  总均值');
    for (const monthData of trendData.monthlyData) {
      const s = monthData.statistics;
      console.log(
        `  ${monthData.label}:  ${s.t1.mean.toFixed(1).padStart(5)}  ${s.t2.mean.toFixed(1).padStart(5)}  ${s.t3.mean.toFixed(1).padStart(5)}  ${s.overall.mean.toFixed(1)}`
      );
    }

    console.log('\n【月度超时率趋势】');
    console.log('月份           T1超时  T2超时  T3超时  总超时');
    for (const monthData of trendData.monthlyData) {
      const s = monthData.statistics;
      console.log(
        `  ${monthData.label}:  ${s.t1.overtimeRatio.toFixed(1).padStart(5)}%  ${s.t2.overtimeRatio.toFixed(1).padStart(5)}%  ${s.t3.overtimeRatio.toFixed(1).padStart(5)}%  ${s.overall.overtimeRatio.toFixed(1)}%`
      );
    }

    // 改善最多科室
    if (deptTrendRanking.mostImproved.length > 0) {
      console.log('\n【改善最多科室 Top5】(沉默时间减少)');
      deptTrendRanking.mostImproved.forEach((dept, i) => {
        console.log(`  ${i + 1}. ${dept.deptCode}: ${dept.firstMonthMean.toFixed(1)} -> ${dept.lastMonthMean.toFixed(1)} min (${dept.changeAmount > 0 ? '+' : ''}${dept.changeAmount.toFixed(1)} min, ${dept.changeRatio > 0 ? '+' : ''}${dept.changeRatio.toFixed(1)}%)`);
      });
    }

    // 恶化最多科室
    if (deptTrendRanking.mostWorsened.length > 0) {
      console.log('\n【恶化最多科室 Top5】(沉默时间增加)');
      deptTrendRanking.mostWorsened.forEach((dept, i) => {
        console.log(`  ${i + 1}. ${dept.deptCode}: ${dept.firstMonthMean.toFixed(1)} -> ${dept.lastMonthMean.toFixed(1)} min (${dept.changeAmount > 0 ? '+' : ''}${dept.changeAmount.toFixed(1)} min, ${dept.changeRatio > 0 ? '+' : ''}${dept.changeRatio.toFixed(1)}%)`);
      });
    }

    console.log('\n' + '='.repeat(60));
    console.log('\n✅ 趋势分析完成!');

  } else {
    // ============= 单文件标准模式 =============
    // 1. 加载数据
    console.log('正在加载数据...');
    console.log(`  危急值文件: ${args.criticalValue}`);
    console.log(`  预后文件: ${args.outcome}`);

    let cvRecords: CriticalValueRecord[];
    let outcomeRecords: PatientOutcomeRecord[];

    try {
      cvRecords = parseCriticalValueCSV(args.criticalValue!);
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : String(error);
      console.error(`\n❌ 危急值 CSV 解析失败:`);
      console.error(`   文件: ${args.criticalValue}`);
      console.error(`   错误: ${errMsg}`);
      console.error('\n💡 可能的原因和解决方案:');
      console.error('   - 文件编码问题: 请确保文件为 UTF-8 编码');
      console.error('   - 列名不匹配: 请检查 CSV 表头是否包含必需列: patientId, deptCode, testItem, auditTime, emitTime, receiveTime, confirmTime');
      console.error('   - 时间格式错误: 请使用 YYYY-MM-DD HH:mm:ss 格式');
      console.error('   - 文件损坏: 尝试用文本编辑器打开检查文件完整性');
      console.error('\n使用 --help 查看 CSV 格式要求');
      process.exit(1);
    }

    try {
      outcomeRecords = parseOutcomeCSV(args.outcome!);
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : String(error);
      console.error(`\n❌ 预后 CSV 解析失败:`);
      console.error(`   文件: ${args.outcome}`);
      console.error(`   错误: ${errMsg}`);
      console.error('\n💡 可能的原因和解决方案:');
      console.error('   - 文件编码问题: 请确保文件为 UTF-8 编码');
      console.error('   - 列名不匹配: 请检查 CSV 表头是否包含必需列: patientId, admissionDays, admissionDiagnosis, dischargeOutcome');
      console.error('   - dischargeOutcome 取值错误: 应为 治愈/好转/未愈/死亡/其他 之一');
      console.error('   - admissionDays 非数字: 住院天数必须为整数');
      console.error('\n使用 --help 查看 CSV 格式要求');
      process.exit(1);
    }

    console.log(`  已加载 ${cvRecords.length} 条危急值记录`);
    console.log(`  已加载 ${outcomeRecords.length} 条预后记录`);

    // 检查关联率
    const cvPatientIds = new Set(cvRecords.map(r => r.patientId));
    const outcomePatientIds = new Set(outcomeRecords.map(r => r.patientId));
    let unlinkedCount = 0;
    for (const pid of cvPatientIds) {
      if (!outcomePatientIds.has(pid)) {
        unlinkedCount++;
      }
    }

    if (unlinkedCount > 0) {
      const unlinkedRatio = ((unlinkedCount / cvPatientIds.size) * 100).toFixed(1);
      console.warn(`\n⚠️  关联警告:`);
      console.warn(`   危急值记录中有 ${unlinkedCount} 个患者 ID（${unlinkedRatio}%）无法在预后数据中找到匹配`);
      console.warn(`   提示: 请确保两份文件的 patientId 字段一致（注意空格、大小写）`);
      if (unlinkedCount / cvPatientIds.size > 0.5) {
        console.warn(`   ⚠️  关联率过低（${unlinkedRatio}%），分析结果可能不准确！`);
      }
    }

    if (cvRecords.length === 0) {
      console.error('\n❌ 错误: 危急值 CSV 中没有有效的记录');
      console.error('   请检查文件内容，确保包含完整的危急值数据');
      process.exit(1);
    }

    if (outcomeRecords.length === 0) {
      console.error('\n❌ 错误: 预后 CSV 中没有有效的记录');
      console.error('   请检查文件内容，确保包含完整的预后数据');
      process.exit(1);
    }

    console.log(`\n阈值配置: T1=${thresholds.t1}min, T2=${thresholds.t2}min, T3=${thresholds.t3}min`);

    // 3. 数据质量检查
    console.log('\n正在进行数据质量检查...');
    const dataQualityReport = checkDataQuality(cvRecords, outcomeRecords);
    console.log(formatDataQualityReport(dataQualityReport));
    if (dataQualityReport.severityLevel === 'serious') {
      console.warn('\n⚠️  警告: 数据质量存在严重问题，分析结果可能不准确！');
    }

    // 4. 沉默时间分析
    console.log('\n正在进行沉默时间分析...');
    const silenceAnalysis = analyzeSilenceTime(cvRecords, thresholds);
    console.log(`  分析完成: ${silenceAnalysis.segmentedRecords.length} 条记录已分段`);
    console.log(`  检测到 ${silenceAnalysis.anomalies.length} 个超时异常`);

    // 5. 预后关联分析
    console.log('\n正在进行预后关联分析...');
    const correlationAnalysis = correlateOutcomes(cvRecords, outcomeRecords);
    console.log(`  关联完成: ${correlationAnalysis.linkedRecords.length} 条记录已关联`);
    console.log(`  发现 ${correlationAnalysis.riskPatterns.length} 个风险模式`);

    // 6. 计算排行榜
    const deptRanking = computeDeptRanking(silenceAnalysis.deptStats, 10);
    const testItemRanking = computeTestItemRanking(silenceAnalysis.testItemStats, 10);

    // 7. 生成 LLM 总结（可选）
    let llmSummary: LLMSummaryResult = { available: false, error: 'LLM 总结未生成' };
    if (isLLMAvailable()) {
      console.log('\n正在生成 LLM 智能总结...');
      try {
        llmSummary = await generateSummary({
          cvRecords,
          segmentedRecords: silenceAnalysis.segmentedRecords,
          statistics: silenceAnalysis.statistics,
          deptStats: silenceAnalysis.deptStats,
          testItemStats: silenceAnalysis.testItemStats,
          deptRanking,
          testItemRanking,
          correlationAnalysis,
          thresholds,
          generatedAt: new Date(),
          hospitalName: args.hospitalName || '某某医院',
        });
        if (llmSummary.available) {
          console.log('  LLM 总结已生成');
        } else {
          console.log(`  LLM 总结不可用: ${llmSummary.error}`);
        }
      } catch (error) {
        console.log(`  LLM 总结生成失败: ${error instanceof Error ? error.message : String(error)}`);
      }
    } else {
      console.log('\n未配置 LLM API（参考 .env.example），跳过智能总结');
    }

    // 8. 生成 SOP 整改建议
    console.log('\n正在生成 SOP 整改建议...');
    const recommendations = generateRecommendations({
      cvRecords,
      segmentedRecords: silenceAnalysis.segmentedRecords,
      statistics: silenceAnalysis.statistics,
      deptStats: silenceAnalysis.deptStats,
      testItemStats: silenceAnalysis.testItemStats,
      deptRanking,
      testItemRanking,
      correlationAnalysis,
      thresholds,
      generatedAt: new Date(),
      hospitalName: args.hospitalName || '某某医院',
    });
    console.log(`  整改建议已生成: ${recommendations.length} 条`);

    // 9. 构建分析数据
    const analysisData: AnalysisData = {
      cvRecords,
      segmentedRecords: silenceAnalysis.segmentedRecords,
      statistics: silenceAnalysis.statistics,
      deptStats: silenceAnalysis.deptStats,
      testItemStats: silenceAnalysis.testItemStats,
      deptRanking,
      testItemRanking,
      correlationAnalysis,
      thresholds,
      generatedAt: new Date(),
      hospitalName: args.hospitalName || '某某医院',
      llmSummary,
      recommendations,
      dataQualityReport,
    };

    // 10. 生成报告
    const htmlReport = generateReport(analysisData);

    // 确保输出目录存在
    const outputDir = path.dirname(args.output);
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    // 写入报告
    fs.writeFileSync(args.output, htmlReport, 'utf-8');
    console.log(`  报告已生成: ${args.output}`);

    // 11. 打印终端汇总
    printSummary(analysisData);

    console.log('\n✅ 分析完成!');
  }
}

// ============= 主入口 =============

export async function main(argv: string[]): Promise<void> {
  const args = parseArgs(argv);

  // 显示帮助
  if (args.help) {
    console.log(HELP_TEXT);
    return;
  }

  // 验证参数
  validateArgs(args);

  // 构建报告
  try {
    await buildReport(args);
  } catch (error) {
    console.error('\n❌ 分析失败:', error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}

// 直接运行
const argv = process.argv.slice(2);
main(argv).catch(error => {
  console.error('Unexpected error:', error);
  process.exit(1);
});