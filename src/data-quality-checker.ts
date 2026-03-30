/**
 * 数据质量检查模块 - 检查危急值和预后数据的数据质量问题
 *
 * 检查项目：
 * - 缺失字段比例
 * - 时间逻辑错误（确认时间早于发出时间等）
 * - 重复记录
 */

import type { CriticalValueRecord } from './data-loader.js';
import type { PatientOutcomeRecord } from './data-loader.js';

// ============= 接口定义 =============

/**
 * 缺失字段报告
 */
export interface MissingFieldReport {
  totalRecords: number;
  fieldReports: {
    fieldName: string;
    missingCount: number;
    missingRatio: number;
  }[];
  overallMissingRatio: number;
  hasSeriousIssue: boolean; // >20% 缺失
}

/**
 * 时间逻辑错误
 */
export interface TimeLogicError {
  patientId: string;
  rowIndex: number;
  errorType: 'audit_after_emit' | 'emit_after_receive' | 'receive_after_confirm' | 'negative_duration';
  description: string;
  details: {
    field1?: string;
    value1?: string;
    field2?: string;
    value2?: string;
  };
}

/**
 * 重复记录
 */
export interface DuplicateRecord {
  patientId: string;
  rowIndices: number[];
  count: number;
  duplicateType: 'exact_duplicate' | 'time_conflict';
}

/**
 * 完整的数据质量报告
 */
export interface DataQualityReport {
  missingFieldReport: MissingFieldReport;
  timeLogicErrors: TimeLogicError[];
  duplicateRecords: DuplicateRecord[];
  overallScore: number; // 0-100，100表示完美
  severityLevel: 'normal' | 'warning' | 'serious';
  summary: string;
}

// ============= 缺失字段检查 =============

/**
 * 检查危急值记录的缺失字段
 */
function checkCriticalValueMissingFields(records: CriticalValueRecord[]): MissingFieldReport {
  const fields = ['patientId', 'deptCode', 'testItem', 'auditTime', 'emitTime', 'receiveTime', 'confirmTime'] as const;

  const fieldReports = fields.map(field => {
    let missingCount = 0;

    for (const record of records) {
      const value = record[field];
      if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) {
        missingCount++;
      }
    }

    return {
      fieldName: field,
      missingCount,
      missingRatio: records.length > 0 ? (missingCount / records.length) * 100 : 0,
    };
  });

  const totalMissing = fieldReports.reduce((sum, f) => sum + f.missingCount, 0);
  const totalFields = fieldReports.length * records.length;
  const overallMissingRatio = totalFields > 0 ? (totalMissing / totalFields) * 100 : 0;

  return {
    totalRecords: records.length,
    fieldReports,
    overallMissingRatio,
    hasSeriousIssue: overallMissingRatio > 20,
  };
}

/**
 * 检查预后记录的缺失字段
 */
function checkOutcomeMissingFields(records: PatientOutcomeRecord[]): MissingFieldReport {
  const fields = ['patientId', 'admissionDays', 'admissionDiagnosis', 'dischargeOutcome'] as const;

  const fieldReports = fields.map(field => {
    let missingCount = 0;

    for (const record of records) {
      const value = record[field];
      if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) {
        missingCount++;
      }
    }

    return {
      fieldName: field,
      missingCount,
      missingRatio: records.length > 0 ? (missingCount / records.length) * 100 : 0,
    };
  });

  const totalMissing = fieldReports.reduce((sum, f) => sum + f.missingCount, 0);
  const totalFields = fieldReports.length * records.length;
  const overallMissingRatio = totalFields > 0 ? (totalMissing / totalFields) * 100 : 0;

  return {
    totalRecords: records.length,
    fieldReports,
    overallMissingRatio,
    hasSeriousIssue: overallMissingRatio > 20,
  };
}

// ============= 时间逻辑检查 =============

/**
 * 检查危急值记录的时间逻辑
 */
