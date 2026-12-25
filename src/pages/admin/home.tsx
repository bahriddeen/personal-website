import type { GetServerSideProps } from 'next';
import { useRef, useState } from 'react';
import { AdminShell, Btn, Field, Notice, inputClass, type Message } from '@/components/admin/AdminShell';
import { adminFetch, afterSave, shrinkPhoto, uploadImage } from '@/lib/admin/client';
import { adminPage } from '@/lib/admin/server';
import { useUnsavedChangesWarning } from '@/lib/admin/use-unsaved-changes';
import { getHome } from '@/lib/db/queries';
import { MAX_FACTS, MAX_JOBS, type HomeContent, type Job } from '@/lib/home';

type Props = { home: HomeContent };

export const getServerSideProps: GetServerSideProps<Props> = (ctx) =>
  adminPage(ctx, async () => ({ props: { home: await getHome() } }));

const EMPTY_JOB: Job = { company: '', url: '', role: '', start: '', end: '', place: '', text: '', points: [] };

const card = 'rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900';

export default function AdminHomePage({ home }: Props) {
  const [form, setForm] = useState<HomeContent>(home);
  const [savedSnapshot, setSavedSnapshot] = useState(() => JSON.stringify(home));
  const dirty = JSON.stringify(form) !== savedSnapshot;
  useUnsavedChangesWarning(dirty);
  const [busy, setBusy] = useState<'save' | 'photo' | null>(null);
  const [message, setMessage] = useState<Message>(null);
  const photoInput = useRef<HTMLInputElement>(null);

  const set = <K extends keyof HomeContent>(key: K, value: HomeContent[K]) => setForm((f) => ({ ...f, [key]: value }));
  const setJob = (index: number, patch: Partial<Job>) =>
    set(
      'jobs',
      form.jobs.map((j, i) => (i === index ? { ...j, ...patch } : j)),
    );
  // All the rows are always on the screen; the empty ones are dropped when saving.
  const facts = Array.from({ length: MAX_FACTS }, (_, i) => form.facts[i] ?? { value: '', label: '' });
  const setFact = (index: number, patch: Partial<HomeContent['facts'][number]>) =>
    set(
      'facts',
      facts.map((f, i) => (i === index ? { ...f, ...patch } : f)),
    );

  async function save() {
    setBusy('save');
    setMessage(null);
    const sent = form;
    try {
      const { home: saved } = await adminFetch<{ home: HomeContent }>('/api/admin/home', 'PUT', sent);
      setForm((now) => afterSave(now, sent, saved));
      setSavedSnapshot(JSON.stringify(saved));
      setMessage({ kind: 'ok', text: 'Saved. The home page is updating now.' });
    } catch (err) {
      setMessage({ kind: 'error', text: (err as Error).message });
    } finally {
      setBusy(null);
    }
  }

  async function uploadPhoto(file: File | undefined) {
    if (!file) return;
    setBusy('photo');
    setMessage(null);
    try {
      const { url } = await uploadImage(await shrinkPhoto(file));
      set('photoUrl', url);
    } catch (err) {
      setMessage({ kind: 'error', text: (err as Error).message });
    } finally {
      setBusy(null);
    }
  }

  return (
    <AdminShell title="Home">
      <h1 className="mb-1 text-2xl font-semibold">
        Home page
        {dirty && <span className="ml-2 align-middle text-sm font-medium text-amber-700 dark:text-amber-400">· Unsaved changes</span>}
      </h1>
      <p className="mb-6 text-sm text-zinc-600 dark:text-zinc-400">
        The two parts below your photos: who you are, and where you have worked. Your latest posts follow on their own.
      </p>
      <form
        className="flex flex-col gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <section className={card} aria-labelledby="home-about">
          <h2 id="home-about" className="mb-1 text-lg font-semibold">About you</h2>
          <p className="mb-4 text-sm text-zinc-600 dark:text-zinc-400">
            Shown once it has a heading. Everything else is optional. Your social links are added on their own.
          </p>
          <div className="grid gap-4">
            <Field label="Heading" htmlFor="h-heading" hint="Two short lines look best, e.g. “Hi, I’m” and your name">
              <textarea id="h-heading" rows={2} className={inputClass} value={form.heading} maxLength={80} onChange={(e) => set('heading', e.target.value)} />
            </Field>
            <Field label="Short text" htmlFor="h-text" hint="One or two sentences in grey, under the heading">
              <textarea id="h-text" rows={2} className={inputClass} value={form.text} maxLength={400} onChange={(e) => set('text', e.target.value)} />
            </Field>
            <Field label="Opening paragraph" htmlFor="h-lead" hint="Larger and darker than the rest">
              <textarea id="h-lead" rows={3} className={inputClass} value={form.lead} maxLength={600} onChange={(e) => set('lead', e.target.value)} />
            </Field>
            <Field label="Your story" htmlFor="h-body" hint="Leave an empty line between paragraphs">
              <textarea id="h-body" rows={6} className={inputClass} value={form.body} maxLength={3000} onChange={(e) => set('body', e.target.value)} />
            </Field>
            <Field label="Photo" htmlFor="h-photo" hint="Cropped to 4:5 portrait, so 1080 × 1350 works best">
              <div className="flex items-center gap-3">
                {form.photoUrl && (
                  <img src={form.photoUrl} alt="Photo preview" className="aspect-[4/5] w-20 rounded-lg border border-zinc-200 object-cover dark:border-zinc-700" />
                )}
                <Btn id="h-photo" onClick={() => photoInput.current?.click()} disabled={busy !== null}>
                  {busy === 'photo' ? 'Uploading…' : form.photoUrl ? 'Change photo' : 'Add photo'}
                </Btn>
                {form.photoUrl && (
                  <Btn onClick={() => set('photoUrl', '')} disabled={busy !== null}>
                    Remove
                  </Btn>
                )}
                <input
                  ref={photoInput}
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  tabIndex={-1}
                  aria-hidden="true"
                  onChange={(e) => {
                    void uploadPhoto(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </div>
            </Field>
            <fieldset>
              <legend className="mb-1 text-sm font-medium text-zinc-700 dark:text-zinc-200">Numbers</legend>
              <ul className="grid gap-2">
                {facts.map((fact, i) => (
                  <li key={i} className="grid grid-cols-[6rem_1fr] gap-2">
                    <input aria-label={`Number ${i + 1}`} className={inputClass} placeholder={i === 0 ? '6+' : undefined} value={fact.value} maxLength={12} onChange={(e) => setFact(i, { value: e.target.value })} />
                    <input aria-label={`Number ${i + 1}, what it counts`} className={inputClass} placeholder={i === 0 ? 'years building products' : undefined} value={fact.label} maxLength={60} onChange={(e) => setFact(i, { label: e.target.value })} />
                  </li>
                ))}
              </ul>
            </fieldset>
          </div>
        </section>

        <section className={card} aria-labelledby="home-work">
          <h2 id="home-work" className="mb-1 text-lg font-semibold">Work</h2>
          <p className="mb-4 text-sm text-zinc-600 dark:text-zinc-400">
            Sorted by date when you save, current jobs first. How long you were there is counted for you. Hidden while
            there are no jobs.
          </p>
          <ol className="flex flex-col gap-4">
            {form.jobs.map((job, i) => (
              <li key={i} className="grid gap-4 rounded-lg border border-zinc-200 p-4 dark:border-zinc-700 sm:grid-cols-2">
                <Field label="Company" htmlFor={`job-${i}-company`}>
                  <input id={`job-${i}-company`} required className={inputClass} value={job.company} maxLength={80} onChange={(e) => setJob(i, { company: e.target.value })} />
                </Field>
                <Field label="Your role" htmlFor={`job-${i}-role`}>
                  <input id={`job-${i}-role`} className={inputClass} value={job.role} maxLength={80} onChange={(e) => setJob(i, { role: e.target.value })} />
                </Field>
                {/* Browsers without a month picker show a text field: hence the pattern and the example. */}
                <Field label="First month" htmlFor={`job-${i}-start`}>
                  <input id={`job-${i}-start`} type="month" required pattern="\d{4}-\d{2}" placeholder="2025-12" className={inputClass} value={job.start} onChange={(e) => setJob(i, { start: e.target.value })} />
                </Field>
                <Field label="Last month" htmlFor={`job-${i}-end`} hint="Empty if you still work there">
                  <input id={`job-${i}-end`} type="month" min={job.start} pattern="\d{4}-\d{2}" placeholder="2026-03" className={inputClass} value={job.end} onChange={(e) => setJob(i, { end: e.target.value })} />
                </Field>
                <Field label="Website" htmlFor={`job-${i}-url`} hint="Optional">
                  <input id={`job-${i}-url`} type="url" className={inputClass} placeholder="https://…" value={job.url} onChange={(e) => setJob(i, { url: e.target.value })} />
                </Field>
                <Field label="Place" htmlFor={`job-${i}-place`} hint="Optional, e.g. Tashkent or Remote">
                  <input id={`job-${i}-place`} className={inputClass} value={job.place} maxLength={60} onChange={(e) => setJob(i, { place: e.target.value })} />
                </Field>
                <Field label="What it is and what you did" htmlFor={`job-${i}-text`} className="sm:col-span-2">
                  <textarea id={`job-${i}-text`} rows={2} className={inputClass} value={job.text} maxLength={1000} onChange={(e) => setJob(i, { text: e.target.value })} />
                </Field>
                <Field label="Results" htmlFor={`job-${i}-points`} hint="Optional. Each line becomes a point in a list." className="sm:col-span-2">
                  <textarea id={`job-${i}-points`} rows={3} className={inputClass} value={job.points.join('\n')} onChange={(e) => setJob(i, { points: e.target.value.split('\n') })} />
                </Field>
                <div className="sm:col-span-2">
                  <Btn onClick={() => set('jobs', form.jobs.filter((_, j) => j !== i))} aria-label={`Remove ${job.company || 'this job'}`}>
                    Remove
                  </Btn>
                </div>
              </li>
            ))}
          </ol>
          {form.jobs.length < MAX_JOBS && (
            <Btn className={form.jobs.length > 0 ? 'mt-4' : undefined} onClick={() => set('jobs', [...form.jobs, EMPTY_JOB])}>
              Add job
            </Btn>
          )}
        </section>

        <div className="flex flex-col gap-3">
          <Notice message={message} />
          <div>
            <Btn type="submit" variant="primary" disabled={busy !== null}>
              {busy === 'save' ? 'Saving…' : 'Save'}
            </Btn>
          </div>
        </div>
      </form>
    </AdminShell>
  );
}
