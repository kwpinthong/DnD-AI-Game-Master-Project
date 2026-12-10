// ISK-170: PageLayout template (title + main + side card).
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PageLayout } from '../src/ui/index.ts';

afterEach(cleanup);

describe('ISK-170 PageLayout', () => {
  it('ISK-170_C1_title_main_aside', () => {
    render(
      <PageLayout title="สร้างเกมใหม่" subtitle="เกมใช้เวลา 10 วัน" aside={<div>การ์ด</div>}>
        ฟอร์ม
      </PageLayout>,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'สร้างเกมใหม่' })).toBeTruthy();
    expect(screen.getByText('เกมใช้เวลา 10 วัน')).toBeTruthy();
    const aside = screen.getByRole('complementary');
    expect(aside.textContent).toContain('การ์ด');
    const main = screen.getByText('ฟอร์ม');
    expect(main.compareDocumentPosition(aside) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('ISK-170_C2_single_top_actions', () => {
    const { container, rerender } = render(<PageLayout title="เกมของฉัน">ฟอร์ม</PageLayout>);
    expect(screen.queryByRole('complementary')).toBeNull();
    expect((container.firstChild as HTMLElement).classList.contains('page-layout')).toBe(true);
    expect((container.firstChild as HTMLElement).classList.contains('page-layout--single')).toBe(true);
    rerender(
      <PageLayout title="เกมของฉัน" aside={<div>การ์ด</div>}>
        ฟอร์ม
      </PageLayout>,
    );
    expect(screen.getByRole('complementary')).toBeTruthy();
    expect((container.firstChild as HTMLElement).classList.contains('page-layout--single')).toBe(false);
    rerender(
      <PageLayout title="เกมของฉัน" top="ขั้น 1/3" actions={<button type="button">ตัวกรอง</button>}>
        ฟอร์ม
      </PageLayout>,
    );
    const body = screen.getByText('ฟอร์ม');
    for (const el of [screen.getByText('ขั้น 1/3'), screen.getByRole('button', { name: 'ตัวกรอง' })]) {
      expect(el.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });
});
