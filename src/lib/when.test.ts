import { describe, expect, it } from "vitest";
import { parseVoice, spokenDate, spokenTime } from "./voice-parse";
const now = new Date(2027, 0, 1, 15, 2); // a Friday, 3:02 pm
const got = (s: string) => { const r = parseVoice(s, now); return [r.followup_date, r.followup_time].filter(Boolean).join(" "); };
describe("when to speak next, as people say it", () => {
  it.each([
    ["follow up after a month's time", "2027-02-01"], ["after a month’s time I should call her", "2027-02-01"], ["call her in a month", "2027-02-01"], ["follow up next week", "2027-01-08"], ["follow up next month at 11 am", "2027-02-01 11:00"],
    ["speak to him again after two weeks at 4 pm", "2027-01-15 16:00"], ["get in touch after 15 days", "2027-01-16"], ["check back in a couple of weeks", "2027-01-15"], ["call him in a few days", "2027-01-04"], ["after one and a half months follow up with him", "2027-02-16"], ["call her in two days' time at 5", "2027-01-03 17:00"], ["follow up after six months", "2027-07-01"], ["call him after a year", "2028-01-01"],
    ["call him at the end of the month", "2027-01-31"], ["follow up by month end", "2027-01-31"], ["follow up early next month", "2027-02-01"], ["follow up in the first week of February", "2027-02-01"], ["meet them mid January", "2027-01-15"], ["call her in March", "2027-03-01"], ["call him end of next week", "2027-01-08"], ["connect on the weekend", "2027-01-02"],
    ["reach out next Friday morning", "2027-01-08 10:00"], ["call her tomorrow morning", "2027-01-02 10:00"], ["call him this evening", "2027-01-01 18:00"], ["remind me tonight at 8", "2027-01-01 20:00"], ["remind me in 2 hours", "2027-01-01 17:05"], ["call in half an hour", "2027-01-01 15:35"],
    ["next follow up 20th January 11:30", "2027-01-20 11:30"], ["follow up date is 5/2", "2027-02-05"], ["schedule a call for Monday 10 am", "2027-01-04 10:00"], ["set a reminder for 15 March at half past 4", "2027-03-15 16:30"], ["message her on Tuesday at noon", "2027-01-05 12:00"], ["meeting on 15th at 3 pm", "2027-01-15 15:00"], ["he said call me after a week", "2027-01-08"],
    ["they will finalise in 3 months follow up then", "2027-04-01"], ["next week at 4", "2027-01-08 16:00"], ["met Rahul Sharma the contractor budget 20 lakh next week at 4", "2027-01-08 16:00"],
  ])("%s", (s, want) => expect(got(s)).toBe(want));
  it.each(["project will be completed in 6 months", "visited last Monday", "ping him after Diwali", "needs 500 bags of cement next week", "met Rahul today", "they have 3 projects possession in March", "material is coming tomorrow", "follow up with the drawings"])("nothing is made up: %s", (s) => expect(got(s)).toBe(""));
  it("a count is not a time", () => expect(got("follow up tomorrow about 50 bags of cement")).toBe("2027-01-02"));
  it("the last day of the month, leap years and impossible days", () => { expect(spokenDate("in a month", new Date(2027, 0, 31))).toBe("2027-02-28"); expect(spokenDate("31/2", now)).toBeUndefined(); expect(spokenDate("29 february", now)).toBe("2028-02-29"); expect(spokenDate("in 2 hours", new Date(2027, 0, 1, 23))).toBe("2027-01-02"); expect(spokenTime("at 25")).toBeUndefined(); });
  it("the name and firm survive beside a date", () => expect(parseVoice("met Anita Rao from Tara Designs reach out after a month's time", now)).toMatchObject({ contact_name: "Anita Rao", company_name: "Tara Designs", followup_date: "2027-02-01" }));
});
