import type { NextApiHandler, NextApiRequest, NextApiResponse } from 'next';

type Call = {
  method?: string;
  body?: unknown;
  query?: Record<string, string>;
  headers?: Record<string, string>;
  ip?: string;
  onRevalidate?: (path: string) => void;
};

/** Runs an API route in-process, as a same-origin browser request unless told otherwise. */
export async function callRoute(
  handler: NextApiHandler,
  { method = 'POST', body, query = {}, headers = {}, ip = '203.0.113.1', onRevalidate = () => {} }: Call,
) {
  const answer = { status: 200, body: undefined as unknown, headers: {} as Record<string, string> };
  const req = {
    method,
    body,
    query,
    headers: { host: 'localhost', origin: 'http://localhost', 'x-real-ip': ip, ...headers },
  } as unknown as NextApiRequest;
  const res = {
    setHeader(name: string, value: string) {
      answer.headers[name.toLowerCase()] = value;
      return res;
    },
    status(code: number) {
      answer.status = code;
      return res;
    },
    json(value: unknown) {
      answer.body = value;
      return res;
    },
    send: (value: unknown) => res.json(value),
    revalidate: async (path: string) => onRevalidate(path),
    redirect(code: number, url: string) {
      answer.status = code;
      answer.headers.location = url;
      return res;
    },
  } as unknown as NextApiResponse;
  await handler(req, res);
  return answer;
}
