// GEN-136: the phone info sheet has no resize corner marks in the folds, and its first tab is called like the bottom tab.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { useRef, useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { MobileLayout } from '../src/play/chat/MobileLayout.tsx';

afterEach(cleanup);

/** ISK-178: the phone frame with its ☰ menu wired to a button, as PlayRoom does. */
function Phone() {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const none = () => {};
  return (
    <>
      <button ref={trigger} type="button" onClick={() => setOpen(true)}>
        เมนู
      </button>
      <MobileLayout hud={<div>HUD</div>} feed={<p>feed</p>} actions={<form aria-label="bar" />} panel={(tab) => <p>panel {tab}</p>} menu={{ open, onClose: () => setOpen(false), trigger, actions: { onHistory: none, onBack: none, onGameList: none, onFeedback: none } }} />
    </>
  );
}

const here = dirname(fileURLToPath(import.meta.url));
const chatCss = readFileSync(join(here, '..', 'src', 'play', 'chat', 'chat.css'), 'utf8').replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '');

describe('GEN-136', () => {
  it('C1: .info-fold__body has resize: none (no corner marks)', () => {
    const rules = [...chatCss.matchAll(/\.info-fold__body\s*\{([^}]*)\}/g)].map((m) => m[1]).join(';');
    expect(rules).toMatch(/resize\s*:\s*none/);
  });

  it('C2: the sheet opened from the first menu item names its first tab like the menu item', () => {
    render(<Phone />);
    fireEvent.click(screen.getByRole('button', { name: 'เมนู' }));
    const item = within(screen.getByRole('navigation', { name: 'เมนู' })).getAllByRole('button')[0]!;
    const name = item.textContent;
    expect(name).toBe('สถานที่');
    fireEvent.click(item);
    const tabs = within(screen.getByRole('dialog', { name: 'แผงข้อมูล' })).getAllByRole('tab');
    expect(tabs[0]!.textContent).toBe(name);
    expect(tabs[0]!.getAttribute('aria-selected')).toBe('true');
  });
});
