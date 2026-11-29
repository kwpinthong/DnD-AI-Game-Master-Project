import type { AdminPlayerMemory } from '@isekai/protocol';
import { useEffect, useRef, useState } from 'react';
import { fetchPlayerMemory } from './admin-api.ts';
import { Button } from './ui/Button.tsx';
import { EmptyState, ErrorState, Skeleton } from './ui/parts.tsx';
import { playerMemoryText as t } from './ui/strings.ts';
import './library.css';

/** The topics hold {{p:ref}} / {{n:id}} tokens; the admin reads real names from `names` (an unknown token stays as it is). */
const readable = (text: string, names: Readonly<Record<string, string>>) => text.replace(/\{\{[pn]:[^{}]*\}\}/g, (token) => names[token] ?? token);

function Topic({ topic, names }: { topic: AdminPlayerMemory['players'][number]['topics'][number]; names: Readonly<Record<string, string>> }) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <Button aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {readable(topic.title, names)} · {t.days(topic.firstDay, topic.lastDay)}
      </Button>
      {open && <p className="pmem__text">{readable(topic.summary, names)}</p>}
    </li>
  );
}

/**
 * ISK-099: what the AI remembers of each player of one game (ISK-098's GET /api/admin/games/:id/memory), for the
 * server owner only. Every text is shown as text (React escapes it); the counter is the server's `charCount`.
 */
export function PlayerMemoryPanel({ apiBaseUrl, token, gameId, onForbidden }: { apiBaseUrl: string; token: string; gameId: string; onForbidden: (message: string) => void }) {
  const [memory, setMemory] = useState<AdminPlayerMemory | 'loading' | { error: string }>('loading');
  const [attempt, setAttempt] = useState(0);
  const onForbiddenRef = useRef(onForbidden);
  onForbiddenRef.current = onForbidden;

  useEffect(() => {
    let live = true;
    setMemory('loading');
    void fetchPlayerMemory(apiBaseUrl, token, gameId).then((result) => {
      if (!live) return;
      if (result.kind === 'forbidden') return onForbiddenRef.current(result.message);
      setMemory(result.kind === 'ok' ? result.data : { error: result.message });
    });
    return () => {
      live = false;
    };
  }, [apiBaseUrl, token, gameId, attempt]);

  return (
    <section role="region" aria-label={t.title} className="pmem">
      {memory === 'loading' ? (
        <Skeleton lines={3} label={t.loading} />
      ) : 'error' in memory ? (
        <ErrorState message={memory.error} onRetry={() => setAttempt((n) => n + 1)} />
      ) : memory.players.length === 0 ? (
        <EmptyState title={t.empty} />
      ) : (
        memory.players.map((p) => (
          <div key={p.memberId} role="group" aria-label={p.name} className="pmem__player">
            <h4>{p.name}</h4>
            <small>{t.count(p.charCount, memory.maxChars)}</small>
            {p.topics.length === 0 ? (
              <p>{t.empty}</p>
            ) : (
              <ul>
                {p.topics.map((topic) => (
                  <Topic key={topic.topicId} topic={topic} names={memory.names} />
                ))}
              </ul>
            )}
          </div>
        ))
      )}
    </section>
  );
}
