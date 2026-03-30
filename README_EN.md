# Critical Value Silence Risk Tracker

## Project Overview

**Critical Value Silence Risk Tracker** is a data analysis tool designed for hospital medical affairs departments, infection control departments, and clinical laboratory departments.

### Background

Critical values are test abnormalities that may lead to severe patient outcomes. Prolonged "silence time" from when the laboratory reviews and releases a critical value to when the clinical team acknowledges it may delay treatment and affect patient prognosis. This tool analyzes LIS (Laboratory Information System) critical value timestamp data to automatically calculate silence time, correlate patient outcomes, identify high-risk stages, and help hospitals optimize their critical value response workflows.

### Core Features

- **Silence Time Segmentation Analysis**: Divides critical value handling into three phases (T1: Review→Release, T2: Release→Receipt, T3: Receipt→Acknowledgment), calculating timeout risk for each phase
- **Patient-Level Risk Tracking**: Correlates critical value records with patient outcome data to identify high-risk patients
- **Department/Test Item Comparison**: Aggregates timeout statistics by department and test item for cross-comparison
- **HTML Visual Reports**: Generates professional Chinese-language reports supporting print and share
- **SOP Improvement Suggestions**: Auto-generates targeted improvement recommendations based on analysis results
- **Trend Analysis** (Multi-Month Comparison): Tracks monthly changes and evaluates improvement effectiveness
- **LLM Smart Interpretation** (Optional): Calls large language models to generate natural language summaries

### Tech Stack

- **Node.js / TypeScript**: Modern CLI tool
- **ECharts**: Interactive chart visualization
- **PapaParse**: CSV data parsing
- **Optional LLM**: OpenAI-compatible API for natural language summaries

---

## Quick Start

### Install Dependencies

```bash
npm install
```

### Build

```bash
npm run build
```

### Generate Sample Data

The project provides a sample data generation script that creates 200 simulated critical value records and corresponding patient outcome records, including both normal and abnormal timeout records, for demonstration and testing.

```bash
npm run generate-sample
```

**Generation Rules:**
- Default: 200 records, ~72% normal, ~28% abnormal (including timeouts)
- ~8% severe abnormalities (severe timeouts)
- Silence time is correlated with probability of adverse patient outcomes
- Data covers 10 departments, 15 common test items

### Run Analysis

#### Single File Mode (Standard Analysis)

```bash
# Using sample data
npm start -- \
  --critical-value data/sample-critical-values.csv \
  --outcome data/sample-outcomes.csv \
  --output data/report.html

# Using custom data
npm start -- \
  --critical-value /path/to/your/critical-values.csv \
  --outcome /path/to/your/outcomes.csv \
  --output /path/to/report.html

# Specify hospital name
npm start -- \
  --critical-value data/sample-critical-values.csv \
  --outcome data/sample-outcomes.csv \
  --output data/report.html \
  --hospital-name "XX City People's Hospital"
```

#### Multi-File Mode (Trend Analysis)

```bash
# Multi-month data comparison analysis
npm start -- \
  --multi data/cv-2026-01.csv \
  --multi data/cv-2026-02.csv \
  --multi data/cv-2026-03.csv \
  --multi-outcome data/outcome-2026-01.csv \
  --multi-outcome data/outcome-2026-02.csv \
  --multi-outcome data/outcome-2026-03.csv \
  --output data/trend-report.html
```

### Example Output

Upon successful execution, the terminal outputs summary information:

```
============================================
Critical Value Silence Time Analysis Report
============================================
Data Loaded:
  - Critical Value Records: 200
  - Outcome Records: 200
  - Correlation Rate: 100.0%

Silence Time Statistics:
  - T1 (Review→Release): Avg 3.2 min, Timeout Rate 0.0%
  - T2 (Release→Receipt): Avg 4.8 min, Timeout Rate 33.0%
  - T3 (Receipt→Acknowledgment): Avg 28.5 min, Timeout Rate 19.0%
  - Total Silence Time: Avg 36.5 min, P90: 65 min

Timeout Anomaly Detection:
  - Detected 172 timeout anomaly records (86.0%)

Patient Risk Distribution:
  - High Risk: 90 (45.0%)
  - Medium Risk: 42 (21.0%)
  - Low Risk: 68 (34.0%)

Top 3 High-Risk Departments:
  1. ICU: Timeout Rate 36.8%
  2. Neurology: Timeout Rate 35.7%
  3. Nephrology: Timeout Rate 33.3%

Top 3 High-Risk Test Items:
  1. Hemoglobin: Timeout Rate 41.7%
  2. Platelet: Timeout Rate 40.0%
  3. Blood Urea Nitrogen: Timeout Rate 35.7%

Data Quality Score: 100/100 (Normal)

============================================
Report Generated: data/report.html
============================================
```

### CLI Parameter Reference

#### Single File Mode (Required Parameters)

| Parameter | Description | Required |
|-----------|-------------|----------|
| `--critical-value <path>` | LIS critical value timestamp CSV path | Yes |
| `--outcome <path>` | Patient outcome data CSV path | Yes |
| `--output <path>` | HTML report output path | Yes |

#### Threshold Parameters (Optional)

