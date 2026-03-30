/**
 * LLM 解释生成模块
 *
 * 调用 OpenAI 兼容 API，根据分析数据生成自然语言总结，
 * 帮助非数据专业人员理解报告。
 */

import fs from 'fs';
import path from 'path';
import type { AnalysisData } from './report-generator.js';

// ============= LLM 配置接口 =============

export interface LLMConfig {
  apiUrl: string;
  apiKey: string;
  model: string;
}

// ============= LLM 总结结果接口 =============

export interface LLMSummaryResult {
  available: boolean;
  summary?: string;
  error?: string;
}

// ============= 配置加载 =============

/**
 * 从 .env 文件加载 LLM 配置
 * 若无配置或文件不存在，返回 null
 */
export function loadLLMConfig(): LLMConfig | null {
  // 尝试查找 .env 文件（项目根目录）
  const envPaths = [
    path.join(process.cwd(), '.env'),
    path.join(process.cwd(), '..', '.env'),
  ];

  let envContent = '';
  for (const envPath of envPaths) {
    if (fs.existsSync(envPath)) {
      envContent = fs.readFileSync(envPath, 'utf-8');
      break;
    }
  }

  if (!envContent) {
    return null;
  }

  // 解析 .env 内容
  const config: Record<string, string> = {};
  envContent.split('\n').forEach(line => {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith('#')) {
      const [key, ...valueParts] = trimmed.split('=');
      if (key && valueParts.length > 0) {
        config[key.trim()] = valueParts.join('=').trim();
      }
    }
  });

  const apiUrl = config['OPENAI_API_URL'];
  const apiKey = config['OPENAI_API_KEY'];

  if (!apiUrl || !apiKey) {
    return null;
  }

  return {
    apiUrl,
    apiKey,
    model: config['OPENAI_API_MODEL'] || 'gpt-3.5-turbo',
  };
}

// ============= LLM 调用 =============

/**
 * 调用 LLM API 生成总结
 */
async function callLLMAPI(config: LLMConfig, prompt: string): Promise<string> {
  const response = await fetch(config.apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      messages: [
        {
          role: 'system',
          content: `你是一位医院管理数据分析专家，擅长解读危急值管理数据并给出改进建议。
请用专业但易懂的语言总结数据分析结果，重点关注：
1. 高风险环节和科室
2. 沉默时间与患者预后的关联
3. 具体可执行的改进建议
回答应该简洁、有条理，适合医院管理层阅读。`
        },
        {
          role: 'user',
          content: prompt
        }
      ],
      temperature: 0.7,
      max_tokens: 1000,
    }),
  });

  if (!response.ok) {
    throw new Error(`LLM API 调用失败: ${response.status} ${response.statusText}`);
  }

  const result = await response.json() as { choices: Array<{ message: { content: string } }> };

  if (!result.choices || result.choices.length === 0) {
    throw new Error('LLM API 返回内容为空');
  }

  return result.choices[0].message.content;
}

// ============= 总结生成 =============

/**
 * 根据分析数据生成自然语言总结
 */
export async function generateSummary(analysisData: AnalysisData): Promise<LLMSummaryResult> {
  const config = loadLLMConfig();

  if (!config) {
    return {
      available: false,
      error: 'LLM 配置不可用（未设置 OPENAI_API_URL 和 OPENAI_API_KEY）'
    };
  }

  try {
    // 构建 prompt
    const prompt = buildPrompt(analysisData);

    // 调用 LLM
    const summary = await callLLMAPI(config, prompt);

    return {
      available: true,
      summary,
    };
  } catch (error) {
    return {
      available: false,
      error: error instanceof Error ? error.message : '未知错误'
    };
  }
}

/**
 * 构建 LLM prompt
 */
function buildPrompt(data: AnalysisData): string {
  const { statistics, deptStats, correlationAnalysis, thresholds } = data;
  const { correlationResult, riskPatterns } = correlationAnalysis;

  // 找出最需改进的科室
  const worstDepts = [...deptStats]
    .sort((a, b) => b.overallStats.overtimeRatio - a.overallStats.overtimeRatio)
    .slice(0, 3);

  // 找出最需改进的检验项目
  const worstTestItems = [...data.testItemStats]
    .sort((a, b) => b.overallStats.overtimeRatio - a.overallStats.overtimeRatio)
    .slice(0, 3);

  // 找出问题最大的环节
  const segmentOvertime = [
    { name: 'T1（审核→发出）', ratio: statistics.t1.overtimeRatio, threshold: thresholds.t1 },
    { name: 'T2（发出→接收）', ratio: statistics.t2.overtimeRatio, threshold: thresholds.t2 },
    { name: 'T3（接收到确认）', ratio: statistics.t3.overtimeRatio, threshold: thresholds.t3 },
  ];
  const worstSegment = segmentOvertime.sort((a, b) => b.ratio - a.ratio)[0];

  const prompt = `请分析以下危急值沉默时间管理数据，并给出改进建议：

【数据概览】
- 分析记录数：${correlationAnalysis.linkedRecords.length} 条
- 总体平均沉默时间：${statistics.overall.mean.toFixed(1)} 分钟
- 超时率：${statistics.overall.overtimeRatio}%
- 不良预后率：${correlationResult.summary.adverseOutcomeRatio}%

【各环节超时率】
- T1（审核→发出）：${statistics.t1.overtimeRatio}%（阈值：${thresholds.t1}分钟）
- T2（发出→接收）：${statistics.t2.overtimeRatio}%（阈值：${thresholds.t2}分钟）
- T3（接收到确认）：${statistics.t3.overtimeRatio}%（阈值：${thresholds.t3}分钟）

【最需改进的科室 Top3】
${worstDepts.map((d, i) => `${i + 1}. ${d.deptCode}：超时率 ${d.overallStats.overtimeRatio}%，平均沉默时间 ${d.overallStats.mean.toFixed(1)} 分钟`).join('\n')}

【最需改进的检验项目 Top3】
${worstTestItems.map((t, i) => `${i + 1}. ${t.testItem}：超时率 ${t.overallStats.overtimeRatio}%，平均沉默时间 ${t.overallStats.mean.toFixed(1)} 分钟`).join('\n')}

【问题最大的环节】
${worstSegment.name}超时率最高，达 ${worstSegment.ratio}%

【风险模式】
${riskPatterns.length > 0
    ? riskPatterns.slice(0, 3).map((p, i) => `${i + 1}. ${p.deptCode} + ${p.testItem}：不良预后率 ${p.adverseOutcomeRatio}%，平均沉默时间 ${p.avgSilenceMinutes} 分钟`).join('\n')
    : '未发现明显的高风险模式'
}

【相关性分析】
- 沉默时间与不良预后的相关系数：${correlationResult.correlationCoefficient}
- 高风险记录占比：${((correlationResult.summary.highRiskRecords / correlationResult.summary.linkedRecords) * 100).toFixed(1)}%

请给出：
1. 当前管理中存在的主要问题
2. 最需要改进的环节和科室
3. 具体可执行的整改建议（3-5条）
`;

  return prompt;
}

// ============= 同步版本（不调用 API，仅返回不可用状态）=============

/**
 * 同步版本：检查 LLM 是否可用（不实际调用 API）
 */
export function isLLMAvailable(): boolean {
  return loadLLMConfig() !== null;
}

/**
 * 获取 LLM 不可用时的默认提示文本
 */
export function getUnavailableMessage(): string {
  return 'LLM 总结不可用（未配置 OPENAI_API_URL 和 OPENAI_API_KEY）。如需生成智能总结，请参考上述数据和报告进行人工分析。';
}