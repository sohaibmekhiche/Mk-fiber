import { useEffect, useState, useCallback } from 'react';
import { useApp } from '../context/AppContext';
import { 
  getNotificationStatus, 
  requestNotificationPermission, 
  sendPhoneNotification, 
  hasNotificationBeenSentToday, 
  markNotificationSentToday, 
  NotificationStatus 
} from '../utils/notifications';
import { 
  getODSDaysRemaining, 
  getFranchiseDelayInfo, 
  getPaymentDeadlineInfo, 
  getRetenueGarantieInfo 
} from '../utils/odsHelpers';
import { formatDZD } from '../utils/formatters';

export function useODSNotifications() {
  const { db, showToast } = useApp();
  const [status, setStatus] = useState<NotificationStatus>(() => getNotificationStatus());

  const checkStatus = useCallback(() => {
    setStatus(getNotificationStatus());
  }, []);

  const enableNotifications = async () => {
    const granted = await requestNotificationPermission();
    checkStatus();
    if (granted) {
      showToast('تم تفعيل إشعارات الهاتف بنجاح 🔔', 'success');
      // Send a test welcome notification to confirm on the device
      sendPhoneNotification('MKFIBER PRO DZ 🔔', {
        body: 'تم تفعيل التنبيهات الذكية لمشاريع الـ ODS، الفرونشيز، آجال الدفع، وضمان الـ 5% بنجاح.',
        tag: 'welcome-notification',
      });
    } else {
      showToast('تم رفض إذن الإشعارات، يمكنك تفعيله من إعدادات المتصفح أو الهاتف.', 'info');
    }
    return granted;
  };

  // Run automated deadline & stage alert checks and dispatch phone notifications
  useEffect(() => {
    if (status.permission !== 'granted') return;
    const safeODS = db?.odsProjects || [];
    if (safeODS.length === 0) return;

    for (const project of safeODS) {
      // 1. ODS Execution Deadline Alert
      if (project.currentStage === 'execution' || project.currentStage === 'attachement_proforma') {
        const daysInfo = getODSDaysRemaining(project.calculatedEndDate);
        if (daysInfo.isExpired) {
          const key = `ods_expired_${project.id}`;
          if (!hasNotificationBeenSentToday(key)) {
            sendPhoneNotification(`⚠️ تنبيه: انتهاء مدة ODS N° ${project.odsNumber}`, {
              body: `انتهت المدة المحددة للمشروع منذ ${Math.abs(daysInfo.days)} يوماً. مطلوب إرفاق الأتشمون والبروفورما فوراً.`,
              tag: key,
            });
            markNotificationSentToday(key);
          }
        } else if (daysInfo.isUrgent) {
          const key = `ods_urgent_${project.id}`;
          if (!hasNotificationBeenSentToday(key)) {
            sendPhoneNotification(`⏱️ اقترب أجل ODS N° ${project.odsNumber}`, {
              body: `متبقي ${daysInfo.days} أيام فقط على انتهاء المدة المحددة لإنجاز الأشغال.`,
              tag: key,
            });
            markNotificationSentToday(key);
          }
        }
      }

      // 2. Franchise Delay Alert (20 days to 1 month after Attachement)
      if (project.attachementDate && project.franchiseStatus !== 'received') {
        const franchiseInfo = getFranchiseDelayInfo(project.attachementDate, project.franchiseStatus);
        if (franchiseInfo.isOverdue) {
          const key = `franchise_overdue_${project.id}`;
          if (!hasNotificationBeenSentToday(key)) {
            sendPhoneNotification(`🛡️ تأخر الفرونشيز: ODS N° ${project.odsNumber}`, {
              body: `تجاوزت رخصة الفرونشيز شهراً كاملاً (${franchiseInfo.daysPassed} يوماً) منذ تاريخ الأتشمون! يرجى مراجعة المتعامل.`,
              tag: key,
            });
            markNotificationSentToday(key);
          }
        } else if (franchiseInfo.isWarning) {
          const key = `franchise_warning_${project.id}`;
          if (!hasNotificationBeenSentToday(key)) {
            sendPhoneNotification(`⏳ متابعة الفرونشيز: ODS N° ${project.odsNumber}`, {
              body: `مرت ${franchiseInfo.daysPassed} يوماً على الأتشمون. من المفترض وصول مقرر الفرونشيز خلال 20-30 يوماً.`,
              tag: key,
            });
            markNotificationSentToday(key);
          }
        }
      }

      // 3. Payment Deadline Alert (45 days after Final Invoice)
      if (project.finalInvoiceDate && project.paymentStatus !== 'paid') {
        const paymentInfo = getPaymentDeadlineInfo(project.finalInvoiceDate, project.paymentStatus);
        if (paymentInfo.isOverdue) {
          const key = `payment_overdue_${project.id}`;
          if (!hasNotificationBeenSentToday(key)) {
            sendPhoneNotification(`💰 تأخر الدفع: ODS N° ${project.odsNumber}`, {
              body: `تجاوزت الفاتورة أجل الدفع المحدد بـ 45 يوماً (${paymentInfo.daysPassed} يوماً منذ الفاتورة). يرجى متابعة مصلحة المالية.`,
              tag: key,
            });
            markNotificationSentToday(key);
          }
        } else if (paymentInfo.isWarning) {
          const key = `payment_warning_${project.id}`;
          if (!hasNotificationBeenSentToday(key)) {
            sendPhoneNotification(`⏱️ اقترب أجل الدفع: ODS N° ${project.odsNumber}`, {
              body: `متبقي ${paymentInfo.daysRemaining} أيام على استكمال مهلة الـ 45 يوماً للدفع.`,
              tag: key,
            });
            markNotificationSentToday(key);
          }
        }
      }

      // 4. Retenue de Garantie (5%) 1-Year Maturity Alert
      const rgInfo = getRetenueGarantieInfo(project);
      if (rgInfo.isMatured && !rgInfo.isRecovered && rgInfo.retenueAmount > 0) {
        const key = `rg_matured_${project.id}`;
        if (!hasNotificationBeenSentToday(key)) {
          sendPhoneNotification(`🌟 استحقاق ضمان 5%: ODS N° ${project.odsNumber}`, {
            body: `مرّ عام كامل على المشروع! حان موعد استرداد وقبض مبلغ ضمان حسن التنفيذ البالغ ${formatDZD(rgInfo.retenueAmount)}.`,
            tag: key,
          });
          markNotificationSentToday(key);
        }
      }
    }
  }, [db?.odsProjects, status.permission]);

  return {
    isSupported: status.isSupported,
    permission: status.permission,
    isGranted: status.permission === 'granted',
    enableNotifications,
  };
}