export function checkTimeLogic(records: CriticalValueRecord[]): TimeLogicError[] {
  const errors: TimeLogicError[] = [];

  records.forEach((record, index) => {
    // 检查审核时间 > 发出时间
    if (record.auditTime > record.emitTime) {
      errors.push({
        patientId: record.patientId,
        rowIndex: index + 1,
        errorType: 'audit_after_emit',
        description: '审核时间晚于发出时间',
        details: {
          field1: 'auditTime',
          value1: record.auditTime.toISOString(),
          field2: 'emitTime',
          value2: record.emitTime.toISOString(),
        },
      });
    }

    // 检查发出时间 > 接收时间
    if (record.emitTime > record.receiveTime) {
      errors.push({
        patientId: record.patientId,
        rowIndex: index + 1,
        errorType: 'emit_after_receive',
        description: '发出时间晚于接收时间',
        details: {
          field1: 'emitTime',
          value1: record.emitTime.toISOString(),
          field2: 'receiveTime',
          value2: record.receiveTime.toISOString(),
        },
      });
    }

    // 检查接收时间 > 确认时间
    if (record.receiveTime > record.confirmTime) {
      errors.push({
        patientId: record.patientId,
        rowIndex: index + 1,
        errorType: 'receive_after_confirm',
        description: '接收时间晚于确认时间',
        details: {
          field1: 'receiveTime',
          value1: record.receiveTime.toISOString(),
          field2: 'confirmTime',
          value2: record.confirmTime.toISOString(),
        },
      });
    }

    // 检查负值时间（总周转时间为负）
    const totalMinutes = (record.confirmTime.getTime() - record.auditTime.getTime()) / (1000 * 60);
    if (totalMinutes < 0) {
      errors.push({
        patientId: record.patientId,
        rowIndex: index + 1,
        errorType: 'negative_duration',
        description: '总周转时间为负数',
        details: {
          field1: 'auditTime',
          value1: record.auditTime.toISOString(),
          field2: 'confirmTime',
          value2: record.confirmTime.toISOString(),
        },
      });
    }
  });

  return errors;
}

// ============= 重复记录检查 =============

/**
 * 检查危急值记录的重复
 */
export function checkDuplicates(records: CriticalValueRecord[]): DuplicateRecord[] {
  const duplicates: DuplicateRecord[] = [];

  // 按 patientId + auditTime 分组
  const recordMap = new Map<string, number[]>();

  records.forEach((record, index) => {
    const key = `${record.patientId}_${record.auditTime.toISOString()}`;
    if (!recordMap.has(key)) {
      recordMap.set(key, []);
    }
    recordMap.get(key)!.push(index + 1);
  });

  // 找出重复的
  for (const [key, indices] of recordMap) {
    if (indices.length > 1) {
      const patientId = key.split('_')[0];
      duplicates.push({
        patientId,
        rowIndices: indices,
        count: indices.length,
        duplicateType: 'exact_duplicate',
      });
    }
  }

  // 检查时间冲突（同患者但不同审核时间的大量重复）
  const patientRecords = new Map<string, { auditTime: Date; indices: number[] }[]>();

  records.forEach((record, index) => {
    if (!patientRecords.has(record.patientId)) {
      patientRecords.set(record.patientId, []);
    }
    patientRecords.get(record.patientId)!.push({
      auditTime: record.auditTime,
      indices: [index + 1],
    });
  });

  // 如果同一患者有太多记录（超过5条），可能存在数据问题
  for (const [patientId, patientData] of patientRecords) {
    if (patientData.length > 5) {
      const indices = patientData.flatMap(p => p.indices);
      duplicates.push({
        patientId,
        rowIndices: indices,
        count: patientData.length,
        duplicateType: 'time_conflict',
      });
    }
  }

  return duplicates;
}

// ============= 综合检查 =============

/**
 * 执行完整的数据质量检查
 */
