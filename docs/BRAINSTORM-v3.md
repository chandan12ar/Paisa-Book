# Paisa Book v3 brainstorm: the Intelligence tab as the owner's money brain

Written Dec 2026 for the redesign. Thinking as the owner: an AI engineer in Mysuru, salary lands on the 1st,
most money goes out early in the month, almost everything is paid by UPI (PhonePe on iPhone), a few EMIs on
AutoPay/NACH, lends to friends and family, supports Appa, keeps homes in Mysore and Shimoga, pays for AI
subscriptions. He wants it "completely automatic" and "all on the numbers".

Legend: **Value** H/M/L, **Effort** S/M/L, **Expo Go** = works on-device in Expo Go with no native code.
**Built** = shipped in this round (Intelligence tab, v3).

## Automation

| #   | Idea                                                                                                           | Value | Effort | Expo Go                  | Built                                                               |
| --- | -------------------------------------------------------------------------------------------------------------- | ----- | ------ | ------------------------ | ------------------------------------------------------------------- |
| 1   | Spotted cards: detectors run on every open, no setup, no buttons to press                                      | H     | M      | yes                      | **yes**                                                             |
| 2   | Repeating same-amount payments (3 months running) suggested as subscriptions, with yearly cost                 | H     | S      | yes                      | **yes** (shown as a finding; one-tap "add as subscription" is next) |
| 3   | Salary-day sweep: on the day salary lands, a notification with the month's plan (EMIs, rent, Appa, free money) | H     | M      | yes (local notification) | no, needs notifications screen                                      |
| 4   | Auto-tag "for Appa" / "for home" from recurring payee + amount, so family support is counted without tagging   | M     | M      | yes                      | no, needs Quick tag rules                                           |
| 5   | Two-home split: tag spends to Mysore or Shimoga by payee/area keywords and show each home's monthly cost       | M     | M      | yes                      | no, needs a home field on entries                                   |

## Insight

| #   | Idea                                                                                                   | Value | Effort | Expo Go | Built                                               |
| --- | ------------------------------------------------------------------------------------------------------ | ----- | ------ | ------- | --------------------------------------------------- |
| 6   | Left this month / Kept: income − spent − EMIs and bills (paid + still due), with the working shown     | H     | S      | yes     | **yes**                                             |
| 7   | Invested this month: savings-category spend + SIP instalments + savings-goal payments, share of income | H     | S      | yes     | **yes**                                             |
| 8   | Month vs last month: spent, received, kept with deltas                                                 | H     | S      | yes     | **yes**                                             |
| 9   | Front-loaded month: share of spending in days 1–10 vs what an even month would be                      | H     | S      | yes     | **yes**                                             |
| 10  | Food delivery (Swiggy, Zomato…) count and cost vs the last 3 months                                    | H     | S      | yes     | **yes**                                             |
| 11  | Many small UPI spends under ₹200 adding up                                                             | M     | S      | yes     | **yes**                                             |
| 12  | Weekend and late-night spending spikes                                                                 | M     | S      | yes     | **yes** (late night only when the entry has a time) |
| 13  | Category running ahead of its monthly limit pro-rata for the day                                       | H     | S      | yes     | **yes**                                             |
| 14  | Unusual category jump vs its 3-month average, any month (not only this one)                            | M     | S      | yes     | **yes**                                             |
| 15  | 12-month spent vs earned history, tap a month to open it; day-by-day and weekday patterns              | H     | M      | yes     | **yes**                                             |
| 16  | Payees ranked with visits and average per visit                                                        | M     | S      | yes     | **yes**                                             |

## Planning

| #   | Idea                                                                                           | Value | Effort | Expo Go | Built                                 |
| --- | ---------------------------------------------------------------------------------------------- | ----- | ------ | ------- | ------------------------------------- |
| 17  | Repayment planner and month plan (v0.5.0) restyled into its own Plan section                   | H     | S      | yes     | **yes**                               |
| 18  | "Safe daily spend" for days 1–10 that protects the rest of the month (front-load guard)        | H     | M      | yes     | no, belongs with Home's safe-to-spend |
| 19  | EMI payoff timeline: which loan ends when, and what the month looks like after each one closes | M     | M      | yes     | no, needs EMI screen data             |

## Safety

| #   | Idea                                                                              | Value | Effort | Expo Go | Built                         |
| --- | --------------------------------------------------------------------------------- | ----- | ------ | ------- | ----------------------------- |
| 20  | Spent more than came in this month: a plain alert with the gap                    | H     | S      | yes     | **yes**                       |
| 21  | Money lent and not back yet, with the oldest age and overdue flag                 | H     | S      | yes     | **yes**                       |
| 22  | Same EMI debited twice in a month surfaced on Overview (already detected in EMIs) | M     | S      | yes     | no, owned by the EMIs builder |

## Sharing and export

| #   | Idea                                                                             | Value | Effort | Expo Go                                      | Built                               |
| --- | -------------------------------------------------------------------------------- | ----- | ------ | -------------------------------------------- | ----------------------------------- |
| 23  | Export the month review (summary, categories, findings) as CSV for Google Sheets | M     | S      | yes (expo-sharing)                           | no, next: reuse the plan CSV writer |
| 24  | Monthly "money letter" image to share with family (totals only, no payees)       | L     | M      | yes (view-shot not installed, so text share) | no                                  |

## Future Claude connection (opt-in, off by default)

| #   | Idea                                                                                                         | Value | Effort | Expo Go                       | Built                                   |
| --- | ------------------------------------------------------------------------------------------------------------ | ----- | ------ | ----------------------------- | --------------------------------------- |
| 25  | Ask Claude about this month, sending only redacted aggregates (category totals, findings' numbers, no names) | H     | M      | yes (fetch from src/net only) | no, needs src/net and a settings switch |

## What was built now

Overview (left this month, invested, month vs last month, Spotted, top 3 advice), Spending (donut + every
category with change and limit), People (for whom + lent/borrowed per person), Trends (12 months, day by
day, weekday, biggest payment), Payees (top 10 with visits and average), Plan (v0.5.0 planner restyled).
Detectors live in `src/core/intelligence/detectors.ts`, each pure and unit-tested; month maths in
`src/core/intelligence/review.ts`.

## Next steps (need other screens or native work)

- One-tap "add as subscription" from a repeating-payment finding (EMIs builder's form).
- Salary-day plan notification (notifications screen).
- Mysore/Shimoga home split and auto "for Appa" tagging (entry model + Quick tag rules).
- Month review CSV export (reuse `planToCsv` style, formula-safe).
- Opt-in Claude summary over redacted aggregates (src/net, Settings).
