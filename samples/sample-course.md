# Sample course script: Phishing basics

Synthetic content written for testing Haoua Studio. It is not company course material. The app's first-launch sample, the golden-file tests and the first-milestone check (`docs/CHECKLIST.md`) are built from this script. The Arabic text needs a native-speaker review before the milestone sign-off.

## Course settings

| Setting | Value |
| --- | --- |
| Title (en) | Phishing basics (sample) |
| Title (ar) | أساسيات التصيّد الاحتيالي (نموذج) |
| Stage | 1280x720 |
| Default language | English (the LMS learner preference wins if set, decision 7) |
| Numerals | Western (decision 9) |
| Fonts | Raleway for English, Tajawal for Arabic |
| Pass mark | 80% |
| Publish | SCORM 2004 4th edition, Passed/Failed |

## Variables

| Name | Type | Default | Used for |
| --- | --- | --- | --- |
| Score | number, built-in | 0 | Shown on the result slide |
| Current language | text, built-in | course default | Set by the buttons on slide 1 |
| SawSenderTip | boolean | false | Set when the learner opens the sender tip on slide 3. Tests check that it survives a language switch and a resume |

## Slide 1: Choose your language

This slide shows both languages at once, so each text has the same content in its English and Arabic versions.

| Object | Type | English | Arabic |
| --- | --- | --- | --- |
| Title | text | Choose your language · اختر لغتك | Choose your language · اختر لغتك |
| English button | button | English | English |
| Arabic button | button | العربية | العربية |

Triggers:
- When the user clicks English button, change language to English, then jump to next slide.
- When the user clicks Arabic button, change language to Arabic, then jump to next slide.

## Slide 2: Spot the phishing email

| Object | Type | English | Arabic |
| --- | --- | --- | --- |
| Title | text | Spot the phishing email | اكتشف رسالة التصيّد الاحتيالي |
| Body | text | Phishing emails try to trick you into clicking a link, opening a file or sharing your password. In the next few minutes you will learn three warning signs, then test yourself with one question. | تحاول رسائل التصيّد الاحتيالي خداعك للنقر على رابط أو فتح ملف أو مشاركة كلمة المرور. ستتعرّف في الدقائق القليلة القادمة على ثلاث علامات تحذيرية، ثم تختبر نفسك بسؤال واحد. |
| Why button | button | Why it matters | لماذا يهمّ ذلك؟ |

Layer **Why it matters** (click to reveal):

| Object | Type | English | Arabic |
| --- | --- | --- | --- |
| Panel | shape | | |
| Text | text | One click on a phishing link can give an attacker access to your account and to company data. | نقرة واحدة على رابط تصيّد قد تمنح المهاجم وصولاً إلى حسابك وإلى بيانات الشركة. |
| Close button | button | Close | إغلاق |

Triggers:
- When the user clicks Why button, show layer Why it matters.
- When the user clicks Close button, hide layer Why it matters.
- When the user clicks Next, jump to next slide (default slide trigger).

## Slide 3: Three warning signs

| Object | Type | English | Arabic |
| --- | --- | --- | --- |
| Title | text | Three warning signs | ثلاث علامات تحذيرية |
| Signs | text, numbered list | 1. Urgency or threats, such as "Act within 24 hours or lose access." 2. A sender address that doesn't match the organisation, such as it-support@examp1e-mail.com. 3. Unexpected links or attachments, especially ones that ask you to sign in. | 1. الإلحاح أو التهديد، مثل «تصرّف خلال 24 ساعة وإلا ستفقد الوصول». 2. عنوان مرسل لا يطابق الجهة، مثل it-support@examp1e-mail.com. 3. روابط أو مرفقات غير متوقعة، خاصة تلك التي تطلب منك تسجيل الدخول. |
| Email mockup | image (SVG) | A synthetic email header showing the sender it-support@examp1e-mail.com and the subject line | Same image. It shows only the address and a subject line, so it is language-neutral |
| Sender hotspot | hotspot | Over the sender address in the image. Alt text: Sender address | Alt text: عنوان المرسل |

The Arabic list mixes right-to-left text with a Latin email address and Western digits. It is the main bidi test in the sample.

Layer **Sender**:

