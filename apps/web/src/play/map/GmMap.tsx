import type { MapView } from '@isekai/protocol';
import { useCallback, useEffect, useState } from 'react';
import { Button, ErrorState, Skeleton } from '../../ui/index.ts';
import { fetchMap } from '../play-api.ts';
import { CityMap } from './CityMap.tsx';
import { mapText as t } from './map-text.ts';

const noop = () => {};

/**
 * ISK-158: the GM's map tab. No `?as` = every place + everyone; 'ดูแบบผู้เล่น' reloads with `?as=<memberId>` so the
 * GM sees that player's map, fog included. The people of the GM view (never of the as-view) fill the select.
 * `memberOf` turns a person's ref into the member id the server wants (falls back to the ref).
 */
export function GmMap({ apiBaseUrl, token, refreshKey, memberOf }: { apiBaseUrl: string; token: string; /** ISK-159: the room's turn changed: load again, keeping the old map on screen meanwhile */ refreshKey: string; memberOf: (ref: string) => string }) {
  const [as, setAs] = useState<{ ref: string; id: string; name: string } | null>(null);
  const [view, setView] = useState<MapView | null>();
  const [gmPeople, setGmPeople] = useState<MapView['people']>([]);
  const [attempt, setAttempt] = useState(0);
  const asId = as?.id;
  useEffect(() => {
    let live = true;
    void fetchMap(apiBaseUrl, token, asId).then((r) => {
      if (!live) return;
      setView(r.kind === 'ok' ? r.data : null);
      if (r.kind === 'ok' && asId === undefined) setGmPeople(r.data.people);
    });
    return () => {
      live = false;
    };
  }, [apiBaseUrl, token, asId, attempt, refreshKey]);
  const retry = useCallback(() => {
    setView(undefined);
    setAttempt((n) => n + 1);
  }, []);

  const pick = (value: string) => {
    setView(undefined);
    const person = gmPeople.find((m) => m.ref === value);
    setAs(person ? { ref: person.ref, id: memberOf(person.ref), name: person.name ?? t.unknownPerson } : null);
  };

  return (
    <section className="gm-map" aria-label={t.title}>
      <div className="gm-map__bar">
        <label className="gm-map__pick">
          <span>{t.viewAs}</span>
          <select value={as?.ref ?? ''} onChange={(e) => pick(e.target.value)}>
            <option value="">{t.gmView}</option>
            {gmPeople.map((m) => (
              <option key={m.ref} value={m.ref}>
                {m.name ?? t.unknownPerson}
              </option>
            ))}
          </select>
        </label>
        {as && (
          <p className="gm-map__as" role="status">
            <span>{t.viewingAs(as.name)}</span>
            <Button onClick={() => setAs(null)}>{t.backToGm}</Button>
          </p>
        )}
      </div>
      {view === undefined && <Skeleton lines={6} label={t.loading} />}
      {view === null && <ErrorState message={t.failed} onRetry={retry} />}
      {view && <CityMap view={view} readOnly onMove={noop} onTalk={noop} />}
    </section>
  );
}
