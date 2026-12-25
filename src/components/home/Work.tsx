import { jobDates, workedFor, type Job } from '@/lib/home';

/** Every job with its dates and what was done there, from Admin → Home. `month` is the current one, YYYY-MM. */
export function Work({ jobs, month }: { jobs: Job[]; month: string }) {
  if (jobs.length === 0) return null;
  return (
    <section aria-labelledby="work-heading" className="mt-24 w-full max-w-[960px] [overflow-wrap:anywhere] sm:mt-32">
      <h2
        id="work-heading"
        className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 sm:text-3xl"
      >
        Where I’ve worked
      </h2>
      <ol className="mt-8 border-t border-zinc-200 dark:border-zinc-700">
        {jobs.map((job, i) => (
          <li
            key={i}
            className="grid gap-x-10 gap-y-4 border-b border-zinc-200 py-8 dark:border-zinc-700 sm:grid-cols-[200px_minmax(0,1fr)]"
          >
            <div>
              <p className="flex items-center gap-2 font-medium leading-7 text-zinc-900 dark:text-zinc-100">
                {!job.end && <span aria-hidden="true" className="h-2 w-2 rounded-full bg-emerald-500" />}
                {jobDates(job)}
              </p>
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                {[workedFor(job.start, job.end || month), job.place].filter(Boolean).join(' · ')}
              </p>
            </div>
            <div className="max-w-[600px]">
              <h3 className="text-lg font-medium leading-7 text-zinc-900 dark:text-zinc-100">
                {job.url ? (
                  <a
                    href={job.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline decoration-zinc-300 underline-offset-4 hover:decoration-current dark:decoration-zinc-600"
                  >
                    {job.company}
                  </a>
                ) : (
                  job.company
                )}
                {job.role && <span className="font-normal text-zinc-500 dark:text-zinc-400"> – {job.role}</span>}
              </h3>
              {job.text && (
                <p className="mt-2 whitespace-pre-line text-pretty leading-relaxed text-zinc-600 dark:text-zinc-400">
                  {job.text}
                </p>
              )}
              {job.points.length > 0 && (
                <ul className="mt-3 list-disc space-y-1.5 pl-5 leading-relaxed text-zinc-600 marker:text-zinc-400 dark:text-zinc-400 dark:marker:text-zinc-600">
                  {job.points.map((point, j) => (
                    <li key={j}>{point}</li>
                  ))}
                </ul>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
