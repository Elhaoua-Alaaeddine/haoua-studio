# Script markers for Haoua Studio (optional)

**كتابة نص الدورة لـ Haoua Studio**

One page for writers who want markers. They are optional: Haoua Studio imports our usual two-column scripts without them. It reads slides, points, questions with their "Correct answer" lines, scenarios and the pass mark by their shape, lists anything it isn't sure of, and drops nothing silently. Markers make a script import exactly as written, with nothing to check afterwards. Either way, the course is built from your words exactly as you wrote them.

## The table

- Start from the template: in Haoua Studio, **Help › Script markers (optional)…**, then open the `.dotx` in Word.
- One table, two columns: **English on the left, Arabic on the right.**
- Each slide is two rows: a header row with `[SLIDE]` and its title, then a row with its script.
- Text outside the table isn't imported. Notes to the builder can go there.

## Markers

Start each line with a marker. Use **the same marker in both columns, in the same order**, typed in English letters in the Arabic column too.

| Marker | What follows it | ما يليه |
| --- | --- | --- |
| `[SLIDE] Title` | A new slide and its title (in the header row) | شريحة جديدة وعنوانها (في صف العنوان) |
| `[SCREEN]` | Text learners read on the slide | نص يقرؤه المتعلّم على الشريحة |
| `[VO]` | Narration. Start a new `[VO]` for each part that will be recorded on its own | التعليق الصوتي. ابدأ `[VO]` جديداً لكل جزء يُسجَّل وحده |
| `[Q]` | A question | سؤال |
| `[A]`, `[B]`, `[C]`… | Its answers, one per line | إجاباته، كل إجابة في سطر |
| `[CORRECT] B` | The right answer: the same letter in both columns, even in Arabic. Several letters, `[CORRECT] A, C`, make a question with several right answers | الإجابة الصحيحة: الحرف نفسه في العمودين، حتى في العربية. أكثر من حرف، `[CORRECT] A, C`، يجعل للسؤال أكثر من إجابة صحيحة |
| `[SCENARIO]` | A situation the learner must decide on | موقف على المتعلّم أن يتخذ فيه قراراً |
| `[OPTION A]`, `[OPTION B]`… | What the learner can choose | ما يمكن للمتعلّم أن يختاره |
| `[OUTCOME A]`, `[OUTCOME B]`… | What happens after each option | ما يحدث بعد كل خيار |
| `[PASS] 80%` | The pass mark, on the results slide. Write Review Quiz there too to give learners a Review quiz button | درجة النجاح، في شريحة النتائج. اكتب «مراجعة الاختبار» فيها أيضاً ليظهر للمتعلّم زر مراجعة الاختبار |
| `[ATTEMPTS] 2` | On the results slide: how many attempts learners have, 1 to 10. Leave it out for as many as they like | في شريحة النتائج: عدد المحاولات المتاحة للمتعلّم، من ١ إلى ١٠. احذفه ليحاول كما يشاء |
| `[TIME] 10` | On the results slide: the quiz's time limit in minutes, 1 to 120. Learners can ask for more time unless the course builder turns that off | في شريحة النتائج: الحدّ الزمني للاختبار بالدقائق، من ١ إلى ١٢٠. يمكن للمتعلّم طلب وقت إضافي ما لم يُلغِ ذلك من يبني الدورة |
| `[TYPE] matching` | Before `[Q]`: another kind of question. `drag and drop`, `matching` (add `, drop-downs` to choose from lists rather than drag), `sequence`, `text entry` or `numeric`, in English letters in both columns | قبل `[Q]`: نوع آخر من الأسئلة. `drag and drop` أو `matching` (أضف `, drop-downs` للاختيار من قوائم بدلاً من السحب) أو `sequence` أو `text entry` أو `numeric`، بأحرف إنجليزية في العمودين |
| `[1]`, `[2]`… | Drag and drop: the places items go. Matching: what items match. Write `[CORRECT] A=1, B=2` for where each item goes; an item left out goes nowhere. For a sequence, write the items `[A]`, `[B]`… in the right order | السحب والإفلات: الأماكن التي توضع فيها العناصر. المطابقة: ما تطابقه العناصر. اكتب `[CORRECT] A=1, B=2` لمكان كل عنصر؛ والعنصر غير المذكور لا مكان له. وفي الترتيب، اكتب العناصر `[A]` و`[B]`… بترتيبها الصحيح |
| `[ANSWER]` | Text entry: a right answer, one per `[ANSWER]`, in each language. Numeric: the number, `9.5 to 10.5`, or `10 ± 0.5` | الإدخال النصي: إجابة صحيحة، واحدة لكل `[ANSWER]`، بكل لغة. الرقمي: الرقم، أو `9.5 to 10.5`، أو `10 ± 0.5` |
| `[BANK] Name, draw 5` | On a question: it goes in a question bank of that name. Learners get 5 of the bank's questions, drawn at random, where its first question was; leave out ", draw 5" to ask all of them | على سؤال: يوضع في بنك أسئلة بهذا الاسم. يُطرح على المتعلّم ٥ من أسئلة البنك، تُسحب عشوائياً، في موضع أول أسئلته؛ احذف «، draw 5» لطرحها كلها |

A marker's text can be on its line or on the lines after it. Everything up to the next marker belongs to it.

The template's first page shows the markers and this example in both languages. It is made from this guide.

## Example

| English | Arabic |
| --- | --- |
| `[SLIDE] Lock your screen` | `[SLIDE] اقفل شاشتك` |
| `[SCREEN] Windows+L before you leave` | `[SCREEN] ويندوز+L قبل أن تغادر` |
| `[VO] Anyone passing can read an open screen.` | `[VO] يستطيع أي مارّ أن يقرأ شاشة مفتوحة.` |

## Bullets and headings

- Use Word's own bullets and numbering, in both languages.
- Keep each point and its explanation together, the same way in both columns: one `[VO]` for each point.
- If the Arabic needs a different number of points from the English, tell the course builder. Haoua lists the slide so the two can be matched.

## Company details

Never write a client's name or details. Write a placeholder in curly brackets, the same in both columns: `{ClientName}`, `{ITSupportEmail}`, `{PolicyName}`. The course fills them in for each client, and a script with placeholders can be shared, or given to an approved AI tool, without client information.

## Translators: the Excel translation table

In a cell, **Alt+Enter twice** starts a new paragraph, and **Alt+Enter once** starts a new line in the same paragraph. Bold, italic, underline and colour are kept; font and size are not.
