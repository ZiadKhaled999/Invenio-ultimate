import { verifyToken } from '@clerk/backend';

export async function getAuthUserId(req: any): Promise<string | null> {
  const auth = (req.headers?.authorization || req.headers?.Authorization) as string | undefined;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7);
  try {
    const payload = await verifyToken(token, { secretKey: process.env.CLERK_SECRET_KEY! });
    return (payload?.sub as string) ?? null;
  } catch {
    return null;
  }
}