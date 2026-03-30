/**
 * 数据加载模块 - 解析LIS危急值时间戳CSV和患者预后CSV
 */

import Papa from 'papaparse';
import fs from 'fs';
import path from 'path';

// ============= 接口定义 =============

/**
 * 危急值记录
 */
export interface CriticalValueRecord {
  patientId: string;
  deptCode: string;
  testItem: string;
  auditTime: Date;      // 检验审核时间
  emitTime: Date;       // 结果发出时间
  receiveTime: Date;    // 临床接收时间
  confirmTime: Date;     // 临床确认时间
  turnaroundMinutes?: number; // 计算得出的总周转时间
}

/**
 * 患者预后记录
 */
export interface PatientOutcomeRecord {
  patientId: string;
  admissionDays: number;
  admissionDiagnosis: string;
  dischargeOutcome: '治愈' | '好转' | '未愈' | '死亡' | '其他';
}

/**
 * CSV原始行 - 危急值
 */
interface CriticalValueRow {
  patientId?: string;
  deptCode?: string;
  testItem?: string;
  auditTime?: string;
  emitTime?: string;
  receiveTime?: string;
  confirmTime?: string;
}

/**
 * CSV原始行 - 预后
 */
interface PatientOutcomeRow {
  patientId?: string;
  admissionDays?: string;
  admissionDiagnosis?: string;
  dischargeOutcome?: string;
}

// ============= 时间解析 =============

/**
 * 解析 YYYY-MM-DD HH:mm:ss 格式的时间
 */
function parseDateTime(dateStr: string | undefined): Date | null {
  if (!dateStr || dateStr.trim() === '') {
    return null;
  }
  const str = dateStr.trim();
  // 支持多种常见格式
  const formats = [
    // YYYY-MM-DD HH:mm:ss
    /^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2}):(\d{2})$/,
    // YYYY-MM-DDTHH:mm:ss
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/,
    // YYYY/MM/DD HH:mm:ss
    /^(\d{4})\/(\d{2})\/(\d{2})\s+(\d{2}):(\d{2}):(\d{2})$/,
  ];

  for (const format of formats) {
    const match = str.match(format);
    if (match) {
      const [, year, month, day, hour, minute, second] = match;
      const date = new Date(
        parseInt(year),
        parseInt(month) - 1,
        parseInt(day),
        parseInt(hour),
        parseInt(minute),
        parseInt(second)
      );
      if (!isNaN(date.getTime())) {
        return date;
      }
    }
  }

  // 尝试直接解析
  const direct = new Date(str);
  if (!isNaN(direct.getTime())) {
    return direct;
  }

  return null;
}

// ============= 验证函数 =============

/**
 * 验证危急值记录字段
 */
function validateCriticalValueRecord(row: CriticalValueRow): string[] {
  const errors: string[] = [];

  if (!row.patientId || row.patientId.trim() === '') {
    errors.push('patientId 不能为空');
  }
  if (!row.deptCode || row.deptCode.trim() === '') {
    errors.push('deptCode 不能为空');
  }
  if (!row.testItem || row.testItem.trim() === '') {
    errors.push('testItem 不能为空');
  }

  const auditTime = parseDateTime(row.auditTime);
  if (!auditTime) {
    errors.push(`auditTime 格式错误: ${row.auditTime}`);
  }

  const emitTime = parseDateTime(row.emitTime);
  if (!emitTime) {
    errors.push(`emitTime 格式错误: ${row.emitTime}`);
  }

  const receiveTime = parseDateTime(row.receiveTime);
  if (!receiveTime) {
    errors.push(`receiveTime 格式错误: ${row.receiveTime}`);
  }

  const confirmTime = parseDateTime(row.confirmTime);
  if (!confirmTime) {
    errors.push(`confirmTime 格式错误: ${row.confirmTime}`);
  }

  // 时间逻辑验证：auditTime <= emitTime <= receiveTime <= confirmTime
  if (auditTime && emitTime && auditTime > emitTime) {
    errors.push(`时间逻辑错误: 审核时间(${row.auditTime}) 晚于发出时间(${row.emitTime})`);
  }
  if (emitTime && receiveTime && emitTime > receiveTime) {
    errors.push(`时间逻辑错误: 发出时间(${row.emitTime}) 晚于接收时间(${row.receiveTime})`);
  }
  if (receiveTime && confirmTime && receiveTime > confirmTime) {
    errors.push(`时间逻辑错误: 接收时间(${row.receiveTime}) 晚于确认时间(${row.confirmTime})`);
  }

  return errors;
}

/**
 * 验证预后记录字段
 */
function validateOutcomeRecord(row: PatientOutcomeRow): string[] {
  const errors: string[] = [];

  if (!row.patientId || row.patientId.trim() === '') {
    errors.push('patientId 不能为空');
  }

  const admissionDays = parseInt(row.admissionDays || '');
  if (isNaN(admissionDays) || admissionDays < 0) {
    errors.push(`admissionDays 无效: ${row.admissionDays}`);
  }

  if (!row.admissionDiagnosis || row.admissionDiagnosis.trim() === '') {
    errors.push('admissionDiagnosis 不能为空');
  }

  const validOutcomes = ['治愈', '好转', '未愈', '死亡', '其他'];
  if (!row.dischargeOutcome || !validOutcomes.includes(row.dischargeOutcome.trim())) {
    errors.push(`dischargeOutcome 无效: ${row.dischargeOutcome}，应为: ${validOutcomes.join(', ')}`);
  }

  return errors;
}

// ============= 主解析函数 =============

/**
 * 解析危急值CSV文件
 */
