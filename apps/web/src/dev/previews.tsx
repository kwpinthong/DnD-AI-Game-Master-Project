import type { RoomEntry, RoomState } from '@isekai/protocol';
import { useEffect, useState } from 'react';
import { GmConsole } from '../GmConsole.tsx';
import { connectRoom } from '../room-api.ts';
import { Button } from '../ui/Button.tsx';
import { EmptyState, ErrorState, Skeleton } from '../ui/parts.tsx';
import { FeedbackDialog } from '../ui/FeedbackDialog.tsx';
import { feedbackText } from '../ui/strings.ts';

/**
 * Dev gallery frames (GEN-100). The hit card (GEN-088), the end page and the Learning library (GEN-091) are
 * the real screens now (Q-253): see screens.tsx. Only the GM console frame is left here.
 */

/** ISK-011: the report box open with a draft; the frame's scenario decides how ส่ง ends. Closed, a button opens it again. */
/** ISK-140 / mockup S1: the shared empty, loading and error states side by side. */
export function SharedStatesFrame() {
  return (
    <section aria-label="สถานะกลาง S1" className="preview">
      <h2>สถานะของหน้าจอ (S1)</h2>
      <div className="my-style__grid">
        <Skeleton lines={3} label="กำลังโหลด…" />
        <EmptyState title="ยังไม่มีเกม" action={<Button variant="primary">สร้างเกมแรก</Button>}>ยังไม่ได้เข้าร่วมเกมไหน</EmptyState>
        <ErrorState message="โหลดไม่ได้ ลองใหม่อีกครั้ง" onRetry={() => {}} />
      </div>
    </section>
  );
}

export function FeedbackFrame({ apiBaseUrl, token }: { apiBaseUrl: string; token: string }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="preview">
      {!open && <Button onClick={() => setOpen(true)}>{feedbackText.open}</Button>}
      <FeedbackDialog apiBaseUrl={apiBaseUrl} token={token} page="play" open={open} onClose={() => setOpen(false)} initialText="ปุ่มส่ง action ค้างตอนเน็ตช้า ต้องรีเฟรชหน้า" />
    </div>
  );
}

/**
 * 5. the GM console as the play room mounts it: the room socket gives it the AI GM status (Q-221) and tells
 * it when the turn moved. The console itself is the real screen (GEN-091).
 */
export function GmConsoleFrame({ apiBaseUrl, token }: { apiBaseUrl: string; token: string }) {
  const [room, setRoom] = useState<RoomState | null>(null);
  const [entries, setEntries] = useState<RoomEntry[]>([]);
  useEffect(() => {
    const c = connectRoom(apiBaseUrl, token, { status: () => {}, room: setRoom, entry: (e) => setEntries((all) => [...all, e]), actionReply: () => {}, whisperReply: () => {}, fatal: () => {} });
    return () => c.close();
  }, [apiBaseUrl, token]);
  return (
    <GmConsole
      apiBaseUrl={apiBaseUrl}
      token={token}
      refreshKey={room ? `${room.day}-${room.phase}-${room.turn}-${room.status}-${room.gmStatus?.code ?? ''}` : 'mock'}
      gmStatus={room?.gmStatus ?? null}
      entries={entries}
    />
  );
}