| Object | Type | English | Arabic |
| --- | --- | --- | --- |
| Text | text | Look closely: the address uses the digit 1 instead of the letter l. Attackers register look-alike domains. | انظر جيداً: يستخدم العنوان الرقم 1 بدلاً من الحرف l. يسجّل المهاجمون نطاقات تشبه النطاقات الحقيقية. |
| Close button | button | Close | إغلاق |

Triggers:
- When the user clicks Sender hotspot, set SawSenderTip to true, then show layer Sender.
- When the user clicks Close button, hide layer Sender.
- When the user clicks Next, jump to next slide (default slide trigger).

## Slide 4: Question (multiple choice, single answer)

Reporting ID: `Q01`. Choice IDs are ASCII and are what the LMS receives. The display text is never sent as the response.

| Object | English | Arabic |
| --- | --- | --- |
| Question | You receive an email from "IT Support" asking you to confirm your password through a link within 24 hours. What should you do? | تصلك رسالة من «الدعم الفني» تطلب منك تأكيد كلمة المرور عبر رابط خلال 24 ساعة. ماذا تفعل؟ |
| `Q01_A` | Click the link and confirm your password so you keep access. | النقر على الرابط وتأكيد كلمة المرور للحفاظ على الوصول. |
| `Q01_B` | Reply to the email with your password. | الرد على الرسالة بكلمة المرور. |
| `Q01_C` (correct) | Report the email with the Report Phishing button, then delete it. | الإبلاغ عن الرسالة بزر «الإبلاغ عن تصيّد»، ثم حذفها. |
| `Q01_D` | Forward the email to your colleagues to warn them. | إعادة توجيه الرسالة إلى زملائك لتحذيرهم. |

Layer **Correct**:

| Object | English | Arabic |
| --- | --- | --- |
| Text | Correct. Reporting lets the security team block the email for everyone. | إجابة صحيحة. يتيح الإبلاغ لفريق الأمن حظر الرسالة عن الجميع. |
| Continue button | Continue | متابعة |

Layer **Incorrect**:

| Object | English | Arabic |
| --- | --- | --- |
| Text | Not quite. Never enter your password through a link in an unexpected email. Report the email instead. | ليست الإجابة الصحيحة. لا تُدخل كلمة المرور أبداً عبر رابط في رسالة غير متوقعة، بل أبلغ عن الرسالة. |
| Continue button | Continue | متابعة |

Triggers:
- When the user clicks Submit, submit answer (shows Correct or Incorrect).
- When the user clicks Continue button (either layer), jump to next slide.

## Slide 5: Your result

| Object | Type | English | Arabic |
| --- | --- | --- | --- |
| Title | text | Your result | نتيجتك |
| Score | text with a variable | Your score: {Score}% | نتيجتك: {Score}% |

`{Score}` is a variable reference inserted from a menu, not typed. It renders inside `<bdi>` and uses the course numeral setting.

Layer **Passed** (shown automatically when the score is 80% or more):

| Object | English | Arabic |
| --- | --- | --- |
| Text | Well done, you passed. You can now close this course. | أحسنت، لقد نجحت. يمكنك الآن إغلاق الدورة. |

Layer **Failed** (shown automatically when the score is below 80%):

| Object | English | Arabic |
| --- | --- | --- |
| Text | You need 80% to pass. Review the warning signs and try again. | تحتاج إلى 80% للنجاح. راجع العلامات التحذيرية ثم حاول مرة أخرى. |
| Retry button | Try again | حاول مرة أخرى |

Triggers:
- On timeline start, submit results (sends score, Passed/Failed and completion to the LMS).
- When the user clicks Retry button, retry quiz (resets the answer and jumps to slide 4).

## What the milestone check looks for

| Check | Where in the sample |
| --- | --- |
| Arabic renders, shapes and mirrors | Every slide in Arabic, chrome included |
| Mixed-direction text | Slide 3 list, slide 5 score |
| Language switch keeps state | Switch on slide 3 after opening the sender tip, or on slide 4 after answering |
| Resume | Exit on slide 3 or 4, relaunch, and land on the same slide, language and variable values |
| Triggers and layers | Slides 1 to 4 |
| Interaction reporting | Slide 4: id `Q01`, response `Q01_C` (SCORM 1.2: `c`), description tagged `{lang=en}` or `{lang=ar}` |
| Score, completion, success | Slide 5: 100% Passed, or 0% Failed and then a retry |
