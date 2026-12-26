import { LlmSettingsUpdateSchema, type LlmSettingsResponse } from '@vec-scope/contracts';
import { getLlmSettings, saveLlmSettings } from '@vec-scope/api';
import { json, readSchema, route } from '../../_lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const GET = route(async () => {
  const body: LlmSettingsResponse = { settings: getLlmSettings() };
  return json(body);
});

export const PUT = route(async (request) => {
  const input = await readSchema(request, LlmSettingsUpdateSchema);
  const body: LlmSettingsResponse = { settings: saveLlmSettings(input) };
  return json(body);
});
