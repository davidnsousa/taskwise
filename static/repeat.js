// Repeating tasks: "every day", "weekdays", "every mon and thu", "every 2 weeks",
// "every month on the 15th", "every 12 march", "3 days after done"...
//
// A rule is stored as { text, unit, n } (every n days/weeks/months/years) plus:
//   days    weekdays it falls on, 0 = Sunday (unit "week")
//   day     day of the month, 31 = the last one (units "month" and "year")
//   month   0-11 (unit "year", with day)
//   after   true: counted from the day it was done, not from its due
//   anchor  set by next(): the day of the month a plain "every month" started
//           on, so the 31st comes back after a shorter month
// Days go in and out as "YYYY-MM-DD", like a due's target.

const Repeat = (() => {
  const NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const ORDER = [1, 2, 3, 4, 5, 6, 0];
  const NUM = { a: 1, an: 1, one: 1, other: 2, second: 2, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  const UNIT = { d: "day", day: "day", w: "week", wk: "week", week: "week", m: "month", mo: "month", month: "month", y: "year", yr: "year", year: "year" };
  const NTH = "(\\d{1,2})(?:st|nd|rd|th)";

  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const fromIso = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const diffDays = (a, b) => Math.round((a - b) / 86400000);
  const lastDay = (y, m) => new Date(y, m + 1, 0).getDate();
  const monday = d => addDays(d, -((d.getDay() + 6) % 7));
  // day `day` of the month m months into year y, or that month's last day
  const inMonth = (y, m, day) => { const f = new Date(y, m, 1); return new Date(f.getFullYear(), f.getMonth(), Math.min(day, lastDay(f.getFullYear(), f.getMonth()))); };
  const ordinal = n => n + (n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th");

  // "mon", "mondays", "tues and thursday", "weekdays": the weekdays, or null
  function weekdays(s) {
    const out = new Set();
    for (const w of s.split(/\s*(?:,|&|\+|\band\b)\s*|\s+/).filter(Boolean)) {
      if (/^(weekdays?|workdays?)$/.test(w)) { [1, 2, 3, 4, 5].forEach(d => out.add(d)); continue; }
      if (/^weekends?$/.test(w)) { out.add(6); out.add(0); continue; }
      const name = w.replace(/s$/, "");
      const i = NAMES.findIndex(x => { x = x.toLowerCase(); return name.length >= 3 && (x.startsWith(name) || x.startsWith(w)); });
      if (i < 0) return null;
      out.add(i);
    }
    return out.size ? ORDER.filter(d => out.has(d)) : null;
  }
  function daysText(days) {
    const k = days.join();
    if (k === "1,2,3,4,5") return "weekday";
    const names = days.map(d => days.length > 1 ? NAMES[d].slice(0, 3) : NAMES[d]);
    return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
  }
  function describe(r) {
    const many = r.n > 1 ? `${r.n} ${r.unit}s` : r.unit;
    if (r.after) return `${r.n > 1 ? many : `1 ${r.unit}`} after done`;
    if (r.days) return r.n > 1 ? `every ${many} on ${daysText(r.days)}` : `every ${daysText(r.days)}`;
    if (r.unit === "year" && r.day) return `every ${r.day} ${new Date(2000, r.month, 1).toLocaleString("en", { month: "long" })}`;
    if (r.day) return `every ${many} on the ${r.day === 31 ? "last day" : ordinal(r.day)}`;
    return `every ${many}`;
  }

  // the rule for some words, null if not understood, "" for none
  function parse(input) {
    let s = (input || "").trim().toLowerCase().replace(/\s+/g, " ");
    if (!s || /^(never|no|none|once)$/.test(s)) return "";
    const rule = r => { r = { unit: "day", n: 1, ...r }; return r.n >= 1 && r.n <= 999 ? { text: describe(r), ...r } : null; };
    const count = w => (w === undefined ? 1 : w in NUM ? NUM[w] : /^\d+$/.test(w) ? +w : 0);
    let m;

    // "3 days after done", "every week after it's done"
    if ((m = s.match(/^(?:every )?(?:(\d+|[a-z]+(?= )) ?)?(d|day|w|wk|week|m|mo|month|y|yr|year)s? after (?:(?:it'?s |it is |being )?(?:done|finished|completed)|completion|finishing)$/)))
      return rule({ unit: UNIT[m[2]], n: count(m[1]), after: true });

    s = s.replace(/^(repeats? |each )/, x => (x === "each " ? "every " : ""));
    if (/^(daily|everyday)$/.test(s)) return rule({});
    s = s.replace(/^weekly/, "every week").replace(/^(fortnightly|biweekly)/, "every 2 weeks")
      .replace(/^monthly/, "every month").replace(/^quarterly/, "every 3 months").replace(/^(yearly|annually)/, "every year");
    const every = s.startsWith("every ");
    s = s.replace(/^(every|on) /, "");

    // "month on the 15th", "3 months on the last day", "month on 15"
    if ((m = s.match(/^(?:(\w+) )?months? (?:on )?(?:the )?(?:(\d{1,2})(?:st|nd|rd|th)?|(last)(?: day)?)$/))) {
      const day = m[3] ? 31 : +m[2];
      return day >= 1 && day <= 31 ? rule({ unit: "month", n: count(m[1]), day }) : null;
    }
    // "15th", "15th of the month", "last day of the month"
    if ((m = s.match(new RegExp(`^(?:the )?(?:${NTH}|(last) day)(?: of (?:the|every|each) month)?$`))) && (every || /month$/.test(s))) {
      const day = m[2] ? 31 : +m[1];
      return day >= 1 && day <= 31 ? rule({ unit: "month", day }) : null;
    }
    // "2 weeks on monday", "week on mon and thu"
    if ((m = s.match(/^(?:(\w+) )?weeks? (?:on )?(.+)$/))) {
      const days = weekdays(m[2]);
      return days ? rule({ unit: "week", n: count(m[1]), days }) : null;
    }
    // "day", "2 weeks", "other month", "3d"
    if (every && (m = s.match(/^(?:(\d+|[a-z]+(?= )) ?)?(d|day|w|wk|week|m|mo|month|y|yr|year)s?$/)))
      return rule({ unit: UNIT[m[2]], n: count(m[1]) });
    // "monday", "mon, wed and fri", "weekdays", "other friday"
    let n = 1, w = s;
    if ((m = s.match(/^(?:other|second) (.+)$/))) { n = 2; w = m[1]; }
    const days = weekdays(w);
    if (days) return rule({ unit: "week", n, days });
    // "12 march", "year on 12 march", "march 12th"
    const date = s.replace(/^year (on )?(the )?/, "").replace(/ of /, " ");
    if (every && /[a-z]{3}/.test(date) && /\d/.test(date) && !/\d{4}/.test(date)) {
      // asked in a leap year, so 29 February counts
      const d = Due.parse(date, new Date(2028, 0, 1));
      if (d && /^\d{1,2} [A-Z]/.test(d.text)) { const t = fromIso(d.target); return rule({ unit: "year", day: t.getDate(), month: t.getMonth() }); }
    }
    return null;
  }

  // is this a day the rule falls on? (a plain "every week" takes any day)
  function fits(r, day) {
    const d = fromIso(day);
    if (r.days) return r.days.includes(d.getDay());
    if (r.day) return d.getDate() === inMonth(d.getFullYear(), d.getMonth(), r.day).getDate() && (r.unit !== "year" || d.getMonth() === r.month);
    return true;
  }
  // the first day the rule falls on, from `from` on (that day included)
  function first(r, from) {
    const d = fromIso(from);
    for (let i = 0; i < 1500; i++) { const x = iso(addDays(d, i)); if (fits(r, x)) return x; }
    return from;
  }

  // The day after `target` (the due of the one just done) the task comes
  // round again: always after today too, so late ones don't pile up.
  // Returns { target, rule } (the rule may carry a new anchor).
  function next(r, target, today) {
    const now = fromIso(today);
    const base = r.after || !target ? now : fromIso(target);
    const limit = base > now ? base : now;
    const out = (d, rule = r) => ({ target: iso(d), rule });
    if (r.days) {
      const week = monday(base);
      for (let d = addDays(limit, 1); ; d = addDays(d, 1))
        if (r.days.includes(d.getDay()) && Math.round(diffDays(monday(d), week) / 7) % r.n === 0) return out(d);
    }
    if (r.unit === "day" || r.unit === "week") {
      const step = r.n * (r.unit === "week" ? 7 : 1);
      return out(addDays(base, step * (Math.floor(diffDays(limit, base) / step) + 1)));
    }
    const step = r.n * (r.unit === "year" ? 12 : 1);
    const y = base.getFullYear(), mo = r.month ?? base.getMonth();
    // a month's last day may stand for a later one (31 Jan, 28 Feb, 31 Mar)
    const atEnd = base.getDate() === lastDay(y, base.getMonth());
    const day = r.day || (atEnd && r.anchor > base.getDate() ? r.anchor : base.getDate());
    const rule = r.day || r.after ? r : { ...r, anchor: day };
    for (let k = 0; ; k++) { const d = inMonth(y, mo + k * step, day); if (d > limit) return out(d, rule); }
  }

  // "YYYY-MM-DD" moved by the days between two others
  const shift = (day, from, to) => iso(addDays(fromIso(day), diffDays(fromIso(to), fromIso(from))));

  return { parse, fits, first, next, shift };
})();
