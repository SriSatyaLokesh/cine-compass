import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';

describe('Cine Compass App integration', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date(2026, 11, 8, 18, 0, 0));
    sessionStorage.clear();
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('switches modes, picks nearest qualifying venue, skips to next, and opens settings', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const body = String(init?.body ?? '');
      if (body.includes('cinema')) {
        return {
          ok: true,
          json: async () => ({
            elements: [
              { type: 'node', id: 101, lat: 40.749, lon: -73.985, tags: { name: 'First Cinema' } },
              { type: 'node', id: 102, lat: 40.752, lon: -73.985, tags: { name: 'Second Cinema' } },
            ],
          }),
        } as Response;
      }
      return {
        ok: true,
        json: async () => ({
          elements: [
            { type: 'node', id: 201, lat: 40.749, lon: -73.985, tags: { name: 'Midnight Bar', opening_hours: '24/7' } },
          ],
        }),
      } as Response;
    });

    // Seed manual location in localStorage so desktop/test runs deterministically without GPS prompt
    localStorage.setItem('cine-compass:manual-coords', JSON.stringify({ lat: 40.7484, lng: -73.9857 }));

    render(<App />);

    await waitFor(() => expect(screen.getByText('First Cinema')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /search wider/i })).not.toBeInTheDocument();
    expect(screen.getByText(/north-up mode \(no phone compass detected\)/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /verify showtimes/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /open in google maps/i })).toHaveAttribute(
      'href',
      expect.stringContaining('40.749%2C-73.985'),
    );
    expect(screen.getByRole('link', { name: /apple maps/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /next nearest/i }));
    expect(screen.getByText('Second Cinema')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /back to #1/i }));
    expect(screen.getByText('First Cinema')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^bar$/i }));
    await waitFor(() => expect(screen.getByText('Midnight Bar')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /settings/i }));
    expect(screen.getByLabelText(/showtime proxy url/i)).toBeInTheDocument();
  });

  it('offers search wider for unconfirmed hours and expands radius on tap', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const body = decodeURIComponent(String(init?.body ?? ''));
      if (body.includes('around:3000')) {
        return {
          ok: true,
          json: async () => ({
            elements: [
              { type: 'node', id: 301, lat: 40.749, lon: -73.985, tags: { name: 'Mystery Bottle Shop' } },
            ],
          }),
        } as Response;
      }
      return {
        ok: true,
        json: async () => ({
          elements: [
            {
              type: 'node',
              id: 302,
              lat: 40.79,
              lon: -73.985,
              tags: { name: 'Verified Cellar', opening_hours: '24/7' },
            },
          ],
        }),
      } as Response;
    });

    localStorage.setItem('cine-compass:manual-coords', JSON.stringify({ lat: 40.7484, lng: -73.9857 }));

    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /liquor store/i }));
    await waitFor(() => expect(screen.getByText('Mystery Bottle Shop')).toBeInTheDocument());
    expect(screen.getByText(/hours unconfirmed/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /search wider/i }));
    await waitFor(() => expect(screen.getByText('Verified Cellar')).toBeInTheDocument());
  });

  it('prompts for manual location when GPS is unavailable and persists preset and proxy settings', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        elements: [
          { type: 'node', id: 401, lat: 51.508, lon: -0.128, tags: { name: 'Prince Charles Cinema' } },
        ],
      }),
    } as Response);

    render(<App />);

    const manualBtn = await screen.findByRole('button', { name: /set location manually/i });
    fireEvent.click(manualBtn);

    fireEvent.click(screen.getByRole('button', { name: /^london$/i }));
    expect(JSON.parse(localStorage.getItem('cine-compass:manual-coords') ?? 'null')).toEqual({
      lat: 51.5074,
      lng: -0.1278,
    });

    fireEvent.change(screen.getByLabelText(/showtime proxy url/i), {
      target: { value: 'https://showtimes.example.com/api' },
    });
    fireEvent.change(screen.getByLabelText(/bearer token/i), {
      target: { value: 'secret-token' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save proxy/i }));

    expect(JSON.parse(localStorage.getItem('cine-compass:proxy-config') ?? 'null')).toEqual({
      url: 'https://showtimes.example.com/api',
      bearerToken: 'secret-token',
    });

    fireEvent.click(screen.getByRole('button', { name: /close settings/i }));
    await waitFor(() => expect(screen.getByText('Prince Charles Cinema')).toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalled();
  });

  it('rejects blank coordinate inputs instead of saving (0, 0)', async () => {
    render(<App />);

    fireEvent.click(await screen.findByRole('button', { name: /set location manually/i }));
    fireEvent.click(screen.getByRole('button', { name: /apply coordinates/i }));

    expect(screen.getByRole('alert')).toHaveTextContent(/enter valid latitude/i);
    expect(localStorage.getItem('cine-compass:manual-coords')).toBeNull();

    fireEvent.change(screen.getByLabelText(/latitude/i), { target: { value: '12.9716' } });
    fireEvent.change(screen.getByLabelText(/longitude/i), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: /apply coordinates/i }));

    expect(screen.getByRole('alert')).toHaveTextContent(/enter valid latitude/i);
    expect(localStorage.getItem('cine-compass:manual-coords')).toBeNull();
  });

  it('automatically expands from 3000 m to 8000 m when 3000 m only has a closed bar', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const body = decodeURIComponent(String(init?.body ?? ''));
      if (body.includes('cinema')) {
        return {
          ok: true,
          json: async () => ({
            elements: [
              { type: 'node', id: 500, lat: 40.749, lon: -73.985, tags: { name: 'Initial Cinema' } },
            ],
          }),
        } as Response;
      }
      if (body.includes('around:3000')) {
        return {
          ok: true,
          json: async () => ({
            elements: [
              {
                type: 'node',
                id: 501,
                lat: 40.749,
                lon: -73.985,
                tags: { name: 'Daytime Cafe Bar', opening_hours: '09:00-14:00' },
              },
            ],
          }),
        } as Response;
      }
      return {
        ok: true,
        json: async () => ({
          elements: [
            {
              type: 'node',
              id: 502,
              lat: 40.79,
              lon: -73.985,
              tags: { name: 'Night Owl Tavern', opening_hours: '17:00-02:00' },
            },
          ],
        }),
      } as Response;
    });

    localStorage.setItem('cine-compass:manual-coords', JSON.stringify({ lat: 40.7484, lng: -73.9857 }));

    render(<App />);
    await waitFor(() => expect(screen.getByText('Initial Cinema')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /^bar$/i }));
    await waitFor(() => expect(screen.getByText('Night Owl Tavern')).toBeInTheDocument());
    expect(screen.queryByText('Daytime Cafe Bar')).not.toBeInTheDocument();
  });

  it('automatically expands cinema search to 8000 m when 3000 m cinema has no catchable shows and reuses showtimes', async () => {
    localStorage.setItem('cine-compass:manual-coords', JSON.stringify({ lat: 40.7484, lng: -73.9857 }));
    localStorage.setItem(
      'cine-compass:proxy-config',
      JSON.stringify({ url: 'https://showtimes.example.com/api' }),
    );

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.startsWith('https://showtimes.example.com/api')) {
        return {
          ok: true,
          json: async () => ({
            cinemas: [
              { osmId: 'node/601', screenings: [] },
              {
                osmId: 'node/602',
                screenings: [
                  {
                    title: 'Stalker',
                    format: '35mm',
                    startTimeIso: new Date(2026, 11, 8, 20, 30, 0).toISOString(),
                    runtimeMinutes: 162,
                  },
                ],
              },
            ],
          }),
        } as Response;
      }

      const body = decodeURIComponent(String(init?.body ?? ''));
      if (body.includes('around:3000')) {
        return {
          ok: true,
          json: async () => ({
            elements: [
              { type: 'node', id: 601, lat: 40.749, lon: -73.985, tags: { name: 'Sold Out Cinema' } },
            ],
          }),
        } as Response;
      }
      return {
        ok: true,
        json: async () => ({
          elements: [
            { type: 'node', id: 601, lat: 40.749, lon: -73.985, tags: { name: 'Sold Out Cinema' } },
            { type: 'node', id: 602, lat: 40.79, lon: -73.985, tags: { name: 'Repertory House' } },
          ],
        }),
      } as Response;
    });

    render(<App />);
    await waitFor(() => expect(screen.getByText('Repertory House')).toBeInTheDocument());
    expect(screen.getByText('Stalker')).toBeInTheDocument();

    const proxyCalls = fetchMock.mock.calls.filter(([input]) =>
      String(input).startsWith('https://showtimes.example.com/api'),
    );
    expect(proxyCalls).toHaveLength(2);
  });

  it('keeps typed proxy URL intact when clicking a city preset before saving proxy', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ elements: [] }),
    } as Response);

    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /set location manually/i }));

    const proxyInput = screen.getByLabelText(/showtime proxy url/i);
    fireEvent.change(proxyInput, { target: { value: 'https://unsaved-proxy.example/api' } });
    fireEvent.click(screen.getByRole('button', { name: /^london$/i }));

    expect(proxyInput).toHaveValue('https://unsaved-proxy.example/api');
    expect(screen.getByLabelText(/latitude/i)).toHaveValue(51.5074);

    fireEvent.click(screen.getByRole('button', { name: /use live gps/i }));
    expect(proxyInput).toHaveValue('https://unsaved-proxy.example/api');
    expect(screen.getByLabelText(/latitude/i)).toHaveValue(null);

    fireEvent.change(screen.getByLabelText(/latitude/i), { target: { value: '12.9716' } });
    fireEvent.click(screen.getByRole('button', { name: /save proxy/i }));
    expect(screen.getByLabelText(/latitude/i)).toHaveValue(12.9716);
  });
});