export function parseCriticalValueCSV(filePath: string): CriticalValueRecord[] {
  if (!fs.existsSync(filePath)) {
    throw new Error(`危急值CSV文件不存在: ${filePath}`);
  }

  const fileContent = fs.readFileSync(filePath, 'utf-8');
  const results = Papa.parse<CriticalValueRow>(fileContent, {
    header: true,
    skipEmptyLines: true,
  });

  if (results.errors && results.errors.length > 0) {
    const errorMsg = results.errors.map((e: Papa.ParseError) => `行 ${e.row}: ${e.message}`).join('; ');
    throw new Error(`CSV解析错误: ${errorMsg}`);
  }

  const records: CriticalValueRecord[] = [];
  const errors: Array<{ row: number; errors: string[] }> = [];

  (results.data || []).forEach((row, index) => {
    const validationErrors = validateCriticalValueRecord(row);
    if (validationErrors.length > 0) {
      errors.push({ row: index + 1, errors: validationErrors });
      return;
    }

    const auditTime = parseDateTime(row.auditTime)!;
    const emitTime = parseDateTime(row.emitTime)!;
    const receiveTime = parseDateTime(row.receiveTime)!;
    const confirmTime = parseDateTime(row.confirmTime)!;

    // 计算总周转时间（分钟）
    const turnaroundMinutes = Math.round(
      (confirmTime.getTime() - auditTime.getTime()) / (1000 * 60)
    );

    records.push({
      patientId: row.patientId!.trim(),
      deptCode: row.deptCode!.trim(),
      testItem: row.testItem!.trim(),
      auditTime,
      emitTime,
      receiveTime,
      confirmTime,
      turnaroundMinutes,
    });
  });

  if (errors.length > 0) {
    console.warn(`\n⚠️  危急值CSV中有 ${errors.length} 条记录存在数据问题:\n`);
    errors.slice(0, 10).forEach(({ row, errors: errs }) => {
      console.warn(`  行 ${row}: ${errs.join('; ')}`);
    });
    if (errors.length > 10) {
      console.warn(`  ... 还有 ${errors.length - 10} 条类似问题\n`);
    }
  }

  return records;
}

/**
 * 解析患者预后CSV文件
 */
export function parseOutcomeCSV(filePath: string): PatientOutcomeRecord[] {
  if (!fs.existsSync(filePath)) {
    throw new Error(`患者预后CSV文件不存在: ${filePath}`);
  }

  const fileContent = fs.readFileSync(filePath, 'utf-8');
  const results = Papa.parse<PatientOutcomeRow>(fileContent, {
    header: true,
    skipEmptyLines: true,
  });

  if (results.errors && results.errors.length > 0) {
    const errorMsg = results.errors.map((e: Papa.ParseError) => `行 ${e.row}: ${e.message}`).join('; ');
    throw new Error(`CSV解析错误: ${errorMsg}`);
  }

  const records: PatientOutcomeRecord[] = [];
  const errors: Array<{ row: number; errors: string[] }> = [];

  (results.data || []).forEach((row, index) => {
    const validationErrors = validateOutcomeRecord(row);
    if (validationErrors.length > 0) {
      errors.push({ row: index + 1, errors: validationErrors });
      return;
    }

    records.push({
      patientId: row.patientId!.trim(),
      admissionDays: parseInt(row.admissionDays!),
      admissionDiagnosis: row.admissionDiagnosis!.trim(),
      dischargeOutcome: row.dischargeOutcome!.trim() as PatientOutcomeRecord['dischargeOutcome'],
    });
  });

  if (errors.length > 0) {
    console.warn(`\n⚠️  预后CSV中有 ${errors.length} 条记录存在数据问题:\n`);
    errors.slice(0, 10).forEach(({ row, errors: errs }) => {
      console.warn(`  行 ${row}: ${errs.join('; ')}`);
    });
    if (errors.length > 10) {
      console.warn(`  ... 还有 ${errors.length - 10} 条类似问题\n`);
    }
  }

  return records;
}

// ============= 便捷函数 =============

/**
 * 验证CSV文件头是否包含必要字段
 */
export function validateCSVHeaders(
  filePath: string,
  requiredFields: string[]
): { valid: boolean; missing: string[]; found: string[] } {
  if (!fs.existsSync(filePath)) {
    throw new Error(`CSV文件不存在: ${filePath}`);
  }

  const fileContent = fs.readFileSync(filePath, 'utf-8');
  const result = Papa.parse<string[]>(fileContent, {
    header: false,
    skipEmptyLines: true,
    preview: 1,
  });

  if (result.data.length === 0) {
    throw new Error(`CSV文件为空: ${filePath}`);
  }

  const headers = result.data[0].map(h => h.trim().toLowerCase());
  const found = headers.filter(h => requiredFields.map(f => f.toLowerCase()).includes(h));
  const missing = requiredFields.filter(
    f => !headers.includes(f.toLowerCase())
  );

  return {
    valid: missing.length === 0,
    missing,
    found,
  };
}

/**
 * 获取CSV文件的基本统计信息
 */
export function getCSVStats(filePath: string): {
  totalRows: number;
  headers: string[];
} {
  if (!fs.existsSync(filePath)) {
    throw new Error(`CSV文件不存在: ${filePath}`);
  }

  const fileContent = fs.readFileSync(filePath, 'utf-8');
  const result = Papa.parse<string[]>(fileContent, {
    header: false,
    skipEmptyLines: true,
  });

  if (result.data.length === 0) {
    return { totalRows: 0, headers: [] };
  }

  const headers = result.data[0].map(h => h.trim());
  const totalRows = result.data.length - 1; // 减去表头

  return { totalRows, headers };
}
