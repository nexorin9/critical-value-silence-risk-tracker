# 危急值沉默时间患者风险追踪器

## 项目简介

**危急值沉默时间患者风险追踪器**（Critical Value Silence Risk Tracker）是一款面向医院医务科、感控科和检验科的数据分析工具。

### 背景

危急值是可能导致患者严重后果的检验异常指标。从检验科审核发出到临床确认的"沉默时间"过长，可能延误救治，影响患者预后。本工具通过分析 LIS（实验室信息系统）危急值时间戳数据，自动计算沉默时间、关联患者预后、识别高风险环节，帮助医院优化危急值响应流程。

### 核心功能

- **沉默时间分段分析**：将危急值处理流程拆分为三段（T1审核→发出、T2发出→接收、T3接收→确认），分别计算超时风险
- **患者级风险追踪**：关联危急值记录与患者预后数据，识别高风险患者
- **科室/检验项目对比**：按科室、检验项目聚合超时统计，支持横向对比
- **HTML 可视化报告**：生成专业的中文报告，支持打印和分享
- **SOP 整改建议**：基于分析结果自动生成针对性的改进建议
- **趋势分析**（多月份对比）：追踪月度变化，评估改进效果
- **LLM 智能解读**（可选）：调用大模型生成自然语言总结

### 技术栈

- **Node.js / TypeScript**：现代化的 CLI 工具
- **ECharts**：交互式图表可视化
- **PapaParse**：CSV 数据解析
- **可选 LLM**：OpenAI 兼容 API 生成自然语言总结

---

## 快速开始

### 安装依赖

```bash
npm install
```

### 构建

```bash
npm run build
```

### 生成示例数据

本项目提供示例数据生成脚本，可生成 200 条模拟危急值记录和对应患者预后记录，包含正常记录和异常超时记录，用于演示和测试。

```bash
npm run generate-sample
```

**生成规则：**
- 默认生成 200 条记录，约 72% 为正常记录，28% 为异常记录（含超时）
- 其中约 8% 为严重异常（严重超时）
- 沉默时间与患者不良预后概率相关联
- 数据覆盖 10 个科室、15 种常见检验项目

### 运行分析

#### 单文件模式（标准分析）

```bash
# 使用示例数据
npm start -- \
  --critical-value data/sample-critical-values.csv \
  --outcome data/sample-outcomes.csv \
  --output data/report.html

# 使用自定义数据
npm start -- \
  --critical-value /path/to/your/critical-values.csv \
  --outcome /path/to/your/outcomes.csv \
  --output /path/to/report.html

# 指定医院名称
npm start -- \
  --critical-value data/sample-critical-values.csv \
  --outcome data/sample-outcomes.csv \
  --output data/report.html \
  --hospital-name "XX市人民医院"
```

#### 多文件模式（趋势分析）

```bash
# 多个月份数据对比分析
npm start -- \
  --multi data/cv-2026-01.csv \
  --multi data/cv-2026-02.csv \
  --multi data/cv-2026-03.csv \
  --multi-outcome data/outcome-2026-01.csv \
  --multi-outcome data/outcome-2026-02.csv \
  --multi-outcome data/outcome-2026-03.csv \
  --output data/trend-report.html
```

### 示例输出

运行成功后，终端会输出汇总信息：

```
============================================
危急值沉默时间分析报告
============================================
数据加载:
  - 危急值记录: 200 条
  - 预后记录: 200 条
  - 关联率: 100.0%

沉默时间统计:
  - T1 (审核→发出): 平均 3.2 分钟, 超时率 0.0%
  - T2 (发出→接收): 平均 4.8 分钟, 超时率 33.0%
  - T3 (接收到确认): 平均 28.5 分钟, 超时率 19.0%
  - 总体沉默时间: 平均 36.5 分钟, P90: 65 分钟

超时异常检测:
  - 检测到 172 个超时异常记录 (86.0%)

患者风险分布:
  - 高风险: 90 人 (45.0%)
  - 中风险: 42 人 (21.0%)
  - 低风险: 68 人 (34.0%)

高风险科室 Top3:
  1. ICU: 超时率 36.8%
  2. 神经内科: 超时率 35.7%
  3. 肾内科: 超时率 33.3%

高风险检验项目 Top3:
  1. 血红蛋白: 超时率 41.7%
  2. 血小板: 超时率 40.0%
  3. 尿素氮: 超时率 35.7%

数据质量评分: 100/100 (正常)

============================================
报告已生成: data/report.html
============================================
```

### CLI 参数说明

#### 单文件模式（必需参数）

| 参数 | 说明 | 必需 |
|------|------|------|
| `--critical-value <path>` | LIS 危急值时间戳 CSV 路径 | 是 |
| `--outcome <path>` | 患者预后数据 CSV 路径 | 是 |
| `--output <path>` | HTML 报告输出路径 | 是 |

#### 阈值参数（可选）

| 参数 | 说明 | 默认值 |
|------|------|--------|
| `--config <path>` | 自定义阈值配置文件路径（JSON格式） | 使用内置默认值 |
| `--t1-threshold <minutes>` | T1 超时阈值：审核→发出（分钟） | 30 分钟 |
| `--t2-threshold <minutes>` | T2 超时阈值：发出→接收（分钟） | 15 分钟 |
| `--t3-threshold <minutes>` | T3 超时阈值：接收→确认（分钟） | 60 分钟 |

