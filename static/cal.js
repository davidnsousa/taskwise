// The month to pick a day from, and the quick choices for a due and a repeat, for
// the app and the popup of taskwise --add. Needs esc and ICON.chevron from the page.
"use strict";

const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const REPEAT_CHIPS = ["every day", "every weekday", "every week", "every 2 weeks", "every month", "every year"];
const DUE_CHIPS = ["today", "tomorrow", "this week", "next week", "2 weeks", "this month", "next month"];

// a month to pick a due day from, weeks Monday to Sunday. Days carry
// data-cal-day="YYYY-MM-DD", the arrows data-cal-month="YYYY-MM" (the month
// to show instead); `picked` is the day the due is on now.
const monthKey = d => dayKey(d).slice(0, 7);
function calHtml(month, picked) {
  const [y, m] = month.split("-").map(Number);
  const first = new Date(y, m - 1, 1), today = dayKey();
  const start = new Date(y, m - 1, 1 - (first.getDay() + 6) % 7);
  const wd = [...Array(7)].map((_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: "narrow" }));   // 1 Jan 2024 was a Monday
  const cells = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i), k = dayKey(d);
    const cls = [d.getMonth() !== m - 1 && "out", k < today && "past", k === today && "today", k === picked && "on", (d.getDay() + 6) % 7 > 4 && "we"].filter(Boolean).join(" ");
    cells.push(`<button type="button" class="${cls}" data-cal-day="${k}" title="${esc(d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" }))}">${d.getDate()}</button>`);
  }
  return `<div class="cal">
    <div class="cal-head">
      <button type="button" class="ghost icon" data-cal-month="${monthKey(new Date(y, m - 2, 1))}" title="Previous month"><span class="cal-arrow prev">${ICON.chevron}</span></button>
      <span class="cal-title">${esc(first.toLocaleDateString(undefined, { month: "long", year: "numeric" }))}</span>
      ${month !== today.slice(0, 7) ? `<button type="button" class="ghost cal-now" data-cal-month="${today.slice(0, 7)}" title="Back to this month">today</button>` : ""}
      <button type="button" class="ghost icon" data-cal-month="${monthKey(new Date(y, m, 1))}" title="Next month"><span class="cal-arrow">${ICON.chevron}</span></button>
    </div>
    <div class="cal-grid">${wd.map(w => `<span class="cal-wd">${esc(w)}</span>`).join("")}${cells.join("")}</div>
  </div>`;
}
