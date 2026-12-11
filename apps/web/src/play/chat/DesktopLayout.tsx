import type { ReactNode } from 'react';
import { playText } from '../../ui/index.ts';

/**
 * The desktop frame of the chat Play page (mockup P1, ISK-174; >= 768): the thin bar on top, then three columns,
 * the party (280), the story with the action bar under it (the rest), the character with its tabs (300). It only
 * places the slots; every piece in them is a reusable component, so the phone makes its own frame from the same pieces.
 */
export function DesktopLayout({ hud, notices, party, turn, feed, side, actions }: { hud: ReactNode; notices?: ReactNode; party: ReactNode; /** ISK-198: the turn bar over the story. */ turn?: ReactNode; feed: ReactNode; side: ReactNode; actions: ReactNode }) {
  const cols = playText.chat.cols;
  return (
    <div className="v3">
      <header role="banner" className="v3-hud" data-design="topbar">
        {hud}
      </header>
      <div className="v3-notices">{notices}</div>
      <div className="v3-main" data-design="play-main">
        <section className="v3-party panel" aria-label={cols.party} data-design="party">
          {party}
        </section>
        <section className="v3-story" aria-label={cols.story} data-design="feed">
          {turn && <div className="v3-turn">{turn}</div>}
          <main className="v3-feed" aria-label={playText.chat.feedMain}>
            {feed}
          </main>
          <footer className="v3-bar">{actions}</footer>
        </section>
        <section className="v3-char" aria-label={cols.character}>
          {side}
        </section>
      </div>
    </div>
  );
}
