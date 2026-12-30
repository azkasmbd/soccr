type ApiReq = { method?: string };
type ApiRes = {
  status: (code: number) => ApiRes;
  json: (body: unknown) => void;
};

export default function handler(_req: ApiReq, res: ApiRes): void {
  res.status(200).json({ ok: true, runtime: 'vercel-serverless', ts: Date.now() });
}
