import type { ReactNode } from 'react';

export interface PageLayoutProps {
  title: string;
  subtitle?: string;
  /** Slot above the title, e.g. the E5 stepper. */
  top?: ReactNode;
  /** Buttons on the right of the title, e.g. the E3 filters. */
  actions?: ReactNode;
  children: ReactNode;
  /** Right-hand card column (400px on desktop, stacked under main on compact). */
  aside?: ReactNode;
}

/** ISK-170: page template of UI-E2/E4/E5/E3 — big Trirong title, wide main, optional 400px side column. */
export function PageLayout({ title, subtitle, top, actions, children, aside }: PageLayoutProps) {
  return (
    <div className={aside ? 'page-layout' : 'page-layout page-layout--single'}>
      {top ? <div className="page-layout__top">{top}</div> : null}
      <header className="page-layout__head">
        <div className="page-layout__titles">
          <h1 className="page-layout__title">{title}</h1>
          {subtitle ? <p className="page-layout__subtitle">{subtitle}</p> : null}
        </div>
        {actions ? <div className="page-layout__actions">{actions}</div> : null}
      </header>
      <div className="page-layout__main">{children}</div>
      {aside ? <aside className="page-layout__aside">{aside}</aside> : null}
    </div>
  );
}
