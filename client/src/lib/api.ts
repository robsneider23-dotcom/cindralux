import type {
  AiChatResponse,
  AiMessage,
  AppConfigPatch,
  CalendarEventsResponse,
  CalendarValidation,
  GeoResult,
  GoogleCalendarEntry,
  GooglePickerSession,
  GooglePickerStatus,
  GoogleStatus,
  DailyBriefingRequest,
  HealthResponse,
  AppTimer,
  CreateEventRequest,
  CreateEventResult,
  CreateNoteRequest,
  CreateShoppingItemRequest,
  CreateTimerRequest,
  GptLiveOpenResult,
  HomeAssistantCallRequest,
  HomeAssistantCallResult,
  HomeAssistantEntityList,
  HomeAssistantStatus,
  ListsResponse,
  NoteItem,
  PhotoItem,
  PhotoLibrary,
  SensorReading,
  ShoppingItem,
  TimerListResponse,
  PublicAppConfig,
  RealtimeSessionResponse,
  TrashResponse,
  TransitJourney,
  TransitResponse,
  TransitStopSuggestion,
  WeatherSummary,
  NewsResponse,
  InputDevices,
} from '@shared/types';

/** Im Dev-Modus proxyt Vite /api ans Backend, im Build liefert Express beides aus. */
const BASE = '/api';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'X-Cindralux-Request': '1',
      ...init?.headers,
    },
  });

  if (!response.ok) {
    let detail = `HTTP ${response.status}`;
    try {
      const body = (await response.json()) as { error?: string; detail?: string; message?: string };
      detail = body.detail ?? body.error ?? body.message ?? detail;
    } catch {
      // Antwort war kein JSON — die Statuszeile reicht.
    }
    throw new ApiError(detail, response.status);
  }

  return (await response.json()) as T;
}

function post<T>(path: string, body?: unknown): Promise<T> {
  return request<T>(path, { method: 'POST', body: JSON.stringify(body ?? {}) });
}

export interface TestResult {
  ok: boolean;
  message: string;
}

