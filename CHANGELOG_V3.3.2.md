# مِحور V3.3.2 — إصلاحات المزامنة والأجندة والعملات

## إصلاحات الأجندة والتذكيرات
- توحيد قراءة وفرز التواريخ في `agendaPage()` و`eventMoment()` و`deliverEventNotice()` و`checkEventReminders()` عبر `eventDateKey()`.
- استخدام `isScheduledEvent()` بشكل موحّد في لوحة التحكم وتذكيرات المواعيد لدعم الحالات `scheduled` و`pending` و`مجدول`.

## إصلاحات الإدارة المالية والعملات
- تفعيل إعدادات `baseCurrency` و`displayCurrency` في `toBase()` و`fmtBase()` والتقارير وتصدير التقرير السنوي.
- إصلاح حساب مفتاح الأسبوع في `generateRecurring()` ليعتمد التوقيت المحلي (`localDateKey`) بدلاً من UTC.
- إعادة استخدام `transactionAccountEffects(old, -1)` داخل `remove('transactions', id)` مع الحفاظ على `writeBatch` الذري في Firebase.
- إضافة تعديل وحذف فئات الميزانية مباشرة من بطاقة «ميزانية الفئات».

## تحسينات المزامنة والتجربة
- إضافة `scheduleRender()` (تأجيل خفيف 30ms) لتجميع تحديثات `onSnapshot` المتتالية عند تسجيل الدخول ومنع إعادة رسم الصفحة 8 مرات متتالية.
- تحويل استيراد النسخة الاحتياطية `restoreBackup()` إلى دفعات `writeBatch` (حتى 400 سجل لكل دفعة) عند الاتصال بـ Firebase.
- إضافة تعديل المهام والتطبيقات والملاحظات مع الاحتفاظ بالمعرف الأصلي للمزامنة الآمنة.
- تأجيل `URL.revokeObjectURL` لتفادي إلغاء التنزيلات على متصفحات الهاتف.

## التحديثات التقنية
- رفع إصدار Service Worker إلى `mihwar-shell-v8` وإضافة `style.css` و`manifest.json` إلى قائمة `alwaysFresh`.
- توحيد `theme-color` إلى `#132d2b` بين `index.html` و`manifest.json` وتحديث عنوان الصفحة إلى `V3.3.2`.
- لم تتغير إعدادات `config.js` أو `firestore.rules` أو `DBKEY='mihwar-v1'` أو مسارات Firestore.
