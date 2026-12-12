import type { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../../../config/env.schema';
import type { BotCompleteRequest } from '@support-desk/contracts';
import { SupportClient } from './support-client';

const configValues: Partial<AppConfig> = {
  ASSISTANT_API_URL: 'https://support.example.test',
  ASSISTANT_API_TOKEN: 'a'.repeat(32),
};
const config = {
  get: (name: keyof AppConfig) => configValues[name],
} as ConfigService<AppConfig, true>;

describe('SupportClient bot lease endpoints', () => {
  let fetchMock: jest.SpiedFunction<typeof fetch>;
  const client = new SupportClient(config);

  beforeEach(() => {
    fetchMock = jest.spyOn(globalThis, 'fetch');
  });

  afterEach(() => fetchMock.mockRestore());

  it('treats a legacy API claim endpoint as an empty queue', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 404 }));
    await expect(client.claimBot()).resolves.toBeNull();
    expect(fetchMock.mock.calls[0][0]).toEqual(
      new URL('/internal/assistant/bot/claim', 'https://support.example.test'),
    );
    expect(fetchMock.mock.calls[0][1]).toMatchObject({
      method: 'POST',
      headers: { Authorization: `Bearer ${'a'.repeat(32)}` },
    });
  });

  it('validates claim payloads before exposing lease data', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ job: { leaseId: 'invalid' } }),
    );
    await expect(client.claimBot()).rejects.toThrow();
  });

  it('posts the decision and requires the API 204 completion response', async () => {
    const request: BotCompleteRequest = {
      ticketId: '00000000-0000-4000-8000-000000000001',
      leaseId: '00000000-0000-4000-8000-000000000002',
      decision: { action: 'handoff', reason: 'requested' },
    };
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(client.completeBot(request)).resolves.toBeUndefined();
    expect(fetchMock.mock.calls[0][0]).toEqual(
      new URL(
        '/internal/assistant/bot/complete',
        'https://support.example.test',
      ),
    );
    const body = fetchMock.mock.calls[0][1]?.body;
    if (typeof body !== 'string') throw new Error('Expected JSON request body');
    expect(JSON.parse(body)).toEqual(request);
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 200 }));
    await expect(client.completeBot(request)).rejects.toThrow(
      'Bot completion HTTP 200',
    );
  });
});