export const api = {
  health: () => request<HealthResponse>('/health'),

  getConfig: () => request<PublicAppConfig>('/config'),
  inputDevices: () => request<InputDevices>('/system/input'),
  powerAvailable: () => request<{ available: boolean }>('/system/power'),
  power: (action: 'reboot' | 'shutdown' | 'exit-kiosk') =>
    post<{ ok: boolean; message: string }>(`/system/power/${action}`),
  saveConfig: (patch: AppConfigPatch) =>
    request<PublicAppConfig>('/config', { method: 'PUT', body: JSON.stringify(patch) }),

  calendarEvents: (force = false) =>
    request<CalendarEventsResponse>(`/calendar/events${force ? '?force=1' : ''}`),
  refreshCalendar: () => post<CalendarEventsResponse>('/calendar/refresh'),
  createEvent: (payload: CreateEventRequest) =>
    post<CreateEventResult>('/calendar/events', payload),
  validateCalendar: (url: string) => post<CalendarValidation>('/calendar/validate', { url }),

  googleStatus: () => request<GoogleStatus & { redirectUri: string }>('/google/status'),
  googleAuthUrl: () => request<{ url: string; redirectUri: string }>('/google/auth-url'),
  googleCalendars: async () =>
    (await request<{ calendars: GoogleCalendarEntry[] }>('/google/calendars')).calendars,
  googleDisconnect: () => post<{ ok: boolean }>('/google/disconnect'),

  trash: () => request<TrashResponse>('/trash/next'),
  validateTrashIcs: (url: string) =>
    post<{ ok: boolean; message: string; count?: number }>('/trash/validate', { url }),

  searchPlaces: async (query: string) =>
    (await request<{ results: GeoResult[] }>(`/geo/search?q=${encodeURIComponent(query)}`)).results,
  reverseGeocode: async (lat: number, lon: number) =>
    (await request<{ result: GeoResult | null }>(`/geo/reverse?lat=${lat}&lon=${lon}`)).result,
  news: () => request<NewsResponse>('/news'),
  weather: (force = false) => request<WeatherSummary>(`/weather${force ? '?force=1' : ''}`),

  transit: () => request<TransitResponse>('/transit'),
  transitToEvent: (location: string, start: string) =>
    request<{ journey: TransitJourney | null }>(
      `/transit/to-event?location=${encodeURIComponent(location)}&start=${encodeURIComponent(start)}`,
    ),
  transitStops: (query: string) =>
    request<TransitStopSuggestion[]>(`/transit/stops?query=${encodeURIComponent(query)}`),

  homeAssistantStatus: () => request<HomeAssistantStatus>('/home-assistant/status'),
  entities: (force = false) =>
    request<HomeAssistantEntityList>(`/home-assistant/entities${force ? '?force=1' : ''}`),
  sensors: () => request<{ sensors: SensorReading[] }>('/home-assistant/sensors'),

  photoLibrary: () => request<PhotoLibrary>('/photos'),
  activePhotos: async () => (await request<{ photos: PhotoItem[] }>('/photos/active')).photos,

  setPhotoPerson: (name: string, person: string) =>
    request<PhotoLibrary>(`/photos/${encodeURIComponent(name)}/person`, {
      method: 'PATCH',
      body: JSON.stringify({ person }),
    }),
  setPhotoFocus: (name: string, focus: { x: number; y: number } | null) =>
    request<PhotoLibrary>(`/photos/${encodeURIComponent(name)}/focus`, {
      method: 'PATCH',
      body: JSON.stringify({ focus }),
    }),

  googlePhotosStartSession: () =>
    post<GooglePickerSession>('/google/photos/session'),
  googlePhotosSessionStatus: (sessionId: string) =>
    request<GooglePickerStatus>(`/google/photos/session/${sessionId}`),
  googlePhotosImport: (sessionId: string) =>
    post<PhotoLibrary>(`/google/photos/session/${sessionId}/import`),
  googlePhotosCancelSession: (sessionId: string) =>
    request<{ ok: boolean }>(`/google/photos/session/${sessionId}`, { method: 'DELETE' }),
  callService: (payload: HomeAssistantCallRequest) =>
    post<HomeAssistantCallResult>('/home-assistant/call-service', payload),

  chat: (messages: AiMessage[], includeContext = true) =>
    post<AiChatResponse>('/ai/chat', { messages, includeContext }),
  dailyBriefing: (payload: DailyBriefingRequest = {}) =>
    post<AiChatResponse>('/ai/daily-briefing', payload),
  realtimeSession: () => post<RealtimeSessionResponse>('/ai/realtime/session'),
  openGptLive: () => post<GptLiveOpenResult>('/ai/gpt-live/open'),

  timers: () => request<TimerListResponse>('/timers'),
  createTimer: (payload: CreateTimerRequest) => post<AppTimer>('/timers', payload),
  dismissTimer: (id: string) => post<AppTimer>(`/timers/${id}/dismiss`),
  dismissAllTimers: () => post<{ dismissed: number }>('/timers/dismiss-all'),
  deleteTimer: (id: string) =>
    request<{ ok: boolean }>(`/timers/${id}`, { method: 'DELETE' }),

  lists: () => request<ListsResponse>('/lists'),
  addShoppingItem: (payload: CreateShoppingItemRequest) =>
    post<ShoppingItem>('/lists/shopping', payload),
  toggleShoppingItem: (id: string) =>
    request<ShoppingItem>(`/lists/shopping/${id}/toggle`, { method: 'PATCH' }),
  deleteShoppingItem: (id: string) =>
    request<{ ok: boolean }>(`/lists/shopping/${id}`, { method: 'DELETE' }),
  clearCheckedShoppingItems: () =>
    request<{ removed: number }>('/lists/shopping/checked', { method: 'DELETE' }),
  addNote: (payload: CreateNoteRequest) => post<NoteItem>('/lists/notes', payload),
  deleteNote: (id: string) => request<{ ok: boolean }>(`/lists/notes/${id}`, { method: 'DELETE' }),

  testHomeAssistant: () => post<TestResult>('/test/home-assistant'),
  testAi: () => post<TestResult>('/test/ai'),
  testRealtime: () => post<TestResult>('/test/realtime'),
  testCalendar: () => post<TestResult>('/test/calendar'),
  testWeather: () => post<TestResult>('/test/weather'),
};
