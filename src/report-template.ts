/**
 * HTML 报告模板
 *
 * 包含医院风格的 CSS 样式、页眉页脚、响应式布局和打印友好样式。
 */

/**
 * 获取完整的 HTML 报告模板
 */
export function getReportTemplate(): string {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>危急值沉默时间风险追踪报告</title>
  <script src="https://cdn.jsdelivr.net/npm/echarts@5.4.3/dist/echarts.min.js"></script>
  <style>
    /* ========== 基础样式重置 ========== */
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }

    /* ========== 页面基础样式 ========== */
    html {
      font-size: 14px;
    }

    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Microsoft YaHei', 'PingFang SC', 'Hiragino Sans GB', sans-serif;
      background: #f0f4f8;
      color: #333;
      line-height: 1.6;
      -webkit-font-smoothing: antialiased;
      -moz-osx-font-smoothing: grayscale;
    }

    /* ========== 页面容器 ========== */
    .page-container {
      max-width: 1200px;
      margin: 0 auto;
      padding: 20px;
      background: #f0f4f8;
    }

    /* ========== 医院风格页眉 ========== */
    .page-header {
      background: linear-gradient(135deg, #0055b8 0%, #1a73e8 50%, #4dabf7 100%);
      color: white;
      padding: 32px 40px;
      border-radius: 12px;
      margin-bottom: 24px;
      position: relative;
      overflow: hidden;
      box-shadow: 0 4px 16px rgba(0, 86, 183, 0.3);
    }

    .page-header::before {
      content: '';
      position: absolute;
      top: 0;
      right: 0;
      width: 200px;
      height: 100%;
      background: linear-gradient(135deg, rgba(255,255,255,0.1) 0%, rgba(255,255,255,0) 100%);
      pointer-events: none;
    }

    .page-header .header-content {
      position: relative;
      z-index: 1;
    }

    .page-header .hospital-name {
      font-size: 14px;
      opacity: 0.9;
      margin-bottom: 8px;
      letter-spacing: 1px;
    }

    .page-header h1 {
      font-size: 28px;
      font-weight: 600;
      margin-bottom: 8px;
      letter-spacing: 0.5px;
    }

    .page-header .report-subtitle {
      font-size: 14px;
      opacity: 0.85;
      font-style: italic;
    }

    .page-header .report-meta {
      margin-top: 16px;
      display: flex;
      gap: 24px;
      font-size: 13px;
      opacity: 0.9;
    }

    .page-header .meta-item {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .page-header .meta-item::before {
      content: '';
      display: inline-block;
      width: 4px;
      height: 4px;
      background: white;
      border-radius: 50%;
    }

    /* ========== 卡片样式 ========== */
    .card {
      background: white;
      border-radius: 12px;
      padding: 24px;
      margin-bottom: 24px;
      box-shadow: 0 2px 12px rgba(0, 0, 0, 0.06);
      border: 1px solid rgba(0, 86, 183, 0.08);
    }

    .card-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 20px;
      padding-bottom: 16px;
      border-bottom: 2px solid #e8f0fe;
    }

    .card-title {
      font-size: 18px;
      font-weight: 600;
      color: #0055b8;
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .card-title::before {
      content: '';
      display: inline-block;
      width: 4px;
      height: 20px;
      background: linear-gradient(180deg, #0055b8, #1a73e8);
      border-radius: 2px;
    }

    .card-section {
      margin-top: 24px;
    }

    /* ========== 统计卡片网格 ========== */
    .stats-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 16px;
      margin-bottom: 24px;
    }

    .stat-card {
      background: white;
      border-radius: 10px;
      padding: 20px;
      text-align: center;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
      border: 1px solid #e8f0fe;
      transition: transform 0.2s ease, box-shadow 0.2s ease;
    }

    .stat-card:hover {
      transform: translateY(-2px);
      box-shadow: 0 4px 16px rgba(0, 86, 183, 0.12);
    }

    .stat-card .stat-icon {
      width: 48px;
      height: 48px;
      border-radius: 12px;
      display: flex;
      align-items: center;
      justify-content: center;
      margin: 0 auto 12px;
      font-size: 24px;
    }

    .stat-card.primary .stat-icon {
      background: linear-gradient(135deg, #e8f0fe 0%, #c2d9fc 100%);
      color: #0055b8;
    }

    .stat-card.warning .stat-icon {
      background: linear-gradient(135deg, #fff3e0 0%, #ffe0b2 100%);
      color: #e65100;
    }

    .stat-card.danger .stat-icon {
      background: linear-gradient(135deg, #ffebee 0%, #ffcdd2 100%);
      color: #c62828;
    }

    .stat-card.success .stat-icon {
      background: linear-gradient(135deg, #e8f5e9 0%, #c8e6c9 100%);
      color: #2e7d32;
    }

    .stat-value {
      font-size: 32px;
      font-weight: 700;
      color: #0055b8;
      line-height: 1.2;
    }

    .stat-card.warning .stat-value {
      color: #e65100;
    }

    .stat-card.danger .stat-value {
      color: #c62828;
    }

    .stat-card.success .stat-value {
      color: #2e7d32;
    }

    .stat-label {
      font-size: 13px;
      color: #666;
      margin-top: 6px;
    }

    /* ========== 图表容器 ========== */
    .chart-wrapper {
      background: white;
      border-radius: 10px;
      padding: 20px;
      margin: 16px 0;
      border: 1px solid #e8f0fe;
    }

    .chart-container {
      width: 100%;
      height: 400px;
      position: relative;
    }

    .chart-row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 24px;
    }

    @media (max-width: 900px) {
      .chart-row {
        grid-template-columns: 1fr;
      }
    }

    /* ========== 数据表格样式 ========== */
    .data-table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 16px;
      font-size: 13px;
    }

    .data-table thead {
      background: linear-gradient(135deg, #f8f9fa 0%, #e8f0fe 100%);
      position: sticky;
      top: 0;
    }

    .data-table th {
      padding: 14px 12px;
      text-align: left;
      font-weight: 600;
      color: #0055b8;
      border-bottom: 2px solid #c2d9fc;
      white-space: nowrap;
    }

    .data-table td {
      padding: 12px;
      border-bottom: 1px solid #e8f0fe;
      vertical-align: middle;
    }

    .data-table tbody tr {
      transition: background 0.15s ease;
    }

    .data-table tbody tr:hover {
      background: #f8faff;
    }

    .data-table tbody tr:nth-child(even) {
      background: #fafbff;
    }

    .data-table tbody tr:nth-child(even):hover {
      background: #f0f5ff;
    }

    .table-scroll {
      max-height: 450px;
      overflow-y: auto;
      border-radius: 8px;
      border: 1px solid #e8f0fe;
    }

    .table-scroll::-webkit-scrollbar {
      width: 6px;
      height: 6px;
    }

    .table-scroll::-webkit-scrollbar-track {
      background: #f0f4f8;
      border-radius: 3px;
    }

    .table-scroll::-webkit-scrollbar-thumb {
      background: #c2d9fc;
      border-radius: 3px;
    }

    .table-scroll::-webkit-scrollbar-thumb:hover {
      background: #1a73e8;
    }

    /* ========== 风险标签 ========== */
    .badge {
      display: inline-block;
      padding: 4px 10px;
      border-radius: 4px;
      font-size: 12px;
      font-weight: 500;
      text-align: center;
      white-space: nowrap;
    }

    .badge-high {
      background: linear-gradient(135deg, #ffebee 0%, #ffcdd2 100%);
      color: #c62828;
      border: 1px solid #ef9a9a;
    }

    .badge-medium {
      background: linear-gradient(135deg, #fff3e0 0%, #ffe0b2 100%);
      color: #e65100;
      border: 1px solid #ffcc80;
    }

    .badge-low {
      background: linear-gradient(135deg, #e8f5e9 0%, #c8e6c9 100%);
      color: #2e7d32;
      border: 1px solid #a5d6a7;
    }

    /* ========== 进度条 ========== */
    .progress-bar {
      height: 8px;
      background: #e8f0fe;
      border-radius: 4px;
      overflow: hidden;
      margin-top: 6px;
    }

    .progress-bar-fill {
      height: 100%;
      background: linear-gradient(90deg, #4caf50, #8bc34a);
      border-radius: 4px;
      transition: width 0.4s ease;
    }

    .progress-bar-fill.warning {
      background: linear-gradient(90deg, #ff9800, #ffc107);
    }

    .progress-bar-fill.danger {
      background: linear-gradient(90deg, #f44336, #e91e63);
    }

    .progress-bar-fill.success {
      background: linear-gradient(90deg, #4caf50, #8bc34a);
    }

    /* ========== 汇总表格 ========== */
    .summary-table {
      width: 100%;
      margin-top: 16px;
      border-collapse: collapse;
    }

    .summary-table th {
      width: 30%;
      background: #f8f9fa;
      padding: 12px 16px;
      text-align: left;
      font-weight: 500;
      color: #555;
      border: 1px solid #e8f0fe;
    }

    .summary-table td {
      padding: 12px 16px;
      border: 1px solid #e8f0fe;
      color: #333;
    }

    /* ========== LLM 总结区块 ========== */
    .llm-summary {
      padding: 20px;
      border-radius: 10px;
      margin-top: 12px;
    }

    .llm-summary.available {
      background: linear-gradient(135deg, #e8f5e9 0%, #f1f8e9 100%);
      border-left: 4px solid #4caf50;
    }

    .llm-summary.unavailable {
      background: #f8f9fa;
      border-left: 4px solid #bdbdbd;
    }

    .llm-summary p {
      line-height: 1.8;
    }

    /* ========== 打印友好样式 ========== */
    @media print {
      @page {
        size: A4 landscape;
        margin: 15mm;
      }

      html {
        font-size: 12px;
      }

      body {
        background: white;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }

      .page-container {
        max-width: 100%;
        padding: 0;
        background: white;
      }

      .page-header {
        background: #0055b8 !important;
        color: white !important;
        border-radius: 8px;
        padding: 20px 24px;
        margin-bottom: 16px;
        box-shadow: none;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }

      .page-header::before {
        display: none;
      }

      .card {
        box-shadow: none;
        border: 1px solid #ddd;
        border-radius: 8px;
        padding: 16px;
        margin-bottom: 16px;
        page-break-inside: avoid;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }

      .card-header {
        border-bottom: 1px solid #ddd;
        padding-bottom: 12px;
        margin-bottom: 16px;
      }

      .stats-grid {
        gap: 12px;
      }

      .stat-card {
        border: 1px solid #ddd;
        border-radius: 8px;
        padding: 12px;
        page-break-inside: avoid;
      }

      .stat-card:hover {
        transform: none;
        box-shadow: none;
      }

      .stat-value {
        font-size: 24px;
      }

      .chart-container {
        height: 300px;
        page-break-inside: avoid;
      }

      .chart-wrapper {
        border: 1px solid #ddd;
        padding: 12px;
        page-break-inside: avoid;
      }

      .data-table {
        font-size: 11px;
      }

      .data-table th {
        background: #f0f4f8 !important;
        padding: 8px;
      }

      .data-table td {
        padding: 8px;
      }

      .table-scroll {
        max-height: none;
        overflow: visible;
        border: none;
      }

      .badge {
        border: 1px solid currentColor;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }

      .no-print {
        display: none !important;
      }

      .footer {
        page-break-before: always;
      }
    }

    /* ========== 响应式布局 ========== */
    @media (max-width: 768px) {
      .page-header {
        padding: 24px 20px;
      }

      .page-header h1 {
        font-size: 22px;
      }

      .page-header .report-meta {
        flex-direction: column;
        gap: 8px;
      }

      .card {
        padding: 16px;
      }

      .stats-grid {
        grid-template-columns: 1fr 1fr;
      }

      .chart-container {
        height: 300px;
      }
    }

    @media (max-width: 480px) {
      .stats-grid {
        grid-template-columns: 1fr;
      }
    }

    /* ========== 页脚 ========== */
    .page-footer {
      text-align: center;
      padding: 24px 20px;
      margin-top: 32px;
      border-top: 1px solid #e8f0fe;
      color: #666;
      font-size: 12px;
    }

    .page-footer .confidential {
      color: #c62828;
      font-weight: 500;
      margin-bottom: 8px;
    }

    .page-footer .footer-info {
      display: flex;
      justify-content: center;
      gap: 24px;
      flex-wrap: wrap;
    }

    .page-footer .divider {
      color: #ccc;
    }
  </style>
</head>
<body>
  {{CONTENT}}
</body>
</html>`;
}

/**
 * 获取页眉 HTML
 */
export function getHeaderTemplate(): string {
  return `
    <div class="page-header">
      <div class="header-content">
        <div class="hospital-name">{{HOSPITAL_NAME}}</div>
        <h1>危急值沉默时间患者风险追踪报告</h1>
        <div class="report-subtitle">Critical Value Silence Risk Tracker Report</div>
        <div class="report-meta">
          <span class="meta-item">生成日期：{{GENERATED_DATE}}</span>
          <span class="meta-item">报告编号：{{REPORT_ID}}</span>
          <span class="meta-item">数据周期：{{DATA_PERIOD}}</span>
        </div>
      </div>
    </div>
  `;
}

/**
 * 获取统计卡片 HTML
 */
export function getStatsCardsTemplate(): string {
  return `
    <div class="stats-grid">
      <div class="stat-card primary">
        <div class="stat-icon">📊</div>
        <div class="stat-value">{{TOTAL_RECORDS}}</div>
        <div class="stat-label">关联记录数</div>
      </div>
      <div class="stat-card warning">
        <div class="stat-icon">⏱️</div>
        <div class="stat-value">{{AVG_SILENCE_TIME}}</div>
        <div class="stat-label">平均沉默时间（分钟）</div>
      </div>
      <div class="stat-card danger">
        <div class="stat-icon">⚠️</div>
        <div class="stat-value">{{HIGH_RISK_COUNT}}</div>
        <div class="stat-label">高风险记录</div>
      </div>
      <div class="stat-card danger">
        <div class="stat-icon">🚨</div>
        <div class="stat-value">{{ADVERSE_RATE}}</div>
        <div class="stat-label">不良预后率</div>
      </div>
    </div>
  `;
}

/**
 * 获取页脚 HTML
 */
export function getFooterTemplate(): string {
  return `
    <div class="page-footer">
      <div class="confidential">本报告仅供内部管理使用，请勿外传</div>
      <div class="footer-info">
        <span>危急值沉默时间患者风险追踪器</span>
        <span class="divider">|</span>
        <span>v1.0.0</span>
        <span class="divider">|</span>
        <span>{{GENERATED_DATE}}</span>
      </div>
    </div>
  `;
}

/**
 * 生成图表容器的占位符
 */
export function getChartPlaceholder(chartId: string): string {
  return `<div class="chart-wrapper"><div class="chart-container" id="${chartId}"></div></div>`;
}

/**
 * 辅助函数：风险标签类名
 */
export function getRiskBadgeClass(overtimeRatio: number): string {
  if (overtimeRatio > 30) return 'badge-high';
  if (overtimeRatio > 15) return 'badge-medium';
  return 'badge-low';
}

/**
 * 辅助函数：风险标签文本
 */
export function getRiskLabel(overtimeRatio: number): string {
  if (overtimeRatio > 30) return '高风险';
  if (overtimeRatio > 15) return '中风险';
  return '低风险';
}

/**
 * 辅助函数：进度条类名
 */
export function getProgressClass(overtimeRatio: number): string {
  if (overtimeRatio > 30) return 'danger';
  if (overtimeRatio > 15) return 'warning';
  return 'success';
}

/**
 * 辅助函数：格式化日期
 */
export function formatDate(date: Date): string {
  const d = new Date(date);
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
}

/**
 * 辅助函数：HTML 转义
 */
export function escapeHtml(text: string): string {
  const map: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;',
  };
  return text.replace(/[&<>"']/g, (char) => map[char] || char);
}
