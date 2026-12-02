# NoSidian privacy policy

Last updated: 2026-12-02

NoSidian is a free, open-source notes, study and focus app for Windows and Android (MIT license, https://github.com/RezaNoel/NoSidian). It works offline and has no account, no server of its own, no ads and no analytics.

## Data NoSidian keeps
Your notes, flashcards, projects and settings are stored only on your own device, in the vault folder you choose and in the app's settings folder. The developer never receives them.

## Google sign-in (optional)
If you choose to connect Google, NoSidian asks for these permissions and uses them only for the feature you turned on:

- **Google Calendar** (`calendar.events`): to show your events in the app calendar and to add, update and remove the events NoSidian created from your tasks, project deadlines and important dates.
- **Google Drive** (`drive.file`): to sync your vault between your devices. NoSidian makes a `NoSidian` folder in your Drive and can only see and change files it created there. It cannot see any other file in your Drive.

The sign-in tokens are stored on your device only. The data travels directly between your device and Google. It is never sent to the developer or any third party, never sold, and never used for advertising or to train AI models. NoSidian's use of information received from Google APIs follows the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), including the Limited Use requirements.

You can disconnect at any time in Settings (Calendar or Sync), which deletes the tokens from the device and revokes them at Google. You can also remove access at https://myaccount.google.com/permissions. Files in your Drive's NoSidian folder stay yours: delete them in Google Drive whenever you like.

## GitHub sync (optional)
If you choose GitHub sync, you sign in on github.com and NoSidian gets a token with GitHub's `repo` scope, which is the only way GitHub lets an app create and update a private repository. NoSidian uses it only to create one private repository per vault (named `nosidian-<vault>`) in your account and to read and write that repository. It does not read or change your other repositories. The token stays on your device and is sent only to GitHub. Disconnecting in Settings › Sync deletes it from the device; you can revoke it at any time in GitHub › Settings › Applications.

## WebDAV sync (optional)
If you use WebDAV sync, the server address, user name and password are stored on your device only and are sent only to the server you entered.

## Contact
Questions: open an issue at https://github.com/RezaNoel/NoSidian/issues

---

# سیاست حریم خصوصی NoSidian

NoSidian یک برنامهٔ رایگان و متن‌باز برای یادداشت، مطالعه و تمرکز است. بدون اینترنت کار می‌کند و حساب کاربری، سرور، تبلیغات یا آمارگیری ندارد. یادداشت‌ها و تنظیمات شما فقط روی دستگاه خودتان ذخیره می‌شوند و هیچ‌وقت به سازنده نمی‌رسند.

اگر حساب گوگل را وصل کنید، دسترسی Calendar فقط برای نمایش رویدادها و ارسال کارها و تاریخ‌ها به تقویم شما، و دسترسی Drive فقط برای همگام‌سازی گنجینه در پوشهٔ NoSidian استفاده می‌شود. با دسترسی Drive، برنامه هیچ فایل دیگری از درایو شما را نمی‌بیند. اطلاعات مستقیم بین دستگاه شما و گوگل جابه‌جا می‌شود، به هیچ کس دیگری داده نمی‌شود، فروخته نمی‌شود و برای تبلیغات یا آموزش هوش مصنوعی به کار نمی‌رود. هر زمان بخواهید می‌توانید در تنظیمات اتصال را قطع کنید. اگر سینک با گیت‌هاب را انتخاب کنید، برنامه فقط برای ساختن و به‌روز کردن یک مخزن خصوصی برای هر گنجینه در حساب شما از دسترسی repo استفاده می‌کند و به مخزن‌های دیگرتان کاری ندارد. توکن فقط روی دستگاه شما می‌ماند.
