const n=`## نسخه ۱.۳.۳

### باگ‌های رفع‌شده
- همگام‌سازی بین دو دستگاه دیگر هیچ فایلی را پاک نمی‌کند: به‌طور پیش‌فرض فقط فایل‌های تازه را اضافه و فایل‌های تغییرکرده را به‌روز می‌کند
- همگام کردن یک گنجینه پر با یک گنجینه خالی (یا پوشه ابری تازه) حالا همیشه دو طرف را با هم یکی می‌کند و چیزی را پاک نمی‌کند
- عوض کردن سرویس یا پوشه ابری وسط یک همگام‌سازی دیگر باعث نمی‌شود فایل‌ها پاک‌شده به نظر برسند
- پنجره تأیید حذف حالا تعداد فایل‌ها در هر طرف و نام آن‌ها را نشان می‌دهد و دکمه انصراف پیش‌فرض است

### آپدیت‌های جدید
- گزینه «حذف‌ها هم همگام شوند» در تنظیمات همگام‌سازی (به‌طور پیش‌فرض خاموش)
- دکمه «برگرداندن فایل‌هایی که آخرین همگام‌سازی پاک کرد»
- در WebDAV فایل‌های حذف‌شده به پوشه سطل زباله می‌روند و پاک نمی‌شوند

---

## Version 1.3.3

### Fixed
- Sync between two devices no longer deletes anything: by default it only adds new files and updates changed ones
- Syncing a full vault with an empty one (or a new cloud folder) always merges both sides and deletes nothing
- Changing the sync service or cloud folder while a sync runs no longer makes files look deleted
- The delete confirmation now shows how many files go on each side and their names, and Cancel is the default

### New
- "Sync deletions too" option in sync settings (off by default)
- "Bring back files the last sync deleted" button
- WebDAV deletions go to a trash folder instead of being removed
`;export{n as default};
