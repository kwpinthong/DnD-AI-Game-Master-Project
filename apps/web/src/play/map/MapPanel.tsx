import type { MapView } from '@isekai/protocol';
import { useCallback, useEffect, useState } from 'react';
import { Button, ErrorState, Skeleton } from '../../ui/index.ts';
import { fetchMap } from '../play-api.ts';
import { CityMap } from './CityMap.tsx';
import { mapText as t } from './map-text.ts';

/** ISK-156: the map as a full-screen layer over the play room: loads the view, shows loading / error / the map. */
export function MapPanel({ apiBaseUrl, token, refreshKey, problem, onMove, onTalk, onClose }: { apiBaseUrl: string; token: string; /** ISK-159: changes when the room's phase or your place changes: load again (the old map stays until the new one lands) */ refreshKey: string; problem?: string | undefined; onMove: (to: string) => void; onTalk: () => void; onClose: () => void }) {
  // undefined = loading, null = could not load
  const [view, setView] = useState<MapView | null>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    void fetchMap(apiBaseUrl, token).then((r) => live && setView(r.kind === 'ok' ? r.data : null));
    return () => {
      live = false;
    };
  }, [apiBaseUrl, token, attempt, refreshKey]);
  const retry = useCallback(() => {
    setView(undefined);
    setAttempt((n) => n + 1);
  }, []);

  return (
    <section className="play-map" role="dialog" aria-label={t.title}>
      <header className="play-map__head">
        <h3 className="display">{t.title}</h3>
        <Button onClick={onClose}>{t.close}</Button>
      </header>
      {problem && <p role="alert">{problem}</p>}
      {view === undefined && <Skeleton lines={6} label={t.loading} />}
      {view === null && <ErrorState message={t.failed} onRetry={retry} />}
      {view && <CityMap view={view} onMove={onMove} onTalk={onTalk} />}
    </section>
  );
}
