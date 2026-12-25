# 見積書・請求書・納品書・領収書 (invoice.html)

`invoice.html` makes the four documents a university's accounting office may ask for when a teacher pays for a class plan by invoice instead of by card. It is one static file: no build, no install, and it loads nothing from the network.

## Use it

1. Open `docs/invoices/invoice.html` in Chrome or Edge on **your own** computer (double-click it in Explorer).
2. **あなたの情報**: fill it in once. It is saved only in that browser's localStorage, never in the file or the repo. 「この端末から消す」 removes it.
   - **登録番号**: only if you have registered for インボイス (適格請求書発行事業者, `T` + 13 digits). With it, the 請求書 and 領収書 meet the 適格請求書 rules: the number, the transaction date, the 10% total and its 消費税 (rounded down once per document), the rate and the recipient. Without it, only the 税込 total is shown, as an unregistered seller should.
   - **振込先**: needed for the 請求書. Bank transfer fees are the payer's, as `/legal` says.
3. **書類**: choose the type, the 宛名 (「御中」 is added for you), and each class with its semester. The price is 3,000円（税込）per class per semester.
4. **印刷・PDF に保存**: in the print dialog choose "PDF に保存", A4, and turn on 背景のグラフィック. Only the A4 sheet prints.

The number is `Q-` (見積書), `I-` (請求書), `D-` (納品書) or `R-` (領収書), then the issue date and a sequence. Once you print, the next document that day gets the next number.

## The flow for an invoice payment

1. A teacher taps 「請求書での支払いを依頼する」 on the Plan card. The email gives the class name, the class ID and the semester, plus the 宛名 and address for the documents.
2. Send a **見積書** if their office needs one before ordering.
3. Once they order, send the **請求書**, and a **納品書** if they ask for one.
4. When the transfer arrives, add the class's `invoice` plan by SQL. The statement is in the header of `supabase/migrations/0057_class_plans.sql`. The teacher's Plan card turns olive.
5. Send a **領収書** if they ask for one. A PDF sent by email needs no 収入印紙. A paper receipt of 50,000円 or more does.

## Keep

- Save every PDF you send, named by its number, for 7 years: the tax rules for a sole proprietor's books.
- Don't reuse a number. If you send a corrected document, give it a new number and say in 備考 which one it replaces.
