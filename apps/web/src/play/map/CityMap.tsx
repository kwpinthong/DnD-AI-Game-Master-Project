import type { DestinationTag, MapView } from '@isekai/protocol';
import { useState } from 'react';
// Named import only: the file's `_note` and the other tables must not reach the bundle.
import { places as INDEX_PLACES } from '../../assets/gen-v1-index.json';
import dayImg from '../../assets/illustrations/map-city-day.webp';
import nightImg from '../../assets/illustrations/map-city-night.webp';
import { Button, playText } from '../../ui/index.ts';
import { Avatar } from '../chat/Bubbles.tsx';
import { placeArt } from '../place-art.ts';
import { mapText as t } from './map-text.ts';
import './map.css';

/** The picture is 1024 x 640; the pins in gen-v1-index.json are in those pixels. */
const W = 1024;
const H = 640;

export type MapPins = Readonly<Record<string, { x: number; y: number }>>;
export const DEFAULT_PINS: MapPins = Object.fromEntries(INDEX_PLACES.map((p) => [p.id, p.mapPin]));

const CARDS = import.meta.glob<string>('../../assets/place-cards/*.webp', { eager: true, import: 'default' });
const cardArt = (id: string) => CARDS[`../../assets/place-cards/${id}.webp`] ?? null;

type MapPlace = MapView['places'][number];

function PlaceCard({ place, view, here, readOnly, onMove, onTalk, onClose }: { place: MapPlace; view: MapView; here: boolean; readOnly: boolean; onMove: (to: string) => void; onTalk: () => void; onClose: () => void }) {
  const name = place.name ?? '';
  // the GM sees who stands here; a player's `people` is only the place they are at, so this is the same list
  const people = readOnly ? view.people.filter((m) => m.placeId === place.id) : [];
  // faint = heard of only: no picture of it yet
  const img = place.tier === 'clear' ? (cardArt(place.id) ?? placeArt(place.id, view.phase)) : null;
  const travel = place.travel;
  return (
    <section className="citymap__card" role="dialog" aria-label={t.card(name)}>
      {img && <img className="citymap__card-img" src={img} alt={name} />}
      <div className="citymap__card-body">
        <header className="citymap__card-head">
          <h3 className="display">{name}</h3>
          <Button onClick={onClose}>{t.closeCard}</Button>
        </header>
        {place.zone && <p className="muted">{place.zone}</p>}
        {travel && travel.tags.length > 0 && (
          <ul className="citymap__chips" aria-label="ลักษณะของที่นี่">
            {travel.tags.map((tag: DestinationTag) => (
              <li key={tag} className="chip">
                {playText.travel.tag[tag]}
              </li>
            ))}
          </ul>
        )}
        {travel?.note && <p>{travel.note}</p>}
        {here && <p className="citymap__here">{t.youHere}</p>}
        {!readOnly && travel?.action && (
          <Button variant="primary" onClick={() => onMove(travel.id)}>
            {travel.action === 'infiltrate' ? t.infiltrate : t.go}
          </Button>
        )}
        {!readOnly && travel && !travel.action && !travel.note && <p className="muted">{t.cannot}</p>}
        {!readOnly && !travel && !here && <p className="muted">{t.noRoute}</p>}
        {!readOnly && here && <Button onClick={onTalk}>{t.talk}</Button>}
        {people.length > 0 && (
          <p className="citymap__there">
            {t.thereNow} {people.map((m) => m.name ?? t.unknownPerson).join(', ')}
          </p>
        )}
      </div>
    </section>
  );
}

/**
 * ISK-156: the city by what the player knows. Clear = named pin, faint = dim name, fog = a cloud with no name and
 * no button. A place without a pin (a secret found later) is listed under the map and opens the same card.
 */
export function CityMap({ view, pins = DEFAULT_PINS, readOnly = false, onMove, onTalk }: { view: MapView; pins?: MapPins; /** ISK-158: the GM's map: no travel / talk on the card, names under the people */ readOnly?: boolean; onMove: (to: string) => void; onTalk: () => void }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = view.places.find((p) => p.id === openId && p.tier !== 'fog');
  const youAt = view.you?.placeId;
  const unpinned = view.places.filter((p) => p.tier !== 'fog' && !pins[p.id]);
  const named = view.places.filter((p) => p.tier !== 'fog' && p.name);

  return (
    <div className="citymap">
      <div className="citymap__main">
        <div className="citymap__stage">
          <img className="citymap__img" src={view.timeOfDay === 'night' ? nightImg : dayImg} alt={t.image(view.timeOfDay === 'day')} />
          {view.places.map((p) => {
            const pin = pins[p.id];
            if (!pin) return null;
            const style = { left: `${(pin.x / W) * 100}%`, top: `${(pin.y / H) * 100}%` };
            if (p.tier === 'fog') return <div key={p.id} className="citymap__pin citymap__pin--fog" data-pin={p.id} style={style} aria-hidden="true"><span className="citymap__cloud" /></div>;
            const people = view.people.filter((m) => m.placeId === p.id);
            return (
              <div key={p.id} className={`citymap__pin citymap__pin--${p.tier}${youAt === p.id ? ' citymap__pin--you' : ''}`} data-pin={p.id} style={style}>
                <button type="button" className="citymap__btn" aria-label={p.name ?? ''} aria-pressed={openId === p.id} onClick={() => setOpenId(p.id)}>
                  <span className="citymap__dot" aria-hidden="true" />
                  <span className="citymap__name" aria-hidden="true">
                    {youAt === p.id && <b className="citymap__you">{t.you}</b>}
                    {p.name}
                  </span>
                </button>
                {people.length > 0 && (
                  <span className={`citymap__people${readOnly ? ' citymap__people--named' : ''}`}>
                    {people.map((m) => (
                      <Avatar key={m.ref} name={m.name ?? t.unknownPerson} avatarId={m.avatarId} alt={m.name ?? t.unknownPerson} />
                    ))}
                    {readOnly && (
                      <span className="citymap__who" aria-hidden="true">
                        {people.map((m) => m.name ?? t.unknownPerson).join(', ')}
                      </span>
                    )}
                  </span>
                )}
              </div>
            );
          })}
        </div>
        <p className="citymap__hint muted">{t.hint}</p>
        {/* the same choice as clicking a pin, for a screen reader */}
        {named.length > 0 && (
          <ul className="sr-only" aria-label={t.list}>
            {named.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => setOpenId(p.id)}>
                  {t.pick(p.name!)}
                </button>
              </li>
            ))}
          </ul>
        )}
        {unpinned.length > 0 && (
          <section className="citymap__unpinned">
            <h3>{t.unpinned}</h3>
            <ul className="citymap__unpinned-list" aria-label={t.unpinned}>
              {unpinned.map((p) => (
                <li key={p.id}>
                  <Button onClick={() => setOpenId(p.id)}>{p.name ?? ''}</Button>
                  {view.people.some((m) => m.placeId === p.id) && (
                    <span className="citymap__who-list muted">
                      {t.thereNow} {view.people.filter((m) => m.placeId === p.id).map((m) => m.name ?? t.unknownPerson).join(', ')}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {open && <PlaceCard key={open.id} place={open} view={view} here={youAt === open.id} readOnly={readOnly} onMove={onMove} onTalk={onTalk} onClose={() => setOpenId(null)} />}
    </div>
  );
}
