// Fuzzy due dates: "next week", "3 days", "2w", "next month", "before the 15th",
// "friday", "tomorrow"... A real date is still accepted (2026-12-01, 15/12).
//
// A due is stored as { text, target, set }: the words you typed, the last
// day it resolves to (YYYY-MM-DD, used for sorting/filtering/overdue) and
// the day you set it. The board shows it relative to today ("in 5 days",
// "overdue 2d"), never as a calendar date.

const Due = (() => {
  const DAY = 86400000;
  const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  const WD_SHORT = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const MONTHS_LONG = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
  const NUMWORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, couple: 2, few: 3 };

  const startOfDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const daysInMonth = (y, m) => new Date(y, m + 1, 0).getDate();
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const fromIso = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const diffDays = (a, b) => Math.round((startOfDay(a) - startOfDay(b)) / DAY);
  // weeks run Monday-Sunday; "this week" ends on the coming Sunday
  const endOfWeek = d => addDays(d, (7 - d.getDay()) % 7);
  const addMonths = (d, n) => {
    const first = new Date(d.getFullYear(), d.getMonth() + n, 1);
    return new Date(first.getFullYear(), first.getMonth(), Math.min(d.getDate(), daysInMonth(first.getFullYear(), first.getMonth())));
  };
  const ordinal = n => n + (n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th");
  const num = s => (s in NUMWORDS ? NUMWORDS[s] : parseInt(s, 10));
  const weekdayIndex = s => { s = s.toLowerCase(); let i = WEEKDAYS.indexOf(s); if (i < 0) i = WD_SHORT.indexOf(s.slice(0, 3)); return i; };

  // Returns { text, target } (text = tidied-up words), null if not understood,
  // or "" for an empty input (= no due).
  function parse(input, now = new Date()) {
    const today = startOfDay(now);
    let s = (input || "").trim().toLowerCase().replace(/\s+/g, " ");
    if (!s) return "";
    s = s.replace(/^(due|by end of|end of|in|within)\s+/, m => (m.startsWith("end of") || m.startsWith("by end of") ? "end of " : ""));
    let m;
    const r = (text, date) => ({ text, target: iso(date) });

    // "by the 15th", "until 15": the 15th itself is the last day
    if ((m = s.match(/^(by|until|till|on) (the )?(day )?(\d{1,2})(st|nd|rd|th)?$/))) {
      const n = parseInt(m[4], 10);
      if (n < 1 || n > 31) return null;
      let mo = today.getMonth() + (n < today.getDate() ? 1 : 0);
      const first = new Date(today.getFullYear(), mo, 1);
      return r(`by the ${ordinal(n)}`, new Date(first.getFullYear(), first.getMonth(), Math.min(n, daysInMonth(first.getFullYear(), first.getMonth()))));
    }
    s = s.replace(/^(by|until|till|on)\s+/, "");

    if (/^(today|tonight|now|asap)$/.test(s)) return r("today", today);
    if (/^(tomorrow|tmr|tmrw|tomorow)$/.test(s)) return r("tomorrow", addDays(today, 1));
    if (/^(day after tomorrow|overmorrow)$/.test(s)) return r("in 2 days", addDays(today, 2));

    if ((m = s.match(/^(\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|couple|few)( of)? ?(d|day|days)$/)))
      { const n = num(m[1]); return r(n === 1 ? "in 1 day" : `in ${n} days`, addDays(today, n)); }
    if ((m = s.match(/^(\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|couple|few)( of)? ?(w|wk|wks|week|weeks)$/)))
      { const n = num(m[1]); return r(n === 1 ? "in 1 week" : `in ${n} weeks`, addDays(today, 7 * n)); }
    if ((m = s.match(/^(\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|couple|few)( of)? ?(m|mo|month|months)$/)))
      { const n = num(m[1]); return r(n === 1 ? "in 1 month" : `in ${n} months`, addMonths(today, n)); }

    if (/^(this week|end of (the )?week|eow|this weekend|weekend)$/.test(s)) return r("this week", endOfWeek(today));
    if (/^next week$/.test(s)) return r("next week", addDays(endOfWeek(today), 7));
    if (/^(week after next|the week after next)$/.test(s)) return r("week after next", addDays(endOfWeek(today), 14));
    if (/^(this month|end of (the )?month|eom)$/.test(s)) return r("this month", new Date(today.getFullYear(), today.getMonth() + 1, 0));
    if (/^next month$/.test(s)) return r("next month", new Date(today.getFullYear(), today.getMonth() + 2, 0));
    if (/^(this year|end of (the )?year|eoy)$/.test(s)) return r("this year", new Date(today.getFullYear(), 11, 31));
    if (/^next year$/.test(s)) return r("next year", new Date(today.getFullYear() + 1, 11, 31));

    // "before 15", "before the 15th", "before day 15": the last day before
    // the next 15th (this month if it's still ahead, otherwise next month)
    if ((m = s.match(/^before (the )?(day )?(\d{1,2})(st|nd|rd|th)?$/))) {
      const n = parseInt(m[3], 10);
      if (n < 1 || n > 31) return null;
      let y = today.getFullYear(), mo = today.getMonth();
      if (n <= today.getDate()) mo += 1;
      const first = new Date(y, mo, 1);
      y = first.getFullYear(); mo = first.getMonth();
      const day = new Date(y, mo, Math.min(n, daysInMonth(y, mo)));
      return r(`before the ${ordinal(n)}`, addDays(day, -1));
    }

    // weekdays: "friday", "next friday", "before friday"
    if ((m = s.match(/^(next |this |before )?([a-z]+)$/)) && weekdayIndex(m[2]) >= 0 && m[2].length >= 3) {
      const wd = weekdayIndex(m[2]);
      let n = (wd - today.getDay() + 7) % 7 || 7;
      if (m[1] === "next " && n < 7 && endOfWeek(addDays(today, n)) <= endOfWeek(today)) n += 7;
      const name = WEEKDAYS[wd][0].toUpperCase() + WEEKDAYS[wd].slice(1);
      if (m[1] === "before ") return r(`before ${name}`, addDays(today, n - 1));
      return r((m[1] === "next " ? "next " : "") + name, addDays(today, n));
    }

    // real dates still work: 2026-12-01, 15/12, 15/12/2026, 15.12.
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) {
      const d = new Date(+m[1], +m[2] - 1, +m[3]);
      return d.getMonth() === +m[2] - 1 ? r(s, d) : null;
    }
    if ((m = s.match(/^(\d{1,2})[\/.](\d{1,2})(?:[\/.](\d{2,4}))?\.?$/))) {
      let y = m[3] ? +m[3] : today.getFullYear();
      if (y < 100) y += 2000;
      let d = new Date(y, +m[2] - 1, +m[1]);
      if (d.getMonth() !== +m[2] - 1) return null;
      if (!m[3] && d < today) d = new Date(y + 1, +m[2] - 1, +m[1]);
      return r(`${+m[1]} ${MONTHS[+m[2] - 1]}`, d);
    }
    // "12 dec", "12 december 2027", "dec 12", "december 12th 2027" (what the calendar writes)
    if ((m = s.match(/^(\d{1,2})(?:st|nd|rd|th)? ([a-z]{3,9})\.?,?(?: (\d{4}))?$/)) || (m = s.match(/^([a-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?,?(?: (\d{4}))?$/))) {
      const [dd, name] = /^\d/.test(m[1]) ? [+m[1], m[2]] : [+m[2], m[1]];
      // "dec", "december" and "sept" all count; "decx" doesn't
      const mo = MONTHS_LONG.findIndex(x => x.startsWith(name) || (name === "sept" && x === "september"));
      if (mo < 0) return null;
      const y = m[3] ? +m[3] : today.getFullYear();
      let d = new Date(y, mo, dd);
      if (d.getMonth() !== mo) return null;
      if (!m[3] && d < today) d = new Date(y + 1, mo, dd);
      return r(label(d), d);
    }
    return null;
  }

  // "12 Dec", with the year when it isn't this year
  function label(d, now = new Date()) {
    return `${d.getDate()} ${MONTHS[d.getMonth()]}` + (d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : "");
  }
  // a day picked on the calendar ("YYYY-MM-DD") as a due; a past day this
  // year keeps its year in the words, so typing them back gives the same day
  function pick(day, now = new Date()) {
    const d = fromIso(day);
    const text = d < startOfDay(now) && d.getFullYear() === now.getFullYear() ? `${label(d)} ${d.getFullYear()}` : label(d, now);
    return { text, target: day };
  }

  // Relative label for a target day: { label, cls, days }
  function status(target, now = new Date()) {
    if (!target) return null;
    const today = startOfDay(now);
    const t = fromIso(target);
    const days = diffDays(t, today);
    let label, cls;
    if (days < 0) { label = days === -1 ? "overdue 1 day" : `overdue ${-days} days`; cls = "overdue"; }
    else if (days === 0) { label = "today"; cls = "today"; }
    else if (days === 1) { label = "tomorrow"; cls = "soon"; }
    else if (t <= endOfWeek(today)) { label = `this week · ${days}d`; cls = "soon"; }
    else if (t <= addDays(endOfWeek(today), 7)) { label = `next week · ${days}d`; cls = "week"; }
    else if (days < 56) { const w = Math.round(days / 7); label = `in ${w} weeks`; cls = "later"; }
    else { const mo = Math.round(days / 30.4); label = mo <= 1 ? "in a month" : `in ${mo} months`; cls = "later"; }
    return { label, cls, days };
  }

  // A deadline is the day it must be done by, so it is flagged earlier than a
  // due: red from the day itself on, amber in the three days before it.
  // { label, cls, days }; cls is "past", "near" or "far"
  function deadline(target, now = new Date()) {
    const s = status(target, now);
    if (!s) return null;
    const { days } = s;
    if (days < 0) return { label: days === -1 ? "missed by 1 day" : `missed by ${-days} days`, cls: "past", days };
    if (days === 0) return { label: "deadline today", cls: "past", days };
    return { label: days <= 3 && days > 1 ? `in ${days} days` : s.label, cls: days <= 3 ? "near" : "far", days };
  }

  // For tooltips only (you asked not to see dates on the board)
  function describe(due) {
    if (!due || !due.target) return "";
    const t = fromIso(due.target);
    const wd = WEEKDAYS[t.getDay()].slice(0, 3);
    return `“${due.text}” → last day ${wd[0].toUpperCase() + wd.slice(1)} ${t.getDate()} ${MONTHS[t.getMonth()]}` + (due.set ? ` (set ${fromIso(due.set).getDate()} ${MONTHS[fromIso(due.set).getMonth()]})` : "");
  }

  // Due filter buckets
  function inBucket(due, bucket, now = new Date()) {
    if (bucket === "all") return true;
    if (bucket === "none") return !due || !due.target;
    if (!due || !due.target) return false;
    const today = startOfDay(now), t = fromIso(due.target), days = diffDays(t, today);
    switch (bucket) {
      case "any": return true;
      case "overdue": return days < 0;
      case "today": return days <= 0;
      case "near": return days <= 3;   // a deadline's amber/red stretch
      case "week": return t <= endOfWeek(today);
      case "nextweek": return t <= addDays(endOfWeek(today), 7);
      case "month": return t <= new Date(today.getFullYear(), today.getMonth() + 1, 0);
    }
    return true;
  }

  // Which agenda lane a target day falls in
  function lane(target, now = new Date()) {
    if (!target) return "none";
    const today = startOfDay(now), t = fromIso(target), days = diffDays(t, today);
    if (days < 0) return "overdue";
    if (days === 0) return "today";
    if (days === 1) return "tomorrow";
    if (t <= endOfWeek(today)) return "week";
    if (t <= addDays(endOfWeek(today), 7)) return "nextweek";
    if (t <= new Date(today.getFullYear(), today.getMonth() + 1, 0)) return "month";
    return "later";
  }

  // The days an agenda lane covers, for its header: "Fri 4 Dec",
  // "Mon 7 – Sun 13 Dec", "from Fri 1 Jan"; "" for overdue and no due
  function laneDates(key, now = new Date()) {
    const today = startOfDay(now), eow = endOfWeek(today);
    const eom = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    const day = d => `${WD_SHORT[d.getDay()][0].toUpperCase()}${WD_SHORT[d.getDay()].slice(1)} ${d.getDate()}`;
    const one = d => `${day(d)} ${MONTHS[d.getMonth()]}`;
    const span = (a, b) => (diffDays(b, a) <= 0 ? one(a)
      : a.getMonth() === b.getMonth() ? `${day(a)} – ${one(b)}` : `${one(a)} – ${one(b)}`);
    switch (key) {
      case "today": return one(today);
      case "tomorrow": return one(addDays(today, 1));
      case "week": return span(addDays(today, 2), eow);
      case "nextweek": return span(addDays(eow, diffDays(eow, today) ? 1 : 2), addDays(eow, 7));   // on a Sunday, Monday is "tomorrow"
      case "month": return span(addDays(eow, 8), eom);
      case "later": return `from ${one(addDays(eom > addDays(eow, 7) ? eom : addDays(eow, 7), 1))}`;
    }
    return "";
  }

  const todayIso = () => iso(startOfDay(new Date()));
  return { parse, pick, status, deadline, describe, inBucket, lane, laneDates, todayIso };
})();
