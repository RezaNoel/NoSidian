const e=`## نسخه ۱.۳.۵

### بهتر شد
- انتشار سایت روی گیت‌هاب پیجز حالا قبل از فرستادن، تنظیمات ریپازیتوری را بررسی می‌کند: روشن بودن اکشنز، شاخه‌ای که پیجز از آن ساخته می‌شود، قانون‌های محیط github-pages و ساخت‌هایی که در صف گیر کرده‌اند. هر چه را بشود خودش درست می‌کند و بقیه را با یک جمله روشن می‌گوید
- اگر خود گیت‌هاب مشکل داشته باشد (مثل قطعی اکشنز یا پیجز)، برنامه این را می‌گوید تا بدانید چرا ساخت در صف مانده است
- بعد از انتشار، وضعیت ساخت در گیت‌هاب (در صف، در حال اجرا، تمام شد) زیر دکمه انتشار دیده می‌شود، با دکمه «بررسی تنظیمات گیت‌هاب» و «درستش کن»
- ریپازیتوری خصوصی روی حساب رایگان (که پیجز ندارد) با یک دکمه عمومی می‌شود

---

## Version 1.3.5

### Improved
- Publishing the site to GitHub Pages now checks the repository first: Actions turned on, the branch Pages builds from, the github-pages environment's rules, and builds stuck in the queue. It fixes what it can and explains the rest in one sentence
- When GitHub itself has an Actions or Pages outage, the app says so, so a build waiting in the queue is no longer a mystery
- After publishing, the build's state on GitHub (queued, running, done) shows under the Publish button, with "Check GitHub setup" and "Fix it" buttons
- A private repository on a free account (where Pages does not work) can be made public with one button
`;export{e as default};
