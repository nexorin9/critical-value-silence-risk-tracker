/**
 * ECharts 可视化报告生成器
 *
 * 生成包含沉默时间分布直方图、科室对比箱线图、患者风险散点图、
 * 不良预后率条形图的 HTML 可视化报告。
 */

import type { CriticalValueRecord } from './data-loader.js';
import type {
  SegmentedRecord,
  SegmentStats,
  DeptSilenceStats,
  TestItemStats,
  ThresholdConfig,
} from './silence-analyzer.js';
import type {
  LinkedRecord,
  CorrelationResult,
  RiskPattern,
  HighRiskPatient,
  HighRiskPatientFilters,
} from './outcome-correlator.js';
import {
  filterHighRiskPatients,
  exportHighRiskPatientsToCSV,
} from './outcome-correlator.js';
import type {
  DeptRanking,
  TestItemRanking,
} from './silence-analyzer.js';
import type {
  TrendData,
  DeptTrendRanking,
} from './trend-analyzer.js';
import type { Recommendation } from './sop-recommender.js';
import type { DataQualityReport } from './data-quality-checker.js';

// ============= 分析数据接口 =============

/**
 * 完整的分析数据（供报告生成使用）
 */
export interface AnalysisData {
  // 基础数据
  cvRecords: CriticalValueRecord[];
  segmentedRecords: SegmentedRecord[];

  // 沉默时间统计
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

  // 科室统计
  deptStats: DeptSilenceStats[];

  // 检验项目统计
  testItemStats: TestItemStats[];

  // 科室风险排行榜
  deptRanking: DeptRanking[];

  // 检验项目风险排行榜
  testItemRanking: TestItemRanking[];

  // 关联分析结果
  correlationAnalysis: {
    linkedRecords: LinkedRecord[];
    correlationResult: CorrelationResult;
    riskPatterns: RiskPattern[];
    avgAdmissionDays: number;
  };

  // 阈值配置
  thresholds: ThresholdConfig;

  // 报告生成时间
  generatedAt: Date;

  // 医院名称（可选）
  hospitalName?: string;

  // LLM 总结（可选）
  llmSummary?: {
    available: boolean;
    summary?: string;
    error?: string;
  };

  // SOP 整改建议
  recommendations?: Recommendation[];

  // 数据质量报告
  dataQualityReport?: DataQualityReport;
}

// ============= HTML 报告生成 =============

/**
 * 生成完整的 HTML 报告
 */
