import mongoose, { type ClientSession } from 'mongoose';

const postCommitHooks = new WeakMap<ClientSession, Array<() => Promise<void>>>();

export function registerPostCommitHook(session: ClientSession, fn: () => Promise<void>): void {
  const list = postCommitHooks.get(session) ?? [];
  list.push(fn);
  postCommitHooks.set(session, list);
}

export async function runInTransaction<T>(
  work: (session: ClientSession) => Promise<T>
): Promise<T> {
  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      postCommitHooks.delete(session);
      result = await work(session);
    });
    const hooks = postCommitHooks.get(session) ?? [];
    postCommitHooks.delete(session);
    for (const hook of hooks) {
      void hook().catch((err) => {
        console.error('[PostCommitHookError]', err instanceof Error ? err.message : err);
      });
    }
    return result;
  } finally {
    postCommitHooks.delete(session);
    await session.endSession();
  }
}
