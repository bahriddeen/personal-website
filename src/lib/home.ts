/** The introduction and the work history on the home page. Edited in Admin → Home. */

export type Job = {
  company: string;
  /** The company's website, or empty. */
  url: string;
  role: string;
  /** Months as YYYY-MM. An empty `end` means still working there. */
  start: string;
  end: string;
  /** City or "Remote", or empty. */
  place: string;
  text: string;
  /** Results, one line each. */
  points: string[];
};

export type HomeContent = {
  /** The large first words. Empty hides the introduction. */
  heading: string;
  /** Short grey paragraph under the heading. */
  text: string;
  /** Larger black paragraph. */
  lead: string;
  body: string;
  photoUrl: string;
  /** Numbers with a few words each, e.g. "6+" and "years building products". */
  facts: Array<{ value: string; label: string }>;
  /** Current jobs first, then the newest. Empty hides the section. */
  jobs: Job[];
};

export const MAX_FACTS = 4;
export const MAX_JOBS = 20;

export const defaultHome: HomeContent = { heading: '', text: '', lead: '', body: '', photoUrl: '', facts: [], jobs: [] };

const shortMonth = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });

/** "Dec 2025" from "2025-12". */
export function monthLabel(month: string): string {
  return shortMonth.format(new Date(`${month}-01`));
}

/** "Aug 2023 – now" */
export function jobDates(job: Pick<Job, 'start' | 'end'>): string {
  return `${monthLabel(job.start)} – ${job.end ? monthLabel(job.end) : 'now'}`;
}

/** "1 yr 2 mos". The first and the last month both count, as on LinkedIn. */
export function workedFor(start: string, end: string): string {
  const count = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5));
  const months = Math.max(0, count(end) - count(start) + 1);
  const part = (n: number, unit: string) => (n > 0 ? `${n} ${unit}${n > 1 ? 's' : ''}` : '');
  return [part(Math.floor(months / 12), 'yr'), part(months % 12, 'mo')].filter(Boolean).join(' ');
}
