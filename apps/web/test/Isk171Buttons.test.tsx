import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Button } from '../src/ui/Button.tsx';

describe('ISK-171', () => {
  it('ISK-171_C1_button_api_unchanged', () => {
    render(
      <>
        {(['primary', 'secondary', 'danger', 'ornate'] as const).map((v) => (
          <Button key={v} variant={v}>{`b-${v}`}</Button>
        ))}
        <Button disabled disabledReason="ยังไม่ครบ">ปิดอยู่</Button>
        <Button loading>กำลังส่ง</Button>
      </>,
    );
    for (const v of ['primary', 'secondary', 'danger', 'ornate']) {
      const el = screen.getByRole('button', { name: `b-${v}` });
      expect(el.className).toBe(`btn btn--${v}`);
    }
    const off = screen.getByRole('button', { name: 'ปิดอยู่' });
    expect((off as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('ยังไม่ครบ')).toBeTruthy();
    expect(off.getAttribute('aria-describedby')).toBe(screen.getByText('ยังไม่ครบ').id);
    expect(screen.getByRole('button', { name: /กำลัง/ }).getAttribute('aria-busy')).toBe('true');
  });
});
