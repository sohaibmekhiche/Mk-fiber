import { 
  AppDatabase, 
  AttendanceRecord, 
  ExpenseRecord, 
  OvertimeRecord, 
  PaymentRecord, 
  Worker, 
  WorkerFinancialSummary 
} from '../types';

export interface DateFilterRange {
  startDate?: string;
  endDate?: string;
}

/**
 * Checks if a given date string is within the start and end range (inclusive)
 */
export function isDateInRange(dateStr: string, range?: DateFilterRange): boolean {
  if (!range) return true;
  if (range.startDate && dateStr < range.startDate) return false;
  if (range.endDate && dateStr > range.endDate) return false;
  return true;
}

/**
 * Calculates complete financial breakdown and balances for a single worker
 */
export function calculateWorkerSummary(
  worker: Worker,
  attendanceRecords: AttendanceRecord[],
  overtimeRecords: OvertimeRecord[],
  paymentRecords: PaymentRecord[],
  worksiteFilterId?: string,
  dateRange?: DateFilterRange
): WorkerFinancialSummary {
  // Filter records specifically for this worker and optional criteria
  const workerAttendance = attendanceRecords.filter(a => {
    if (a.workerId !== worker.id) return false;
    if (worksiteFilterId && worksiteFilterId !== 'all' && a.worksiteId !== worksiteFilterId) return false;
    if (!isDateInRange(a.date, dateRange)) return false;
    return true;
  });

  const workerOvertime = overtimeRecords.filter(o => {
    if (o.workerId !== worker.id) return false;
    if (worksiteFilterId && worksiteFilterId !== 'all' && o.worksiteId !== worksiteFilterId) return false;
    if (!isDateInRange(o.date, dateRange)) return false;
    return true;
  });

  // Calculate advances, payments, bonuses for this worker
  // All financial transactions for the worker are accounted for to prevent under-deducting advances
  const workerPayments = paymentRecords.filter(p => {
    if (p.workerId !== worker.id) return false;
    if (!isDateInRange(p.date, dateRange)) return false;
    return true;
  });

  // Calculate workdays and daily wage earnings
  let payableDays = 0;
  let dailyWagesEarned = 0;

  for (const record of workerAttendance) {
    const dailyRate = Number(record.dailyWageSnapshot) > 0 
      ? Number(record.dailyWageSnapshot) 
      : Number(worker.dailyWage) || 0;
    if (record.status === 'present') {
      payableDays += 1;
      dailyWagesEarned += dailyRate;
    } else if (record.status === 'half_day') {
      payableDays += 0.5;
      dailyWagesEarned += (dailyRate * 0.5);
    }
    // Note: 'paid_leave' and 'unpaid_leave' are 'عطلة' (unpaid) -> 0 payable days and 0 wages
  }

  // Calculate overtime hours and pay
  let overtimeHours = 0;
  let overtimePay = 0;

  for (const record of workerOvertime) {
    const hrs = Number(record.hours) || 0;
    const rate = Number(record.hourlyRateSnapshot) || Number(worker.overtimeHourlyRate) || 0;
    overtimeHours += hrs;
    overtimePay += (Number(record.totalAmount) || (hrs * rate));
  }

  // Calculate advances, payments, bonuses
  let totalAdvances = 0;
  let totalPayments = 0;
  let bonuses = 0;

  for (const record of workerPayments) {
    const amt = Number(record.amount) || 0;
    if (record.type === 'advance') {
      totalAdvances += amt;
    } else if (record.type === 'wage_payment') {
      totalPayments += amt;
    } else if (record.type === 'bonus') {
      bonuses += amt;
    }
  }

  // Total Gross Earnings = Daily wages + Overtime pay + Bonuses
  const totalGrossEarnings = dailyWagesEarned + overtimePay + bonuses;

  // Total Received = Advances + Wage payments
  const totalReceived = totalAdvances + totalPayments;

  // Outstanding Balance = Total Gross Earnings - Total Received (Advances and Wage payments deducted)
  const outstandingBalance = totalGrossEarnings - totalReceived;

  return {
    worker,
    payableDays,
    dailyWagesEarned,
    overtimeHours,
    overtimePay,
    bonuses,
    totalGrossEarnings,
    totalAdvances,
    totalPayments,
    totalReceived,
    outstandingBalance,
  };
}

/**
 * Calculates global dashboard metrics
 */
export function calculateDashboardMetrics(
  db: AppDatabase,
  selectedWorksiteId: string, // 'all' or specific worksite ID
  todayDateStr: string
) {
  const safeWorkers = db?.workers || [];
  const safeAttendance = db?.attendance || [];
  const safeOvertime = db?.overtime || [];
  const safePayments = db?.payments || [];
  const safeExpenses = db?.expenses || [];

  // Workers matching worksite (or all non-archived)
  const relevantWorkers = safeWorkers.filter(w => {
    if (w.status === 'archived') return false;
    if (selectedWorksiteId !== 'all' && w.assignedWorksiteId && w.assignedWorksiteId !== selectedWorksiteId) {
      return false;
    }
    return true;
  });

  // Today's attendance
  const todayAttendance = safeAttendance.filter(a => {
    if (a.date !== todayDateStr) return false;
    if (selectedWorksiteId !== 'all' && a.worksiteId !== selectedWorksiteId) return false;
    return true;
  });

  let presentTodayCount = 0;
  let absentTodayCount = 0;
  let halfDayTodayCount = 0;
  let leaveTodayCount = 0;

  for (const att of todayAttendance) {
    if (att.status === 'present') {
      presentTodayCount++;
    } else if (att.status === 'half_day') {
      halfDayTodayCount++;
      presentTodayCount += 0.5;
    } else if (att.status === 'absent') {
      absentTodayCount++;
    } else if (att.status === 'paid_leave' || att.status === 'unpaid_leave') {
      leaveTodayCount++;
    }
  }

  // Calculate financial totals across relevant workers
  let totalWagesEarned = 0;
  let totalAdvancesPaid = 0;
  let totalPaymentsPaid = 0;
  let totalOutstandingBalances = 0;
  let totalOvertimeHours = 0;
  let totalOvertimePay = 0;

  for (const worker of safeWorkers) {
    if (worker.status === 'archived') continue;
    const summary = calculateWorkerSummary(
      worker,
      safeAttendance,
      safeOvertime,
      safePayments,
      selectedWorksiteId
    );

    totalWagesEarned += summary.totalGrossEarnings;
    totalAdvancesPaid += summary.totalAdvances;
    totalPaymentsPaid += summary.totalPayments;
    totalOutstandingBalances += summary.outstandingBalance;
    totalOvertimeHours += summary.overtimeHours;
    totalOvertimePay += summary.overtimePay;
  }

  // Calculate expenses for worksite
  const relevantExpenses = safeExpenses.filter(e => {
    if (selectedWorksiteId !== 'all' && e.worksiteId !== selectedWorksiteId) return false;
    return true;
  });

  const totalExpenses = relevantExpenses.reduce((sum, e) => sum + (e.amount || 0), 0);

  return {
    totalWorkers: relevantWorkers.length,
    activeWorkersCount: relevantWorkers.filter(w => w.status === 'active').length,
    presentTodayCount,
    absentTodayCount,
    halfDayTodayCount,
    leaveTodayCount,
    totalWagesEarned,
    totalAdvancesPaid,
    totalPaymentsPaid,
    totalDisbursed: totalAdvancesPaid + totalPaymentsPaid,
    totalOutstandingBalances,
    totalOvertimeHours,
    totalOvertimePay,
    totalExpenses,
  };
}