export function generateReport(data: AnalysisData): string {
  const {
    statistics,
    deptStats,
    testItemStats,
    deptRanking,
    testItemRanking,
    correlationAnalysis,
    thresholds,
    generatedAt,
    hospitalName = '某某医院',
    llmSummary,
    recommendations = [],
    dataQualityReport,
  } = data;

  const { correlationResult } = correlationAnalysis;

  // LLM 总结内容
  const llmSummaryContent = llmSummary?.available && llmSummary.summary
    ? llmSummary.summary
    : (llmSummary?.error || 'LLM 总结不可用（未配置 OPENAI_API_URL 和 OPENAI_API_KEY）');

  // LLM 总结是否可用
  const isLLMAvailable = llmSummary?.available === true;

  // 整改建议
  const recommendationsContent = recommendations;

  // 数据质量报告
  const qualityReport = dataQualityReport;

  // 生成图表容器 ID
  const charts = {
    silenceDistribution: 'chart-silence-distribution',
    deptBoxPlot: 'chart-dept-boxplot',
    riskScatter: 'chart-risk-scatter',
    outcomeBar: 'chart-outcome-bar',
    riskTimeline: 'chart-risk-timeline',
  };

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>危急值沉默时间风险追踪报告</title>
  <script src="https://cdn.jsdelivr.net/npm/echarts@5.4.3/dist/echarts.min.js"></script>
  <style>
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Microsoft YaHei', sans-serif;
      background: #f5f7fa;
      color: #333;
      line-height: 1.6;
    }
    .container {
      max-width: 1200px;
      margin: 0 auto;
      padding: 20px;
    }
    .header {
      background: linear-gradient(135deg, #1a73e8 0%, #0d47a1 100%);
      color: white;
      padding: 30px;
      border-radius: 12px;
      margin-bottom: 24px;
      box-shadow: 0 4px 12px rgba(26, 115, 232, 0.3);
    }
    .header h1 {
      font-size: 28px;
      margin-bottom: 8px;
    }
    .header .subtitle {
      opacity: 0.9;
      font-size: 14px;
    }
    .header .meta {
      margin-top: 12px;
      font-size: 13px;
      opacity: 0.8;
    }
    .card {
      background: white;
      border-radius: 12px;
      padding: 24px;
      margin-bottom: 24px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.08);
    }
    .card-title {
      font-size: 18px;
      font-weight: 600;
      color: #1a73e8;
      margin-bottom: 16px;
      padding-bottom: 12px;
      border-bottom: 2px solid #e8f0fe;
    }
    .stats-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 16px;
      margin-bottom: 24px;
    }
    .stat-card {
      background: linear-gradient(135deg, #f8f9fa 0%, #e8f0fe 100%);
      padding: 16px;
      border-radius: 8px;
      text-align: center;
    }
    .stat-card.highlight {
      background: linear-gradient(135deg, #fff3e0 0%, #ffccbc 100%);
    }
    .stat-card.danger {
      background: linear-gradient(135deg, #ffebee 0%, #ffcdd2 100%);
    }
    .stat-value {
      font-size: 32px;
      font-weight: 700;
      color: #1a73e8;
    }
    .stat-card.highlight .stat-value {
      color: #e65100;
    }
    .stat-card.danger .stat-value {
      color: #c62828;
    }
    .stat-label {
      font-size: 13px;
      color: #666;
      margin-top: 4px;
    }
    .chart-container {
      width: 100%;
      height: 400px;
      margin: 20px 0;
    }
    .chart-row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 24px;
    }
    @media (max-width: 768px) {
      .chart-row {
        grid-template-columns: 1fr;
      }
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 16px;
    }
    th, td {
      padding: 12px 8px;
      text-align: left;
      border-bottom: 1px solid #e0e0e0;
    }
    th {
      background: #f5f7fa;
      font-weight: 600;
      color: #1a73e8;
    }
    tr:hover {
      background: #f8f9fa;
    }
    .badge {
      display: inline-block;
      padding: 4px 8px;
      border-radius: 4px;
      font-size: 12px;
      font-weight: 500;
    }
    .badge-high {
      background: #ffcdd2;
      color: #c62828;
    }
    .badge-medium {
      background: #fff3e0;
      color: #e65100;
    }
    .badge-low {
      background: #e8f5e9;
      color: #2e7d32;
    }
    .table-scroll {
      max-height: 400px;
      overflow-y: auto;
    }
    .footer {
      text-align: center;
      padding: 20px;
      color: #666;
      font-size: 12px;
      border-top: 1px solid #e0e0e0;
      margin-top: 24px;
    }
    .footer .confidential {
      color: #c62828;
      font-weight: 500;
    }
    .summary-table {
      margin-top: 16px;
    }
    .summary-table th {
      width: 30%;
    }
    .progress-bar {
      height: 8px;
      background: #e0e0e0;
      border-radius: 4px;
      overflow: hidden;
      margin-top: 8px;
    }
    .progress-bar-fill {
      height: 100%;
      background: linear-gradient(90deg, #4caf50, #8bc34a);
      transition: width 0.3s ease;
    }
    .progress-bar-fill.warning {
      background: linear-gradient(90deg, #ff9800, #ffc107);
    }
    .progress-bar-fill.danger {
      background: linear-gradient(90deg, #f44336, #e91e63);
    }
    .llm-summary {
      padding: 16px;
      border-radius: 8px;
      margin-top: 8px;
    }
    .llm-summary.available {
      background: linear-gradient(135deg, #e8f5e9 0%, #c8e6c9 100%);
      border-left: 4px solid #4caf50;
    }
    .llm-summary.unavailable {
      background: #f5f5f5;
      border-left: 4px solid #bdbdbd;
    }
    @media print {
      body {
        background: white;
      }
      .card {
        box-shadow: none;
        border: 1px solid #e0e0e0;
      }
      .chart-container {
        height: 300px;
        page-break-inside: avoid;
      }
      .no-print {
        display: none !important;
      }
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>危急值沉默时间患者风险追踪报告</h1>
      <div class="subtitle">Critical Value Silence Risk Tracker Report</div>
      <div class="meta">
        <div>生成机构：${hospitalName}</div>
        <div>报告生成时间：${formatDate(generatedAt)}</div>
      </div>
    </div>

    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-value">${correlationAnalysis.linkedRecords.length}</div>
        <div class="stat-label">关联记录数</div>
      </div>
      <div class="stat-card highlight">
        <div class="stat-value">${statistics.overall.mean.toFixed(0)}</div>
        <div class="stat-label">平均沉默时间（分钟）</div>
      </div>
      <div class="stat-card">
        <div class="stat-value">${correlationResult.summary.highRiskRecords}</div>
        <div class="stat-label">高风险记录</div>
      </div>
      <div class="stat-card danger">
        <div class="stat-value">${correlationResult.summary.adverseOutcomeRatio}%</div>
        <div class="stat-label">不良预后率</div>
      </div>
      <div class="stat-card highlight">
        <div class="stat-value">${deptRanking.length > 0 ? deptRanking[0].deptCode : '-'}</div>
        <div class="stat-label">最高风险科室</div>
      </div>
      <div class="stat-card highlight">
        <div class="stat-value">${testItemRanking.length > 0 ? testItemRanking[0].testItem : '-'}</div>
        <div class="stat-label">最高风险检验项目</div>
      </div>
    </div>

    <div class="card">
      <h2 class="card-title">LLM 智能总结</h2>
      <div class="llm-summary ${isLLMAvailable ? 'available' : 'unavailable'}">
        ${isLLMAvailable
          ? `<p style="white-space: pre-wrap; line-height: 1.8;">${escapeHtml(llmSummaryContent)}</p>`
          : `<p style="color: #999; font-style: italic;">${escapeHtml(llmSummaryContent)}</p>
             <p style="color: #666; margin-top: 12px;">提示：如需生成智能总结，请在项目根目录创建 .env 文件，配置 OPENAI_API_URL 和 OPENAI_API_KEY（参考 .env.example）</p>`
        }
      </div>
    </div>

    <div class="card">
      <h2 class="card-title">一、沉默时间分布统计</h2>
      <div class="chart-container" id="${charts.silenceDistribution}"></div>
      <table class="summary-table">
        <tr>
          <th>统计指标</th>
          <th>T1（审核→发出）</th>
          <th>T2（发出→接收）</th>
          <th>T3（接收到确认）</th>
          <th>总时间</th>
        </tr>
        <tr>
          <td>均值（分钟）</td>
          <td>${statistics.t1.mean}</td>
          <td>${statistics.t2.mean}</td>
          <td>${statistics.t3.mean}</td>
          <td><strong>${statistics.overall.mean}</strong></td>
        </tr>
        <tr>
          <td>中位数（分钟）</td>
          <td>${statistics.t1.median}</td>
          <td>${statistics.t2.median}</td>
          <td>${statistics.t3.median}</td>
          <td><strong>${statistics.overall.median}</strong></td>
        </tr>
        <tr>
          <td>P90（分钟）</td>
          <td>${statistics.t1.p90}</td>
          <td>${statistics.t2.p90}</td>
          <td>${statistics.t3.p90}</td>
          <td><strong>${statistics.overall.p90}</strong></td>
        </tr>
        <tr>
          <td>超时率</td>
          <td>${statistics.t1.overtimeRatio}%</td>
          <td>${statistics.t2.overtimeRatio}%</td>
          <td>${statistics.t3.overtimeRatio}%</td>
          <td><strong>${statistics.overall.overtimeRatio}%</strong></td>
        </tr>
      </table>
    </div>

    <div class="card">
      <h2 class="card-title">二、科室沉默时间对比</h2>
      <div class="chart-container" id="${charts.deptBoxPlot}"></div>
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>科室</th>
              <th>记录数</th>
              <th>平均沉默时间</th>
              <th>超时率</th>
              <th>风险等级</th>
            </tr>
          </thead>
          <tbody>
            ${deptStats.slice(0, 10).map(dept => `
              <tr>
                <td>${dept.deptCode}</td>
                <td>${dept.recordCount}</td>
                <td>${dept.overallStats.mean} 分钟</td>
                <td>
                  ${dept.overallStats.overtimeRatio}%
                  <div class="progress-bar">
                    <div class="progress-bar-fill ${getProgressClass(dept.overallStats.overtimeRatio)}" style="width: ${Math.min(dept.overallStats.overtimeRatio, 100)}%"></div>
                  </div>
                </td>
                <td><span class="badge ${getRiskBadgeClass(dept.overallStats.overtimeRatio)}">${getRiskLabel(dept.overallStats.overtimeRatio)}</span></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <div class="chart-row">
      <div class="card">
        <h2 class="card-title">三、患者风险散点图</h2>
        <div class="chart-container" id="${charts.riskScatter}"></div>
      </div>
      <div class="card">
        <h2 class="card-title">四、不良预后率对比</h2>
        <div class="chart-container" id="${charts.outcomeBar}"></div>
      </div>
    </div>

    <div class="card">
      <h2 class="card-title">五、高风险患者时间轴</h2>
      <div class="chart-container" id="${charts.riskTimeline}"></div>
    </div>

    <div class="card">
      <h2 class="card-title">六、风险模式分析</h2>
      ${correlationAnalysis.riskPatterns.length > 0 ? `
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>科室</th>
                <th>检验项目</th>
                <th>风险等级</th>
                <th>记录数</th>
                <th>不良预后率</th>
                <th>平均沉默时间</th>
              </tr>
            </thead>
            <tbody>
              ${correlationAnalysis.riskPatterns.slice(0, 10).map(pattern => `
                <tr>
                  <td>${pattern.deptCode}</td>
                  <td>${pattern.testItem}</td>
                  <td><span class="badge badge-${pattern.riskLevel}">${pattern.riskLevel === 'high' ? '高风险' : '中风险'}</span></td>
                  <td>${pattern.recordCount}</td>
                  <td>${pattern.adverseOutcomeRatio}%</td>
                  <td>${pattern.avgSilenceMinutes} 分钟</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      ` : '<p>未发现明显的高风险模式。</p>'}
    </div>

    <div class="card">
      <h2 class="card-title">七、相关性分析</h2>
      <table class="summary-table">
        <tr>
          <th>相关系数（r）</th>
          <td>${correlationResult.correlationCoefficient}</td>
        </tr>
        <tr>
          <th>显著性（近似）</th>
          <td>${correlationResult.pValueApproximate}</td>
        </tr>
        <tr>
          <th>关联记录数</th>
          <td>${correlationResult.summary.linkedRecords}</td>
        </tr>
        <tr>
          <th>高风险记录数</th>
          <td>${correlationResult.summary.highRiskRecords}（占比 ${((correlationResult.summary.highRiskRecords / correlationResult.summary.linkedRecords) * 100).toFixed(1)}%）</td>
        </tr>
        <tr>
          <th>中风险记录数</th>
          <td>${correlationResult.summary.mediumRiskRecords}（占比 ${((correlationResult.summary.mediumRiskRecords / correlationResult.summary.linkedRecords) * 100).toFixed(1)}%）</td>
        </tr>
        <tr>
          <th>低风险记录数</th>
          <td>${correlationResult.summary.lowRiskRecords}（占比 ${((correlationResult.summary.lowRiskRecords / correlationResult.summary.linkedRecords) * 100).toFixed(1)}%）</td>
        </tr>
      </table>
    </div>

    <div class="card">
      <h2 class="card-title">八、科室超时风险排行榜</h2>
      ${deptRanking.length > 0 ? `
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>排名</th>
                <th>科室</th>
                <th>记录数</th>
                <th>平均沉默时间</th>
                <th>超时率</th>
                <th>超时条数</th>
                <th>风险等级</th>
              </tr>
            </thead>
            <tbody>
              ${deptRanking.map(dept => `
                <tr ${dept.rank <= 3 ? 'style="font-weight: 600; background: ' + (dept.rank === 1 ? '#ffebee' : dept.rank === 2 ? '#fff3e0' : '#fff8e1') + ';"' : ''}>
                  <td>
                    ${dept.rank === 1 ? '🥇' : dept.rank === 2 ? '🥈' : dept.rank === 3 ? '🥉' : dept.rank}
                  </td>
                  <td>${dept.deptCode}</td>
                  <td>${dept.recordCount}</td>
                  <td>${dept.avgSilenceMinutes} 分钟</td>
                  <td>
                    ${dept.overtimeRatio}%
                    <div class="progress-bar" style="width: 80px; display: inline-block; vertical-align: middle; margin-left: 8px;">
                      <div class="progress-bar-fill ${getProgressClass(dept.overtimeRatio)}" style="width: ${Math.min(dept.overtimeRatio, 100)}%"></div>
                    </div>
                  </td>
                  <td>${dept.overtimeCount}</td>
                  <td><span class="badge badge-${dept.riskLevel}">${dept.riskLevel === 'high' ? '高风险' : dept.riskLevel === 'medium' ? '中风险' : '低风险'}</span></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      ` : '<p>暂无科室数据。</p>'}
    </div>

    <div class="card">
      <h2 class="card-title">九、检验项目超时风险排行榜</h2>
      ${testItemRanking.length > 0 ? `
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>排名</th>
                <th>检验项目</th>
                <th>记录数</th>
                <th>平均沉默时间</th>
                <th>超时率</th>
                <th>超时条数</th>
                <th>风险等级</th>
              </tr>
            </thead>
            <tbody>
              ${testItemRanking.map(item => `
                <tr ${item.rank <= 3 ? 'style="font-weight: 600; background: ' + (item.rank === 1 ? '#ffebee' : item.rank === 2 ? '#fff3e0' : '#fff8e1') + ';"' : ''}>
                  <td>
                    ${item.rank === 1 ? '🥇' : item.rank === 2 ? '🥈' : item.rank === 3 ? '🥉' : item.rank}
                  </td>
                  <td>${item.testItem}</td>
                  <td>${item.recordCount}</td>
                  <td>${item.avgSilenceMinutes} 分钟</td>
                  <td>
                    ${item.overtimeRatio}%
                    <div class="progress-bar" style="width: 80px; display: inline-block; vertical-align: middle; margin-left: 8px;">
                      <div class="progress-bar-fill ${getProgressClass(item.overtimeRatio)}" style="width: ${Math.min(item.overtimeRatio, 100)}%"></div>
                    </div>
                  </td>
                  <td>${item.overtimeCount}</td>
                  <td><span class="badge badge-${item.riskLevel}">${item.riskLevel === 'high' ? '高风险' : item.riskLevel === 'medium' ? '中风险' : '低风险'}</span></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      ` : '<p>暂无检验项目数据。</p>'}
    </div>

    <div class="card">
      <h2 class="card-title">十、患者级风险清单</h2>
      <div class="filter-bar" style="margin-bottom: 16px; padding: 12px; background: #f5f7fa; border-radius: 8px;">
        <div style="display: flex; flex-wrap: wrap; gap: 12px; align-items: center;">
          <div>
            <label style="font-size: 13px; color: #666; margin-right: 8px;">科室筛选:</label>
            <select id="filter-dept" style="padding: 6px 10px; border-radius: 4px; border: 1px solid #ddd; min-width: 120px;">
              <option value="">全部科室</option>
              ${getUniqueDepts(correlationAnalysis.linkedRecords).map(dept => `<option value="${dept}">${dept}</option>`).join('')}
            </select>
          </div>
          <div>
            <label style="font-size: 13px; color: #666; margin-right: 8px;">风险等级:</label>
            <select id="filter-risk" style="padding: 6px 10px; border-radius: 4px; border: 1px solid #ddd; min-width: 100px;">
              <option value="">全部风险</option>
              <option value="high">高风险</option>
              <option value="medium">中风险</option>
            </select>
          </div>
          <div>
            <label style="font-size: 13px; color: #666; margin-right: 8px;">时间范围:</label>
            <input type="date" id="filter-start" style="padding: 6px 10px; border-radius: 4px; border: 1px solid #ddd;">
            <span style="margin: 0 4px;">至</span>
            <input type="date" id="filter-end" style="padding: 6px 10px; border-radius: 4px; border: 1px solid #ddd;">
          </div>
          <div>
            <label style="font-size: 13px; color: #666; margin-right: 8px;">沉默时间:</label>
            <input type="number" id="filter-min-time" placeholder="最小" style="padding: 6px 10px; border-radius: 4px; border: 1px solid #ddd; width: 70px;">
            <span style="margin: 0 4px;">至</span>
            <input type="number" id="filter-max-time" placeholder="最大" style="padding: 6px 10px; border-radius: 4px; border: 1px solid #ddd; width: 70px;">
            <span style="margin-left: 4px;">分钟</span>
          </div>
          <button id="btn-export-csv" style="padding: 8px 16px; background: #1a73e8; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 13px; margin-left: auto;">
            导出 CSV
          </button>
        </div>
      </div>
      <div id="patient-list-count" style="margin-bottom: 12px; color: #666; font-size: 13px;">
        共 <span id="patient-count">0</span> 条高风险/中风险患者记录
      </div>
      <div class="table-scroll" style="max-height: 500px;">
        <table id="patient-list-table">
          <thead>
            <tr>
              <th>患者ID</th>
              <th>科室</th>
              <th>检验项目</th>
              <th>审核时间</th>
              <th>总沉默时间</th>
              <th>T1</th>
              <th>T2</th>
              <th>T3</th>
              <th>风险等级</th>
              <th>不良预后</th>
              <th>住院天数</th>
              <th>出院转归</th>
            </tr>
          </thead>
          <tbody id="patient-list-body">
          </tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <h2 class="card-title">十一、SOP 整改建议</h2>
      ${recommendationsContent.length > 0 ? `
        <p style="color: #666; margin-bottom: 16px;">根据分析结果，生成以下针对性整改建议，建议医务科和质控科优先处理：</p>
        <div class="recommendations-list">
          ${recommendationsContent.map((rec: Recommendation, idx: number) => {
            const severityClass = rec.severity === 'critical' ? 'severity-critical' : rec.severity === 'high' ? 'severity-high' : rec.severity === 'medium' ? 'severity-medium' : 'severity-low';
            const severityLabel = rec.severity === 'critical' ? '严重' : rec.severity === 'high' ? '高' : rec.severity === 'medium' ? '中' : '低';
            const deptLabel = rec.dept ? `[${rec.dept}] ` : '[全院] ';
            return `
              <div class="recommendation-item ${severityClass}" style="margin-bottom: 20px; padding: 16px; border-radius: 8px; background: ${rec.severity === 'critical' ? '#ffebee' : rec.severity === 'high' ? '#fff3e0' : rec.severity === 'medium' ? '#fffde7' : '#e8f5e9'}; border-left: 4px solid ${rec.severity === 'critical' ? '#d32f2f' : rec.severity === 'high' ? '#f57c00' : rec.severity === 'medium' ? '#fbc02d' : '#388e3c'};">
                <div style="display: flex; align-items: center; margin-bottom: 8px;">
                  <span class="severity-badge" style="display: inline-block; padding: 2px 8px; border-radius: 4px; font-size: 12px; font-weight: 600; background: ${rec.severity === 'critical' ? '#d32f2f' : rec.severity === 'high' ? '#f57c00' : rec.severity === 'medium' ? '#fbc02d' : '#388e3c'}; color: white;">${severityLabel}</span>
                  <span style="margin-left: 8px; font-weight: 600; color: #333;">${deptLabel}${escapeHtml(rec.segmentLabel)}</span>
                </div>
                <div style="color: #555; margin-bottom: 12px;">${escapeHtml(rec.description)}</div>
                <div style="font-size: 13px;">
                  <strong style="color: #1a73e8;">整改措施：</strong>
                  <ul style="margin: 8px 0 0 20px; padding-left: 0;">
                    ${rec.actionItems.map((item: string) => `<li style="margin-bottom: 4px; color: #333;">${escapeHtml(item)}</li>`).join('')}
                  </ul>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      ` : '<p style="color: #666; font-style: italic;">暂无需要整改的建议。</p>'}
    </div>

    ${qualityReport ? `
    <div class="card">
      <h2 class="card-title">十二、数据质量报告</h2>
      <div style="margin-bottom: 20px;">
        <div style="display: flex; align-items: center; margin-bottom: 16px;">
          <span style="font-size: 48px; font-weight: 700; color: ${qualityReport.severityLevel === 'serious' ? '#d32f2f' : qualityReport.severityLevel === 'warning' ? '#f57c00' : '#388e3c'}; margin-right: 16px;">${qualityReport.overallScore}</span>
          <div>
            <div style="font-size: 16px; color: #666;">数据质量评分</div>
            <div style="font-size: 14px; color: ${qualityReport.severityLevel === 'serious' ? '#d32f2f' : qualityReport.severityLevel === 'warning' ? '#f57c00' : '#388e3c'}; font-weight: 600;">
              ${qualityReport.severityLevel === 'serious' ? '⚠️ 严重' : qualityReport.severityLevel === 'warning' ? '⚠️ 警告' : '✓ 正常'}
            </div>
          </div>
        </div>
        <p style="color: #555; line-height: 1.6;">${escapeHtml(qualityReport.summary)}</p>
      </div>

      <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin-bottom: 20px;">
        <div style="background: ${qualityReport.missingFieldReport.overallMissingRatio > 20 ? '#ffebee' : qualityReport.missingFieldReport.overallMissingRatio > 10 ? '#fff3e0' : '#e8f5e9'}; padding: 16px; border-radius: 8px; text-align: center;">
          <div style="font-size: 28px; font-weight: 700; color: ${qualityReport.missingFieldReport.overallMissingRatio > 20 ? '#d32f2f' : qualityReport.missingFieldReport.overallMissingRatio > 10 ? '#f57c00' : '#388e3c'};">${qualityReport.missingFieldReport.overallMissingRatio.toFixed(1)}%</div>
          <div style="font-size: 13px; color: #666;">缺失字段比例</div>
        </div>
        <div style="background: ${qualityReport.timeLogicErrors.length > 10 ? '#ffebee' : qualityReport.timeLogicErrors.length > 5 ? '#fff3e0' : '#e8f5e9'}; padding: 16px; border-radius: 8px; text-align: center;">
          <div style="font-size: 28px; font-weight: 700; color: ${qualityReport.timeLogicErrors.length > 10 ? '#d32f2f' : qualityReport.timeLogicErrors.length > 5 ? '#f57c00' : '#388e3c'};">${qualityReport.timeLogicErrors.length}</div>
          <div style="font-size: 13px; color: #666;">时间逻辑错误</div>
        </div>
        <div style="background: ${qualityReport.duplicateRecords.length > 10 ? '#ffebee' : qualityReport.duplicateRecords.length > 5 ? '#fff3e0' : '#e8f5e9'}; padding: 16px; border-radius: 8px; text-align: center;">
          <div style="font-size: 28px; font-weight: 700; color: ${qualityReport.duplicateRecords.length > 10 ? '#d32f2f' : qualityReport.duplicateRecords.length > 5 ? '#f57c00' : '#388e3c'};">${qualityReport.duplicateRecords.length}</div>
          <div style="font-size: 13px; color: #666;">重复记录(组)</div>
        </div>
      </div>

      ${qualityReport.missingFieldReport.fieldReports.some(f => f.missingCount > 0) ? `
      <h3 style="font-size: 15px; color: #1a73e8; margin-bottom: 12px;">缺失字段详情</h3>
      <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 13px;">
        <thead>
          <tr style="background: #f5f7fa;">
            <th style="padding: 10px; text-align: left; border-bottom: 1px solid #e0e0e0;">字段名</th>
            <th style="padding: 10px; text-align: right; border-bottom: 1px solid #e0e0e0;">缺失数量</th>
            <th style="padding: 10px; text-align: right; border-bottom: 1px solid #e0e0e0;">缺失比例</th>
            <th style="padding: 10px; text-align: left; border-bottom: 1px solid #e0e0e0;">状态</th>
          </tr>
        </thead>
        <tbody>
          ${qualityReport.missingFieldReport.fieldReports.map(f => `
          <tr style="${f.missingCount > 0 ? 'background: #fff8e1;' : ''}">
            <td style="padding: 8px; border-bottom: 1px solid #e0e0e0;">${escapeHtml(f.fieldName)}</td>
            <td style="padding: 8px; text-align: right; border-bottom: 1px solid #e0e0e0;">${f.missingCount}</td>
            <td style="padding: 8px; text-align: right; border-bottom: 1px solid #e0e0e0;">${f.missingRatio.toFixed(1)}%</td>
            <td style="padding: 8px; border-bottom: 1px solid #e0e0e0;">
              ${f.missingRatio > 20 ? '<span style="color: #d32f2f; font-weight: 600;">严重</span>' : f.missingRatio > 10 ? '<span style="color: #f57c00; font-weight: 600;">警告</span>' : '<span style="color: #388e3c;">正常</span>'}
            </td>
          </tr>
          `).join('')}
        </tbody>
      </table>
      ` : ''}

      ${qualityReport.timeLogicErrors.length > 0 ? `
      <h3 style="font-size: 15px; color: #1a73e8; margin-bottom: 12px;">时间逻辑错误详情（前10条）</h3>
      <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 13px;">
        <thead>
          <tr style="background: #f5f7fa;">
            <th style="padding: 10px; text-align: left; border-bottom: 1px solid #e0e0e0;">患者ID</th>
            <th style="padding: 10px; text-align: left; border-bottom: 1px solid #e0e0e0;">行号</th>
            <th style="padding: 10px; text-align: left; border-bottom: 1px solid #e0e0e0;">错误类型</th>
            <th style="padding: 10px; text-align: left; border-bottom: 1px solid #e0e0e0;">说明</th>
          </tr>
        </thead>
        <tbody>
          ${qualityReport.timeLogicErrors.slice(0, 10).map(err => `
          <tr style="background: #fff8e1;">
            <td style="padding: 8px; border-bottom: 1px solid #e0e0e0;">${escapeHtml(err.patientId)}</td>
            <td style="padding: 8px; border-bottom: 1px solid #e0e0e0;">${err.rowIndex}</td>
            <td style="padding: 8px; border-bottom: 1px solid #e0e0e0;">
              <span style="color: #d32f2f; font-weight: 600;">
                ${err.errorType === 'audit_after_emit' ? '审核>发出' : err.errorType === 'emit_after_receive' ? '发出>接收' : err.errorType === 'receive_after_confirm' ? '接收>确认' : '负时间'}
              </span>
            </td>
            <td style="padding: 8px; border-bottom: 1px solid #e0e0e0;">${escapeHtml(err.description)}</td>
          </tr>
          `).join('')}
        </tbody>
      </table>
      ` : ''}

      ${qualityReport.duplicateRecords.length > 0 ? `
      <h3 style="font-size: 15px; color: #1a73e8; margin-bottom: 12px;">重复记录详情（前10组）</h3>
      <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 13px;">
        <thead>
          <tr style="background: #f5f7fa;">
            <th style="padding: 10px; text-align: left; border-bottom: 1px solid #e0e0e0;">患者ID</th>
            <th style="padding: 10px; text-align: right; border-bottom: 1px solid #e0e0e0;">重复条数</th>
            <th style="padding: 10px; text-align: left; border-bottom: 1px solid #e0e0e0;">重复类型</th>
            <th style="padding: 10px; text-align: left; border-bottom: 1px solid #e0e0e0;">涉及行号</th>
          </tr>
        </thead>
        <tbody>
          ${qualityReport.duplicateRecords.slice(0, 10).map(dup => `
          <tr style="background: #fff8e1;">
            <td style="padding: 8px; border-bottom: 1px solid #e0e0e0;">${escapeHtml(dup.patientId)}</td>
            <td style="padding: 8px; text-align: right; border-bottom: 1px solid #e0e0e0;">${dup.count}</td>
            <td style="padding: 8px; border-bottom: 1px solid #e0e0e0;">
              <span style="color: #f57c00; font-weight: 600;">
                ${dup.duplicateType === 'exact_duplicate' ? '完全重复' : '数量异常'}
              </span>
            </td>
            <td style="padding: 8px; border-bottom: 1px solid #e0e0e0;">${dup.rowIndices.join(', ')}</td>
          </tr>
          `).join('')}
        </tbody>
      </table>
      ` : ''}

      ${qualityReport.severityLevel === 'serious' ? `
      <div style="background: #ffebee; border-left: 4px solid #d32f2f; padding: 16px; border-radius: 4px; margin-top: 16px;">
        <strong style="color: #d32f2f;">⚠️ 数据质量严重警告</strong>
        <p style="color: #c62828; margin-top: 8px; font-size: 13px;">
          当前数据质量存在严重问题，分析结果可能不准确。建议在整改数据问题后重新进行分析。
        </p>
      </div>
      ` : qualityReport.severityLevel === 'warning' ? `
      <div style="background: #fff3e0; border-left: 4px solid #f57c00; padding: 16px; border-radius: 4px; margin-top: 16px;">
        <strong style="color: #f57c00;">⚠️ 数据质量警告</strong>
        <p style="color: #e65100; margin-top: 8px; font-size: 13px;">
          当前数据存在一定质量问题，建议检查并修正后再进行正式分析。
        </p>
      </div>
      ` : ''}
    </div>
    ` : ''}

    <div class="footer">
      <p class="confidential">本报告仅供内部管理使用，请勿外传</p>
      <p>危急值沉默时间患者风险追踪器 v1.0.0</p>
    </div>
  </div>

  <script>
    // 高风险患者数据
    const allHighRiskPatients = ${JSON.stringify(
      correlationAnalysis.linkedRecords
        .filter(r => classifyRiskForChart(r) !== 'low')
        .map(r => ({
          patientId: r.record.patientId,
          deptCode: r.record.deptCode,
          testItem: r.record.testItem,
          auditTime: r.record.auditTime,
          totalSilenceMinutes: r.totalSilenceMinutes,
          t1Minutes: r.t1Minutes,
          t2Minutes: r.t2Minutes,
          t3Minutes: r.t3Minutes,
          riskLevel: classifyRiskForChart(r),
          adverseOutcomes: r.adverseOutcomes,
          admissionDays: r.admissionDays,
          dischargeOutcome: r.outcome.dischargeOutcome,
          admissionDiagnosis: r.outcome.admissionDiagnosis,
        }))
    )};

    // 等待 DOM 加载完成
    document.addEventListener('DOMContentLoaded', function() {
      // 初始化所有图表
      setTimeout(function() {
        initSilenceDistributionChart('${charts.silenceDistribution}');
        initDeptBoxPlotChart('${charts.deptBoxPlot}');
        initRiskScatterChart('${charts.riskScatter}');
        initOutcomeBarChart('${charts.outcomeBar}');
        initRiskTimelineChart('${charts.riskTimeline}');
      }, 100);

      // 初始化患者风险清单
      initPatientRiskList();

      // 绑定筛选事件
      bindFilterEvents();
    });

    // 初始化患者风险清单
    function initPatientRiskList() {
      renderPatientList(allHighRiskPatients);
    }

    // 渲染患者列表
    function renderPatientList(patients) {
      const tbody = document.getElementById('patient-list-body');
      const countSpan = document.getElementById('patient-count');

      if (!tbody) return;

      countSpan.textContent = patients.length;

      if (patients.length === 0) {
        tbody.innerHTML = '<tr><td colspan="12" style="text-align:center;color:#999;padding:40px;">暂无数据</td></tr>';
        return;
      }

      tbody.innerHTML = patients.map(p => {
        const riskClass = p.riskLevel === 'high' ? 'badge-high' : 'badge-medium';
        const riskLabel = p.riskLevel === 'high' ? '高风险' : '中风险';
        const adverseLabels = p.adverseOutcomes.length > 0 ? p.adverseOutcomes.join(',') : '-';

        return '<tr>' +
          '<td>' + escapeHtml(p.patientId) + '</td>' +
          '<td>' + escapeHtml(p.deptCode) + '</td>' +
          '<td>' + escapeHtml(p.testItem) + '</td>' +
          '<td>' + formatDateShort(p.auditTime) + '</td>' +
          '<td><strong>' + p.totalSilenceMinutes + '</strong> 分钟</td>' +
          '<td>' + p.t1Minutes + '</td>' +
          '<td>' + p.t2Minutes + '</td>' +
          '<td>' + p.t3Minutes + '</td>' +
          '<td><span class="badge ' + riskClass + '">' + riskLabel + '</span></td>' +
          '<td>' + escapeHtml(adverseLabels) + '</td>' +
          '<td>' + p.admissionDays + '</td>' +
          '<td>' + escapeHtml(p.dischargeOutcome) + '</td>' +
          '</tr>';
      }).join('');
    }

    // 绑定筛选事件
    function bindFilterEvents() {
      const deptSelect = document.getElementById('filter-dept');
      const riskSelect = document.getElementById('filter-risk');
      const startInput = document.getElementById('filter-start');
      const endInput = document.getElementById('filter-end');
      const minTimeInput = document.getElementById('filter-min-time');
      const maxTimeInput = document.getElementById('filter-max-time');
      const exportBtn = document.getElementById('btn-export-csv');

      // 筛选事件
      [deptSelect, riskSelect, startInput, endInput, minTimeInput, maxTimeInput].forEach(el => {
        if (el) el.addEventListener('change', applyFilters);
        if (el) el.addEventListener('input', applyFilters);
      });

      // 导出 CSV 事件
      if (exportBtn) {
        exportBtn.addEventListener('click', exportCurrentListToCSV);
      }
    }

    // 应用筛选
    function applyFilters() {
      const deptSelect = document.getElementById('filter-dept');
      const riskSelect = document.getElementById('filter-risk');
      const startInput = document.getElementById('filter-start');
      const endInput = document.getElementById('filter-end');
      const minTimeInput = document.getElementById('filter-min-time');
      const maxTimeInput = document.getElementById('filter-max-time');

      let filtered = [...allHighRiskPatients];

      // 科室筛选
      if (deptSelect && deptSelect.value) {
        filtered = filtered.filter(p => p.deptCode === deptSelect.value);
      }

      // 风险等级筛选
      if (riskSelect && riskSelect.value) {
        filtered = filtered.filter(p => p.riskLevel === riskSelect.value);
      }

      // 时间范围筛选
      if (startInput && startInput.value) {
        const startDate = new Date(startInput.value);
        filtered = filtered.filter(p => new Date(p.auditTime) >= startDate);
      }
      if (endInput && endInput.value) {
        const endDate = new Date(endInput.value);
        endDate.setHours(23, 59, 59, 999);
        filtered = filtered.filter(p => new Date(p.auditTime) <= endDate);
      }

      // 沉默时间筛选
      if (minTimeInput && minTimeInput.value) {
        filtered = filtered.filter(p => p.totalSilenceMinutes >= parseInt(minTimeInput.value));
      }
      if (maxTimeInput && maxTimeInput.value) {
        filtered = filtered.filter(p => p.totalSilenceMinutes <= parseInt(maxTimeInput.value));
      }

      renderPatientList(filtered);
    }

    // 导出当前列表为 CSV
    function exportCurrentListToCSV() {
      const deptSelect = document.getElementById('filter-dept');
      const riskSelect = document.getElementById('filter-risk');
      const startInput = document.getElementById('filter-start');
      const endInput = document.getElementById('filter-end');
      const minTimeInput = document.getElementById('filter-min-time');
      const maxTimeInput = document.getElementById('filter-max-time');

      let filtered = [...allHighRiskPatients];

      // 应用相同的筛选
      if (deptSelect && deptSelect.value) {
        filtered = filtered.filter(p => p.deptCode === deptSelect.value);
      }
      if (riskSelect && riskSelect.value) {
        filtered = filtered.filter(p => p.riskLevel === riskSelect.value);
      }
      if (startInput && startInput.value) {
        filtered = filtered.filter(p => new Date(p.auditTime) >= new Date(startInput.value));
      }
      if (endInput && endInput.value) {
        const endDate = new Date(endInput.value);
        endDate.setHours(23, 59, 59, 999);
        filtered = filtered.filter(p => new Date(p.auditTime) <= endDate);
      }
      if (minTimeInput && minTimeInput.value) {
        filtered = filtered.filter(p => p.totalSilenceMinutes >= parseInt(minTimeInput.value));
      }
      if (maxTimeInput && maxTimeInput.value) {
        filtered = filtered.filter(p => p.totalSilenceMinutes <= parseInt(maxTimeInput.value));
      }

      // 生成 CSV
      const headers = ['患者ID', '科室', '检验项目', '审核时间', '总沉默时间(分钟)', 'T1', 'T2', 'T3', '风险等级', '不良预后', '住院天数', '出院转归', '入院诊断'];
      const rows = filtered.map(p => [
        p.patientId,
        p.deptCode,
        p.testItem,
        formatDateFull(p.auditTime),
        p.totalSilenceMinutes,
        p.t1Minutes,
        p.t2Minutes,
        p.t3Minutes,
        p.riskLevel === 'high' ? '高风险' : '中风险',
        p.adverseOutcomes.join(';'),
        p.admissionDays,
        p.dischargeOutcome,
        p.admissionDiagnosis,
      ]);

      const escapeCell = (cell) => {
        const str = String(cell);
        if (str.includes(',') || str.includes('"') || str.includes('\\n')) {
          return '"' + str.replace(/"/g, '""') + '"';
        }
        return str;
      };

      const csvContent = [
        headers.map(escapeCell).join(','),
        ...rows.map(row => row.map(escapeCell).join(','))
      ].join('\\n');

      // 下载文件
      const blob = new Blob(['\ufeff' + csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = '高风险患者清单_' + new Date().toISOString().slice(0, 10) + '.csv';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    }

    // HTML 转义
    function escapeHtml(text) {
      const map = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;',
      };
      return String(text).replace(/[&<>"']/g, m => map[m] || m);
    }

    // 格式化日期（短格式）
    function formatDateShort(date) {
      const d = new Date(date);
      return d.getFullYear() + '-' +
             String(d.getMonth() + 1).padStart(2, '0') + '-' +
             String(d.getDate()).padStart(2, '0');
    }

    // 格式化日期（完整格式）
    function formatDateFull(date) {
      const d = new Date(date);
      return d.getFullYear() + '-' +
             String(d.getMonth() + 1).padStart(2, '0') + '-' +
             String(d.getDate()).padStart(2, '0') + ' ' +
             String(d.getHours()).padStart(2, '0') + ':' +
             String(d.getMinutes()).padStart(2, '0') + ':' +
             String(d.getSeconds()).padStart(2, '0');
    }

    // 沉默时间分布图（四分图）
    function initSilenceDistributionChart(chartId) {
      const chart = echarts.init(document.getElementById(chartId));
      const option = {
        tooltip: {
          trigger: 'axis',
          axisPointer: { type: 'shadow' }
        },
        legend: {
          data: ['T1（审核→发出）', 'T2（发出→接收）', 'T3（接收到确认）', '总时间']
        },
        grid: {
          left: '3%',
          right: '4%',
          bottom: '3%',
          containLabel: true
        },
        xAxis: {
          type: 'category',
          data: ['均值', '中位数', 'P90', '最小值', '最大值']
        },
        yAxis: {
          type: 'value',
          name: '时间（分钟）'
        },
        series: [
          {
            name: 'T1（审核→发出）',
            type: 'bar',
            data: [${statistics.t1.mean}, ${statistics.t1.median}, ${statistics.t1.p90}, ${statistics.t1.min}, ${statistics.t1.max}],
            itemStyle: { color: '#4caf50' }
          },
          {
            name: 'T2（发出→接收）',
            type: 'bar',
            data: [${statistics.t2.mean}, ${statistics.t2.median}, ${statistics.t2.p90}, ${statistics.t2.min}, ${statistics.t2.max}],
            itemStyle: { color: '#2196f3' }
          },
          {
            name: 'T3（接收到确认）',
            type: 'bar',
            data: [${statistics.t3.mean}, ${statistics.t3.median}, ${statistics.t3.p90}, ${statistics.t3.min}, ${statistics.t3.max}],
            itemStyle: { color: '#ff9800' }
          },
          {
            name: '总时间',
            type: 'bar',
            data: [
              ${statistics.overall.mean},
              ${statistics.overall.median},
              ${statistics.overall.p90},
              0,
              ${statistics.t1.max + statistics.t2.max + statistics.t3.max}
            ],
            itemStyle: { color: '#9c27b0' }
          }
        ]
      };
      chart.setOption(option);
      window.addEventListener('resize', function() { chart.resize(); });
    }

    // 科室箱线图
    function initDeptBoxPlotChart(chartId) {
      const chart = echarts.init(document.getElementById(chartId));
      const deptData = ${JSON.stringify(deptStats.slice(0, 8).map(d => ({
        name: d.deptCode,
        value: [d.t1Stats.min, d.t1Stats.mean, d.overallStats.median, d.overallStats.mean, d.t1Stats.max + d.t2Stats.max + d.t3Stats.max]
      })))};
      const option = {
        tooltip: {
          trigger: 'item',
          axisPointer: { type: 'shadow' }
        },
        grid: {
          left: '3%',
          right: '4%',
          bottom: '3%',
          containLabel: true
        },
        xAxis: {
          type: 'category',
          data: deptData.map(d => d.name),
          axisLabel: { rotate: 30 }
        },
        yAxis: {
          type: 'value',
          name: '沉默时间（分钟）'
        },
        series: [
          {
            name: '沉默时间分布',
            type: 'boxplot',
            data: deptData.map(d => d.value),
            itemStyle: {
              color: '#e3f2fd',
              borderColor: '#1a73e8'
            }
          }
        ]
      };
      chart.setOption(option);
      window.addEventListener('resize', function() { chart.resize(); });
    }

    // 风险散点图
    function initRiskScatterChart(chartId) {
      const chart = echarts.init(document.getElementById(chartId));
      const linkedRecords = ${JSON.stringify(correlationAnalysis.linkedRecords.slice(0, 100).map(r => ({
        name: r.record.patientId,
        value: [r.totalSilenceMinutes, r.admissionDays],
        risk: classifyRiskForChart(r)
      })))};
      const highRisk = linkedRecords.filter(r => r.risk === 'high');
      const mediumRisk = linkedRecords.filter(r => r.risk === 'medium');
      const lowRisk = linkedRecords.filter(r => r.risk === 'low');
      const option = {
        tooltip: {
          formatter: function(params) {
            return params.data.name + '<br/>沉默时间: ' + params.data.value[0] + '分钟<br/>住院天数: ' + params.data.value[1] + '天';
          }
        },
        legend: {
          data: ['高风险', '中风险', '低风险']
        },
        grid: {
          left: '3%',
          right: '4%',
          bottom: '3%',
          containLabel: true
        },
        xAxis: {
          type: 'value',
          name: '沉默时间（分钟）'
        },
        yAxis: {
          type: 'value',
          name: '住院天数'
        },
        series: [
          {
            name: '高风险',
            type: 'scatter',
            data: highRisk.map(r => ({ name: r.name, value: r.value })),
            symbolSize: 12,
            itemStyle: { color: '#f44336' }
          },
          {
            name: '中风险',
            type: 'scatter',
            data: mediumRisk.map(r => ({ name: r.name, value: r.value })),
            symbolSize: 10,
            itemStyle: { color: '#ff9800' }
          },
          {
            name: '低风险',
            type: 'scatter',
            data: lowRisk.map(r => ({ name: r.name, value: r.value })),
            symbolSize: 8,
            itemStyle: { color: '#4caf50' }
          }
        ]
      };
      chart.setOption(option);
      window.addEventListener('resize', function() { chart.resize(); });
    }

    // 不良预后率条形图
    function initOutcomeBarChart(chartId) {
      const chart = echarts.init(document.getElementById(chartId));
      const option = {
        tooltip: {
          trigger: 'axis',
          axisPointer: { type: 'shadow' },
          formatter: '{b}: {c}%'
        },
        grid: {
          left: '3%',
          right: '4%',
          bottom: '3%',
          containLabel: true
        },
        xAxis: {
          type: 'category',
          data: ['高风险组', '中风险组', '低风险组']
        },
        yAxis: {
          type: 'value',
          name: '不良预后率（%）',
          max: 100
        },
        series: [
          {
            name: '不良预后率',
            type: 'bar',
            data: [
              ${correlationResult.riskGroupStats.highRisk.adverseRatio * 100},
              ${correlationResult.riskGroupStats.mediumRisk.adverseRatio * 100},
              ${correlationResult.riskGroupStats.lowRisk.adverseRatio * 100}
            ],
            itemStyle: {
              color: function(params) {
                const colors = ['#f44336', '#ff9800', '#4caf50'];
                return colors[params.dataIndex];
              }
            },
            label: {
              show: true,
              formatter: '{c}%'
            }
          }
        ]
      };
      chart.setOption(option);
      window.addEventListener('resize', function() { chart.resize(); });
    }

    // 高风险患者时间轴
    function initRiskTimelineChart(chartId) {
      const chart = echarts.init(document.getElementById(chartId));
      const highRiskRecords = ${JSON.stringify(
        correlationAnalysis.linkedRecords
          .filter(r => classifyRiskForChart(r) === 'high')
          .slice(0, 20)
          .map(r => ({
            patientId: r.record.patientId,
            deptCode: r.record.deptCode,
            testItem: r.record.testItem,
            t1Minutes: r.t1Minutes,
            t2Minutes: r.t2Minutes,
            t3Minutes: r.t3Minutes,
            totalMinutes: r.totalSilenceMinutes,
            outcome: r.outcome.dischargeOutcome
          }))
      )};
      if (highRiskRecords.length === 0) {
        document.getElementById(chartId).innerHTML = '<p style="text-align:center;color:#666;padding:100px;">暂无高风险患者记录</p>';
        return;
      }
      const option = {
        tooltip: {
          formatter: function(params) {
            const d = params.data;
            return d[1] + '<br/>科室: ' + highRiskRecords[params.dataIndex].deptCode +
              '<br/>检验项目: ' + highRiskRecords[params.dataIndex].testItem +
              '<br/>T1: ' + highRiskRecords[params.dataIndex].t1Minutes + '分钟' +
              '<br/>T2: ' + highRiskRecords[params.dataIndex].t2Minutes + '分钟' +
              '<br/>T3: ' + highRiskRecords[params.dataIndex].t3Minutes + '分钟' +
              '<br/>预后: ' + highRiskRecords[params.dataIndex].outcome;
          }
        },
        grid: {
          left: '3%',
          right: '4%',
          bottom: '3%',
          containLabel: true
        },
        xAxis: {
          type: 'category',
          data: highRiskRecords.map(r => r.patientId),
          axisLabel: { rotate: 45 }
        },
        yAxis: {
          type: 'value',
          name: '时间（分钟）'
        },
        series: [
          {
            name: 'T1',
            type: 'bar',
            stack: 'total',
            data: highRiskRecords.map(r => r.t1Minutes),
            itemStyle: { color: '#4caf50' }
          },
          {
            name: 'T2',
            type: 'bar',
            stack: 'total',
            data: highRiskRecords.map(r => r.t2Minutes),
            itemStyle: { color: '#2196f3' }
          },
          {
            name: 'T3',
            type: 'bar',
            stack: 'total',
            data: highRiskRecords.map(r => r.t3Minutes),
            itemStyle: { color: '#ff9800' }
          }
        ]
      };
      chart.setOption(option);
      window.addEventListener('resize', function() { chart.resize(); });
    }

    // 辅助函数：风险分类
    function classifyRisk(record) {
      const thresholds = {
        highRiskSilenceMinutes: 120,
        mediumRiskSilenceMinutes: 60
      };
      if (record.totalSilenceMinutes > thresholds.highRiskSilenceMinutes ||
          record.outcome?.dischargeOutcome === '死亡' ||
          record.outcome?.dischargeOutcome === '未愈') {
        return 'high';
      }
      if (record.totalSilenceMinutes > thresholds.mediumRiskSilenceMinutes) {
        return 'medium';
      }
      return 'low';
    }

    // 辅助函数：格式化日期
    function formatDate(date) {
      const d = new Date(date);
      return d.getFullYear() + '年' +
             (d.getMonth() + 1) + '月' +
             d.getDate() + '日 ' +
             d.getHours().toString().padStart(2, '0') + ':' +
             d.getMinutes().toString().padStart(2, '0');
    }
  </script>
</body>
</html>`;
}

// ============= 辅助函数 =============

function getRiskBadgeClass(overtimeRatio: number): string {
  if (overtimeRatio > 30) return 'high';
  if (overtimeRatio > 15) return 'medium';
  return 'low';
}

function getRiskLabel(overtimeRatio: number): string {
  if (overtimeRatio > 30) return '高风险';
  if (overtimeRatio > 15) return '中风险';
  return '低风险';
}

function getProgressClass(overtimeRatio: number): string {
  if (overtimeRatio > 30) return 'danger';
  if (overtimeRatio > 15) return 'warning';
  return '';
}

function formatDate(date: Date): string {
  const d = new Date(date);
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
}

function escapeHtml(text: string): string {
  const map: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;',
  };
  return text.replace(/[&<>"']/g, (char) => map[char] || char);
}

// ============= 风险分类（用于图表）=============

function classifyRiskForChart(record: LinkedRecord): 'high' | 'medium' | 'low' {
  const thresholds = {
    highRiskSilenceMinutes: 120,
    mediumRiskSilenceMinutes: 60,
  };
  if (
    record.totalSilenceMinutes > thresholds.highRiskSilenceMinutes ||
    record.outcome.dischargeOutcome === '死亡' ||
    record.outcome.dischargeOutcome === '未愈'
  ) {
    return 'high';
  }
  if (record.totalSilenceMinutes > thresholds.mediumRiskSilenceMinutes) {
    return 'medium';
  }
  return 'low';
}

// ============= 患者清单辅助函数 =============

function getUniqueDepts(linkedRecords: LinkedRecord[]): string[] {
  const depts = new Set<string>();
  for (const record of linkedRecords) {
    depts.add(record.record.deptCode);
  }
  return Array.from(depts).sort();
}

// ============= 趋势报告生成 =============

/**
 * 趋势报告数据接口
 */
export interface TrendReportData {
  trendData: TrendData;
  deptTrendRanking: DeptTrendRanking;
  thresholds: ThresholdConfig;
  generatedAt: Date;
  hospitalName?: string;
}

/**
 * 生成趋势分析 HTML 报告
 */
export function generateTrendReport(data: TrendReportData): string {
  const { trendData, deptTrendRanking, thresholds, generatedAt, hospitalName = '某某医院' } = data;
  const { monthlyData } = trendData;

  // 生成图表容器 ID
  const chartIds = {
    meanTrend: 'chart-mean-trend',
    overtimeTrend: 'chart-overtime-trend',
  };

  // 月度标签数组
  const monthLabels = monthlyData.map(m => m.label);
  const months = monthlyData.map(m => m.month);

  // 判断整体趋势
  const firstMonthOverall = monthlyData[0]?.statistics.overall.overtimeRatio ?? 0;
  const lastMonthOverall = monthlyData[monthlyData.length - 1]?.statistics.overall.overtimeRatio ?? 0;
  const overallTrend = lastMonthOverall < firstMonthOverall ? 'improving' : (lastMonthOverall > firstMonthOverall ? 'worsening' : 'stable');
  const trendChange = (lastMonthOverall - firstMonthOverall).toFixed(1);
  const trendDirection = overallTrend === 'improving' ? '下降' : (overallTrend === 'worsening' ? '上升' : '持平');

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>危急值沉默时间趋势分析报告</title>
  <script src="https://cdn.jsdelivr.net/npm/echarts@5.4.3/dist/echarts.min.js"></script>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Microsoft YaHei', sans-serif;
      background: #f5f7fa;
      color: #333;
      line-height: 1.6;
    }
    .container { max-width: 1200px; margin: 0 auto; padding: 20px; }
    .header {
      background: linear-gradient(135deg, #1a73e8 0%, #0d47a1 100%);
      color: white;
      padding: 30px;
      border-radius: 12px;
      margin-bottom: 24px;
      box-shadow: 0 4px 12px rgba(26, 115, 232, 0.3);
    }
    .header h1 { font-size: 28px; margin-bottom: 8px; }
    .header .subtitle { opacity: 0.9; font-size: 14px; }
    .header .meta { margin-top: 12px; font-size: 13px; opacity: 0.8; }
    .card {
      background: white;
      border-radius: 12px;
      padding: 24px;
      margin-bottom: 24px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.08);
    }
    .card-title {
      font-size: 18px;
      font-weight: 600;
      color: #1a73e8;
      margin-bottom: 16px;
      padding-bottom: 12px;
      border-bottom: 2px solid #e8f0fe;
    }
    .stats-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 16px;
      margin-bottom: 24px;
    }
    .stat-card {
      background: linear-gradient(135deg, #f8f9fa 0%, #e8f0fe 100%);
      padding: 16px;
      border-radius: 8px;
      text-align: center;
    }
    .stat-card.warning { background: linear-gradient(135deg, #fff3e0 0%, #ffe0b2 100%); }
    .stat-card.danger { background: linear-gradient(135deg, #ffebee 0%, #ffcdd2 100%); }
    .stat-card.success { background: linear-gradient(135deg, #e8f5e9 0%, #c8e6c9 100%); }
    .stat-value { font-size: 28px; font-weight: 700; color: #1a73e8; }
    .stat-card.warning .stat-value { color: #f57c00; }
    .stat-card.danger .stat-value { color: #d32f2f; }
    .stat-card.success .stat-value { color: #388e3c; }
    .stat-label { font-size: 13px; color: #666; margin-top: 4px; }
    .chart-container { width: 100%; height: 400px; margin-top: 16px; }
    .ranking-table { width: 100%; border-collapse: collapse; margin-top: 16px; }
    .ranking-table th, .ranking-table td {
      padding: 12px 16px;
      text-align: left;
      border-bottom: 1px solid #e8f0fe;
    }
    .ranking-table th {
      background: #f8f9fa;
      font-weight: 600;
      color: #1a73e8;
    }
    .ranking-table tr:hover { background: #f8f9fa; }
    .trend-up { color: #d32f2f; }
    .trend-down { color: #388e3c; }
    .trend-stable { color: #666; }
    .badge {
      display: inline-block;
      padding: 4px 12px;
      border-radius: 16px;
      font-size: 12px;
      font-weight: 500;
    }
    .badge-success { background: #e8f5e9; color: #388e3c; }
    .badge-danger { background: #ffebee; color: #d32f2f; }
    .badge-warning { background: #fff3e0; color: #f57c00; }
    .monthly-summary {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 12px;
      margin-top: 16px;
    }
    .month-item {
      background: #f8f9fa;
      padding: 12px;
      border-radius: 8px;
      text-align: center;
    }
    .month-item-label { font-weight: 600; color: #1a73e8; margin-bottom: 8px; }
    .month-item-value { font-size: 20px; font-weight: 700; }
    .month-item-sub { font-size: 12px; color: #666; }
    .footer {
      text-align: center;
      padding: 24px;
      color: #666;
      font-size: 13px;
    }
    @media print {
      .card { page-break-inside: avoid; }
      body { background: white; }
    }
  </style>
</head>
<body>
  <div class="container">
    <!-- 页眉 -->
    <div class="header">
      <h1>📈 危急值沉默时间趋势分析报告</h1>
      <div class="subtitle">多月份数据对比分析 · 追踪沉默时间变化趋势</div>
      <div class="meta">
        <div>医院: ${escapeHtml(hospitalName)}</div>
        <div>生成时间: ${formatDate(generatedAt)}</div>
        <div>数据周期: ${monthlyData.length > 0 ? (monthlyData[0].label + ' 至 ' + monthlyData[monthlyData.length - 1].label) : '暂无数据'}</div>
      </div>
    </div>

    <!-- 总体趋势概览 -->
    <div class="card">
      <div class="card-title">一、总体趋势概览</div>
      <div class="stats-grid">
        <div class="stat-card ${overallTrend === 'improving' ? 'success' : (overallTrend === 'worsening' ? 'danger' : '')}">
          <div class="stat-value">${trendDirection}</div>
          <div class="stat-label">整体超时率趋势</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">${monthlyData.length}</div>
          <div class="stat-label">分析月份数</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">${deptTrendRanking.mostImproved.length + deptTrendRanking.mostWorsened.length}</div>
          <div class="stat-label">趋势分析科室数</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">${trendChange}%</div>
          <div class="stat-label">超时率变化</div>
        </div>
      </div>

      <!-- 月度汇总 -->
      <h4 style="margin: 16px 0 8px;">各月沉默时间统计</h4>
      <div class="monthly-summary">
        ${monthlyData.map(m => {
          const s = m.statistics;
          const trendClass = monthlyData.indexOf(m) > 0 && monthlyData[monthlyData.indexOf(m) - 1].statistics.overall.overtimeRatio > s.overall.overtimeRatio ? 'trend-down' :
                            (monthlyData.indexOf(m) > 0 && monthlyData[monthlyData.indexOf(m) - 1].statistics.overall.overtimeRatio < s.overall.overtimeRatio ? 'trend-up' : '');
          return `<div class="month-item">
            <div class="month-item-label">${m.label}</div>
            <div class="month-item-value ${trendClass}">${s.overall.mean.toFixed(1)}min</div>
            <div class="month-item-sub">超时率: ${s.overall.overtimeRatio}%</div>
          </div>`;
        }).join('')}
      </div>
    </div>

    <!-- 趋势图表 -->
    <div class="card">
      <div class="card-title">二、沉默时间均值趋势</div>
      <div id="${chartIds.meanTrend}" class="chart-container"></div>
    </div>

    <div class="card">
      <div class="card-title">三、超时率趋势</div>
      <div id="${chartIds.overtimeTrend}" class="chart-container"></div>
    </div>

    <!-- 改善最多科室 -->
    ${deptTrendRanking.mostImproved.length > 0 ? `
    <div class="card">
      <div class="card-title">四、改善最多科室 🏆</div>
      <p style="color: #666; margin-bottom: 12px;">以下科室的沉默时间呈下降趋势，响应效率持续改善：</p>
      <table class="ranking-table">
        <thead>
          <tr>
            <th>排名</th>
            <th>科室</th>
            <th>期初均值</th>
            <th>期末均值</th>
            <th>变化量</th>
            <th>变化率</th>
            <th>趋势</th>
          </tr>
        </thead>
        <tbody>
          ${deptTrendRanking.mostImproved.map((dept, i) => `
          <tr>
            <td>${i + 1}</td>
            <td><strong>${escapeHtml(dept.deptCode)}</strong></td>
            <td>${dept.firstMonthMean.toFixed(1)} min</td>
            <td>${dept.lastMonthMean.toFixed(1)} min</td>
            <td class="trend-down">${dept.changeAmount > 0 ? '+' : ''}${dept.changeAmount.toFixed(1)} min</td>
            <td class="trend-down">${dept.changeRatio > 0 ? '+' : ''}${dept.changeRatio.toFixed(1)}%</td>
            <td><span class="badge badge-success">改善</span></td>
          </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
    ` : ''}

    <!-- 恶化最多科室 -->
    ${deptTrendRanking.mostWorsened.length > 0 ? `
    <div class="card">
      <div class="card-title">五、恶化最多科室 ⚠️</div>
      <p style="color: #666; margin-bottom: 12px;">以下科室的沉默时间呈上升趋势，需要重点关注和改进：</p>
      <table class="ranking-table">
        <thead>
          <tr>
            <th>排名</th>
            <th>科室</th>
            <th>期初均值</th>
            <th>期末均值</th>
            <th>变化量</th>
            <th>变化率</th>
            <th>趋势</th>
          </tr>
        </thead>
        <tbody>
          ${deptTrendRanking.mostWorsened.map((dept, i) => `
          <tr>
            <td>${i + 1}</td>
            <td><strong>${escapeHtml(dept.deptCode)}</strong></td>
            <td>${dept.firstMonthMean.toFixed(1)} min</td>
            <td>${dept.lastMonthMean.toFixed(1)} min</td>
            <td class="trend-up">${dept.changeAmount > 0 ? '+' : ''}${dept.changeAmount.toFixed(1)} min</td>
            <td class="trend-up">${dept.changeRatio > 0 ? '+' : ''}${dept.changeRatio.toFixed(1)}%</td>
            <td><span class="badge badge-danger">恶化</span></td>
          </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
    ` : ''}

    <!-- 页脚 -->
    <div class="footer">
      <p>本报告由危急值沉默时间患者风险追踪器自动生成</p>
      <p>阈值配置: T1=${thresholds.t1}min, T2=${thresholds.t2}min, T3=${thresholds.t3}min</p>
      <p style="margin-top: 8px; color: #999; font-size: 12px;">本报告仅供内部管理使用，请勿外传</p>
    </div>
  </div>

  <script>
    // 沉默时间均值趋势图
    const meanTrendChart = echarts.init(document.getElementById('${chartIds.meanTrend}'));
    const meanTrendOption = {
      tooltip: { trigger: 'axis' },
      legend: {
        data: ['T1均值', 'T2均值', 'T3均值', '总均值'],
        bottom: 0
      },
      grid: { left: '3%', right: '4%', bottom: '15%', top: '10%', containLabel: true },
      xAxis: {
        type: 'category',
        data: ${JSON.stringify(monthLabels)},
        axisLabel: { rotate: 30 }
      },
      yAxis: { type: 'value', name: '时间（分钟）' },
      series: [
        {
          name: 'T1均值',
          type: 'line',
          data: ${JSON.stringify(trendData.t1MeanTrend.map(t => t.value))},
          itemStyle: { color: '#4caf50' },
          smooth: true
        },
        {
          name: 'T2均值',
          type: 'line',
          data: ${JSON.stringify(trendData.t2MeanTrend.map(t => t.value))},
          itemStyle: { color: '#2196f3' },
          smooth: true
        },
        {
          name: 'T3均值',
          type: 'line',
          data: ${JSON.stringify(trendData.t3MeanTrend.map(t => t.value))},
          itemStyle: { color: '#ff9800' },
          smooth: true
        },
        {
          name: '总均值',
          type: 'line',
          data: ${JSON.stringify(trendData.overallMeanTrend.map(t => t.value))},
          itemStyle: { color: '#1a73e8' },
          smooth: true,
          lineStyle: { width: 3 }
        }
      ]
    };
    meanTrendChart.setOption(meanTrendOption);
    window.addEventListener('resize', function() { meanTrendChart.resize(); });

    // 超时率趋势图
    const overtimeTrendChart = echarts.init(document.getElementById('${chartIds.overtimeTrend}'));
    const overtimeTrendOption = {
      tooltip: { trigger: 'axis' },
      legend: {
        data: ['T1超时率', 'T2超时率', 'T3超时率', '总超时率'],
        bottom: 0
      },
      grid: { left: '3%', right: '4%', bottom: '15%', top: '10%', containLabel: true },
      xAxis: {
        type: 'category',
        data: ${JSON.stringify(monthLabels)},
        axisLabel: { rotate: 30 }
      },
      yAxis: { type: 'value', name: '超时率（%）', max: 100 },
      series: [
        {
          name: 'T1超时率',
          type: 'line',
          data: ${JSON.stringify(trendData.t1OvertimeTrend.map(t => t.value))},
          itemStyle: { color: '#4caf50' },
          smooth: true
        },
        {
          name: 'T2超时率',
          type: 'line',
          data: ${JSON.stringify(trendData.t2OvertimeTrend.map(t => t.value))},
          itemStyle: { color: '#2196f3' },
          smooth: true
        },
        {
          name: 'T3超时率',
          type: 'line',
          data: ${JSON.stringify(trendData.t3OvertimeTrend.map(t => t.value))},
          itemStyle: { color: '#ff9800' },
          smooth: true
        },
        {
          name: '总超时率',
          type: 'line',
          data: ${JSON.stringify(trendData.overallOvertimeTrend.map(t => t.value))},
          itemStyle: { color: '#d32f2f' },
          smooth: true,
          lineStyle: { width: 3 }
        }
      ]
    };
    overtimeTrendChart.setOption(overtimeTrendOption);
    window.addEventListener('resize', function() { overtimeTrendChart.resize(); });
  </script>
</body>
</html>`;
}