| Parameter | Description | Default |
|-----------|-------------|---------|
| `--config <path>` | Custom threshold config file path (JSON format) | Use built-in defaults |
| `--t1-threshold <minutes>` | T1 timeout threshold: Review→Release (minutes) | 30 min |
| `--t2-threshold <minutes>` | T2 timeout threshold: Release→Receipt (minutes) | 15 min |
| `--t3-threshold <minutes>` | T3 timeout threshold: Receipt→Acknowledgment (minutes) | 60 min |

#### Multi-File Mode Parameters (Trend Analysis, Optional)

| Parameter | Description | Required |
|-----------|-------------|----------|
| `--multi <path>` | Multi-month critical value CSV paths (can be repeated) | No |
| `--multi-outcome <path>` | Multi-month patient outcome CSV paths (one-to-one correspondence) | No |

#### Other Parameters

| Parameter | Description | Required |
|-----------|-------------|----------|
| `--hospital-name <name>` | Hospital name (displayed in report header) | No |
| `--help` | Display full help information | No |

### Data Format

#### Critical Value CSV Format

```csv
patientId,deptCode,testItem,auditTime,emitTime,receiveTime,confirmTime
P001,ICU,Lactate,2024-01-15 08:30:00,2024-01-15 08:35:00,2024-01-15 08:42:00,2024-01-15 09:05:00
```

| Field | Description |
|-------|-------------|
| patientId | Patient ID |
| deptCode | Department Code |
| testItem | Test Item |
| auditTime | Laboratory Review Time |
| emitTime | Result Release Time |
| receiveTime | Clinical Receipt Time |
| confirmTime | Clinical Acknowledgment Time |

#### Patient Outcome CSV Format

```csv
patientId,admissionDays,admissionDiagnosis,dischargeOutcome
P001,12,Severe Pneumonia,Improved and Discharged
```

| Field | Description |
|-------|-------------|
| patientId | Patient ID |
| admissionDays | Length of Stay |
| admissionDiagnosis | Admission Diagnosis |
| dischargeOutcome | Discharge Outcome |

---

## Report Interpretation

### Silence Time Segmentation

- **T1 (Review→Release)**: Laboratory internal processing time
- **T2 (Release→Receipt)**: Notification chain time
- **T3 (Receipt→Acknowledgment)**: Clinical response time

### Risk Levels

- **High Risk**: Silence time exceeds threshold AND correlated with adverse outcome
- **Medium Risk**: Silence time exceeds threshold
- **Low Risk**: Silence time within threshold

### Leaderboards

- **Department Timeout Rate Leaderboard**: Summarized timeout ratio by department
- **Test Item Timeout Rate Leaderboard**: Summarized timeout ratio by test item

---

## Configuring Thresholds

### Method 1: Using Configuration File (Recommended)

Edit `config/default-thresholds.json` to customize timeout thresholds:

```json
{
  "t1": 30,
  "t2": 15,
  "t3": 60
}
```

Use the `--config` parameter to load the configuration when running:

```bash
npm start -- \
  --critical-value data/sample-critical-values.csv \
  --outcome data/sample-outcomes.csv \
  --output data/report.html \
  --config config/default-thresholds.json
```

### Method 2: Using CLI Parameters

Specify thresholds directly via CLI parameters:

```bash
npm start -- \
  --critical-value data/sample-critical-values.csv \
  --outcome data/sample-outcomes.csv \
  --output data/report.html \
  --t1-threshold 20 \
  --t2-threshold 10 \
  --t3-threshold 45
```

### Parameter Priority

CLI Parameters > Configuration File > Defaults

Meaning: After loading a configuration file with `--config`, specific values can still be overridden via CLI parameters.

---

## FAQ

**Q: What if some records in the critical value CSV are missing certain timestamp fields?**
A: The tool performs data quality checks and will warn if the proportion of missing fields is too high, but will still analyze based on available fields.

**Q: How to configure the LLM interpretation feature?**
A: Create a `.env` file in the project root with `OPENAI_API_URL` and `OPENAI_API_KEY`. If not configured, the report will generate normally but without LLM summaries.

**Q: Does it support multi-month data comparison?**
A: Yes, using the `--multi` parameter to input multiple months of CSV files generates a trend analysis page.

---

## Project Structure

```
critical-value-silence-risk-tracker/
├── src/
│   ├── cli.ts                 # CLI entry point
│   ├── data-loader.ts         # Data loading and parsing
│   ├── silence-analyzer.ts    # Silence time analysis engine
│   ├── outcome-correlator.ts  # Outcome correlation analysis
│   ├── report-generator.ts     # HTML report generation
│   ├── report-template.ts     # Report template and styles
│   ├── sop-recommender.ts     # SOP improvement suggestion generation
│   ├── data-quality-checker.ts # Data quality checks
│   ├── llm-explainer.ts       # LLM explanation generation (optional)
│   └── types.ts               # Type definitions
├── scripts/
│   └── generate-sample-data.ts # Sample data generation
├── config/
│   └── default-thresholds.json # Default threshold configuration
├── data/                       # Data directory
├── dist/                       # Build output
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

## Support the Author

If you find this project helpful, feel free to buy me a coffee! ☕

![Buy Me a Coffee](buymeacoffee.png)

**Buy me a coffee (crypto)**

| Chain | Address |
|-------|---------|
| BTC | `bc1qc0f5tv577z7yt59tw8sqaq3tey98xehy32frzd` |
| ETH / USDT | `0x3b7b6c47491e4778157f0756102f134d05070704` |
| SOL | `6Xuk373zc6x6XWcAAuqvbWW92zabJdCmN3CSwpsVM6sd` |
