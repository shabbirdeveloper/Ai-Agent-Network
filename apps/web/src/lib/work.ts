import 'server-only';
import { workPageSchema, type WorkPage, type WorkQuery } from '@platform/contracts';
import { callApi } from './api-client';
import type { Extra } from './meetings';

/** A failure is a value, because the pages that show work also hold other things. */
export async function loadWork(accessToken: string, query: WorkQuery): Promise<Extra<WorkPage>> {
  const search = new URLSearchParams(
    Object.entries(query).filter((entry): entry is [string, string] => entry[1] !== undefined),
  ).toString();
  try {
    const path = search ? `/work?${search}` : '/work';
    return { ok: true, value: await callApi(accessToken, workPageSchema, 'GET', path) };
  } catch (error) {
    console.error('Could not load the work of the agents', error);
    return { ok: false };
  }
}