export function checkDataQuality(
  cvRecords: CriticalValueRecord[],
  outcomeRecords: PatientOutcomeRecord[]
): DataQualityReport {
  // 1. 缺失字段检查
  const cvMissingReport = checkCriticalValueMissingFields(cvRecords);
  const outcomeMissingReport = checkOutcomeMissingFields(outcomeRecords);

  // 合并缺失报告
  const allFieldReports = [...cvMissingReport.fieldReports, ...outcomeMissingReport.fieldReports];
  const totalRecords = cvRecords.length + outcomeRecords.length;
  const totalMissing = allFieldReports.reduce((sum, f) => sum + f.missingCount * (f.fieldName.includes('cv') ? cvRecords.length : outcomeRecords.length), 0) /
    (cvRecords.length > 0 && outcomeRecords.length > 0 ? 2 : 1);

  const combinedMissingReport: MissingFieldReport = {
    totalRecords,
    fieldReports: allFieldReports,
    overallMissingRatio: totalRecords > 0 ? (totalMissing / (allFieldReports.length * totalRecords)) * 100 : 0,
    hasSeriousIssue: cvMissingReport.hasSeriousIssue || outcomeMissingReport.hasSeriousIssue,
  };

  // 2. 时间逻辑检查
  const timeLogicErrors = checkTimeLogic(cvRecords);

  // 3. 重复记录检查
  const duplicateRecords = checkDuplicates(cvRecords);

  // 4. 计算整体评分
  let score = 100;

  // 缺失字段扣分
  score -= combinedMissingReport.overallMissingRatio * 0.5;

  // 时间逻辑错误扣分
  const timeErrorRatio = cvRecords.length > 0 ? (timeLogicErrors.length / cvRecords.length) * 100 : 0;
  score -= timeErrorRatio * 0.5;

  // 重复记录扣分
  const duplicateRatio = cvRecords.length > 0 ? (duplicateRecords.length / cvRecords.length) * 100 : 0;
  score -= duplicateRatio * 0.3;

  score = Math.max(0, Math.min(100, score));

  // 5. 判断严重程度
  let severityLevel: 'normal' | 'warning' | 'serious' = 'normal';
  if (score < 70 || combinedMissingReport.overallMissingRatio > 20 || timeErrorRatio > 10) {
    severityLevel = 'serious';
  } else if (score < 85 || combinedMissingReport.overallMissingRatio > 10 || timeErrorRatio > 5) {
    severityLevel = 'warning';
  }

  // 6. 生成摘要
  let summary = '';
  if (severityLevel === 'serious') {
    summary = `数据质量存在严重问题，建议检查数据来源。缺失字段比例${combinedMissingReport.overallMissingRatio.toFixed(1)}%，时间逻辑错误${timeLogicErrors.length}条，重复记录${duplicateRecords.length}条。`;
  } else if (severityLevel === 'warning') {
    summary = `数据质量存在一定问题。缺失字段比例${combinedMissingReport.overallMissingRatio.toFixed(1)}%，时间逻辑错误${timeLogicErrors.length}条，重复记录${duplicateRecords.length}条。`;
  } else {
    summary = `数据质量良好。缺失字段比例${combinedMissingReport.overallMissingRatio.toFixed(1)}%，时间逻辑错误${timeLogicErrors.length}条，重复记录${duplicateRecords.length}条。`;
  }

  return {
    missingFieldReport: combinedMissingReport,
    timeLogicErrors,
    duplicateRecords,
    overallScore: Math.round(score * 10) / 10,
    severityLevel,
    summary,
  };
}

// ============= 格式化输出 =============

/**
 * 格式化数据质量报告为可读字符串（用于CLI输出）
 */
export function formatDataQualityReport(report: DataQualityReport): string {
  const lines: string[] = [];

  lines.push('\n【数据质量报告】');
  lines.push(`  整体评分: ${report.overallScore}/100 (${report.severityLevel === 'serious' ? '严重' : report.severityLevel === 'warning' ? '警告' : '正常'})`);
  lines.push(`  ${report.summary}`);

  if (report.missingFieldReport.fieldReports.length > 0) {
    lines.push('\n  缺失字段:');
    for (const field of report.missingFieldReport.fieldReports) {
      if (field.missingCount > 0) {
        lines.push(`    ${field.fieldName}: ${field.missingCount}条 (${field.missingRatio.toFixed(1)}%)`);
      }
    }
  }

  if (report.timeLogicErrors.length > 0) {
    lines.push(`\n  时间逻辑错误: ${report.timeLogicErrors.length}条`);
    report.timeLogicErrors.slice(0, 5).forEach(err => {
      lines.push(`    患者${err.patientId}: ${err.description}`);
    });
    if (report.timeLogicErrors.length > 5) {
      lines.push(`    ... 还有 ${report.timeLogicErrors.length - 5} 条`);
    }
  }

  if (report.duplicateRecords.length > 0) {
    lines.push(`\n  重复记录: ${report.duplicateRecords.length}组`);
    report.duplicateRecords.slice(0, 5).forEach(dup => {
      lines.push(`    患者${dup.patientId}: ${dup.count}条重复`);
    });
    if (report.duplicateRecords.length > 5) {
      lines.push(`    ... 还有 ${report.duplicateRecords.length - 5} 组`);
    }
  }

  return lines.join('\n');
}
