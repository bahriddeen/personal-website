import type { GetServerSideProps } from 'next';
import dynamic from 'next/dynamic';
import { AdminShell } from '@/components/admin/AdminShell';
import { adminPage } from '@/lib/admin/server';

const PostEditor = dynamic(() => import('@/components/admin/PostEditor'), {
  ssr: false,
  loading: () => <p className="text-sm text-zinc-500">Loading editor…</p>,
});

type Props = { guide: boolean };

export const getServerSideProps: GetServerSideProps<Props> = (ctx) =>
  adminPage(ctx, async () => ({ props: { guide: 'guide' in ctx.query } }));

export default function NewPostPage({ guide }: Props) {
  return (
    <AdminShell title={guide ? 'New guide' : 'New post'} wide>
      <PostEditor key={String(guide)} initial={null} guide={guide} />
    </AdminShell>
  );
}