#### 多文件模式参数（趋势分析，可选）

| 参数 | 说明 | 必需 |
|------|------|------|
| `--multi <path>` | 多个月份的危急值 CSV 路径（可重复使用） | 否 |
| `--multi-outcome <path>` | 多个月份的患者预后 CSV 路径（一一对应） | 否 |

#### 其他参数

| 参数 | 说明 | 必需 |
|------|------|------|
| `--hospital-name <name>` | 医院名称（显示在报告页眉） | 否 |
| `--help` | 显示完整帮助信息 | 否 |

### 数据格式

#### 危急值 CSV 格式

```csv
patientId,deptCode,testItem,auditTime,emitTime,receiveTime,confirmTime
P001,ICU,Lactate,2024-01-15 08:30:00,2024-01-15 08:35:00,2024-01-15 08:42:00,2024-01-15 09:05:00
```

| 字段 | 说明 |
|------|------|
| patientId | 患者ID |
| deptCode | 科室代码 |
| testItem | 检验项目 |
| auditTime | 检验审核时间 |
| emitTime | 结果发出时间 |
| receiveTime | 临床接收时间 |
| confirmTime | 临床确认时间 |

#### 患者预后 CSV 格式

```csv
patientId,admissionDays,admissionDiagnosis,dischargeOutcome
P001,12,重症肺炎,好转出院
```

| 字段 | 说明 |
|------|------|
| patientId | 患者ID |
| admissionDays | 住院天数 |
| admissionDiagnosis | 入院诊断 |
| dischargeOutcome | 出院转归 |

---

## 报告解读

### 沉默时间分段

- **T1（审核→发出）**：检验科内部处理时间
- **T2（发出→接收）**：通知链路时间
- **T3（接收到确认）**：临床响应时间

### 风险等级

- **高风险**：沉默时间超过阈值且关联不良预后
- **中风险**：沉默时间超过阈值
- **低风险**：沉默时间在阈值内

### 排行榜

- **科室超时率排行榜**：按科室汇总超时比例
- **检验项目超时率排行榜**：按检验项目汇总超时比例

---

## 配置阈值

### 方式一：使用配置文件（推荐）

编辑 `config/default-thresholds.json` 自定义超时阈值：

```json
{
  "t1": 30,
  "t2": 15,
  "t3": 60
}
```

在运行命令时使用 `--config` 参数加载配置：

```bash
npm start -- \
  --critical-value data/sample-critical-values.csv \
  --outcome data/sample-outcomes.csv \
  --output data/report.html \
  --config config/default-thresholds.json
```

### 方式二：使用 CLI 参数

直接通过 CLI 参数指定阈值：

```bash
npm start -- \
  --critical-value data/sample-critical-values.csv \
  --outcome data/sample-outcomes.csv \
  --output data/report.html \
  --t1-threshold 20 \
  --t2-threshold 10 \
  --t3-threshold 45
```

### 参数优先级

CLI 参数 > 配置文件 > 默认值

即：使用 `--config` 加载配置文件后，仍可通过 CLI 参数覆盖其中的特定值。

---

## 常见问题

**Q: 危急值 CSV 中部分记录缺少某些时间字段怎么办？**
A: 工具会进行数据质量检查，缺失字段比例过高时会发出警告，但仍会基于可用字段进行分析。

**Q: 如何配置 LLM 解读功能？**
A: 在项目根目录创建 `.env` 文件，填入 `OPENAI_API_URL` 和 `OPENAI_API_KEY`。若未配置，报告将正常生成但不含 LLM 总结。

**Q: 支持多个月份数据对比吗？**
A: 是的，使用 `--multi` 参数输入多个月份的 CSV 文件，即可生成趋势分析页。

---

## 项目结构

```
critical-value-silence-risk-tracker/
├── src/
│   ├── cli.ts                 # CLI 入口
│   ├── data-loader.ts         # 数据加载和解析
│   ├── silence-analyzer.ts    # 沉默时间分析引擎
│   ├── outcome-correlator.ts  # 预后关联分析
│   ├── report-generator.ts     # HTML 报告生成
│   ├── report-template.ts     # 报告模板和样式
│   ├── sop-recommender.ts     # SOP 整改建议生成
│   ├── data-quality-checker.ts # 数据质量检查
│   ├── llm-explainer.ts       # LLM 解释生成（可选）
│   └── types.ts               # 类型定义
├── scripts/
│   └── generate-sample-data.ts # 示例数据生成
├── config/
│   └── default-thresholds.json # 默认阈值配置
├── data/                       # 数据目录
├── dist/                       # 编译输出
├── node_modules/
├── .gitignore
├── package.json
├── tsconfig.json
└── README.md
```

---

## License

MIT

---

## 支持作者

如果您觉得这个项目对您有帮助，欢迎打赏支持！
Wechat:gdgdmp
![Buy Me a Coffee](buymeacoffee.png)

**Buy me a coffee (crypto)**

| 币种 | 地址 |
|------|------|
| BTC | `bc1qc0f5tv577z7yt59tw8sqaq3tey98xehy32frzd` |
| ETH / USDT | `0x3b7b6c47491e4778157f0756102f134d05070704` |
| SOL | `6Xuk373zc6x6XWcAAuqvbWW92zabJdCmN3CSwpsVM6sd` |
